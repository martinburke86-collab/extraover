# ExtraOver v64 - Clickable figures on every screen

## Every derived figure opens its build-up
v60 made the CVR Table, EFC Breakdown, Trade and Budget figures open a pane
showing where the number comes from. The rest of the app now does the same.
Click a figure and the pane shows the sum, each part of the sum opens in turn,
and the link in the pane goes to the sheet where it is entered.
- Dashboard: every row of the Contract, Value and Cost panels, the KPI cards
  (Financial %, Over / Under, WIP), the Earned Value tiles, Cost and Schedule
  Variance, and Variance vs Budget for each element.
- Preliminaries: Cost to Date, Committed, Total Costs, Amount, Projected
  Final Cost and vs Budget on each item, each section total, the grand total
  and the summary strip. An item shows its rate, weeks left and what is taken
  off, by the same rule the forecast uses.
- Subcontractors: Order book, Certified, Retention held, Employer holds and
  Net on the strip, the tiles on each account, and Retention, RCT and Net
  payable on each certificate.
- Cashflow: the strip, EFC, Cost to Date and Remaining for each element, each
  month's Total Expenditure and Total Income, each Income - Contract month
  (cost of the lagged month plus margin), and the movement columns in History.
- Value / Claims: the strip, every total, the retention held, both moieties
  and net certified. These read the sheet as typed, saved or not.
- Variations: the strip, the footer totals, each Margin, and each Coded cost,
  which lists the lines tagged to that variation.
- Period History: live figures open their build-up, locked figures say they
  are the snapshot taken at lock, and each movement shows the two periods.
- Committed, Cost to Date and Forecast: the strip totals.
- A figure that is typed and has nothing behind it (contract sum, claimed,
  certified, received, paid) says so and links to where it is typed.

## Value / Claims showed the wrong adjusted contract sum
The strip on Value / Claims added the approved variations figure from
Settings even when the project had a variations register, so it could differ
from the dashboard. It now reads the same adjusted sum as every other screen.

## Checks
- New tests hold each new build-up to the dashboard figure, to the cent, on
  the hand-worked job and the demo job, including coded cost per variation.
- No schema change, no data change.

## Not done
- The Portfolio page sits outside a project, so its figures are not
  clickable yet. Deferred to a later release.
- Chart points and report PDFs are not clickable.
