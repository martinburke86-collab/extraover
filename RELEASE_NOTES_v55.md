# ExtraOver v55 - Next.js 16, project access checks

## Next.js 16
The framework moves from 14.2.35 to 16.5.3, and React from 18 to 19. Security
fixes had stopped for version 14. Version 15 was skipped as its support is also
about to end.
- Clears every known advisory on Next.js, three of them critical
- Screens, figures and exports are unchanged. The demo project was compared on
  v54 and v55: every figure, page and Excel cell matched
- Pages now reload their figures each time you open them from the sidebar.
  Before, a page could show figures up to 30 seconds old
- Security updates to supporting packages. No schema change

## Project access
Dashboard and EFC Breakdown relied on the surrounding layout to check access.
Both now check it themselves, before reading any data, as every other project
page does.

## Smoke tests
`npm test` runs the built app on a throwaway database and checks:
- Every page and API route loads, and refuses anyone without access
- EFC = Cost to Date + Committed + Uncommitted on a hand-worked project
- Period lock, cost codes, exports, backup and restore

## Deferred to v56
- Replace or update `xlsx`, `exceljs` and `zod`, which have open advisories
- Cost code category has no input, though Checks asks for one
- A tool to move lines from a deleted cost code to another
- Forecast element filter is a fixed list
- Portfolio runs fewer checks than the dashboard
