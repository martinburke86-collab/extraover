import { requireProjectRole } from '@/lib/pageAuth'
import { initDB, db } from '@/lib/db'
import ForecastClient from './ForecastClient'
import { ELEMENT_NAME } from '@/lib/elementLink'

export const dynamic = 'force-dynamic'

export default async function ForecastPage(props: { params: Promise<{ id: string }>; searchParams: Promise<{ element?: string }> }) {
  const params = await props.params
  // ?element= opens the sheet filtered, as the build-up pane links do
  const { element } = await props.searchParams
  await requireProjectRole(params.id, 'editor')
  await initDB()
  const [linesResult, codesResult, varsResult, tradesResult] = await Promise.all([
    db.execute({
      sql: `SELECT f.*, cc.code as cc_code, cc.description as cc_desc, ${ELEMENT_NAME} AS trade, cc.category, v.ref as variation_ref
            FROM forecast_lines f
            JOIN cost_codes cc ON f.cost_code_id = cc.id
            LEFT JOIN variations v ON f.variation_id = v.id
            WHERE f.project_id = ? ORDER BY f.sort_order, f.id`,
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
    db.execute({
      sql: `SELECT name FROM trades WHERE project_id=? ORDER BY sort_order`,
      args: [params.id],
    }),
  ])
  return (
    <ForecastClient
      lines={linesResult.rows as any[]}
      costCodes={codesResult.rows as any[]}
      variations={varsResult.rows as any[]}
      elements={(tradesResult.rows as any[]).map(r => String(r.name))}
      projectId={params.id} initialElement={typeof element === 'string' ? element : undefined}
    />
  )
}
