import { NextResponse } from 'next/server'
import { initDB } from '@/lib/db'
import { requireProjectApi } from '@/lib/apiAuth'
import { getEfcBreakdown } from '@/lib/efcBreakdown'

export async function GET(_: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'viewer')
  if (!guard.ok) return guard.res
  await initDB()
  return NextResponse.json(await getEfcBreakdown(params.id))
}
