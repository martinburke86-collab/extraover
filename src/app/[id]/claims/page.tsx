import { initDB, db } from '@/lib/db'
import { getVariationCodedSummaries } from '@/lib/calculations'
import { CLAIM } from '@/lib/variationValue'
import ClaimsClient from './ClaimsClient'
import { requireProjectRole } from '@/lib/pageAuth'
export const dynamic = 'force-dynamic'

export default async function ClaimsPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const role = await requireProjectRole(params.id, 'viewer')
  await initDB()
  const [r, coded] = await Promise.all([
    db.execute({ sql: `SELECT * FROM variations WHERE project_id=? AND kind=? ORDER BY ref`, args: [params.id, CLAIM] }),
    getVariationCodedSummaries(params.id),
  ])
  const cost = Object.fromEntries(coded.map(c => [c.id, c.coded_cost]))
  const str = (v: unknown) => v == null || v === '' ? null : String(v)
  const num = (v: unknown) => v == null ? null : Number(v)
  const claims = (r.rows as any[]).map(v => ({
    id:                String(v.id),
    ref:               String(v.ref),
    description:       String(v.description || ''),
    status:            String(v.status || 'Notified'),
    category:          str(v.category),
    date_notified:     str(v.date_notified),
    date_submitted:    str(v.date_submitted),
    date_approved:     str(v.date_approved),
    days_claimed:      num(v.days_claimed),
    days_awarded:      num(v.days_awarded),
    income_value:      Number(v.income_value) || 0,
    approved_value:    num(v.approved_value),
    expected_recovery: num(v.expected_recovery),
    notes:             str(v.notes),
    coded_cost:        cost[String(v.id)] || 0,
  }))
  return <ClaimsClient claims={claims} projectId={params.id} role={role} />
}
