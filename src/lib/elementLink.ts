// How a cost code is tied to its element, the one copy. No database access.
//
// The link is cost_codes.trade_id, the id of a row in trades (v66). Every sum
// and every "is this code on an element" test goes through it. The name kept
// on the code (cost_codes.trade) is a copy written with the link, so a backup
// or an older version still reads; nothing sums on it.
//
// The fragments below are written for cost_codes aliased as cc.

/** True when the code sits on one of its own project's elements. */
export const ON_AN_ELEMENT =
  `EXISTS (SELECT 1 FROM trades t WHERE t.id=cc.trade_id AND t.project_id=cc.project_id)`

/** The code's element name, read through the link. A code on no element
 *  shows the name last stored on it, so the QS can see what to fix. */
export const ELEMENT_NAME =
  `COALESCE((SELECT t.name FROM trades t WHERE t.id=cc.trade_id AND t.project_id=cc.project_id), cc.trade)`

/** A code's columns with the element name read through the link. */
export const CODE_COLUMNS =
  `cc.id, cc.project_id, cc.code, cc.description, cc.category, cc.notes, cc.trade_id, ${ELEMENT_NAME} AS trade`

/** Where the name stored on a code is one of its project's elements, the link
 *  follows it. This picks up a code written before v66 or by an older version,
 *  and a code waiting on an element that has just been added or renamed. It
 *  sets the link only: no name, code or amount is changed. */
export function relinkSql(oneProject: boolean): string {
  return `UPDATE cost_codes
          SET trade_id=(SELECT t.id FROM trades t WHERE t.project_id=cost_codes.project_id AND t.name=cost_codes.trade)
          WHERE ${oneProject ? 'project_id=? AND ' : ''}EXISTS (
            SELECT 1 FROM trades t WHERE t.project_id=cost_codes.project_id AND t.name=cost_codes.trade
              AND (cost_codes.trade_id IS NULL OR cost_codes.trade_id<>t.id))`
}
