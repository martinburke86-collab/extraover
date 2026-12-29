// Elements (the trades table) and the cost codes that sit on them. A code is
// tied to its element by name, so a code whose element is missing is left out
// of every total, together with the lines on it.
import { db } from './db'

const HAS_LINES = `(
  EXISTS (SELECT 1 FROM cost_lines      l WHERE l.project_id=cc.project_id AND l.cost_code_id=cc.id) OR
  EXISTS (SELECT 1 FROM committed_lines l WHERE l.project_id=cc.project_id AND l.cost_code_id=cc.id) OR
  EXISTS (SELECT 1 FROM forecast_lines  l WHERE l.project_id=cc.project_id AND l.cost_code_id=cc.id))`

export const ON_AN_ELEMENT = `EXISTS (SELECT 1 FROM trades t WHERE t.project_id=cc.project_id AND t.name=cc.trade)`

export async function elementNames(projectId: string): Promise<string[]> {
  const r = await db.execute({ sql: `SELECT name FROM trades WHERE project_id=? ORDER BY sort_order`, args: [projectId] })
  return (r.rows as any[]).map(t => String(t.name))
}

// Codes that carry lines but sit on no element of the project
export async function codesOffElement(projectId: string): Promise<{ code: string; trade: string }[]> {
  const r = await db.execute({
    sql: `SELECT cc.code, cc.trade FROM cost_codes cc
          WHERE cc.project_id=? AND NOT ${ON_AN_ELEMENT} AND ${HAS_LINES} ORDER BY cc.code`,
    args: [projectId],
  })
  return (r.rows as any[]).map(c => ({ code: String(c.code), trade: String(c.trade ?? '') }))
}

// Remove an element and its unused cost codes. Refused while any of its codes
// carries a line, because that cost would drop out of every total.
export async function removeElement(projectId: string, tradeId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const tR = await db.execute({ sql: `SELECT name FROM trades WHERE id=? AND project_id=?`, args: [tradeId, projectId] })
  const name = (tR.rows[0] as any)?.name
  if (name == null) return { ok: true }
  const usedR = await db.execute({
    sql: `SELECT COUNT(*) as n FROM cost_codes cc WHERE cc.project_id=? AND cc.trade=? AND ${HAS_LINES}`,
    args: [projectId, name],
  })
  const used = Number((usedR.rows[0] as any).n) || 0
  if (used > 0) {
    return { ok: false, error: `${name} has cost on ${used} code${used > 1 ? 's' : ''}. Move those lines first.` }
  }
  await db.batch([
    // Codes a prelims item points at are kept, so the sheet link is not broken
    { sql: `DELETE FROM cost_codes WHERE project_id=? AND trade=?
              AND code NOT IN (SELECT cost_code FROM prelim_items WHERE project_id=? AND cost_code IS NOT NULL)`,
      args: [projectId, name, projectId] },
    { sql: `DELETE FROM trades WHERE id=? AND project_id=?`, args: [tradeId, projectId] },
  ], 'write')
  return { ok: true }
}
