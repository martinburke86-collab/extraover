// The three values a variation or a claim carries, the one copy. No database
// access, so the register screens and the engine work them out the same way.
//   Claimed            income_value, what was submitted to the client
//   Approved           approved_value when entered. Blank on an Approved
//                      variation (an Agreed claim) means the whole claim
//   Expected recovery  what the QS expects to be paid in the end. Blank means
//                      nothing beyond what is approved. Once the status is
//                      Approved or Agreed it is the approved value, Rejected
//                      or Withdrawn is nil
// Projected contract sum = contract sum + expected recovery (v62).
//
// A claim (v67) is a row of the same table with kind 'claim': loss and
// expense, delay and the like, money sought that is not a change to the
// works. It carries the same three values and counts the same way.

export interface VariationValues {
  status?: string | null
  income_value?: number | null
  approved_value?: number | null
  expected_recovery?: number | null
}

export const CLAIM = 'claim'
export const VARIATION = 'variation'
export const isClaim = (v: { kind?: unknown }) => v.kind === CLAIM

export const CLAIM_STATUSES = ['Notified', 'Submitted', 'Under Review', 'Agreed', 'Rejected', 'Withdrawn'] as const
export const CLAIM_TYPES = ['Loss and expense', 'Delay', 'Disruption', 'Acceleration', 'Other'] as const

// A status that settles the value: at what is approved, or at nothing
const SETTLED = new Set(['Approved', 'Agreed'])
const NIL     = new Set(['Rejected', 'Withdrawn'])
export const isSettled = (status?: string | null) => SETTLED.has(String(status))
export const isNil     = (status?: string | null) => NIL.has(String(status))

const has = (v: unknown) => v !== null && v !== undefined && v !== ''

export function claimedValue(v: VariationValues): number {
  return Number(v.income_value) || 0
}

export function approvedValue(v: VariationValues): number {
  if (isNil(v.status)) return 0
  if (has(v.approved_value)) return Number(v.approved_value) || 0
  return isSettled(v.status) ? claimedValue(v) : 0
}

/** True when the expected recovery cell is typed, not derived from the status. */
export function expectedIsOpen(v: VariationValues): boolean {
  return !isSettled(v.status) && !isNil(v.status)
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
