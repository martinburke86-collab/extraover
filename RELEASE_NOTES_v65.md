# ExtraOver v65 - Dashboard and CVR Table fixes from the v55 review

An outside review of v55 was checked against the live code. These are the
points that still held and affect what a QS reads every day.

## Sub Recon counts in the dashboard Cost to Date
The CVR Table has always counted posted cost, accruals and sub recon as Cost
to Date. The dashboard counted only the first two, so any sub recon entered
made the two screens disagree.
- Actuals incl. Accruals on the dashboard now includes sub recon, and a Sub
  Recon row shows under Accruals when there is any.
- Figures that follow: Financial % Complete, Over / (Under) Claim, Cost to
  date and CPI on the Earned Value panel, the Excel and PDF exports, the
  Portfolio and Period History cost to date.
- EFC and Forecast Margin do not change. They already included sub recon.
- A project with no sub recon entered sees no change in any figure.
- Periods locked before v65 keep the cost to date they were locked with.

## Movement colours on the dashboard
The Movement column was green for any increase. EFC going up now shows a red
up arrow and EFC coming down a green down arrow. Over / (Under) Claim follows
the same rule. The arrow still shows the direction.

## Element Performance shows the biggest variances
The panel listed the first four elements over and under budget, in sheet
order. It now lists the four largest of each, and a line under the list gives
the count and total of the rest with a link to the CVR Table.

## Claimed vs certified bar
The pending part of the bar stopped at 20% of the contract sum. It now takes
its true share, up to the room certified leaves.

## Project name in the sidebar and browser tab
The sidebar shows the project name and code above the navigation, and the
browser tab reads "Project name - ExtraOver", so two jobs open side by side
can be told apart. Only a member of the project is given its name.

## CVR Table scrolling
- The two header rows no longer overlap when the grid scrolls down.
- The Element name stays in place when the grid scrolls sideways.

## Health banner
The banner on the dashboard opens as one line with the counts. Show opens the
full list.

## Not changed: zero shown as a dash
Editable cells already show a typed zero as 0. Read-only figures show a dash
for nil, and the database holds 0 for both a typed nil and an empty figure,
so there is nothing to tell apart. Variations already keep blank and nil
apart for approved value and expected recovery.

## Schema
No schema change.

## Deferred
- Cashflow frozen columns, trend chart legends and straight lines, old header
  colours on the CVR Table and Value / Claims, small pale labels, PDF print
  size.
- From the same review: suggested accruals for a subcontractor on more than
  one cost code, coded cost on the PDF variations page, Cost to Date CSV
  import (quoted figures, importing twice), a failed save on the CVR Table,
  lines left tagged to a deleted variation, period lock in one write, audit
  gaps on Prelims and Cashflow.
