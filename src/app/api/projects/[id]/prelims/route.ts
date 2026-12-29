import { NextResponse } from 'next/server'
import { db, initDB, cuid } from '@/lib/db'
import { getPrelimItems, getTradeSummaries, getPrelimsReconciliation } from '@/lib/calculations'
import { LUMP_BASES } from '@/lib/prelimCalc'
import { requireProjectApi } from '@/lib/apiAuth'

export async function GET(_: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'viewer')
  if (!guard.ok) return guard.res
  await initDB()
  const [items, trades] = await Promise.all([getPrelimItems(params.id), getTradeSummaries(params.id)])
  const recon = await getPrelimsReconciliation(params.id, trades)
  const { weeksElapsed, totalWeeks } = recon.programme
  return NextResponse.json({
    items, weeksElapsed, totalWeeks, programme: recon.programme, drift: recon.drift,
    sheetOnly: recon.sheetOnly, unlisted: recon.unlisted,
  })
}

export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'editor')
  if (!guard.ok) return guard.res
  await initDB()
  const b = await req.json()
  const id = cuid()
  const maxOrd = await db.execute({
    sql: 'SELECT MAX(sort_order) as m FROM prelim_items WHERE project_id=?', args: [params.id],
  })
  const nextOrder = (Number((maxOrd.rows[0] as any)?.m) || 0) + 1
  // CTD and Committed come from the lines on the item's cost code, so the
  // stored columns are only written as 0 (pre-v51 rows may still hold values)
  await db.execute({
    sql: `INSERT INTO prelim_items (id, project_id, section, cost_code, description, budget, ctd, committed, qty, unit, rate, utilisation_pct, start_week, finish_week, sort_order, notes, lump_basis) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    args: [id, params.id, b.section || 'General', b.cost_code || null, b.description,
      b.budget || 0, 0, 0,
      b.qty ?? 1, b.unit || 'Weeks', b.rate || 0, b.utilisation_pct ?? 100,
      b.start_week || 1, b.finish_week || 1, nextOrder, b.notes || null,
      // New lump items hold their whole forecast unless told otherwise
      LUMP_BASES.includes(b.lump_basis) ? b.lump_basis : 'total'],
  })
  return NextResponse.json({ id })
}

export async function PATCH(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'editor')
  if (!guard.ok) return guard.res
  await initDB()
  const b = await req.json()
  await db.execute({
    sql: `UPDATE prelim_items SET section=?,cost_code=?,description=?,budget=?,
            qty=?,unit=?,rate=?,utilisation_pct=?,start_week=?,finish_week=?,notes=?,
            lump_basis=COALESCE(?, lump_basis)
          WHERE id=? AND project_id=?`,
    args: [b.section, b.cost_code || null, b.description,
      b.budget || 0,
      b.qty ?? 1, b.unit || 'Weeks', b.rate || 0, b.utilisation_pct ?? 100,
      b.start_week || 1, b.finish_week || 1, b.notes || null,
      LUMP_BASES.includes(b.lump_basis) ? b.lump_basis : null,
      b.id, params.id],
  })
  return NextResponse.json({ ok: true })
}

export async function DELETE(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'editor')
  if (!guard.ok) return guard.res
  await initDB()
  const { id } = await req.json()
  await db.execute({ sql: 'DELETE FROM prelim_items WHERE id=? AND project_id=?', args: [id, params.id] })
  return NextResponse.json({ ok: true })
}
