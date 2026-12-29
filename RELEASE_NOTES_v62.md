# ExtraOver v62 - Expected recovery on variations

## Three values on every variation
The register held one value per variation, and it only counted once the
status was Approved. A claim under review counted for nothing, however
confident the QS was of recovering most of it.
- Claimed: what was submitted. This is the old Income value column, renamed.
- Approved: what the client has agreed so far. It can be typed at any status,
  so a part approval can be recorded while the rest is still under review.
- Expected recovery: what you expect to be paid in the end.
- Example: 20,000 claimed, 0 approved, 17,000 expected. The Adjusted Contract
  Sum does not move. The Projected Contract Sum, Forecast Margin and Proj P/L
  all rise by 17,000.

## What a blank means
- Approved left blank: nothing is approved, unless the status is Approved, in
  which case the whole claim is approved. This is how every existing
  variation reads, so approved figures do not change on upgrade.
- Expected recovery left blank: nothing is expected beyond what is approved.
  No project's margin moves until someone types an expected value.
- Status Approved: expected recovery is the approved value and the cell locks.
- Status Rejected: approved and expected are both nil.
- The greyed figure in a blank cell is the value the app is using.

## Projected Contract Sum
- New figure: contract sum plus expected recovery on every variation. It is
  the Adjusted Contract Sum plus expected recovery not yet approved.
- Forecast Margin, margin %, the margin status and Proj Value and Proj P/L on
  the CVR Table are now measured on it. The CVR Table total still equals the
  dashboard margin to the cent.
- The Adjusted Contract Sum (approved only) is still shown as its own figure
  on the dashboard, the Excel export and the PDF report.
- Dashboard: the first card shows the Projected Contract Sum, with the
  approved figure beneath it, once the two differ. Click it for the build-up,
  which lists each variation with its claimed, approved and expected values.

## Cost of an unapproved variation
Expected recovery is income only. The cost of the work reaches EFC the usual
way, through cost, committed and forecast lines coded to the variation. The
cost estimate on the register is a note and is not added to EFC.
- New check: expected recovery counted with no cost coded to the variation,
  so the margin may be overstated.
- New check: expected recovery above the claim, or below what is approved.
- The register Margin column is expected recovery less cost once an expected
  value is set, and claimed less cost until then.

## Also changed
- Register summary strip shows Claimed, Approved, Expected recovery and
  Expected, not yet approved.
- Excel Variations sheet and the PDF register carry the three values.
- Changes to approved value and expected recovery are written to the audit log.
- Schema: `variations.approved_value` and `variations.expected_recovery`,
  both blank by default, applied by runMigrations on cold start, no Turso
  reseed required.

## Deferred
- Claims that are not variations (loss and expense, delay) have no register of
  their own yet. Enter them as a variation for now.
- The demo project carries no expected recovery, so its figures are unchanged.
- Value, Budget and Settings pages still show the adjusted sum from the
  Settings field, not the register. Deferred to a later release.

## Login page version
The login page still read v28. It now shows the same label as the sidebar,
from one place, so it cannot fall behind again.
