# ExtraOver v66 - Cost codes tied to their element by id

## What changed
Every cost code belongs to an element, and every total is the sum of the
lines on an element's codes. Until now the code was tied to its element by
the element's name, matched letter for letter. A code typed as "roof" on a job
whose element is "Roof" sat on no element, and its cost dropped out of every
total. The code now holds the element's own id, and every sum follows that.
- Cost to Date, Committed, the forecast sheet, EFC, the CVR Table, EFC
  Breakdown, the build-up panes, the Checks page and the exports all find an
  element's codes by the link.
- The element name shown beside a code is read from the element, so a sheet
  and a total can no longer disagree about where a code sits.
- A code is linked when it is added, edited or imported. The import still
  finds the project's own spelling, and still refuses an element the project
  does not have.

## Nothing moves on upgrade
- The link is filled from the names already stored, by the same exact match
  the totals used before. A code that was on an element stays on it. A code
  that was on no element stays on none, and the "cost on no element" check
  still lists it. Put it right on Cost Codes, under the No element filter.
- Checked on a database made by v64, holding the demo job and two test jobs
  with renamed elements and mistyped codes: 566 pages, data feeds, workbook
  sheets and build-ups, identical before and after.
- If this release is rolled back, the older version carries on as before: the
  name is still kept on each code. Anything it writes is picked up when the
  newer version next starts.

## Renaming an element
There is still no rename on screen. Where a rename is made (the API accepts
one), it is now a single step:
- The element's codes follow by their link, so no cost can be left behind.
- Its cash flow dates and monthly figures follow the new name. Before, they
  stayed under the old name and were lost to the element.
- A name another element already has is refused, and nothing changes.

## Backups
- A backup now carries the link, and a restore points each code at the new
  project's own elements.
- A backup made by an earlier version restores as before: the link is filled
  from the element names in the file.

## Removing an element
Unchanged for the QS: still refused while any of its codes carries cost. The
codes a prelims sheet item points at are kept, as before. They now come off
the element cleanly and rejoin it if an element of that name is added again.

## Tests
- `tests/elementLink.test.mjs` loads a real v64 database
  (`tests/fixtures/v64.sql`) and checks the figures against the ones v64
  showed, then renames, moves, imports, removes, restores and restarts.

## Schema
- `cost_codes.trade_id` (text, blank until linked), applied by runMigrations
  on cold start, no Turso reseed required.
- The same start fills the link from the stored names. It sets the link only:
  no name, code or amount is changed, and it finds nothing to do once filled.

## Deferred
- A rename cell on the Budget page. Period snapshots hold each element's
  earlier figures by name, so that comes first.
- Cash flow dates and monthly figures are still held by element name.
- A code that misses its element by case or a stray space is not matched for
  the QS. The check lists it and the fix is one pick on Cost Codes.
