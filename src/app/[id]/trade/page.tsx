import { requireProjectRole } from '@/lib/pageAuth'
import { getTradeSummaries } from '@/lib/calculations'
import { initDB } from '@/lib/db'
import { fmt, pct, clx } from '@/lib/utils'
import { PageHeader } from '@/components/ui'
import TradeClient from './TradeClient'

export const dynamic = 'force-dynamic'

export default async function TradePage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  await requireProjectRole(params.id, 'editor')
  await initDB()
  const trades = await getTradeSummaries(params.id)
  return <TradeClient trades={trades} projectId={params.id} />
}
