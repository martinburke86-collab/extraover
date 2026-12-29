# ExtraOver v54 - Period lock enforced, messages shown

## Period lock is enforced on the server
The pre-lock checks ran only in the browser, so the server would lock a period
with errors outstanding.
- Errors now block the lock on the server unless "Lock anyway" is ticked
- If the checks fail to load, the lock stays off. Before, the page showed
  "All checks passed"
- Every lock is in the Audit Log with who locked it. "Lock anyway" also
  records which errors were outstanding
- The old lock route behind the removed Settings button is deleted
- The dashboard and the lock now read the same checks from one place

## Pop-up messages now appear
The messages were written but never connected to the screen, so none has ever
shown. Save failures, blocked sub certs, insurance warnings and "Line added"
now appear bottom right.

## Cost codes
- Adding or editing a code on the Cost Codes page failed on the server. An
  edit looked saved until the page was refreshed. Both now save
- A duplicate code is refused with a message
- A code in use on Cost to Date, Committed or Forecast cannot be deleted
- New health check: lines whose cost code no longer exists. It is an error, as
  their cost is in no total, so it blocks the lock

## Text missed in v53
v53 said every on-screen string was checked. It was not: the search looked only
in known places. This time every string in the code was listed and reviewed.
- Rewritten: the delete-project prompt, import window notes, Checks page
  advice, the insurance warning and the wizard upload error
- Excel export: the sheet "CVR Trade" is now "CVR Table", the Trade column is
  now Element, and headings match the sidebar. Workbooks that link to the old
  sheet name need updating
- PDF report heading "CVR Trade Summary" is now "CVR Table"
- Import files still accept a Trade column

## Schema
No schema changes.

## Verification
- 26 server checks: lock blocked, overridden, audited, snapshot matches the
  dashboard EFC to the euro, cost code add, edit, duplicate and delete
- Browser check of the lock form, messages and Cost Codes page
- 182-check smoke test of every page and API: 181 pass. The other expects a
  template button that is hidden by design, as new projects have prelim items
- `npm run build` and `tsc --noEmit` clean

## Deferred
- Cost code category: Checks warns when it is missing, but only the prelims
  template sets it, and a cost code import blanks it. Add an input or drop it
- Moving existing lines from a deleted code to a valid one
- The Forecast page element filter is a fixed list, not the project's elements
- The portfolio runs fewer health checks than the dashboard
- Next.js 15 upgrade, with the smoke tests added to the repo first
