import { NextResponse } from 'next/server'
import { initDB } from '@/lib/db'
import { getProjectHealth } from '@/lib/projectHealth'
import { requireProjectApi } from '@/lib/apiAuth'

export async function GET(_: Request, { params }: { params: { id: string } }) {
  const guard = await requireProjectApi(params.id, 'viewer')
  if (!guard.ok) return guard.res
  await initDB()
  return NextResponse.json(await getProjectHealth(params.id))
}
