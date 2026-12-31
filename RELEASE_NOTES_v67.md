# ExtraOver v67 - Claims Register

## A register for claims that are not variations
Loss and expense, delay, disruption and acceleration claims now have their own
sheet, Claims Register, under Commercial in the sidebar. Until now the only
place to carry one was the Variations register, mixed in with change to the
works. This was deferred from v62.

- Each claim has a ref (CL-001 onwards), description, type, status, the dates
  it was notified, submitted and agreed, days claimed and days awarded, and the
  same three values a variation has: Claimed, Agreed and Expected recovery
- Statuses are Notified, Submitted, Under Review, Agreed, Rejected, Withdrawn
- Blank Agreed on an Agreed claim means the whole claim. Once a claim is Agreed
  its expected recovery is the agreed value. Rejected or Withdrawn counts for
  nothing, whatever was typed
- Viewers can read the register. Editors and owners can change it. Every
  change to status, value, days or notice date is in the audit log
- The sheet can be renamed per project in Settings, Terminology

## How a claim counts
A claim counts exactly as a variation does, on its own line.

- Agreed claims are in the Adjusted Contract Sum. The dashboard shows an Agreed
  Claims row under Approved Variations once a project has a claim with value
- Expected recovery on claims is in the Projected Contract Sum, so it is in the
  forecast margin and in each element's Projected P/L
- Approved Variations still means variations only. Expected, Not Yet Approved
  now takes in claims, and its build-up lists them by ref
- Click any of these figures to see the claims behind it. Agreed Claims has its
  own build-up with a link to the register
- A project with no claims shows the same figures as before, to the cent.
  Checked on the same three test projects as v66: 566 pages, data feeds,
  workbook sheets and build-ups, no existing figure changed

## Cost against a claim
Cost is coded to a claim the same way it is coded to a variation: the VO column
on Cost to Date, Committed and Forecast now lists claims beside variations.
A coded line is ordinary cost on its cost code, so it is in EFC once and is not
added again for the claim. The register shows the coded cost, and clicking it
lists the lines.

- A claim with lines coded to it cannot be deleted. Move the lines first
- Deleting a claim never hands its ref to the next one

## Checks
- Warning: an open claim with no notice date. Most contracts bar a claim that
  was not notified in time
- Warning: expected recovery above the claim, or below what is already agreed
- Info: value expected on a claim with no cost coded to it. This is a prompt,
  not a warning, because the cost of a delay claim is usually in the prelims
  weeks, which cannot be coded to a claim
- None of these blocks a period lock

## Reports
- Excel workbook: a Claims sheet, and an Agreed Claims row on the dashboard
  sheet, both only when the project has claims
- PDF report: a Claims Register page, and Agreed claims in the contract
  position when there are any
- Backup and restore carry claims. A backup made before v67 restores with
  every row as a variation

## What it does not do
- Days awarded are a record only. They do not move the contract finish or the
  prelims programme. That stays the QS's own action on the prelims sheet
- There is no cost estimate or margin on a claim. A claim's cost is whatever
  is coded to it
- The demo project has no claim in it, so its figures are unchanged
- Budget, Settings and Cashflow still read the approved variations figure from
  Settings on register-less projects, as before

## Schema
- `variations.kind` (text, default 'variation'), `variations.date_notified`,
  `variations.days_claimed`, `variations.days_awarded`. A claim is a row of
  `variations` with kind 'claim', so the value rules, the coding to cost lines
  and the contract sum are the one copy for both registers
- Applied by runMigrations on cold start, no Turso reseed required. No
  existing row is rewritten

## Deferred
- Renaming an element on screen (from v66): period snapshots are still keyed
  by element name
- A claim in the demo project
- Linking days awarded to a flagged programme change on the prelims sheet
