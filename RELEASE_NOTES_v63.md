# ExtraOver v63 - Cancelled orders out of Committed

## Cancelled orders no longer count
An order set to Cancelled on the Committed sheet was still added into
Committed, so it sat in EFC and pulled the forecast margin down for work that
will never be paid for. A cancelled order now counts for nothing.
- Committed leaves cancelled orders out on the dashboard, CVR Table, EFC
  Breakdown, Trade page, portfolio, PDF report and Excel export, and EFC,
  Proj P/L and Forecast Margin follow from it, so the screens still agree.
- The build-up pane behind any Committed figure lists only the orders that
  count, and its total equals the figure.
- Preliminaries: the sheet's read-only Committed column leaves cancelled
  orders out, so a weekly or whole-forecast item gets that money back in its
  Uncommitted.
- Variations: a cancelled order tagged to a variation is left out of its
  Coded cost.
- Subcontractors: where no standing order value is set, the fallback order
  value (and the over-certification check that reads it) leaves cancelled
  orders out. A standing order value typed on the account is not touched.
- Every other status counts as before: Placed, Pending, Provisional, Forecast
  and On Hold.

## The Committed sheet
- Cancelled orders stay listed, for the record and the audit trail. Their
  value is struck through and left out of Total committed and the total row.
- The Committed tab of the Excel export lists them too and leaves them out of
  the element subtotals and the grand total.
- To bring an order back, change its status. Nothing is deleted.

## What moves on upgrade
- A project with no cancelled orders does not move by a cent.
- A project with cancelled orders sees Committed fall by the value of those
  orders. What EFC does depends on the element's forecast, because Uncommitted
  is the element's forecast less Cost to Date and Committed:
  - Where the forecast (budget, forecast sheet or hard key) still covers the
    work, the value moves from Committed back to Uncommitted and EFC does not
    change. The work still has to be bought.
  - Where the orders had pushed the element over its forecast, EFC falls and
    forecast margin rises, by up to the value of the cancelled orders.
- Locked period snapshots are not rewritten.
- Checked on the Lifford test job with three orders cancelled (18,015.63):
  every figure, the Excel export and the PDF report match the same job with
  those three orders deleted. With none cancelled, v63 matches v62 exactly.
- Schema: no change. No migration, no Turso reseed required.

## Under the bonnet
- The rule lives in one place, `src/lib/committed.ts`. Every sum of committed
  lines reads it.
- Not changed: a cost code or element holding only a cancelled order still
  cannot be deleted until the order is removed or moved.
