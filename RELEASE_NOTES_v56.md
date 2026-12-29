# ExtraOver v56 - Next.js 16, cost that cannot go missing, safer sign-in

## Next.js 16
The framework moves from 14.2.35 to 16.5.3, and React from 18 to 19. Security
fixes had stopped for version 14. Version 15 was skipped as its support is also
about to end.
- Clears every known advisory on Next.js, three of them critical
- Screens, figures and exports are unchanged. The demo project was compared on
  v54 and v56: every figure, page and Excel cell matched
- Pages now reload their figures each time you open them from the sidebar.
  Before, a page could show figures up to 30 seconds old
- Spreadsheet reading (`xlsx`) moves to the fixed 0.20.3, and the packages
  behind the Excel export are updated. `zod` was unused and is removed. npm
  reports no known advisories

## Move lines off a deleted cost code
Lines whose cost code was deleted are on no sheet and in no total. Checks now
lists them, grouped by the code they shared, with their value.
- Tick the lines, pick a valid code and move them. Their cost returns to EFC
- Only codes on one of the project's elements are offered
- Only lines without a valid code can move, and each move is in the Audit Log

## Elements cannot take cost with them
A cost code is tied to its element by name. Removing the element left its
codes and their cost in no total, with nothing on screen to say so.
- An element whose codes carry cost cannot be removed. Move the lines first
- Removing an unused element also removes its unused cost codes
- A cost code can only be put on one of the project's elements, on screen and
  on import. An import row naming another element says so and leaves it blank
- New check: cost codes with cost on no element. It blocks the period lock and
  links to Cost Codes, where "No element" filters to them
- Budget import, "Replace all elements": elements in the file keep their value
  certified and forecast method. Before, every element was reset. Elements
  left out of the file are removed only if they carry no cost

## One list of checks
The Checks page had its own list, different from the one the dashboard,
portfolio and period lock use. It now shows that same list first, so an error
on Checks is exactly what blocks the lock.
- Over-certified subcontractors, expired tax clearance and the prelims checks
  now show on Checks
- The same problem is no longer listed twice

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

## Sign-in
- Everyone signs in once more after this release
- Removing a user, changing their role or changing their password now takes
  effect on their next click. Before, they stayed signed in for up to 90 days
- Sign-in pauses for 15 minutes after 10 wrong passwords for one email
- An unused second sign-in route is removed
- The server now refuses to start sessions if `NEXTAUTH_SECRET` is not set,
  instead of falling back to a built-in value
- Schema: new table `login_attempts`, applied by runMigrations on cold start,
  no Turso reseed required

## EFC Breakdown
- "By Type" now has a row for Plant and for any older category. Before, those
  codes were left out of its total

## Behind the scenes
- A database update that fails is now written to the server log. Before, it was
  hidden
- `npm test` runs the built app on a throwaway database. It checks that every
  page and API route loads and refuses anyone without access, that EFC = Cost
  to Date + Committed + Uncommitted, and the lock, imports, exports, backup,
  code repair, roles and sign-in
- Database setup runs once when the server starts, not on every request. Each
  page and save makes about 40 fewer round trips to the database

## Deferred
- Clickable dashboard KPIs and "where does this figure come from" popovers
  (carried from v39)
