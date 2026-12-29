# ExtraOver v57 - Failed database updates are seen

## A failed database update shows on screen
Each release can add columns or tables to the database when the app starts. If
one of those updates failed, the only record was a line in the server log, and
the app carried on with a database that did not match the code.
- A failed update is now an error on the dashboard, on Checks and on the
  portfolio count, naming the update and the reason the database gave
- Like other errors it blocks the period lock unless Lock anyway is ticked
- Updates that have already been applied are still passed over quietly, so a
  normal start shows nothing new
- The server log line now carries the statement and the reason on one line
- The updates after a failed one still run, and the app stays up
- Nothing is dropped or rewritten. The updates still only add columns and tables

## Database setup runs once per server
v56 moved setup from every request to once per start. Pages and API routes
are bundled apart, so it could still run twice. It now runs once, and both
share the same list of failed updates.

## Tests
- New test file `tests/migrations.test.mjs`: forces a failed update on a
  throwaway local database and checks the log, the dashboard, Checks and the
  lock. `npm test` runs it with the smoke tests
- Schema: none

## Deferred
- A `schema_migrations` table that records which updates have run (see
  TECHNICAL_DEBT.md item 1)
- Clickable dashboard KPIs and "where does this figure come from" popovers
  (carried from v39)
