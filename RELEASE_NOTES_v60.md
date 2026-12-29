# ExtraOver v60 - Every figure shows its build-up

## Click a figure to see where it comes from
Any derived figure on the CVR Table, the EFC Breakdown, the Budget page and
the top row of the dashboard can now be clicked. A pane rises from the bottom
of the screen with the sum behind the figure and the lines it is made of.
- Committed, Cost to Date, Posted and Accruals list the lines on that
  element's cost codes, with a total that matches the figure.
- Uncommitted shows the sum for the element's method: forecast sheet, budget
  remaining, hard key, or the remaining spend on each prelims item.
- EFC, Projected P/L, Left to spend and Final Value show their sum. Each part
  of a sum can be clicked in turn, with a back arrow to return.
- Totals list the elements, and each element opens its own build-up.
- Adjusted Contract Sum lists the approved variations. Forecast Margin shows
  adjusted contract sum less EFC.
- The button on the pane opens the sheet where the lines are entered, already
  filtered to that element. Cost to Date, Committed and Forecast accept
  `?element=` in the address for this.
- On the EFC Breakdown, a cost code's Cost to Date and Committed open the
  lines on that code.
- The pane reads the lines separately from the totals, and a new test checks
  that every build-up agrees with the figure on screen to the cent.

## Budget is set on the Budget page only
The budget could be typed on the CVR Table and in Settings as well as on the
Budget page, so a stray click could change it.
- CVR Table and Settings now show the budget read-only, with a link to the
  Budget page.
- The CVR Table save no longer accepts a budget, and only changes the fields
  it is sent. Before, a save with a field missing set that field to zero.
- Budget changes on the Budget page are now written to the Audit Log. They
  were not recorded before.

## Fixes found on the way
- Clicking into a blue cell and out again no longer saves. It used to save
  the figure rounded to the euro, and write the whole row.
- Forecast method and hard key changes made in Settings now save. They were
  being dropped.

## Not changed, for a decision
- Proj P/L on the CVR Table is Final Value less EFC, where Final Value is the
  value certified to date. On a job in progress it compares part of the value
  with all of the cost, so it reads as a large loss beside the dashboard
  margin, which uses the full contract sum. The pane now says so. The sum
  itself is unchanged.
- The Budget page still takes a new budget with one keystroke. A lock or a
  confirm step there is deferred until asked for.
- Deferred: build-up panes on the Preliminaries sheet, Subcontractors,
  Cashflow and the lower dashboard panels.

No schema change.
