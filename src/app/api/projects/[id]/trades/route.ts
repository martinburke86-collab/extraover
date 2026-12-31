import { getSession } from '@/lib/getSession'
import { NextResponse } from 'next/server'
import { db, initDB } from '@/lib/db'
import { auditChanges, writeAudit, auditMoney } from '@/lib/audit'
import { requireProjectApi } from '@/lib/apiAuth'
import { renameElement } from '@/lib/elements'

export async function GET(_: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'viewer')
  if (!guard.ok) return guard.res
  await initDB()
  const result = await db.execute({
    sql: `SELECT * FROM trades WHERE project_id = ? ORDER BY sort_order`,
    args: [params.id],
  })
  return NextResponse.json(result.rows)
}

export async function PATCH(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'editor')
  if (!guard.ok) return guard.res
  await initDB()
  const body = await req.json()
  const { tradeId } = body

  const old = await db.execute({
    sql: `SELECT name, value_certified, vars_not_agreed, adjustments, forecast_method, forecast_hard_key FROM trades WHERE id=? AND project_id=?`,
    args: [tradeId, params.id],
  })
  const o = old.rows[0] as any
  if (!o) return NextResponse.json({ error: 'Element not found' }, { status: 404 })

  // Only the fields sent are changed. The budget is not accepted here: it is
  // entered once, on the Budget page (elements route).
  const has = (k: string) => body[k] !== undefined
  const oldName         = String(o.name ?? '')
  const newName         = has('name') && String(body.name ?? '').trim() ? String(body.name).trim() : oldName
  const valueCertified  = has('valueCertified')  ? Number(body.valueCertified) || 0 : Number(o.value_certified) || 0
  const varsNotAgreed   = has('varsNotAgreed')   ? Number(body.varsNotAgreed)  || 0 : Number(o.vars_not_agreed) || 0
  const adjustments     = has('adjustments')     ? Number(body.adjustments)    || 0 : Number(o.adjustments) || 0
  const forecastMethod  = has('forecastMethod') && body.forecastMethod ? String(body.forecastMethod) : String(o.forecast_method ?? 'budget_remaining')
  const forecastHardKey = has('forecastHardKey')
    ? (body.forecastHardKey === null ? null : Number(body.forecastHardKey) || 0)
    : (o.forecast_hard_key ?? null)

  // The rename goes first: if the name is taken, nothing else is changed. The
  // element's cost codes follow by their link, in the same write
  if (newName !== oldName) {
    const renamed = await renameElement(params.id, String(tradeId), newName)
    if (!renamed.ok) return NextResponse.json({ error: renamed.error }, { status: 409 })
  }

  await db.execute({
    sql: `UPDATE trades SET
            value_certified=?, vars_not_agreed=?, adjustments=?,
            forecast_method=?, forecast_hard_key=?
          WHERE id=? AND project_id=?`,
    args: [valueCertified, varsNotAgreed, adjustments, forecastMethod, forecastHardKey, tradeId, params.id],
  })

  const session  = await getSession()
  const userName = session?.name ?? 'Unknown'
  const hk = (v: any) => v == null ? '' : auditMoney(Number(v))
  await auditChanges(params.id, 'CVR Trade', newName, [
    { field: 'Trade name',       old: oldName,                               next: newName },
    { field: 'Val certified',    old: auditMoney(Number(o.value_certified)),  next: auditMoney(valueCertified) },
    { field: 'Vars not agreed',  old: auditMoney(Number(o.vars_not_agreed)),  next: auditMoney(varsNotAgreed) },
    { field: 'Forecast method',  old: String(o.forecast_method ?? ''),        next: forecastMethod },
    { field: 'Hard key',         old: hk(o.forecast_hard_key),                next: hk(forecastHardKey) },
  ], userName)

  return NextResponse.json({ ok: true })
}
