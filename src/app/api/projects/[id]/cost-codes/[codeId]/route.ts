import { NextResponse } from 'next/server'
import { db, initDB } from '@/lib/db'
import { requireProjectApi } from '@/lib/apiAuth'

export async function PATCH(req: Request, props: { params: Promise<{ id: string; codeId: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'editor')
  if (!guard.ok) return guard.res
  await initDB()
  const b = await req.json()
  const dupR = await db.execute({
    sql: `SELECT 1 FROM cost_codes WHERE project_id=? AND code=? AND id<>?`,
    args: [params.id, b.code ?? '', params.codeId],
  })
  if (dupR.rows.length) return NextResponse.json({ error: `Code ${b.code} already exists` }, { status: 409 })
  // The page has no category column, so keep what is stored when none is sent
  await db.execute({
    sql: `UPDATE cost_codes SET code=COALESCE(?, code), description=COALESCE(?, description), trade=COALESCE(?, trade),
            category=COALESCE(?, category), notes=? WHERE id=? AND project_id=?`,
    args: [b.code ?? null, b.description ?? null, b.trade ?? null, b.category ?? null, b.notes ?? null, params.codeId, params.id],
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
