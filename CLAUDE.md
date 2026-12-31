# ExtraOver - CLAUDE.md

Live CVR (cost value reconciliation) web tool for Irish building contractors,
deployed at extraover.vercel.app. Real QS teams use it to report monthly cost
and value, so treat every change as a production change.

## Stack and deployment
- Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind, raw
  `@libsql/client` SQL. Prisma is installed but bypassed, do not introduce it.
- `xlsx` is SheetJS 0.20.3 from the npm repackage `@e965/xlsx`. `npm audit`
  does not match `xlsx` advisories to it, so check SheetJS releases by hand.
- Local dev is `npm run dev` on `cvr.db` (SQLite file). Production uses Turso
  when `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` are set (see `src/lib/db.ts`).
- Vercel deploys automatically on every push to `main`. A push to main is a
  release, so it must build cleanly.
- Before every push run `npm run build`, `npx tsc --noEmit`, `npm test`, in
  that order: the tests run the built app and the build writes route types.
  GitHub runs the same three on every pull request and on main
  (`.github/workflows/test.yml`).
- `npm test` smoke tests every page and API route on a throwaway database
  (`tests/`). New pages and routes are picked up on their own. Vercel previews
  use the live database, so test locally, never on a preview.

## Layout
- `src/app/[id]/<page>/page.tsx` server page + `<Page>Client.tsx` client grid
- `src/app/api/projects/[id]/<resource>/route.ts` REST routes, each calls `initDB()`
- `src/lib/db.ts` schema (`initDB`, `initPrelimsTable`) and `runMigrations()`
- `src/lib/calculations.ts` trade summaries and dashboard KPI engine
- `src/lib/committed.ts` which orders count as Committed (cancelled do not), no database access
- `src/lib/prelimCalc.ts` prelims Uncommitted formulas and programme weeks, no database access
- `src/lib/healthCheck.ts` reconciliation checks; `projectHealth.ts`
  `getProjectHealth()` gathers the facts and runs them. The dashboard,
  portfolio, Checks page and lock route all use it, never assemble them again
- `src/lib/elements.ts` `removeElement()` is the only way to delete an element
  (refused while its codes carry cost) and `renameElement()` the only way to
  rename one; `codesOffElement()` feeds the check.
  A cost code may only sit on one of the project's elements
- `src/lib/elementLink.ts` how a code is tied to its element, no database
  access. The link is `cost_codes.trade_id` (v66). Sum and join on it, never on
  the name: use `ON_AN_ELEMENT`, and read a code's element name with
  `ELEMENT_NAME` or `CODE_COLUMNS`. `cost_codes.trade` is a copy of the name,
  written with the link on every INSERT and never summed on. After adding or
  renaming elements call `relinkCodes()`
- `src/lib/orphanLines.ts` lines whose cost code was deleted. Checks lists them
  and `api/.../orphan-lines` moves them to a valid code
- `CATEGORIES` / `matchCategory` in `src/lib/utils.ts` are the only category list
- `src/lib/audit.ts` `writeAudit` / `auditChanges` / `auditMoney`
- `src/lib/projects.ts` `createProject()` used by the wizard and the demo;
  `demoProject.ts` builds the worked demo (button and `npx tsx src/lib/seed.ts`).
  Seeds and demos add data only, never delete
- `src/lib/backup.ts` project backup (every row as JSON) and restore as a NEW
  project. Add any new project table to its `TABLES` list, in FK order
- `src/lib/pageAuth.ts` (pages) and `apiAuth.ts` (API routes) enforce owner /
  editor / viewer roles via `roles.ts`.
- `src/components/ui.tsx` shared primitives (PageHeader, Panel, KpiCard, Btn...)
- `src/lib/buildup.ts` `getBuildup()` is the build-up of a figure: its sum and
  its lines. `<Figure figure=... element=...>` from `src/components/Figure.tsx`
  makes a number open that pane. Wrap every new derived figure in it, and add
  new figures to `getBuildup`, never work a sum out in the pane. A figure the
  page itself derives from what is on screen (a row total, a month, a typed
  sheet not yet saved) passes `<Figure local={() => sumOf(...)}>` built from
  the same variables the cell shows (v64). A locked period figure is a
  snapshot and says so
- Element budgets are written by the `elements` route (Budget page) only. The
  `trades` route ignores a budget and changes only the fields it is sent
- `src/app/[id]/LayoutClient.tsx` sidebar. The version label is `src/lib/version.ts`

## Non-negotiable rules
### 1. Committed means REMAINING commitment
Committed is the value of orders still to be invoiced, reduced by the QS as
costs land on Cost to Date. The formula is fixed:

    EFC = Cost to Date + Committed (remaining) + Uncommitted

Never change this formula and never reintroduce full-order-value logic that
double counts invoiced cost. Anything needing a full order value (sub
register, over-certification check) uses the standing `order_value` on the
subcontractor account, falling back to the committed sum only when unset.
An order on status Cancelled stays on the Committed sheet but counts for
nothing (v63). Every sum of `committed_lines.total` uses `liveOrders()` or
`isCancelled()` from `src/lib/committed.ts`, never its own status test.
There is no EFC override. The Preliminaries trade on the `prelims` method
takes only its Uncommitted from the prelims sheet; its Cost to Date and
Committed are the lines on its codes like any other trade. The sheet's CTD
and Committed columns are read-only, derived from the lines on each item's
cost code (v51). Never write `prelim_items.ctd` / `committed` from input.
Prelims Uncommitted is worked out per item in `src/lib/prelimCalc.ts`, the one
copy used by the engine and the sheet (v59): weekly = rate x weeks left, less
Committed; lump on basis `total` = Qty x Rate less Cost to Date and Committed;
lump on basis `remaining` = Qty x Rate as typed (every pre-v59 row). Weeks are
counted to today, or held at the current period end once it has passed and a
period has been locked (`getPrelimsProgramme`). Never move a finish week
except by the QS's own action: programme changes are flagged, not applied.
Write `lump_basis` on every `prelim_items` INSERT.

### 2. Named-column INSERTs and ALTER-only migrations
- Never write positional `INSERT INTO table VALUES (...)` on `cost_lines`,
  `committed_lines`, `forecast_lines` or any table that has ever been
  migrated. Always list the columns. Positional inserts broke when
  `variation_id` was added. Applies to routes, importer and seeds alike.
- Schema changes go in `runMigrations()` in `src/lib/db.ts` as
  `ALTER TABLE ... ADD COLUMN` (or `CREATE TABLE IF NOT EXISTS`) appended to
  the list. They run once per cold start (`initDB` is memoised) and must be idempotent. New columns
  must be nullable or have a DEFAULT.
- Never require a Turso reseed, drop tables, or rewrite existing rows to
  ship a release. Production data must survive every deploy.
- Also add new columns to the `CREATE TABLE` in `initDB` only if fresh
  databases need them before migrations run; the ALTER is still required.

### 3. Variations are a coding dimension
- `variation_id` on cost, committed and forecast lines (and sub certs) tags
  cost to a VO. The register's Coded cost is derived from those tagged lines;
  it is read-only and falls back to the manual estimate when nothing is coded.
- Tagged lines are ordinary cost-code lines, so VO cost flows into trade EFCs
  through normal aggregation. Never add VO cost on top separately.
- Adjusted contract sum = contract sum + approved variations from the
  register. Once a project has any variations, the register is the single
  source of truth; `projects.approved_vars` only applies to register-less
  projects. Every screen showing approved variations must read the same value.

- Each variation holds three values (v62), worked out only in
  `src/lib/variationValue.ts`: Claimed (`income_value`), Approved
  (`approved_value`, blank on an Approved variation means the whole claim) and
  Expected recovery (`expected_recovery`, blank means nothing beyond what is
  approved). Approved status makes expected recovery the approved value,
  Rejected makes both nil. Never read these columns raw.
- Projected contract sum = contract sum + expected recovery on every
  variation. It equals the adjusted sum until someone enters an expected value.
- Unapproved value is counted only as income. Its cost reaches EFC through
  lines coded to the VO, and a check warns when value is counted with no cost.
- A claim that is not a variation (loss and expense, delay) is a row of the
  `variations` table with `kind='claim'` (v67), on its own Claims Register
  page and `claims` route. It carries the same three values, takes cost through
  the same `variation_id` tag and reaches the contract sums only through
  `getAdjustedSum()`: agreed claims in the adjusted sum, expected recovery in
  the projected sum, reported beside the variation figures, never inside them.
  Every read of `variations` either filters on `kind` or means both registers
  (the coding lists on the ledgers, `getAdjustedSum`, the coded cost summary).
  Use `isClaim()` and the status rules in `variationValue.ts`, no status test
  of your own. Days claimed and awarded are a record only, they move no date.

Projected P/L = projected final value less EFC (v61). Projected final value is
the projected contract sum (v62), shared to elements by budget (by EFC when no
budgets are set) in `getTradeSummaries`, so the elements add up to the
dashboard's forecast margin. Value certified to date never feeds a projected
figure. `getAdjustedSum()` is the only place the adjusted and projected
contract sums are worked out. Margin and margin % are on the projected sum.

### 4. Enter once, at the lowest level
Every figure is entered once, at the lowest level it exists (cost code line,
prelim item, sub cert, VO). Everywhere else it is read-only and derived.
Dashboards, trade summaries and portfolio views aggregate, never accept
input. If a number could be typed in two places, one of them is a bug.
Prefer deriving values (e.g. suggested accruals from sub certs) over asking
for them, and add a health check when two sources can drift.

### 5. Release discipline
Every release that goes to main:
- Bumps `VERSION` in `src/lib/version.ts` (currently `v67`) to the next
  number. The sidebar and the login page both read it.
- Adds `RELEASE_NOTES_vXX.md` at the repo root (format below).
- Uses a commit subject of the form `vXX: short summary, comma separated`.

### 6. Costline design system
- Type: IBM Plex Sans for UI, IBM Plex Mono for codes, refs, timestamps and
  section labels. Tabular figures so money aligns.
- Use the tokens in `tailwind.config.js` and `globals.css`, not raw hex.
  Ground `#f6f7f9`, white surfaces, `#e7e9ee` borders, 12px card radius,
  dark `#1a1d23` ledger strips for summaries.
- Blue `#1c4ed8` (`primary`) is for action, selection, focus and editable
  cells (`cvr-input` `#eef2ff`) only. Never decorative.
- Green `#0a8a54` = money-positive, red `#c8412a` = money-negative, amber
  `#b6740a` = caution. Nothing else may use these colours.
- Tables: mono uppercase headers on `#fbfbfc`, hairline dividers, heavy
  bordered bold total rows. Primary button solid blue, secondary white.
- No em dashes anywhere: UI copy, code comments, release notes, commits,
  PDFs. Use commas or a plain hyphen.
- UI text is shown, not explained. Word limits: toast 12, confirm 16 (the
  consequence only), tooltip 8, hint or empty state 20, error 12,
  placeholder 6. No "please", "simply" or exclamation marks.

## Other conventions
- Audit every money or settings change with `writeAudit` / `auditChanges`.
- `params` is a Promise: open every page and route handler with
  `const params = await props.params`.
- The session cookie holds only the user id. `getSession()` reads name and role
  from the users table on every request. Never trust a role from the cookie.
- Before it reads data, every `[id]` page must call
  `await requireProjectRole(params.id, role)` and every `/admin` page
  `await requireGlobalOwner()`. The layout check does not stop the page itself
  rendering. `/admin/setup` is the exception, it only runs with no users.
- `src/proxy.ts` skips `/api/*`, so every API handler must open with a guard:
  `const guard = await requireProjectApi(params.id, 'viewer' | 'editor' |
  'owner'); if (!guard.ok) return guard.res`. GET is viewer, writes are
  editor, settings and project delete are owner. Scope every row lookup by
  `project_id` so a member of one project cannot touch another's rows.
- Compliance and integrity gates live on the server (e.g. expired tax
  clearance blocks certifying or paying a sub), not just in the UI.
- When a calculation or join changes, reconcile the dashboard against a
  known test pack (e.g. Riverbank) to the euro before releasing.
- New integrity rules belong in `runHealthChecks`, with severity, a plain
  English detail and an `href` to the sheet that fixes it. Errors block
  period lock unless explicitly overridden.
- Irish context: euro, RCT rates 0/20/35, retention with 50/50 moiety
  release, tax clearance and insurance expiry on subs.
- User-facing labels for core sheets can be renamed per project via
  `src/lib/terminology.ts`; use the terms object, not hardcoded strings.
- Known debt is tracked in `TECHNICAL_DEBT.md`; do not start the ORM refactor
  unprompted.

## Release notes format
    # ExtraOver vXX - Short theme

    ## Section per feature or fix
    What changed and why, in plain QS language.
    - Bullets for detail
    - Schema: new columns/tables, "applied by runMigrations on cold start,
      no Turso reseed required"

Note deferred work explicitly (e.g. "Deferred to vXX") so the roadmap carries.
