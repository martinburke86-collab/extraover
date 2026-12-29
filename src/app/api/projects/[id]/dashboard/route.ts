import { NextResponse } from 'next/server'
import { initDB } from '@/lib/db'
import { getProjectHealth } from '@/lib/projectHealth'
import { requireProjectApi } from '@/lib/apiAuth'

export async function GET(_: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'viewer')
  if (!guard.ok) return guard.res
  await initDB()
  return NextResponse.json(await getProjectHealth(params.id))
}
