import { NextResponse } from 'next/server'
import { db, initDB } from '@/lib/db'
import { getTradeSummaries, getPrelimsReconciliation } from '@/lib/calculations'
import { auditChanges, writeAudit, auditMoney } from '@/lib/audit'
import { requireProjectApi } from '@/lib/apiAuth'

// Moves the weekly prelim items that are out of step with the programme to
// its last week. Only ever run by the QS from the prelims sheet: a change to
// the programme dates never moves a finish week on its own. The items and the
// week are worked out again here, and `to` must match what the QS was shown.
export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'editor')
  if (!guard.ok) return guard.res
  await initDB()
  const b = await req.json().catch(() => ({}))

  const trades = await getTradeSummaries(params.id)
  const { drift } = await getPrelimsReconciliation(params.id, trades)
  if (!drift) return NextResponse.json({ ok: true, moved: 0 })
  if (Number(b?.to) !== drift.to) {
    return NextResponse.json({ error: 'The programme has changed. Reload the sheet.' }, { status: 409 })
  }

  const marks = drift.ids.map(() => '?').join(',')
  const rows = (await db.execute({
    sql: `SELECT id, description, cost_code, finish_week FROM prelim_items WHERE project_id=? AND id IN (${marks})`,
    args: [params.id, ...drift.ids],
  })).rows as any[]
  await db.execute({
    sql: `UPDATE prelim_items SET finish_week=? WHERE project_id=? AND id IN (${marks})`,
    args: [drift.to, params.id, ...drift.ids],
  })

  for (const r of rows) {
    await auditChanges(params.id, 'Prelims', `${r.cost_code ? `${r.cost_code} ` : ''}${r.description}`, [
      { field: 'Finish week', old: String(r.finish_week), next: String(drift.to) },
    ], guard.session.name)
  }
  await writeAudit(params.id, 'Prelims', 'Updated', `${rows.length} weekly items moved to week ${drift.to}`,
    'Uncommitted', null, `${drift.effect >= 0 ? '+' : '-'}${auditMoney(Math.abs(drift.effect))}`, guard.session.name)

  return NextResponse.json({ ok: true, moved: rows.length, to: drift.to, effect: drift.effect })
}
