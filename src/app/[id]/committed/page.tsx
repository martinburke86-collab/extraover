import { requireProjectRole } from '@/lib/pageAuth'
import { initDB, db } from '@/lib/db'
import CommittedClient from './CommittedClient'
import { ELEMENT_NAME } from '@/lib/elementLink'
export const dynamic = 'force-dynamic'

export default async function CommittedPage(props: { params: Promise<{ id: string }>; searchParams: Promise<{ element?: string }> }) {
  const params = await props.params
  // ?element= opens the sheet filtered, as the build-up pane links do
  const { element } = await props.searchParams
  await requireProjectRole(params.id, 'editor')
  await initDB()
  const [linesResult, codesResult, varsResult] = await Promise.all([
    db.execute({
      sql: `SELECT c.*, cc.code, cc.description, ${ELEMENT_NAME} AS trade, cc.category
            FROM committed_lines c JOIN cost_codes cc ON c.cost_code_id = cc.id
            WHERE c.project_id=? ORDER BY trade, cc.code`,
      args: [params.id],
    }),
    db.execute({
      sql: `SELECT cc.code, cc.description, ${ELEMENT_NAME} AS trade, cc.category FROM cost_codes cc WHERE cc.project_id=? ORDER BY cc.code`,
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
