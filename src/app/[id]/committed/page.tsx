import { requireProjectRole } from '@/lib/pageAuth'
import { initDB, db } from '@/lib/db'
import CommittedClient from './CommittedClient'
export const dynamic = 'force-dynamic'

export default async function CommittedPage(props: { params: Promise<{ id: string }>; searchParams: Promise<{ element?: string }> }) {
  const params = await props.params
  // ?element= opens the sheet filtered, as the build-up pane links do
  const { element } = await props.searchParams
  await requireProjectRole(params.id, 'editor')
  await initDB()
  const [linesResult, codesResult, varsResult] = await Promise.all([
    db.execute({
      sql: `SELECT c.*, cc.code, cc.description, cc.trade, cc.category
            FROM committed_lines c JOIN cost_codes cc ON c.cost_code_id = cc.id
            WHERE c.project_id=? ORDER BY cc.trade, cc.code`,
      args: [params.id],
    }),
    db.execute({
      sql: `SELECT code, description, trade, category FROM cost_codes WHERE project_id=? ORDER BY code`,
      args: [params.id],
    }),
    db.execute({
      sql: `SELECT id, ref, description FROM variations WHERE project_id=? ORDER BY ref`,
      args: [params.id],
    }),
  ])
  return <CommittedClient lines={linesResult.rows as any[]} costCodes={codesResult.rows as any[]}
    variations={varsResult.rows as any[]} projectId={params.id} initialElement={typeof element === 'string' ? element : undefined} />
}
