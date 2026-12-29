import { initDB, db } from '@/lib/db'
import { requireProjectRole } from '@/lib/pageAuth'
import { getProjectHealth } from '@/lib/projectHealth'
import DashboardClient from './DashboardClient'

export const dynamic = 'force-dynamic'

export default async function DashboardPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  // The layout redirect does not stop this page rendering, so it checks access itself
  await requireProjectRole(params.id, 'viewer')
  await initDB()

  const { kpis, trades, healthIssues } = await getProjectHealth(params.id)

  // All locked period snapshots for trend chart — ordered oldest first
  const trendR = await db.execute({
    sql: `SELECT rp.label, rp.period_date, ps.efc, ps.forecast_margin, ps.total_ctd, ps.total_claimed
          FROM period_snapshots ps
          JOIN report_periods rp ON ps.period_id = rp.id
          WHERE rp.project_id = ?
          ORDER BY rp.period_date ASC`,
    args: [params.id],
  })

  const trendData = (trendR.rows as any[]).map(r => ({
    label:          String(r.label),
    efc:            Number(r.efc)            || 0,
    forecastMargin: Number(r.forecast_margin)|| 0,
    totalCtd:       Number(r.total_ctd)      || 0,
    totalClaimed:   Number(r.total_claimed)  || 0,
  }))

  // Append current period as the final "live" point
  const adjustedSum = kpis.contractSum + kpis.approvedVars
  trendData.push({
    label:          'Current',
    efc:            kpis.efc,
    forecastMargin: adjustedSum - kpis.efc,
    totalCtd:       kpis.actualsTotal,
    totalClaimed:   kpis.totalClaimed,
  })

  return (
    <DashboardClient
      kpis={kpis}
      trades={trades}
      projectId={params.id}
      healthIssues={healthIssues}
      trendData={trendData}
      adjustedSum={adjustedSum}
    />
  )
}
