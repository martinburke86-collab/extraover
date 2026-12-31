import { NextResponse } from 'next/server'
import { db, initDB } from '@/lib/db'
import { elementIds } from '@/lib/elements'
import { requireProjectApi } from '@/lib/apiAuth'
import { matchCategory } from '@/lib/utils'
import { ELEMENT_NAME } from '@/lib/elementLink'

export async function PATCH(req: Request, props: { params: Promise<{ id: string; codeId: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'editor')
  if (!guard.ok) return guard.res
  await initDB()
  const b = await req.json()
  const category = b.category == null ? null : matchCategory(b.category)
  if (b.category != null && category === null) {
    return NextResponse.json({ error: 'Pick a category from the list' }, { status: 400 })
  }
  // Moving a code to an element the project does not have would hide its cost.
  // A name that is not an element is let through only when it is the one the
  // code already shows, so older codes can still be edited: the name and the
  // link are then both left as they are
  let move: { name: string; id: string } | null = null
  if (b.trade) {
    const id = (await elementIds(params.id)).get(String(b.trade))
    if (id) move = { name: String(b.trade), id }
    else {
      const nowR = await db.execute({ sql: `SELECT ${ELEMENT_NAME} AS trade FROM cost_codes cc WHERE cc.id=? AND cc.project_id=?`, args: [params.codeId, params.id] })
      if (String((nowR.rows[0] as any)?.trade ?? '') !== String(b.trade)) {
        return NextResponse.json({ error: 'Pick an element from the list' }, { status: 400 })
      }
    }
  }
  const dupR = await db.execute({
    sql: `SELECT 1 FROM cost_codes WHERE project_id=? AND code=? AND id<>?`,
    args: [params.id, b.code ?? '', params.codeId],
  })
  if (dupR.rows.length) return NextResponse.json({ error: `Code ${b.code} already exists` }, { status: 409 })
  // Only the fields sent are changed, so one cell can be saved on its own
  await db.execute({
    sql: `UPDATE cost_codes SET code=COALESCE(?, code), description=COALESCE(?, description),
            trade=COALESCE(?, trade), trade_id=COALESCE(?, trade_id),
            category=COALESCE(?, category), notes=CASE WHEN ? THEN ? ELSE notes END
          WHERE id=? AND project_id=?`,
    args: [b.code ?? null, b.description ?? null, move?.name ?? null, move?.id ?? null, category,
           'notes' in b ? 1 : 0, b.notes || null, params.codeId, params.id],
  })
  return NextResponse.json({ ok: true })
}

export async function DELETE(_: Request, props: { params: Promise<{ id: string; codeId: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'editor')
  if (!guard.ok) return guard.res
  await initDB()
  // Lines hold only the code's id. If the database is not enforcing foreign
  // keys, deleting a code in use drops their cost out of every total
  const usedR = await db.execute({
    sql: `SELECT (SELECT COUNT(*) FROM cost_lines      WHERE project_id=:p AND cost_code_id=:c)
               + (SELECT COUNT(*) FROM committed_lines WHERE project_id=:p AND cost_code_id=:c)
               + (SELECT COUNT(*) FROM forecast_lines  WHERE project_id=:p AND cost_code_id=:c) as n`,
    args: { p: params.id, c: params.codeId },
  })
  const used = Number((usedR.rows[0] as any).n) || 0
  if (used > 0) {
    return NextResponse.json({ error: `Code in use on ${used} line${used > 1 ? 's' : ''}. Delete those first.` }, { status: 409 })
  }
  await db.execute({
    sql: `DELETE FROM cost_codes WHERE id=? AND project_id=?`,
    args: [params.codeId, params.id],
  })
  return NextResponse.json({ ok: true })
}
