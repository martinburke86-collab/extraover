import type { DashboardKPIs, TradeSummary, VariationCodedSummary, PrelimsReconciliation } from './calculations'

export type Severity = 'error' | 'warning' | 'info'

export interface HealthIssue {
  id:       string
  severity: Severity
  title:    string
  detail:   string
  href?:    string   // relative path within project, e.g. 'settings'
}

export function runHealthChecks(
  kpis: DashboardKPIs,
  trades: TradeSummary[],
  projectId: string,
  extras?: {
    gifa?: number; lockedPeriods?: number; variationCount?: number
    variationsCoded?: VariationCodedSummary[]
    prelims?: PrelimsReconciliation
    orphanLines?: { ctd: number; committed: number; forecast: number }
    codesOffElement?: { code: string; trade: string }[]
    claimsNoNotice?: string[]
    subs?: { name: string; overCertified: boolean; taxExpired: boolean; certified: number; orderValue: number }[]
    migrationFailures?: { statement: string; error: string }[]
  }
): HealthIssue[] {
  const issues: HealthIssue[] = []
  // Margin checks measure against the projected contract sum (v62)
  const adj = kpis.projectedSum

  // ── ERRORS ────────────────────────────────────────────────────────────────

  if (!kpis.contractSum || kpis.contractSum === 0) {
    issues.push({
      id: 'no-contract-sum', severity: 'error',
      title: 'Contract sum not set',
      detail: 'Without a contract sum the dashboard KPIs cannot calculate correctly.',
      href: 'settings',
    })
  }

  // A schema update that did not apply. No sheet fixes it, so there is no link
  const failed = extras?.migrationFailures ?? []
  if (failed.length > 0) {
    const first = `${failed[0].statement}: ${failed[0].error}`.slice(0, 160)
    issues.push({
      id: 'database-update-failed', severity: 'error',
      title: `${failed.length} database update${failed.length > 1 ? 's' : ''} failed`,
      detail: `${first}${failed.length > 1 ? `, and ${failed.length - 1} more` : ''}. Figures that rely on it may not save. Tell your administrator.`,
    })
  }

  const orphans = extras?.orphanLines
  if (orphans && orphans.ctd + orphans.committed + orphans.forecast > 0) {
    const sheets = [
      { n: orphans.ctd,       name: 'Cost to Date' },
      { n: orphans.committed, name: 'Committed' },
      { n: orphans.forecast,  name: 'Forecast' },
    ].filter(x => x.n > 0)
    issues.push({
      id: 'lines-without-code', severity: 'error',
      title: 'Lines with no valid cost code',
      detail: `${sheets.map(x => `${x.name}: ${x.n}`).join(', ')}. The cost code was deleted, so their cost is in no total.`,
      href: 'checks',
    })
  }

  const adrift = extras?.codesOffElement ?? []
  if (adrift.length > 0) {
    const shown = adrift.slice(0, 5).map(c => c.code).join(', ')
    issues.push({
      id: 'codes-without-element', severity: 'error',
      title: `${adrift.length} cost code${adrift.length > 1 ? 's' : ''} with cost on no element`,
      detail: `${shown}${adrift.length > 5 ? ' and more' : ''}. The element was removed or never set, so their cost is in no total.`,
      href: 'cost-codes',
    })
  }

  if (adj > 0 && kpis.efc > 0 && kpis.forecastMarginPct < -0.10) {
    const lossAmt = Math.abs(kpis.forecastMargin)
    const lossPct = Math.abs(kpis.forecastMarginPct * 100).toFixed(1)
    issues.push({
      id: 'significant-loss', severity: 'error',
      title: `Forecast loss of €${Math.round(lossAmt).toLocaleString('en-IE')} (${lossPct}%)`,
      detail: 'EFC significantly exceeds projected contract sum. Review element forecasts and variations.',
      href: 'trade',
    })
  }

  // ── WARNINGS ──────────────────────────────────────────────────────────────

  if (adj > 0 && kpis.efc > adj) {
    const over = kpis.efc - adj
    issues.push({
      id: 'efc-over-contract', severity: 'warning',
      title: `EFC exceeds projected contract sum by €${Math.round(over).toLocaleString('en-IE')}`,
      detail: 'Estimate Final Cost is greater than Contract Sum plus expected recovery on variations.',
      href: 'trade',
    })
  }

  const noBudgetTrades = trades.filter(t => t.budget === 0)
  if (noBudgetTrades.length > 0 && noBudgetTrades.length < trades.length) {
    issues.push({
      id: 'missing-budgets', severity: 'warning',
      title: `${noBudgetTrades.length} element${noBudgetTrades.length > 1 ? 's' : ''} have no budget set`,
      detail: noBudgetTrades.slice(0, 4).map(t => t.trade).join(', ') + (noBudgetTrades.length > 4 ? ` +${noBudgetTrades.length - 4} more` : ''),
      href: 'settings',
    })
  }

  if (trades.length > 0 && trades.every(t => t.budget === 0)) {
    issues.push({
      id: 'no-budgets-at-all', severity: 'warning',
      title: 'No element budgets set',
      detail: 'Add element budgets in Settings to compare budget against EFC.',
      href: 'settings',
    })
  }

  const overrunTrades = trades.filter(t =>
    t.budget > 0 && t.totalCTD > t.budget && ((t.totalCTD - t.budget) / t.budget) > 0.02
  )
  if (overrunTrades.length > 0) {
    issues.push({
      id: 'ctd-over-budget', severity: 'warning',
      title: `CTD exceeds budget on ${overrunTrades.length} element${overrunTrades.length > 1 ? 's' : ''}`,
      detail: overrunTrades.slice(0, 3).map(t => `${t.trade} (+€${Math.round(t.totalCTD - t.budget).toLocaleString('en-IE')})`).join(', ') + (overrunTrades.length > 3 ? ` +${overrunTrades.length - 3} more` : ''),
      href: 'cost-to-date',
    })
  }

  if (kpis.contractSum > 0 && kpis.totalClaimed === 0) {
    issues.push({
      id: 'no-claims', severity: 'warning',
      title: 'No cumulative claim entered',
      detail: 'Enter the claim on Value / Claims to calculate cash and over/under claim.',
      href: 'value',
    })
  }

  if (kpis.originalBudget === 0 && kpis.contractSum > 0) {
    issues.push({
      id: 'no-original-budget', severity: 'warning',
      title: 'Original budget not set',
      detail: 'Savings / overrun vs target cannot be tracked without an original budget.',
      href: 'settings',
    })
  }

  if (adj > 0 && kpis.forecastMarginPct > 0.40) {
    issues.push({
      id: 'unrealistic-margin', severity: 'warning',
      title: `Forecast margin of ${(kpis.forecastMarginPct * 100).toFixed(1)}% seems high`,
      detail: 'Check that all costs have been entered and forecasts are realistic.',
      href: 'trade',
    })
  }

  // ── RECONCILIATION ────────────────────────────────────────────────────────
  // These checks tie the sheets together so every headline figure is auditable.

  // Element budgets vs original budget
  const elementBudgetTotal = trades.reduce((s, t) => s + t.budget, 0)
  if (kpis.originalBudget > 0 && elementBudgetTotal > 0) {
    const gap = elementBudgetTotal - kpis.originalBudget
    if (Math.abs(gap) > Math.max(1000, kpis.originalBudget * 0.005)) {
      issues.push({
        id: 'element-budget-mismatch', severity: 'warning',
        title: `Element budgets ${gap > 0 ? 'exceed' : 'fall short of'} original budget by €${Math.round(Math.abs(gap)).toLocaleString('en-IE')}`,
        detail: `Element budgets total €${Math.round(elementBudgetTotal).toLocaleString('en-IE')} vs original budget €${Math.round(kpis.originalBudget).toLocaleString('en-IE')}. Reconcile on the Budget page or update Settings.`,
        href: 'budget',
      })
    }
  }

  // Impossible forecasts: EFC below cost already incurred
  const impossibleTrades = trades.filter(t => t.efc > 0 && t.totalCTD > t.efc + 1)
  if (impossibleTrades.length > 0) {
    issues.push({
      id: 'efc-below-ctd', severity: 'error',
      title: `EFC is below cost to date on ${impossibleTrades.length} element${impossibleTrades.length > 1 ? 's' : ''}`,
      detail: impossibleTrades.slice(0, 3).map(t => t.trade).join(', ') + (impossibleTrades.length > 3 ? ` +${impossibleTrades.length - 3} more` : '') + '. Check the forecast method or hard key.',
      href: 'forecast',
    })
  }

  // Approved variations with an estimate but no coded cost lines
  const everyCoded = extras?.variationsCoded ?? []
  const coded  = everyCoded.filter(v => v.kind !== 'claim')
  const claims = everyCoded.filter(v => v.kind === 'claim')
  const uncodedApproved = coded.filter(v => v.status === 'Approved' && v.cost_estimate > 0 && v.coded_cost === 0)
  if (uncodedApproved.length > 0) {
    const est = uncodedApproved.reduce((s, v) => s + v.cost_estimate, 0)
    issues.push({
      id: 'vars-uncoded-cost', severity: 'warning',
      title: `${uncodedApproved.length} approved variation${uncodedApproved.length > 1 ? 's have' : ' has'} no coded cost`,
      detail: uncodedApproved.slice(0, 4).map(v => v.ref).join(', ') + ` carry €${Math.round(est).toLocaleString('en-IE')} estimated cost with no coded lines, so EFC may be understated. Code lines to the VO.`,
      href: 'variations',
    })
  }

  // Value counted ahead of approval with no cost against it flatters the margin
  const euro = (n: number) => `€${Math.round(n).toLocaleString('en-IE')}`
  const aheadNoCost = coded.filter(v => v.expected - v.approved > 0 && v.coded_cost === 0)
  if (aheadNoCost.length > 0) {
    const val = aheadNoCost.reduce((s, v) => s + v.expected - v.approved, 0)
    issues.push({
      id: 'vars-expected-no-cost', severity: 'warning',
      title: `${euro(val)} expected recovery has no coded cost`,
      detail: aheadNoCost.slice(0, 4).map(v => v.ref).join(', ') + ` ${aheadNoCost.length === 1 ? 'counts' : 'count'} unapproved value in the projected contract sum with no cost lines coded, so margin may be overstated. Code the cost to the VO.`,
      href: 'variations',
    })
  }

  // Expected recovery outside what was claimed or already approved
  const overClaim = coded.filter(v => v.expected > v.claimed + 0.5 && v.expected > v.approved + 0.5)
  const underAppr = coded.filter(v => v.expected < v.approved - 0.5)
  if (overClaim.length + underAppr.length > 0) {
    const say = [
      ...overClaim.map(v => `${v.ref} expects ${euro(v.expected)} on a claim of ${euro(v.claimed)}`),
      ...underAppr.map(v => `${v.ref} expects ${euro(v.expected)} with ${euro(v.approved)} approved`),
    ]
    issues.push({
      id: 'vars-expected-range', severity: 'warning',
      title: `Expected recovery out of range on ${say.length} variation${say.length > 1 ? 's' : ''}`,
      detail: say.slice(0, 3).join(', ') + '. Check the claimed, approved and expected values.',
      href: 'variations',
    })
  }

  // The same two tests on claims that are not variations. A delay claim's
  // cost is often in the prelims weeks, which cannot be coded to it, so value
  // with no coded cost is a prompt to look and not a warning
  const claimAhead = claims.filter(v => v.expected - v.approved > 0 && v.coded_cost === 0)
  if (claimAhead.length > 0) {
    const val = claimAhead.reduce((s, v) => s + v.expected - v.approved, 0)
    issues.push({
      id: 'claims-expected-no-cost', severity: 'info',
      title: `${euro(val)} expected on claims has no coded cost`,
      detail: claimAhead.slice(0, 4).map(v => v.ref).join(', ') + ` ${claimAhead.length === 1 ? 'counts' : 'count'} value not yet agreed in the projected contract sum with no cost lines coded. Check the cost behind it is in EFC, for example in the prelims weeks, or code lines to the claim.`,
      href: 'claims',
    })
  }
  const claimOver  = claims.filter(v => v.expected > v.claimed + 0.5 && v.expected > v.approved + 0.5)
  const claimUnder = claims.filter(v => v.expected < v.approved - 0.5)
  if (claimOver.length + claimUnder.length > 0) {
    const say = [
      ...claimOver.map(v => `${v.ref} expects ${euro(v.expected)} on a claim of ${euro(v.claimed)}`),
      ...claimUnder.map(v => `${v.ref} expects ${euro(v.expected)} with ${euro(v.approved)} agreed`),
    ]
    issues.push({
      id: 'claims-expected-range', severity: 'warning',
      title: `Expected recovery out of range on ${say.length} claim${say.length > 1 ? 's' : ''}`,
      detail: say.slice(0, 3).join(', ') + '. Check the claimed, agreed and expected values.',
      href: 'claims',
    })
  }
  // Most contracts bar a claim that was not notified in time
  const noNotice = extras?.claimsNoNotice ?? []
  if (noNotice.length > 0) {
    issues.push({
      id: 'claims-no-notice', severity: 'warning',
      title: `${noNotice.length} open claim${noNotice.length > 1 ? 's have' : ' has'} no notice date`,
      detail: noNotice.slice(0, 4).join(', ') + (noNotice.length > 4 ? ` +${noNotice.length - 4} more` : '') + '. A claim not notified in the time the contract allows can be lost. Enter the date notice was given.',
      href: 'claims',
    })
  }

  // Coded cost drifting well past the estimate
  const drifted = coded.filter(v => v.status !== 'Rejected' && v.cost_estimate > 0 && v.coded_cost > 0
    && (v.coded_cost - v.cost_estimate) > Math.max(5000, v.cost_estimate * 0.25))
  if (drifted.length > 0) {
    issues.push({
      id: 'vars-cost-drift', severity: 'info',
      title: `Coded cost exceeds estimate on ${drifted.length} variation${drifted.length > 1 ? 's' : ''}`,
      detail: drifted.slice(0, 4).map(v => `${v.ref} (est €${Math.round(v.cost_estimate).toLocaleString('en-IE')}, coded €${Math.round(v.coded_cost).toLocaleString('en-IE')})`).join(', ') + '. Update the estimate or review the coding.',
      href: 'variations',
    })
  }

  // Prelims detail exists but the Preliminaries element is not driven by it
  if (extras?.prelims && extras.prelims.detailPFC > 0
      && extras.prelims.tradeMethod !== null && extras.prelims.tradeMethod !== 'prelims') {
    issues.push({
      id: 'prelims-not-linked', severity: 'warning',
      title: 'Preliminaries element is not driven by the prelims sheet',
      detail: `The prelims sheet projects €${Math.round(extras.prelims.detailPFC).toLocaleString('en-IE')}, but Preliminaries uses the '${extras.prelims.tradeMethod}' method. Set its forecast method to 'prelims'.`,
      href: 'prelims',
    })
  }

  // Prelims sheet vs Cost to Date / Committed lines. Since v51 the lines are
  // the single source; these catch the ways the two can still disagree.
  const eur = (n: number) => `€${Math.round(n).toLocaleString('en-IE')}`
  const codeList = (xs: { code: string | null; description?: string }[]) =>
    xs.slice(0, 4).map(x => x.code ?? `'${x.description}' (no code)`).join(', ') + (xs.length > 4 ? ` +${xs.length - 4} more` : '')

  const sheetOnly = extras?.prelims?.sheetOnly ?? []
  if (sheetOnly.length > 0) {
    const ctd = sheetOnly.reduce((s, x) => s + x.ctd, 0)
    const committed = sheetOnly.reduce((s, x) => s + x.committed, 0)
    const uncoded = sheetOnly.filter(x => !x.postable).length
    issues.push({
      id: 'prelims-sheet-only-cost', severity: 'error',
      title: `${eur(ctd + committed)} of prelims cost is on the prelims sheet only`,
      detail: `${codeList(sheetOnly)} ${sheetOnly.length > 1 ? 'hold' : 'holds'} ${eur(ctd)} to date and ${eur(committed)} committed. Use 'Post to Cost to Date'.`
        + (uncoded > 0 ? ` Code ${uncoded} item${uncoded > 1 ? 's' : ''} first.` : ''),
      href: 'prelims',
    })
  }

  const usesSheet = extras?.prelims?.tradeMethod === 'prelims'
  const unlisted = extras?.prelims?.unlisted ?? []
  if (usesSheet && unlisted.length > 0) {
    const amt = unlisted.reduce((s, x) => s + x.ctd + x.committed, 0)
    issues.push({
      id: 'prelims-code-not-on-sheet', severity: 'warning',
      title: `${eur(amt)} of Preliminaries cost is on codes with no prelims sheet item`,
      detail: `${codeList(unlisted)} ${unlisted.length > 1 ? 'carry' : 'carries'} cost with no prelims sheet item, so nothing forecasts the rest. Add an item per code.`,
      href: 'prelims',
    })
  }

  // Weekly items out of step with the programme length. The QS owns each
  // finish week, so this reports the money and the sheet offers the move.
  const drift = extras?.prelims?.drift
  if (usesSheet && drift) {
    const n = drift.ids.length, items = `${n} weekly item${n > 1 ? 's' : ''}`
    const money = `${drift.effect >= 0 ? 'adds' : 'takes off'} ${eur(Math.abs(drift.effect))}`
    issues.push({
      id: 'prelims-programme-weeks', severity: 'warning',
      title: drift.kind === 'beyond'
        ? `Weekly prelims run past the programme end, week ${drift.to}`
        : `Weekly prelims stop at week ${drift.from}, the programme runs to week ${drift.to}`,
      detail: drift.kind === 'beyond'
        ? `${items} finish after week ${drift.to}. Moving them to week ${drift.to} ${money}. Review the finish weeks on the prelims sheet.`
        : `${items} finish at week ${drift.from}. Moving them to week ${drift.to} ${money}. Review the finish weeks on the prelims sheet.`,
      href: 'prelims',
    })
  }

  // Lump items still carrying their whole budget after cost has landed
  const lumpTwice = extras?.prelims?.lumpTwice ?? []
  if (usesSheet && lumpTwice.length > 0) {
    const amt = lumpTwice.reduce((s, x) => s + Math.min(x.landed, x.toGo), 0)
    issues.push({
      id: 'prelims-lump-twice', severity: 'warning',
      title: `${eur(amt)} of lump prelims cost may be counted twice`,
      detail: `${codeList(lumpTwice)} ${lumpTwice.length > 1 ? 'have' : 'has'} cost or orders and still ${lumpTwice.length > 1 ? 'carry their' : 'carries its'} whole budget to spend. Set the basis to Total, or cut the rate.`,
      href: 'prelims',
    })
  }

  // Weeks held at a report period end that has passed
  const programme = extras?.prelims?.programme
  if (usesSheet && programme?.held) {
    const d = new Date(programme.asAt).toLocaleDateString('en-IE', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })
    issues.push({
      id: 'prelims-period-ended', severity: 'info',
      title: `Prelims weeks are counted to ${d}`,
      detail: 'The report period has ended, so weeks left are held at its end date. Lock the period to move on.',
      href: 'periods',
    })
  }

  const otherElement = extras?.prelims?.otherElement ?? []
  if (otherElement.length > 0) {
    issues.push({
      id: 'prelims-code-other-element', severity: 'warning',
      title: `${otherElement.length} prelims sheet code${otherElement.length > 1 ? 's belong' : ' belongs'} to another element`,
      detail: otherElement.slice(0, 4).map(x => `${x.code} (${x.trade}, ${eur(x.ctd + x.committed)})`).join(', ')
        + `. ${otherElement.length > 1 ? 'Their' : 'Its'} cost counts in that element, not Preliminaries. Fix the item's cost code or the code's element.`,
      href: 'prelims',
    })
  }

  // Subcontractor register cross-checks
  const subs = extras?.subs ?? []
  const overCert = subs.filter(x => x.overCertified)
  if (overCert.length > 0) {
    issues.push({
      id: 'subs-over-certified', severity: 'error',
      title: `Certified beyond order value on ${overCert.length} subcontractor account${overCert.length > 1 ? 's' : ''}`,
      detail: overCert.slice(0, 3).map(x => `${x.name} (certified €${Math.round(x.certified).toLocaleString('en-IE')} vs order €${Math.round(x.orderValue).toLocaleString('en-IE')})`).join(', ') + '. Raise a variation to the order or correct the cert.',
      href: 'subcontractors',
    })
  }
  const taxExpired = subs.filter(x => x.taxExpired && x.certified > 0)
  if (taxExpired.length > 0) {
    issues.push({
      id: 'subs-tax-expired', severity: 'warning',
      title: `Tax clearance expired on ${taxExpired.length} active subcontractor${taxExpired.length > 1 ? 's' : ''}`,
      detail: taxExpired.slice(0, 4).map(x => x.name).join(', ') + '. Payments are blocked until clearance is updated on the register.',
      href: 'subcontractors',
    })
  }

  // ── INFO ──────────────────────────────────────────────────────────────────

  if (!extras?.gifa || extras.gifa === 0) {
    issues.push({
      id: 'no-gifa', severity: 'info',
      title: 'GIFA not set',
      detail: 'Add the GIFA in Settings to see cost per m².',
      href: 'settings',
    })
  }

  if ((extras?.lockedPeriods ?? 0) === 0) {
    issues.push({
      id: 'no-locked-periods', severity: 'info',
      title: 'No periods locked yet',
      detail: 'Lock the period at month end to build period history.',
      href: 'periods',
    })
  }

  if (kpis.approvedVars > 0 && (extras?.variationCount ?? 0) === 0) {
    issues.push({
      id: 'vars-no-register', severity: 'info',
      title: 'Approved variations set but no variation entries',
      detail: `€${Math.round(kpis.approvedVars).toLocaleString('en-IE')} in approved vars is recorded but the Variations register is empty.`,
      href: 'variations',
    })
  }

  return issues
}
