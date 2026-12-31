// EFC Breakdown: Cost to Date and Committed per cost code, with Uncommitted
// per element taken from getTradeSummaries, the same engine as the dashboard.
// Uncommitted is never worked out here, so the page total is the dashboard EFC.
import { db } from './db'
import { getTradeSummaries, type TradeSummary } from './calculations'
import { liveOrders } from './committed'

export interface BreakdownLine {
  cost_code_id: string; code: string; description: string
  trade: string; category: string; tradeSort: number
  ctd: number; committed: number
}

export interface BreakdownElement {
  trade: string; sort: number
  method: TradeSummary['forecastMethod']
  ctd: number; committed: number; uncommitted: number; efc: number
}

export interface EfcBreakdown {
  lines: BreakdownLine[]
  elements: BreakdownElement[]
  efc: number
}

export async function getEfcBreakdown(projectId: string): Promise<EfcBreakdown> {
  // Codes on no element are left out, as they are from every other total.
  // The Checks page lists them. The sums match getTradeSummaries line for line.
  const [rows, trades] = await Promise.all([
    db.execute({
      sql: `
        SELECT cc.id AS cost_code_id, cc.code, cc.description, t.name AS trade, cc.category,
               t.sort_order AS trade_sort,
               COALESCE(ctd.total, 0) AS ctd,
               COALESCE(com.total, 0) AS committed
        FROM cost_codes cc
        JOIN trades t ON t.project_id = cc.project_id AND t.id = cc.trade_id
        LEFT JOIN (
          SELECT cost_code_id,
                 SUM(COALESCE(posted_cost,0) + COALESCE(accruals,0) + COALESCE(sub_recon,0)) AS total
          FROM   cost_lines WHERE project_id = ? GROUP BY cost_code_id
        ) ctd ON ctd.cost_code_id = cc.id
        LEFT JOIN (
          SELECT cost_code_id, SUM(total) AS total
          FROM   committed_lines WHERE project_id = ? AND ${liveOrders()} GROUP BY cost_code_id
        ) com ON com.cost_code_id = cc.id
        WHERE cc.project_id = ?
        ORDER BY t.sort_order, cc.code
      `,
      args: [projectId, projectId, projectId],
    }),
    getTradeSummaries(projectId),
  ])

  const lines: BreakdownLine[] = (rows.rows as any[]).map(r => ({
    cost_code_id: String(r.cost_code_id),
    code:         String(r.code),
    description:  String(r.description ?? ''),
    trade:        String(r.trade),
    category:     (r.category as string) || 'Unassigned',
    tradeSort:    Number(r.trade_sort) || 0,
    ctd:          Number(r.ctd) || 0,
    committed:    Number(r.committed) || 0,
  }))

  const elements: BreakdownElement[] = trades.map(t => ({
    trade: t.trade, sort: t.sortOrder, method: t.forecastMethod,
    ctd: t.totalCTD, committed: t.committed, uncommitted: t.uncommitted, efc: t.efc,
  }))

  return { lines, elements, efc: elements.reduce((s, e) => s + e.efc, 0) }
}
