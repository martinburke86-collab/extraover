import { requireProjectRole } from '@/lib/pageAuth'
import { initDB, db } from '@/lib/db'
import { getAdjustedSum } from '@/lib/calculations'
import ValueClient from './ValueClient'
export const dynamic = 'force-dynamic'

export default async function ValuePage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  await requireProjectRole(params.id, 'editor')
  await initDB()
  const [vpResult, projResult] = await Promise.all([
    db.execute({
      sql: `SELECT * FROM value_periods WHERE project_id=? ORDER BY rowid DESC LIMIT 1`,
      args: [params.id],
    }),
    db.execute({ sql: `SELECT * FROM projects WHERE id=?`, args: [params.id] }),
  ])
  const vp   = vpResult.rows[0] as any
  const proj = projResult.rows[0] as any
  // The register is the source of approved variations once it has any (rule 3)
  const { adjustedSum } = await getAdjustedSum(params.id, proj)
  return <ValueClient vp={vp} proj={proj} adjustedSum={adjustedSum} projectId={params.id} />
}
