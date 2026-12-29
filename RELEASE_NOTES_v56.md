# ExtraOver v56 - Next.js 16, access checks, deleted code repair

## Next.js 16
The framework moves from 14.2.35 to 16.5.3, and React from 18 to 19. Security
fixes had stopped for version 14. Version 15 was skipped as its support is also
about to end.
- Clears every known advisory on Next.js, three of them critical
- Screens, figures and exports are unchanged. The demo project was compared on
  v54 and v55: every figure, page and Excel cell matched
- Pages now reload their figures each time you open them from the sidebar.
  Before, a page could show figures up to 30 seconds old
- Spreadsheet reading (`xlsx`) moves to the fixed 0.20.3, and the packages
  behind the Excel export are updated. `zod` was unused and is removed. npm
  reports no known advisories

## Project access
Dashboard and EFC Breakdown relied on the surrounding layout to check access.
Both now check it themselves, before reading any data, as every other project
page does.

## Move lines off a deleted cost code
Lines whose cost code was deleted are on no sheet and in no total. Checks now
lists them, grouped by the code they shared, with their value.
- Tick the lines, pick a valid code and move them. Their cost returns to EFC
- Only lines without a valid code can move, and each move is in the Audit Log

## Cost code category
Checks asked for a category that no screen could set.
- Cost Codes has a Category column that saves as you pick
- "No category" filters to the codes still to do
- Import reads the Category column
- Importing over existing codes no longer blanks their element, category or
  notes when the cell or column is empty

## Portfolio and Forecast
- The portfolio runs the same checks as the dashboard, so issue counts match.
  Some projects will show more issues than before. The page does more work, so
  a large portfolio may open slightly slower
- The Forecast element filter lists the project's own elements

## Behind the scenes
- A database update that fails is now written to the server log. Before, it was
  hidden
- `npm test` runs the built app on a throwaway database. It checks that every
  page and API route loads and refuses anyone without access, that EFC = Cost
  to Date + Committed + Uncommitted, and the lock, imports, exports, backup and
  code repair
- No schema change

## Deferred
- Clickable dashboard KPIs and "where does this figure come from" popovers
  (carried from v39)
