# ExtraOver v59 - Prelims forecast: weeks to the report date, cost counted once

Found by loading a real job at 20% complete and testing how the prelims
forecast moves. The EFC formula is unchanged: Cost to Date + Committed +
Uncommitted. Only how the prelims sheet works out Uncommitted has changed.

## Weeks are counted to the report period, not to today
Weeks left on a weekly item ran from today's date. Cost is posted to the
period end, so every week that passed without posting took a week of prelims
off the forecast.
- While the report period is still running, weeks are counted to today, as before.
- Once the period end date has passed, weeks are held at that date until the
  period is locked and rolled forward.
- A project that has never locked a period still counts to today, because its
  first period date is only the day it was set up. No figure moves for those.
- The sheet heading shows the date, e.g. "as at 31 Dec 2026, period end".
- New check (info): "Prelims weeks are counted to ...", linking to Period History.

## Orders on weekly items no longer count twice
A weekly item added rate x weeks left on top of any order on its cost code, so
an order for the remaining hire was counted twice.
- Weekly Uncommitted is now rate x weeks left x utilisation, less Committed on
  the item's code, never below zero.
- Live effect: Preliminaries EFC falls on any project holding orders on weekly
  prelim codes, by the amount that was double counted.

## Lump items: enter the allowance once
A lump (non weekly) item always added Qty x Rate, whatever had been spent, so
the QS had to cut the rate by hand as each invoice landed.
- Each lump item now has a basis, in the "Wks / Basis" column:
  - Total: Qty x Rate is the whole forecast for the item. Uncommitted is what
    is left after Cost to Date and Committed. Nothing to cut by hand.
  - To go: Qty x Rate is still to spend, as before.
- Every existing item stays on To go, so no existing forecast moves. New
  items, the template, imports and the demo use Total.
- New check (warning): a To go item with cost or orders that still carries its
  whole budget is listed as likely counted twice.
- Schema: `prelim_items.lump_basis` (default 'remaining'), applied by
  runMigrations on cold start, no Turso reseed required.

## Programme changes are flagged, finish weeks stay the QS's
Moving the revised finish in Settings did not move prelims, and nothing said so.
The QS reviews prelims against the duration left, so finish weeks are still
never changed on their own.
- New check (warning) and a banner on the sheet when weekly items stop before
  the programme ends, or run past it, with the money moving them would add or
  take off.
- "Move to week N" on the banner moves those items in one step, after a
  confirm showing the amount. Each moved item is in the audit log.

## Under the bonnet
- One copy of the prelims formulas (`src/lib/prelimCalc.ts`) used by the
  dashboard engine and the sheet, so the two cannot disagree.
- Demo reconciled before and after: EFC 7,561,960 and Preliminaries 1,029,460
  on both v58 and v59.
- New smoke test covers all four changes to the euro.

Deferred: edits on the prelims sheet (rate, weeks, basis) are still not in the
audit log, only the one-step move is. Prelims section names outside the fixed
list still show as Site Management in the row dropdown.
