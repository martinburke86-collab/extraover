import { requireProjectRole } from '@/lib/pageAuth'
import { initDB, db } from '@/lib/db'
import CostCodesClient from './CostCodesClient'
import { CODE_COLUMNS } from '@/lib/elementLink'
export const dynamic = 'force-dynamic'

export default async function CostCodesPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  await requireProjectRole(params.id, 'editor')
  await initDB()
  const [codesResult, tradesResult] = await Promise.all([
    db.execute({ sql: `SELECT ${CODE_COLUMNS} FROM cost_codes cc WHERE cc.project_id=? ORDER BY cc.code`, args: [params.id] }),
    db.execute({ sql: `SELECT DISTINCT name FROM trades WHERE project_id=? ORDER BY sort_order`, args: [params.id] }),
  ])
  return (
    <CostCodesClient
      codes={codesResult.rows as any[]}
      trades={tradesResult.rows.map((r: any) => r.name)}
      projectId={params.id}
    />
  )
}
