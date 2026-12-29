// Which orders count as Committed. A cancelled order stays on the Committed
// sheet for the record but counts for nothing: not in Committed, not in EFC,
// not in a variation's coded cost, not in a fallback order value (v63).
// Every sum of committed_lines.total must use one of these two, never its
// own status test. No database access, so the client sheet can use it too.

export const CANCELLED = 'Cancelled'

export function isCancelled(status: unknown): boolean {
  return String(status ?? '').trim().toLowerCase() === 'cancelled'
}

// SQL condition for orders that count. Pass the table alias, if any.
export function liveOrders(alias = ''): string {
  const col = alias ? `${alias}.status` : 'status'
  return `LOWER(TRIM(COALESCE(${col},''))) <> 'cancelled'`
}
