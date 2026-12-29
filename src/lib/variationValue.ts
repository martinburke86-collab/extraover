// The three values a variation carries, the one copy. No database access, so
// the register screen and the engine work them out the same way.
//   Claimed            income_value, what was submitted to the client
//   Approved           approved_value when entered. Blank on an Approved
//                      variation means the whole claim was approved
//   Expected recovery  what the QS expects to be paid in the end. Blank means
//                      nothing beyond what is approved. Once the status is
//                      Approved it is the approved value, Rejected is nil
// Projected contract sum = contract sum + expected recovery (v62).

export interface VariationValues {
  status?: string | null
  income_value?: number | null
  approved_value?: number | null
  expected_recovery?: number | null
}

const has = (v: unknown) => v !== null && v !== undefined && v !== ''

export function claimedValue(v: VariationValues): number {
  return Number(v.income_value) || 0
}

export function approvedValue(v: VariationValues): number {
  if (v.status === 'Rejected') return 0
  if (has(v.approved_value)) return Number(v.approved_value) || 0
  return v.status === 'Approved' ? claimedValue(v) : 0
}

/** True when the expected recovery cell is typed, not derived from the status. */
export function expectedIsOpen(v: VariationValues): boolean {
  return v.status !== 'Approved' && v.status !== 'Rejected'
}

export function expectedRecovery(v: VariationValues): number {
  if (!expectedIsOpen(v)) return approvedValue(v)
  return has(v.expected_recovery) ? Number(v.expected_recovery) || 0 : approvedValue(v)
}

/** Blank or a number, as stored. */
export function nullableMoney(v: unknown): number | null {
  if (!has(v)) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/** Value a variation's margin is measured on: expected recovery once it is
 *  set or the status settles it, the claim until then. */
export function marginValue(v: VariationValues): number {
  return !expectedIsOpen(v) || has(v.expected_recovery) ? expectedRecovery(v) : claimedValue(v)
}
