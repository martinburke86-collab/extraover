import { getSession } from '@/lib/getSession'
import { NextResponse } from 'next/server'
import { db, initDB, cuid } from '@/lib/db'
import { writeAudit, auditChanges, auditMoney } from '@/lib/audit'
import { requireProjectApi } from '@/lib/apiAuth'
import { nullableMoney } from '@/lib/variationValue'
import { liveOrders } from '@/lib/committed'

const blankOr = (v: unknown) => v === null || v === undefined ? 'Blank' : auditMoney(Number(v))

export async function GET(_: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'viewer')
  if (!guard.ok) return guard.res
  await initDB()
  const r = await db.execute({
    sql: `SELECT * FROM variations WHERE project_id=? AND kind='variation' ORDER BY ref`,
    args: [params.id],
  })

  // Coded cost per variation, derived from tagged lines on the three cost ledgers.
  // coded_actual    = posted + accruals + sub recon on cost_lines tagged to the VO
  // coded_committed = order totals on committed_lines tagged to the VO
  // coded_forecast  = forecast line totals tagged to the VO (cost still to come)
  const [ctdR, commR, fcstR] = await Promise.all([
    db.execute({
      sql: `SELECT variation_id, SUM(posted_cost + accruals + sub_recon) as amt
            FROM cost_lines WHERE project_id=? AND variation_id IS NOT NULL GROUP BY variation_id`,
      args: [params.id],
    }),
    db.execute({
      sql: `SELECT variation_id, SUM(total) as amt
            FROM committed_lines WHERE project_id=? AND variation_id IS NOT NULL AND ${liveOrders()} GROUP BY variation_id`,
      args: [params.id],
    }),
    db.execute({
      sql: `SELECT variation_id, SUM(total) as amt
            FROM forecast_lines WHERE project_id=? AND variation_id IS NOT NULL GROUP BY variation_id`,
      args: [params.id],
    }),
  ])
  const sum = (rows: any[]) => Object.fromEntries(rows.map(r => [r.variation_id, Number(r.amt) || 0]))
  const actual = sum(ctdR.rows as any[]), committed = sum(commR.rows as any[]), forecast = sum(fcstR.rows as any[])

  const enriched = (r.rows as any[]).map(v => {
    const a = actual[v.id] || 0, c = committed[v.id] || 0, f = forecast[v.id] || 0
    return { ...v, coded_actual: a, coded_committed: c, coded_forecast: f, coded_cost: a + c + f }
  })
  return NextResponse.json(enriched)
}

export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'editor')
  if (!guard.ok) return guard.res
  await initDB()
  const b = await req.json()

  // Auto-generate ref if not provided
  let ref = b.ref
  if (!ref) {
    const countR = await db.execute({
      sql: `SELECT COUNT(*) as n FROM variations WHERE project_id=? AND kind='variation'`,
      args: [params.id],
    })
    const n = Number((countR.rows[0] as any)?.n || 0) + 1
    ref = `VO-${String(n).padStart(3, '0')}`
  }

  const id = cuid()
  await db.execute({
    sql: `INSERT INTO variations
          (id,project_id,ref,description,status,instructed_by,category,
           date_instructed,date_submitted,date_approved,
           income_value,approved_value,expected_recovery,cost_estimate,cost_actual,pct_complete,notes)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    args: [
      id, params.id, ref,
      b.description || '',
      b.status || 'Instructed',
      b.instructed_by || null,
      b.category || null,
      b.date_instructed || null,
      b.date_submitted || null,
      b.date_approved || null,
      b.income_value || 0,
      nullableMoney(b.approved_value),
      nullableMoney(b.expected_recovery),
      b.cost_estimate || 0,
      b.cost_actual || 0,
      b.pct_complete || 0,
      b.notes || null,
    ],
  })
  await writeAudit(params.id, 'Variation', 'Created',
    `${ref} · ${b.description}`, 'Status', null, b.status || 'Instructed')
  return NextResponse.json({ id, ref })
}

export async function PATCH(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'editor')
  if (!guard.ok) return guard.res
  await initDB()
  const b = await req.json()

  const old = await db.execute({
    sql: `SELECT ref, description, status, income_value, approved_value, expected_recovery, cost_estimate FROM variations WHERE id=? AND project_id=? AND kind='variation'`,
    args: [b.id, params.id],
  })
  const o = old.rows[0] as any
  // Approved value and expected recovery are blank or a number. A request
  // that does not send them leaves them as they are
  const approved = 'approved_value' in b ? nullableMoney(b.approved_value) : (o?.approved_value ?? null)
  const expected = 'expected_recovery' in b ? nullableMoney(b.expected_recovery) : (o?.expected_recovery ?? null)

  await db.execute({
    sql: `UPDATE variations SET
          ref=?, description=?, status=?, instructed_by=?, category=?,
          date_instructed=?, date_submitted=?, date_approved=?,
          income_value=?, approved_value=?, expected_recovery=?,
          cost_estimate=?, cost_actual=?, pct_complete=?, notes=?
          WHERE id=? AND project_id=? AND kind='variation'`,
    args: [
      b.ref, b.description, b.status,
      b.instructed_by || null, b.category || null,
      b.date_instructed || null, b.date_submitted || null, b.date_approved || null,
      b.income_value || 0, approved, expected,
      b.cost_estimate || 0, b.cost_actual || 0,
      b.pct_complete || 0,
      b.notes || null,
      b.id, params.id,
    ],
  })

  if (o) {
    const _session = await getSession()
    const userName = _session?.name ?? 'Unknown'
  await auditChanges(params.id, 'Variation', `${o.ref} · ${o.description}`, [
      { field: 'Status',        old: String(o.status || ''),              next: String(b.status || '') },
      { field: 'Claimed value', old: auditMoney(Number(o.income_value)),  next: auditMoney(b.income_value || 0) },
      { field: 'Approved value',    old: blankOr(o.approved_value),    next: blankOr(approved) },
      { field: 'Expected recovery', old: blankOr(o.expected_recovery), next: blankOr(expected) },
      { field: 'Cost estimate', old: auditMoney(Number(o.cost_estimate)), next: auditMoney(b.cost_estimate || 0) },
    ], userName)
  }
  return NextResponse.json({ ok: true })
}

export async function DELETE(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'editor')
  if (!guard.ok) return guard.res
  await initDB()
  const { id } = await req.json()
  const old = await db.execute({
    sql: `SELECT ref, description FROM variations WHERE id=? AND project_id=? AND kind='variation'`,
    args: [id, params.id],
  })
  const o = old.rows[0] as any
  await db.execute({ sql: `DELETE FROM variations WHERE id=? AND project_id=? AND kind='variation'`, args: [id, params.id] })
  if (o) await writeAudit(params.id, 'Variation', 'Deleted', `${o.ref} · ${o.description}`)
  return NextResponse.json({ ok: true })
}
