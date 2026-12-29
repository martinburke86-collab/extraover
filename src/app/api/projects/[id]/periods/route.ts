import { NextResponse } from 'next/server'
import { db, initDB, cuid } from '@/lib/db'
import { getDashboardKPIs } from '@/lib/calculations'
import { getProjectHealth } from '@/lib/projectHealth'
import { writeAudit } from '@/lib/audit'
import { requireProjectApi } from '@/lib/apiAuth'

export const dynamic = 'force-dynamic'

// GET — all periods + snapshots for a project
export async function GET(_: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'viewer')
  if (!guard.ok) return guard.res
  await initDB()

  const periodsR = await db.execute({
    sql: `SELECT rp.*, ps.efc, ps.forecast_margin, ps.total_ctd,
                 ps.total_claimed, ps.cash_position, ps.over_under_claim, ps.trade_pl
          FROM report_periods rp
          LEFT JOIN period_snapshots ps ON ps.period_id = rp.id
          WHERE rp.project_id = ?
          ORDER BY rp.period_date ASC`,
    args: [params.id],
  })

  const periods = periodsR.rows.map((r: any) => ({
    id:             String(r.id),
    label:          String(r.label),
    periodDate:     String(r.period_date),
    isCurrent:      Number(r.is_current) === 1,
    lockedAt:       r.locked_at ? String(r.locked_at) : null,
    efc:            r.efc            != null ? Number(r.efc)             : null,
    forecastMargin: r.forecast_margin != null ? Number(r.forecast_margin) : null,
    totalCtd:       r.total_ctd      != null ? Number(r.total_ctd)       : null,
    totalClaimed:   r.total_claimed  != null ? Number(r.total_claimed)   : null,
    cashPosition:   r.cash_position  != null ? Number(r.cash_position)   : null,
    overUnder:      r.over_under_claim != null ? Number(r.over_under_claim) : null,
    tradePL:        r.trade_pl ? JSON.parse(String(r.trade_pl)) : null,
  }))

  // Fetch live KPIs for the current (unlocked) period
  const currentPeriod = periods.find(p => p.isCurrent)
  let liveKpis = null
  if (currentPeriod && !currentPeriod.lockedAt) {
    try {
      const [kpis] = await Promise.all([getDashboardKPIs(params.id)])
      liveKpis = {
        efc:            kpis.efc,
        forecastMargin: kpis.forecastMargin,
        forecastMarginPct: kpis.forecastMarginPct,
        totalCtd:       kpis.actualsTotal,
        totalClaimed:   kpis.totalClaimed,
        cashPosition:   kpis.cashPosition,
        overUnder:      kpis.overUnderClaim,
      }
    } catch {}
  }

  return NextResponse.json({ periods, liveKpis })
}

// POST — lock current period and roll to next
export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'editor')
  if (!guard.ok) return guard.res
  await initDB()
  const body = await req.json()
  const { newLabel, newDate, override } = body

  // 1. Get current period
  const curR = await db.execute({
    sql: `SELECT id, label FROM report_periods WHERE project_id=? AND is_current=1 LIMIT 1`,
    args: [params.id],
  })
  const currentPeriodId = curR.rows[0]?.id as string | undefined

  if (currentPeriodId) {
    // 2. Pre-lock gate: errors block the lock unless explicitly overridden
    const { kpis, trades, healthIssues } = await getProjectHealth(params.id)
    const errors = healthIssues.filter(i => i.severity === 'error')
    if (errors.length > 0 && override !== true) {
      return NextResponse.json({
        error: 'Fix the errors or tick Lock anyway.',
        issues: healthIssues.filter(i => i.severity !== 'info'),
      }, { status: 409 })
    }

    // 3. Snapshot current KPIs
    const tradePL: Record<string, { projPL: number; efc: number }> = {}
    for (const t of trades) tradePL[t.trade] = { projPL: t.projectedPL, efc: t.efc }

    await db.execute({ sql: `DELETE FROM period_snapshots WHERE period_id=?`, args: [currentPeriodId] })
    await db.execute({
      sql: `INSERT INTO period_snapshots (id, period_id, efc, forecast_margin, total_ctd, total_claimed, cash_position, over_under_claim, trade_pl) VALUES (?,?,?,?,?,?,?,?,?)`,
      args: [cuid(), currentPeriodId, kpis.efc, kpis.forecastMargin, kpis.actualsTotal,
             kpis.totalClaimed, kpis.cashPosition, kpis.overUnderClaim, JSON.stringify(tradePL)],
    })

    // 4. Lock current period, and record who locked it and over what
    await db.execute({
      sql: `UPDATE report_periods SET locked_at=datetime('now'), is_current=0 WHERE id=?`,
      args: [currentPeriodId],
    })
    const label = String((curR.rows[0] as any).label)
    await writeAudit(params.id, 'Period', 'Updated', label, 'Status', 'Open', 'Locked', guard.session.name)
    if (errors.length > 0) {
      await writeAudit(params.id, 'Period', 'Updated', label, 'Locked with errors', null,
        errors.map(i => i.title).join('; '), guard.session.name)
    }
  }

  // 5. Create new current period
  const newId = cuid()
  const dateStr = newDate || new Date().toISOString().slice(0, 10)
  await db.execute({
    sql: `INSERT INTO report_periods (id, project_id, label, period_date, is_current, locked_at) VALUES (?,?,?,?,1,NULL)`,
    args: [newId, params.id, newLabel || 'New Period', dateStr],
  })

  return NextResponse.json({ ok: true, newPeriodId: newId })
}
