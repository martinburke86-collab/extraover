// Elements (the trades table) and the cost codes that sit on them. A code is
// tied to its element by the element's id (see elementLink.ts), so a code
// whose element is missing is left out of every total, with the lines on it.
import { db } from './db'
import { ON_AN_ELEMENT, relinkSql } from './elementLink'

export { ON_AN_ELEMENT, ELEMENT_NAME, CODE_COLUMNS } from './elementLink'

const HAS_LINES = `(
  EXISTS (SELECT 1 FROM cost_lines      l WHERE l.project_id=cc.project_id AND l.cost_code_id=cc.id) OR
  EXISTS (SELECT 1 FROM committed_lines l WHERE l.project_id=cc.project_id AND l.cost_code_id=cc.id) OR
  EXISTS (SELECT 1 FROM forecast_lines  l WHERE l.project_id=cc.project_id AND l.cost_code_id=cc.id))`

/** The project's elements, name to id, in sheet order. */
export async function elementIds(projectId: string): Promise<Map<string, string>> {
  const r = await db.execute({ sql: `SELECT id, name FROM trades WHERE project_id=? ORDER BY sort_order`, args: [projectId] })
  return new Map((r.rows as any[]).map(t => [String(t.name), String(t.id)]))
}

export async function elementNames(projectId: string): Promise<string[]> {
  return [...(await elementIds(projectId)).keys()]
}

/** Link codes to the element their stored name refers to. Run after elements
 *  are added or renamed. */
export async function relinkCodes(projectId: string): Promise<void> {
  await db.execute({ sql: relinkSql(true), args: [projectId] })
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

type Done = { ok: true } | { ok: false; error: string }

// Rename an element. Its cost codes follow by their link, in the same write,
// and so do its cash flow dates and monthly figures, which are held by name.
export async function renameElement(projectId: string, tradeId: string, newName: string): Promise<Done> {
  const name = String(newName ?? '').trim()
  const all = await db.execute({ sql: `SELECT id, name FROM trades WHERE project_id=?`, args: [projectId] })
  const mine = (all.rows as any[]).find(t => String(t.id) === tradeId)
  if (!mine) return { ok: false, error: 'Element not found' }
  const oldName = String(mine.name)
  if (!name || name === oldName) return { ok: true }
  if ((all.rows as any[]).some(t => String(t.id) !== tradeId && String(t.name).trim().toLowerCase() === name.toLowerCase())) {
    return { ok: false, error: `Another element is already called ${name}` }
  }
  const byName = [name, projectId, oldName]
  await db.batch([
    { sql: `UPDATE trades SET name=? WHERE id=? AND project_id=?`, args: [name, tradeId, projectId] },
    { sql: `UPDATE cost_codes SET trade=? WHERE project_id=? AND trade_id=?`, args: [name, projectId, tradeId] },
    // No element holds the new name, so cash flow rows already under it belong
    // to nothing. They go, and this element's own rows take the name
    { sql: `DELETE FROM cashflow_bands WHERE project_id=? AND trade_name=?`, args: [projectId, name] },
    { sql: `DELETE FROM cashflow_month_overrides WHERE project_id=? AND trade_name=?`, args: [projectId, name] },
    { sql: `UPDATE cashflow_bands SET trade_name=? WHERE project_id=? AND trade_name=?`, args: byName },
    { sql: `UPDATE cashflow_month_overrides SET trade_name=? WHERE project_id=? AND trade_name=?`, args: byName },
    // A code already waiting under the new name joins the element
    { sql: relinkSql(true), args: [projectId] },
  ], 'write')
  return { ok: true }
}

// Remove an element and its unused cost codes. Refused while any of its codes
// carries a line, because that cost would drop out of every total.
export async function removeElement(projectId: string, tradeId: string): Promise<Done> {
  const tR = await db.execute({ sql: `SELECT name FROM trades WHERE id=? AND project_id=?`, args: [tradeId, projectId] })
  const name = (tR.rows[0] as any)?.name
  if (name == null) return { ok: true }
  const usedR = await db.execute({
    sql: `SELECT COUNT(*) as n FROM cost_codes cc WHERE cc.project_id=? AND cc.trade_id=? AND ${HAS_LINES}`,
    args: [projectId, tradeId],
  })
  const used = Number((usedR.rows[0] as any).n) || 0
  if (used > 0) {
    return { ok: false, error: `${name} has cost on ${used} code${used > 1 ? 's' : ''}. Move those lines first.` }
  }
  await db.batch([
    // Codes a prelims item points at are kept, so the sheet link is not
    // broken. They come off the element and keep its name
    { sql: `DELETE FROM cost_codes WHERE project_id=? AND trade_id=?
              AND code NOT IN (SELECT cost_code FROM prelim_items WHERE project_id=? AND cost_code IS NOT NULL)`,
      args: [projectId, tradeId, projectId] },
    { sql: `UPDATE cost_codes SET trade_id=NULL WHERE project_id=? AND trade_id=?`, args: [projectId, tradeId] },
    { sql: `DELETE FROM trades WHERE id=? AND project_id=?`, args: [tradeId, projectId] },
  ], 'write')
  return { ok: true }
}
