import { NextResponse } from 'next/server'
import { db, initDB, cuid } from '@/lib/db'
import { elementIds } from '@/lib/elements'
import { requireProjectApi } from '@/lib/apiAuth'
import { matchCategory } from '@/lib/utils'
import { CODE_COLUMNS } from '@/lib/elementLink'

export async function GET(_: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'viewer')
  if (!guard.ok) return guard.res
  await initDB()
  const result = await db.execute({
    sql: `SELECT ${CODE_COLUMNS} FROM cost_codes cc WHERE cc.project_id = ? ORDER BY cc.code`,
    args: [params.id],
  })
  return NextResponse.json(result.rows)
}

export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'editor')
  if (!guard.ok) return guard.res
  await initDB()
  const body = await req.json()
  if (!body.code || !body.description) {
    return NextResponse.json({ error: 'Enter a code and description' }, { status: 400 })
  }
  const category = matchCategory(body.category)
  if (category === null) return NextResponse.json({ error: 'Pick a category from the list' }, { status: 400 })
  // A code on an element the project does not have is left out of every total
  const tradeId = body.trade ? (await elementIds(params.id)).get(String(body.trade)) ?? null : null
  if (body.trade && !tradeId) {
    return NextResponse.json({ error: 'Pick an element from the list' }, { status: 400 })
  }
  const dupR = await db.execute({
    sql: `SELECT 1 FROM cost_codes WHERE project_id=? AND code=?`, args: [params.id, body.code],
  })
  if (dupR.rows.length) return NextResponse.json({ error: `Code ${body.code} already exists` }, { status: 409 })
  const id = cuid()
  await db.execute({
    sql: `INSERT INTO cost_codes (id, project_id, code, description, trade, trade_id, category, notes) VALUES (?,?,?,?,?,?,?,?)`,
    args: [id, params.id, body.code, body.description, body.trade ?? '', tradeId, category, body.notes ?? null],
  })
  return NextResponse.json({ id })
}
