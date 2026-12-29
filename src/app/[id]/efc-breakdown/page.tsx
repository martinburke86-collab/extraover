import { initDB } from '@/lib/db'
import { requireProjectRole } from '@/lib/pageAuth'
import { getEfcBreakdown } from '@/lib/efcBreakdown'
import EFCBreakdownClient from './EFCBreakdownClient'
export const dynamic = 'force-dynamic'

export default async function EFCBreakdownPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  // The layout redirect does not stop this page rendering, so it checks access itself
  await requireProjectRole(params.id, 'viewer')
  await initDB()

  const { lines, elements } = await getEfcBreakdown(params.id)
  return <EFCBreakdownClient lines={lines} elements={elements} />
}
