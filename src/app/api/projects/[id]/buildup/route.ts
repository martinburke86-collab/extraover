import { NextResponse } from 'next/server'
import { db, initDB } from '@/lib/db'
import { requireProjectApi } from '@/lib/apiAuth'
import { getBuildup, FIGURES, type FigureKey } from '@/lib/buildup'
import { parseTerminology } from '@/lib/terminology'

export const dynamic = 'force-dynamic'

// GET ?figure=committed&element=Roofing or &code=RF01. Read-only.
export async function GET(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'viewer')
  if (!guard.ok) return guard.res
  await initDB()

  const sp = new URL(req.url).searchParams
  const figure = sp.get('figure') as FigureKey
  if (!FIGURES.includes(figure)) return NextResponse.json({ error: 'Unknown figure' }, { status: 400 })

  const projR = await db.execute({ sql: 'SELECT terminology FROM projects WHERE id=?', args: [params.id] })
  const terms = parseTerminology((projR.rows[0] as any)?.terminology)
  const out = await getBuildup(params.id,
    { figure, element: sp.get('element') || undefined, code: sp.get('code') || undefined, id: sp.get('id') || undefined }, terms)
  if (!out) return NextResponse.json({ error: 'No build-up for this figure' }, { status: 404 })
  return NextResponse.json(out)
}
