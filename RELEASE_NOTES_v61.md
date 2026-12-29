# ExtraOver v61 - Projected P/L on the contract sum

## Projected P/L no longer uses value certified
Proj P/L on the CVR Table was value certified to date less EFC. On a job in
progress that set part of the value against all of the cost, so it showed a
large loss while the dashboard showed a margin.
- Proj P/L is now projected final value less EFC, the same sum as the
  dashboard's Forecast Margin. The CVR Table total equals the dashboard margin
  to the cent, and a test holds it there.
- Projected final value is the adjusted contract sum: contract sum plus
  approved variations from the register.
- The contract sum is not held by element, so each element takes a share of
  it in proportion to its budget. An element with no budget takes no share
  and shows its whole EFC as a loss. If no budgets are set at all, the share
  is by EFC.
- The Final Value column is renamed Proj Value. Click it to see the share.
- P/L % is Proj P/L over Proj Value.
- Val Certified and Vars N/A are still entered on the CVR Table and still
  shown, but they no longer feed any projected figure.

## Where the change shows
- CVR Table, its totals strip and its build-up panes.
- Excel export: the Element Performance panel and the CVR sheet (column F is
  now Proj Value).
- PDF report: Proj P&L column on the CVR Table page.
- Period History: P/L by element is saved at each lock. Periods locked before
  v61 keep the figures they were locked with, so the first movement after
  this release compares the new basis with the old one.
- Dashboard, portfolio and health checks already used the contract sum and
  are unchanged. EFC is unchanged.

## Not changed, for a decision
- Variations not yet approved, and claims, are not in the projected final
  value. The dashboard shows submitted variations beside the margin. Adding a
  likely recovery to the projected value is deferred until asked for.
- A contract sum entered by element, in place of the share by budget, is
  deferred until asked for.

No schema change.
