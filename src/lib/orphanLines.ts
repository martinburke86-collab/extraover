// Lines whose cost code has been deleted. Every sheet joins to cost codes, so
// these lines are on no sheet and in no total until they are moved to a code.
import { db } from './db'

export type OrphanSheet = 'cost-to-date' | 'committed' | 'forecast'
export interface OrphanLine {
  sheet: OrphanSheet; id: string; oldCodeId: string; label: string; amount: number
}

// Fixed SQL per sheet. Never build a table name from a request
export const ORPHAN_SHEETS: Record<OrphanSheet, { table: string; name: string; audit: string; label: string; amount: string }> = {
  'cost-to-date': { table: 'cost_lines',      name: 'Cost to Date', audit: 'CTD',
    label: `COALESCE(notes, '')`, amount: 'COALESCE(posted_cost,0) + COALESCE(accruals,0) + COALESCE(sub_recon,0)' },
  'committed':    { table: 'committed_lines', name: 'Committed',    audit: 'Committed',
    label: `TRIM(COALESCE(supplier, '') || ' ' || COALESCE(description, ''))`, amount: 'COALESCE(total,0)' },
  'forecast':     { table: 'forecast_lines',  name: 'Forecast',     audit: 'Forecast',
    label: `TRIM(COALESCE(supplier, '') || ' ' || COALESCE(comment, ''))`, amount: 'COALESCE(total,0)' },
}

export const NO_VALID_CODE = 'cost_code_id NOT IN (SELECT id FROM cost_codes WHERE project_id=?)'

export async function getOrphanLines(projectId: string): Promise<OrphanLine[]> {
  const perSheet = await Promise.all((Object.keys(ORPHAN_SHEETS) as OrphanSheet[]).map(async sheet => {
    const s = ORPHAN_SHEETS[sheet]
    const r = await db.execute({
      sql: `SELECT id, cost_code_id, ${s.label} AS label, ${s.amount} AS amount
            FROM ${s.table} WHERE project_id=? AND ${NO_VALID_CODE} ORDER BY cost_code_id, id`,
      args: [projectId, projectId],
    })
    return (r.rows as any[]).map(l => ({
      sheet, id: String(l.id), oldCodeId: String(l.cost_code_id),
      label: String(l.label ?? ''), amount: Number(l.amount) || 0,
    }))
  }))
  return perSheet.flat()
}
