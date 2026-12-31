// One place that gathers everything runHealthChecks needs, so the dashboard,
// its API and the period lock gate always judge a project on the same facts.
import { db, getMigrationFailures } from './db'
import { getDashboardKPIs, getTradeSummaries, getVariationCodedSummaries, getPrelimsReconciliation } from './calculations'
import { runHealthChecks } from './healthCheck'
import { codesOffElement } from './elements'
import { liveOrders } from './committed'

export async function getProjectHealth(projectId: string) {
  const count = async (sql: string, args: string[]) => {
    const r = await db.execute({ sql, args })
    return Number((r.rows[0] as any)?.n) || 0
  }
  // Lines whose cost code was deleted: their cost is in no element total
  const orphans = (table: 'cost_lines' | 'committed_lines' | 'forecast_lines') => count(
    `SELECT COUNT(*) as n FROM ${table} WHERE project_id=?
       AND cost_code_id NOT IN (SELECT id FROM cost_codes WHERE project_id=?)`,
    [projectId, projectId])

  const [kpis, trades] = await Promise.all([
    getDashboardKPIs(projectId),
    getTradeSummaries(projectId),
  ])

  const [projR, lockedPeriods, variationCount, variationsCoded, prelims, subsR, ctd, committed, forecast, adrift, claimsR] = await Promise.all([
    db.execute({ sql: 'SELECT gifa FROM projects WHERE id=?', args: [projectId] }),
    count('SELECT COUNT(*) as n FROM report_periods WHERE project_id=? AND locked_at IS NOT NULL', [projectId]),
    count(`SELECT COUNT(*) as n FROM variations WHERE project_id=? AND kind='variation'`, [projectId]),
    getVariationCodedSummaries(projectId),
    getPrelimsReconciliation(projectId, trades),
    db.execute({
      sql: `SELECT s.name, s.tax_clearance_expiry,
                   COALESCE(MAX(c.gross_cumulative), 0) as certified,
                   COALESCE(s.order_value,
                     (SELECT SUM(total) FROM committed_lines cl WHERE cl.project_id = s.project_id AND cl.supplier = s.name AND ${liveOrders('cl')}), 0) as order_value
            FROM subcontractors s
            LEFT JOIN sub_certs c ON c.subcontractor_id = s.id
            WHERE s.project_id=? GROUP BY s.id`,
      args: [projectId],
    }),
    orphans('cost_lines'), orphans('committed_lines'), orphans('forecast_lines'),
    codesOffElement(projectId),
    // Open claims with no date of notice to the client
    db.execute({
      sql: `SELECT ref FROM variations WHERE project_id=? AND kind='claim'
              AND status NOT IN ('Agreed','Rejected','Withdrawn') AND (date_notified IS NULL OR date_notified='') ORDER BY ref`,
      args: [projectId],
    }),
  ])

  const today = new Date().toISOString().slice(0, 10)
  const subs = (subsR.rows as any[]).map(r => {
    const certified = Number(r.certified) || 0
    const orderValue = Number(r.order_value) || 0
    return {
      name: String(r.name), certified, orderValue,
      overCertified: orderValue > 0 && certified > orderValue + 1,
      taxExpired: !!r.tax_clearance_expiry && String(r.tax_clearance_expiry) < today,
    }
  })

  const healthIssues = runHealthChecks(kpis, trades, projectId, {
    gifa: Number((projR.rows[0] as any)?.gifa) || 0,
    lockedPeriods, variationCount, variationsCoded, prelims, subs,
    orphanLines: { ctd, committed, forecast },
    codesOffElement: adrift,
    claimsNoNotice: (claimsR.rows as any[]).map(r => String(r.ref)),
    migrationFailures: getMigrationFailures(),
  })

  return { kpis, trades, healthIssues }
}
