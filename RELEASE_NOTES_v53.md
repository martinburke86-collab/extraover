# ExtraOver v53 - Shorter on-screen text, tidier menus

Every user-visible string was reviewed for over-explaining: toasts,
tooltips, hints, empty states, confirmations, errors and placeholders.
87 were rewritten to say what happened or what to do, and nothing else.
The menus were then reworked so each item sits where a QS looks first.

## Limits applied
- Toast 12 words, confirmation 16 (the consequence only), tooltip 8,
  hint or empty state 20, error 12, placeholder 6
- Kept: key names, button names, menu paths, the one fix for an error and
  any warning that prevents lost work
- No em dashes, "please", "simply" or exclamation marks
- The longest cuts: the prelims "Post to Cost to Date" confirmation (43 to
  15 words), the prelims template confirmation (37 to 15), and five prelims
  and variation health checks (32 to 53 words, now 17 to 19)

## Fixed wording that was wrong
- Five footers said editable cells are yellow. They have been blue since
  v40: CVR Trade, Budget, Value / Claims, S-Curve history and Variations.
- The setup wizard said cost codes are "pre-loaded from the BCIS register".
  New projects start with no cost codes; it now says to add them next.
- Cost Codes footer still said "Category column removed", a leftover note.
- "Tag" and "coded" were both used for linking a line to a variation. The
  register column is "Coded cost", so it is "coded" everywhere now.

## Menus
- Page titles now match the sidebar: CVR Table, Dashboard, Budget,
  Value / Claims, Cost Codes, Settings, Checks and the rest. Renamed terms
  (e.g. "Change Orders") now change the page title too, not just the sidebar
- One name for the cost report page: CVR Table. "CVR Trade" and "CVR Trade
  Breakdown" are gone from screens
- Cost-plan groups are called elements everywhere (column headers, Settings,
  Checks, Dashboard, Cashflow). "Trade" now means only the global Trades /
  Disciplines list. Import files still accept a Trade column
- Sidebar groups: Reporting (Dashboard, CVR Table, EFC Breakdown, Cashflow,
  Period History), Commercial (Budget, Value / Claims, Variations), Cost
  ledger (Cost to Date, Committed, Forecast, Prelims, Subcontractors, Cost
  Codes) and Project (Settings, Checks, Audit Log). Governance is now Project
- Periods are locked from Period History only. The Settings button skipped
  the pre-lock checks, so it is removed; the month-end steps in Settings and
  the dashboard hint now point to Period History
- One Export button opens Excel workbook, PDF report and Backup file
  (backup hidden for viewers). Escape or a click outside closes it
- Import buttons all read "Import"; add buttons read "Add line", "Add item",
  "Add element", "Add subcontractor" and so on, with no "+" or emoji.
  "Load standard template" is now "Load template"
- Manage users moved from the project sidebar to the portfolio bar, owners
  only, since users span every project
- README updated for Period History locking and the CVR Table name

## Housekeeping
- CLAUDE.md records the word limits so new text stays short
- Version label to v53

## Verification
- Every user-visible string extracted with the TypeScript AST (851 found);
  after the rewrite none is over its limit and the only em dashes left are
  the "no value" markers in empty cells
- Rewrites applied by a script that rejects any that change a placeholder,
  unbalance HTML tags, break the string's quotes, span lines, use a banned
  word or exceed the limit; the four multi-part strings were edited by hand
- Smoke test, 182 checks: every page and API on a demo and an empty project
  returns, new wording shows and old wording is gone, the empty project's
  health checks use the new text, the demo has no health issues, every page
  title matches its sidebar label, a renamed term reaches the title, Settings
  has no lock button, Manage users shows for owners only
- Browser check of the Export menu as owner and viewer: items, Excel
  download, Escape to close, no page errors
- `npm run build` and `tsc --noEmit` clean
