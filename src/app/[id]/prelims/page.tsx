import { requireProjectRole } from '@/lib/pageAuth'
import { initDB, db } from '@/lib/db'
import { getPrelimItems, getTradeSummaries, getPrelimsReconciliation } from '@/lib/calculations'
import PrelimsClient from './PrelimsClient'
export const dynamic = 'force-dynamic'

export default async function PrelimsPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  await requireProjectRole(params.id, 'editor')
  await initDB()
  const [items, projR, trades] = await Promise.all([
    getPrelimItems(params.id),
    db.execute({ sql: 'SELECT * FROM projects WHERE id=?', args: [params.id] }),
    getTradeSummaries(params.id),
  ])
  const recon = await getPrelimsReconciliation(params.id, trades)
  const p = projR.rows[0] as any
  const { weeksElapsed, totalWeeks } = recon.programme
  return (
    <PrelimsClient
      items={items}
      weeksElapsed={weeksElapsed}
      totalWeeks={totalWeeks}
      projectId={params.id}
      revisedStart={p?.revised_start ?? ''}
      revisedFinish={p?.revised_finish ?? ''}
      sheetOnly={recon.sheetOnly}
      unlisted={recon.unlisted}
      programme={recon.programme}
      drift={recon.drift}
    />
  )
}
