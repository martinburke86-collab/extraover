// Prelims forecast formulas. One copy, used by the server engine and by the
// prelims sheet, so the sheet can never show a figure the dashboard does not.
// No database access here: this file is also bundled for the browser.

// How a lump (non weekly) item's Qty x Rate is read:
//   total     - the whole forecast for the item. Uncommitted is what is left
//               after Cost to Date and Committed, so nothing is typed twice.
//   remaining - what is still to spend on top of Cost to Date and Committed
//               (every item made before v59). The QS cuts it as cost lands.
export type LumpBasis = 'total' | 'remaining'
export const LUMP_BASES: LumpBasis[] = ['total', 'remaining']
export const asLumpBasis = (v: unknown): LumpBasis => (v === 'total' ? 'total' : 'remaining')

export interface PrelimCalcInput {
  qty: number; unit: string; rate: number; utilisation_pct: number
  start_week: number; finish_week: number
  lump_basis?: LumpBasis | string | null
  ctd?: number; committed?: number
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000
const DAY_MS  = 24 * 60 * 60 * 1000
const n = (v: unknown) => Number(v) || 0

export const isWeekly = (unit: unknown) => String(unit ?? '').toLowerCase() === 'weeks'

export function weeksLeft(item: Pick<PrelimCalcInput, 'start_week' | 'finish_week'>, weeksElapsed: number): number {
  const currentWeek = Math.max(weeksElapsed, n(item.start_week) - 1)
  return Math.max(0, n(item.finish_week) - currentWeek)
}

// Forecast before Cost to Date and Committed are looked at:
// weekly = qty x rate x weeks left x utilisation, lump = qty x rate x utilisation
export function prelimForecast(item: PrelimCalcInput, weeksElapsed: number): number {
  const base = n(item.qty) * n(item.rate) * n(item.utilisation_pct) / 100
  return isWeekly(item.unit) ? base * weeksLeft(item, weeksElapsed) : base
}

// Uncommitted for one item. EFC stays Cost to Date + Committed + Uncommitted.
//   weekly          the weeks still to run, less what is already on order for them
//   lump, total     the item's forecast, less Cost to Date and Committed
//   lump, remaining as typed
export function calcPrelimAmount(item: PrelimCalcInput, weeksElapsed: number): number {
  const forecast = prelimForecast(item, weeksElapsed)
  if (isWeekly(item.unit)) return Math.max(0, forecast - n(item.committed))
  if (asLumpBasis(item.lump_basis) === 'total') return Math.max(0, forecast - n(item.ctd) - n(item.committed))
  return forecast
}

export interface PrelimsProgramme {
  weeksElapsed: number; totalWeeks: number
  asAt: string            // ISO date the weeks are counted to
  held: boolean           // true when counted to a report period end that has passed
}

// Weeks are counted to today while the report period is still running. Once
// its end date has passed they are held there until the period is locked, so
// the forecast does not drift down while cost is only posted to the period
// end. A project that has never locked a period keeps counting to today: its
// first period date is only the day it was set up.
export function prelimsProgramme(
  revisedStart: string | null, revisedFinish: string | null,
  currentPeriodEnd: string | null, lockedPeriods: number, now: Date = new Date(),
): PrelimsProgramme {
  const endMs = currentPeriodEnd ? Date.parse(String(currentPeriodEnd).slice(0, 10)) + DAY_MS : NaN
  const held  = lockedPeriods > 0 && Number.isFinite(endMs) && endMs < now.getTime()
  const asAtMs = held ? endMs : now.getTime()
  const asAt  = held ? String(currentPeriodEnd).slice(0, 10) : now.toISOString().slice(0, 10)
  if (!revisedStart) return { weeksElapsed: 0, totalWeeks: 0, asAt, held }
  const startMs  = new Date(revisedStart).getTime()
  const finishMs = revisedFinish ? new Date(revisedFinish).getTime() : now.getTime()
  return {
    weeksElapsed: Math.max(0, Math.floor((asAtMs - startMs) / WEEK_MS)),
    totalWeeks:   Math.max(1, Math.ceil((finishMs - startMs) / WEEK_MS)),
    asAt, held,
  }
}

// Weekly items against the programme length. The QS owns each finish week, so
// nothing moves on its own: this only says what is out of step and what
// moving it would do to Uncommitted.
//   beyond - items finishing after the programme ends
//   short  - the sheet's last weekly items stop before the programme ends
export interface ProgrammeDrift {
  kind: 'beyond' | 'short'
  from: number; to: number
  ids: string[]
  effect: number          // change in Uncommitted if those items move to `to`
}

export function programmeDrift(
  items: (PrelimCalcInput & { id: string })[], totalWeeks: number, weeksElapsed: number,
): ProgrammeDrift | null {
  if (!(totalWeeks > 0)) return null
  const weekly = items.filter(i => isWeekly(i.unit) && n(i.qty) * n(i.rate) * n(i.utilisation_pct) !== 0 && n(i.finish_week) > 0)
  if (weekly.length === 0) return null
  const last = Math.max(...weekly.map(i => n(i.finish_week)))
  const beyond = weekly.filter(i => n(i.finish_week) > totalWeeks)
  const moved = beyond.length > 0 ? beyond
    : last < totalWeeks ? weekly.filter(i => n(i.finish_week) === last) : []
  if (moved.length === 0) return null
  const effect = moved.reduce((s, i) =>
    s + calcPrelimAmount({ ...i, finish_week: totalWeeks }, weeksElapsed) - calcPrelimAmount(i, weeksElapsed), 0)
  return { kind: beyond.length > 0 ? 'beyond' : 'short', from: last, to: totalWeeks, ids: moved.map(i => i.id), effect }
}

// A lump item on the 'remaining' basis that has cost or orders against it and
// still carries at least its whole budget to spend: the cost is likely counted twice.
export function lumpLooksTwice(item: PrelimCalcInput & { budget: number }): boolean {
  if (isWeekly(item.unit) || asLumpBasis(item.lump_basis) !== 'remaining') return false
  const landed = n(item.ctd) + n(item.committed)
  const toGo = prelimForecast(item, 0)
  return landed > 0.5 && n(item.budget) > 0 && toGo > 0.5 && toGo >= n(item.budget) - 0.5
}
