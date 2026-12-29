import { NextResponse } from 'next/server'
import { db, initDB } from '@/lib/db'
import { requireProjectApi } from '@/lib/apiAuth'
import { writeAudit, auditMoney } from '@/lib/audit'
import { ON_AN_ELEMENT } from '@/lib/elements'
import { getOrphanLines, NO_VALID_CODE, ORPHAN_SHEETS } from '@/lib/orphanLines'

export async function GET(_: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'viewer')
  if (!guard.ok) return guard.res
  await initDB()
  return NextResponse.json(await getOrphanLines(params.id))
}

// Move lines from a deleted cost code to a valid one.
// Body: { code, lines: [{ sheet, id }] }
export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'editor')
  if (!guard.ok) return guard.res
  await initDB()
  const b = await req.json()

  const ccR = await db.execute({
    // Only a code on one of the project's elements: anywhere else the cost
    // would still be in no total
    sql: `SELECT cc.id, cc.code FROM cost_codes cc WHERE cc.project_id=? AND cc.code=? AND ${ON_AN_ELEMENT}`,
    args: [params.id, String(b.code ?? '').trim()],
  })
  const cc = ccR.rows[0] as any
  if (!cc) return NextResponse.json({ error: 'Pick a cost code from the list' }, { status: 400 })

  // Only lines that are still without a code can move, so this can never
  // recode a good line or touch another project
  const asked = new Set((Array.isArray(b.lines) ? b.lines : []).map((l: any) => `${l?.sheet}/${l?.id}`))
  const lines = (await getOrphanLines(params.id)).filter(l => asked.has(`${l.sheet}/${l.id}`))
  if (!lines.length) return NextResponse.json({ error: 'No lines to move. Refresh the page.' }, { status: 409 })

  const results = await db.batch(lines.map(l => ({
    sql: `UPDATE ${ORPHAN_SHEETS[l.sheet].table} SET cost_code_id=? WHERE id=? AND project_id=? AND ${NO_VALID_CODE}`,
    args: [cc.id, l.id, params.id, params.id],
  })), 'write')

  const moved = lines.filter((_, i) => results[i].rowsAffected > 0)
  await Promise.all(moved.map(l => writeAudit(params.id, ORPHAN_SHEETS[l.sheet].audit, 'Updated',
    `${l.label || 'Line'}, ${auditMoney(l.amount)}`, 'Cost code', 'Deleted code', String(cc.code), guard.session.name)))
  return NextResponse.json({ ok: true, moved: moved.length })
}
