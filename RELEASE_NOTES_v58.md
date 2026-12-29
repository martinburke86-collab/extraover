# ExtraOver v58 - EFC Breakdown agrees with the dashboard

## EFC Breakdown total now equals the dashboard EFC
The page added up Cost to Date, Committed and the Forecast sheet lines for
every cost code. It took no account of each element's forecast method, so its
total did not match the dashboard. On the demo project it showed 6,658,100
against a dashboard EFC of 7,561,960. The dashboard was right.
- Uncommitted now comes from the same calculation as the dashboard, element by
  element: budget remaining, forecast sheet, hard key or the prelims sheet
- Before, budget remaining and the prelims sheet were left out (1,730,360 on
  the demo), and Forecast sheet totals were added on top of cost already in
  Cost to Date (826,500 on the demo)
- The "Forecast to complete" column is now "Uncommitted", the term used
  everywhere else
- By element: each element shows its forecast method, and elements with no
  cost codes yet are listed
- By cost code: each element's Uncommitted is its own row under its codes
- By type: Uncommitted is one row, as it is held per element and cannot be
  split by cost type
- Committed on this page now counts every order line, as the dashboard does.
  Before, the page left out orders with the status Cancelled
- Cost codes on no element are left off the page, as they are from every
  other total. The Checks page lists them
- A new test checks the page against the dashboard to the euro, element by
  element, on the demo and on a hand-worked project
- No change to the dashboard, to any EFC figure or to the formula
  EFC = Cost to Date + Committed + Uncommitted
- Schema: no change

## Deferred
- Whether an order with the status Cancelled should count as Committed at
  all. Today it does, on the dashboard and now on this page. To be decided
- Clickable dashboard KPIs and "where does this figure come from" popovers
  (carried from v39)
