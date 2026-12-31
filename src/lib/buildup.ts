// Build-up of any figure: the sum behind it and the lines it is made of.
// Totals come from getTradeSummaries and getDashboardKPIs, the same engine as
// every screen. The lines are read separately, so a pane whose lines do not
// add to its figure shows a real fault. Read-only, nothing is worked out here
// that the engine does not already hold.
import { db } from './db'
import { getTradeSummaries, getDashboardKPIs, getPrelimItems, type TradeSummary, type DashboardKPIs } from './calculations'
import { approvedValue, claimedValue, expectedRecovery, isClaim } from './variationValue'
import { DEFAULT_TERMS, type Terms } from './terminology'
import { liveOrders } from './committed'
import { ELEMENT_NAME } from './elementLink'

export const FIGURES = [
  'budget', 'finalValue', 'posted', 'accruals', 'ctd', 'committed', 'forecast',
  'uncommitted', 'efc', 'pl', 'leftToSpend', 'adjustedSum', 'projectedSum', 'forecastMargin', 'approvedVars', 'expectedUnapproved', 'agreedClaims',
  // Whole-project figures from the dashboard engine
  'contractSum', 'originalBudget', 'originalMargin', 'actuals', 'claimed', 'certified', 'received', 'paid',
  'overUnder', 'cashPosition', 'wip', 'employerRetention', 'subRetention', 'netRetention',
  // By element, and by variation (id)
  'budgetVariance', 'variationCost',
] as const
export type FigureKey = typeof FIGURES[number]

export interface FigureRef { figure: FigureKey; element?: string; code?: string; id?: string }

export interface BuildupPart {
  op: '' | '+' | '-' | '=' | 'x' | '/'
  label: string
  value: number
  text?: string                 // shown in place of the value, for a share
  note?: string
  drill?: FigureRef
  local?: Buildup               // a build-up the page already holds, opened in place of a fetch
}

export interface BuildupTable {
  columns: { label: string; right?: boolean; mono?: boolean }[]
  rows: { cells: (string | number | null)[]; drill?: FigureRef; local?: Buildup }[]
  total: (string | number | null)[]
}

export interface Buildup {
  title: string
  scope: string                 // element, cost code or "Whole project"
  value: number
  valueText?: string            // shown in place of the value, for a ratio or a percentage
  rule?: string                 // the sum in words
  parts?: BuildupPart[]
  table?: BuildupTable
  note?: string
  source?: { label: string; href: string }
}

const METHOD_LABEL: Record<TradeSummary['forecastMethod'], string> = {
  prelims: 'Prelims Calc', budget_remaining: 'Budget Remaining',
  forecast_sheet: 'Forecast Sheet', hard_key: 'Hard Key',
}

const n = (v: unknown) => Number(v) || 0
const sum = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((s, r) => s + f(r), 0)
const sumTrades = (rows: TradeSummary[], f: (t: TradeSummary) => number) => sum(rows, f)
type ElementFigure = 'budget' | 'finalValue' | 'posted' | 'accruals' | 'ctd' | 'committed' | 'uncommitted' | 'efc' | 'pl' | 'leftToSpend'
const isElementFigure = (f: FigureKey): f is ElementFigure =>
  ['budget', 'finalValue', 'posted', 'accruals', 'ctd', 'committed', 'uncommitted', 'efc', 'pl', 'leftToSpend'].includes(f)

export async function getBuildup(projectId: string, ref: FigureRef, terms: Terms = DEFAULT_TERMS): Promise<Buildup | null> {
  const { figure, element, code } = ref
  const base = `/${projectId}`
  const q = element ? `?element=${encodeURIComponent(element)}` : ''
  const page = (path: string, label: string) => ({ label: `Open ${label}`, href: `${base}/${path}${q}` })

  const TITLE: Record<FigureKey, string> = {
    budget: 'Budget', finalValue: 'Projected Value', posted: 'Posted cost', accruals: 'Accruals',
    ctd: terms.costToDate, committed: terms.committed, forecast: `${terms.forecast} sheet`,
    uncommitted: 'Uncommitted', efc: 'EFC', pl: 'Projected P/L', leftToSpend: 'Left to spend',
    adjustedSum: 'Adjusted Contract Sum', approvedVars: 'Approved Variations', agreedClaims: 'Agreed Claims', expectedUnapproved: 'Expected, Not Yet Approved', projectedSum: 'Projected Contract Sum',
    forecastMargin: 'Forecast Margin',
    contractSum: 'Original Contract Sum', originalBudget: 'Original Budget', originalMargin: 'Original Margin',
    actuals: 'Actuals incl. Accruals', claimed: 'Total Claimed', certified: 'Cumulative Certified',
    received: 'Revenue Received', paid: 'Total Paid', overUnder: 'Over / (Under) Claim',
    cashPosition: 'Cash Position', wip: 'Certified not yet received',
    employerRetention: 'Retention held by employer', subRetention: 'Retention held vs subs',
    netRetention: 'Net retention position', budgetVariance: 'Variance to budget',
    variationCost: 'Coded cost',
  }
  const title = TITLE[figure]

  // ── Project figures on the dashboard ─────────────────────────────────────
  if (figure === 'adjustedSum' || figure === 'projectedSum' || figure === 'forecastMargin' || figure === 'approvedVars' || figure === 'expectedUnapproved' || figure === 'agreedClaims') {
    const k = await getDashboardKPIs(projectId)
    if (figure === 'forecastMargin') return {
      title, scope: 'Whole project', value: k.forecastMargin,
      rule: 'Projected Contract Sum less EFC',
      parts: [
        { op: '',  label: 'Projected Contract Sum', value: k.projectedSum, drill: { figure: 'projectedSum' } },
        { op: '-', label: 'EFC', value: k.efc, drill: { figure: 'efc' } },
        { op: '=', label: title, value: k.forecastMargin },
      ],
    }
    const vars = await db.execute({
      sql: `SELECT ref, description, status, kind, income_value, approved_value, expected_recovery FROM variations
            WHERE project_id=? ORDER BY kind DESC, ref`,
      args: [projectId],
    })
    // Variations and claims are two registers in one table. A project with no
    // claims reads exactly as it did before there were any
    const all = (vars.rows as any[]).filter(r => !isClaim(r))
    const claims = (vars.rows as any[]).filter(isClaim)
    const hasRegister = all.length > 0
    const hasClaims = claims.length > 0
    const source = hasRegister
      ? { label: `Open ${terms.variations}`, href: `${base}/variations` }
      : { label: 'Open Settings', href: `${base}/settings` }
    const claimsSource = { label: `Open ${terms.claims}`, href: `${base}/claims` }

    if (figure === 'agreedClaims') {
      const rows = claims.filter(r => approvedValue(r))
      return {
        title, scope: 'Whole project', value: k.agreedClaims, source: claimsSource,
        rule: 'Sum of the agreed value on the claims register',
        table: {
          columns: [{ label: 'Ref', mono: true }, { label: 'Description' }, { label: 'Status' }, { label: title, right: true }],
          rows: rows.map(r => ({ cells: [String(r.ref), String(r.description ?? ''), String(r.status ?? ''), approvedValue(r)] })),
          total: ['Total', null, null, sum(rows, approvedValue)],
        },
      }
    }

    if (figure === 'approvedVars' || figure === 'expectedUnapproved') {
      const of = figure === 'approvedVars' ? approvedValue : (r: any) => expectedRecovery(r) - approvedValue(r)
      const value = figure === 'approvedVars' ? k.approvedVars : k.projectedSum - k.adjustedSum
      // Approved Variations lists variations only. What is expected and not
      // yet approved takes in claims, as the projected contract sum does
      const rows = (figure === 'approvedVars' ? all : [...all, ...claims]).filter(r => of(r))
      // With claims and no variations register, the rows are all claims
      const listed = hasRegister || (hasClaims && figure === 'expectedUnapproved')
      return {
        title, scope: 'Whole project', value, source: !hasRegister && listed ? claimsSource : source,
        rule: figure === 'approvedVars' ? 'Sum of the approved value on the register'
          : `Expected recovery less approved value, each variation${hasClaims ? ' and claim' : ''}`,
        note: listed ? undefined : 'No register yet. Approved variations are the figure typed in Settings.',
        table: listed ? {
          columns: [{ label: 'Ref', mono: true }, { label: 'Description' }, { label: 'Status' }, { label: title, right: true }],
          rows: rows.map(r => ({ cells: [String(r.ref), String(r.description ?? ''), String(r.status ?? ''), of(r)] })),
          total: ['Total', null, null, sum(rows, of)],
        } : undefined,
      }
    }

    if (figure === 'projectedSum') {
      // Every variation that carries a value, so the table adds to the
      // expected recovery and shows what is still unapproved in it
      const rows = [...all, ...claims].filter(r => claimedValue(r) || approvedValue(r) || expectedRecovery(r))
      const notApproved = k.projectedSum - k.adjustedSum
      return {
        title, scope: 'Whole project', value: k.projectedSum,
        rule: 'Adjusted Contract Sum plus expected recovery not yet approved',
        note: hasRegister ? 'Expected recovery is entered on the register. Blank counts only what is approved.' : undefined,
        parts: [
          { op: '',  label: 'Adjusted Contract Sum', value: k.adjustedSum, drill: { figure: 'adjustedSum' } },
          { op: '+', label: 'Expected, not yet approved', value: notApproved,
            note: hasRegister ? 'Expected recovery less approved' : 'No register yet' },
          { op: '=', label: title, value: k.projectedSum },
        ],
        table: hasRegister || hasClaims ? {
          columns: [{ label: 'Ref', mono: true }, { label: 'Description' }, { label: 'Status' },
            { label: 'Claimed', right: true }, { label: 'Approved', right: true },
            { label: 'Expected', right: true }, { label: 'Not yet approved', right: true }],
          rows: rows.map(r => ({ cells: [String(r.ref), String(r.description ?? ''), String(r.status ?? ''),
            claimedValue(r), approvedValue(r), expectedRecovery(r), expectedRecovery(r) - approvedValue(r)] })),
          total: ['Total', null, null, sum(rows, claimedValue), sum(rows, approvedValue),
            sum(rows, expectedRecovery), sum(rows, r => expectedRecovery(r) - approvedValue(r))],
        } : undefined,
        source,
      }
    }

    const rows = all.filter(r => approvedValue(r) !== 0)
    return {
      title, scope: 'Whole project', value: k.adjustedSum,
      rule: hasClaims ? 'Contract sum plus approved variations and agreed claims' : 'Contract sum plus approved variations',
      parts: [
        { op: '',  label: 'Contract sum', value: k.contractSum, note: 'Settings' },
        { op: '+', label: `Approved ${terms.variations.toLowerCase()}`, value: k.approvedVars,
          note: hasRegister ? `${rows.length} in the register` : 'Settings, no register yet' },
        ...(hasClaims ? [{ op: '+' as const, label: `Agreed ${terms.claims.toLowerCase()}`, value: k.agreedClaims, drill: { figure: 'agreedClaims' as const } }] : []),
        { op: '=', label: title, value: k.adjustedSum },
      ],
      table: hasRegister ? {
        columns: [{ label: 'Ref', mono: true }, { label: 'Description' }, { label: 'Approved', right: true }],
        rows: rows.map(r => ({ cells: [String(r.ref), String(r.description ?? ''), approvedValue(r)] })),
        total: ['Approved', null, sum(rows, approvedValue)],
      } : undefined,
      source,
    }
  }

  // ── Whole-project figures: entered once, or a sum of those ───────────────
  const ENTERED: Partial<Record<FigureKey, [keyof DashboardKPIs, string, string]>> = {
    contractSum:    ['contractSum',     'Settings',        'settings'],
    originalBudget: ['originalBudget',  'Settings',        'settings'],
    originalMargin: ['originalMargin',  'Settings',        'settings'],
    claimed:        ['totalClaimed',    'Value / Claims',  'value'],
    certified:      ['cumulCertified',  'Value / Claims',  'value'],
    received:       ['revenueReceived', 'Value / Claims',  'value'],
    paid:           ['totalPaid',       'Value / Claims',  'value'],
  }
  const entered = ENTERED[figure]
  if (entered) {
    const k = await getDashboardKPIs(projectId)
    return { title, scope: 'Whole project', value: Number(k[entered[0]]) || 0,
      note: `Entered on ${entered[1]}.`, source: { label: `Open ${entered[1]}`, href: `${base}/${entered[2]}` } }
  }
  if (figure === 'actuals' || figure === 'overUnder' || figure === 'cashPosition' || figure === 'wip'
    || figure === 'employerRetention' || figure === 'subRetention' || figure === 'netRetention') {
    const k = await getDashboardKPIs(projectId)
    const whole = 'Whole project'
    const value = `${base}/value`
    switch (figure) {
      case 'actuals': return {
        title, scope: whole, value: k.actualsTotal, rule: 'Posted cost plus accruals',
        note: k.actualsTotal !== sumTrades(await getTradeSummaries(projectId), t => t.totalCTD)
          ? 'Sub reconciliation is in Cost to Date but not in this figure.' : undefined,
        parts: [
          { op: '',  label: 'Posted cost', value: k.postedCostTotal, drill: { figure: 'posted' } },
          { op: '+', label: 'Accruals', value: k.accrualsTotal, drill: { figure: 'accruals' } },
          { op: '=', label: title, value: k.actualsTotal },
        ],
      }
      case 'overUnder': return {
        title, scope: whole, value: k.overUnderClaim, rule: 'Total claimed less actual cost',
        parts: [
          { op: '',  label: 'Total Claimed', value: k.totalClaimed, drill: { figure: 'claimed' } },
          { op: '-', label: 'Actuals incl. Accruals', value: k.actualsTotal, drill: { figure: 'actuals' } },
          { op: '=', label: title, value: k.overUnderClaim },
        ],
      }
      case 'cashPosition': return {
        title, scope: whole, value: k.cashPosition, rule: 'Revenue received less total paid',
        parts: [
          { op: '',  label: 'Revenue Received', value: k.revenueReceived, drill: { figure: 'received' } },
          { op: '-', label: 'Total Paid', value: k.totalPaid, drill: { figure: 'paid' } },
          { op: '=', label: title, value: k.cashPosition },
        ],
        source: { label: 'Open Value / Claims', href: value },
      }
      case 'wip': return {
        title, scope: whole, value: k.cumulCertified - k.revenueReceived, rule: 'Certified less revenue received',
        parts: [
          { op: '',  label: 'Cumulative Certified', value: k.cumulCertified, drill: { figure: 'certified' } },
          { op: '-', label: 'Revenue Received', value: k.revenueReceived, drill: { figure: 'received' } },
          { op: '=', label: title, value: k.cumulCertified - k.revenueReceived },
        ],
      }
      case 'employerRetention': {
        const pr = await db.execute({ sql: 'SELECT retention_pct FROM projects WHERE id=?', args: [projectId] })
        const rate = Number((pr.rows[0] as any)?.retention_pct ?? 3)
        return {
          title, scope: whole, value: k.employerRetention, rule: 'Cumulative certified x retention %',
          parts: [
            { op: '',  label: 'Cumulative Certified', value: k.cumulCertified, drill: { figure: 'certified' } },
            { op: 'x', label: 'Retention', value: rate / 100, text: `${rate}%`, note: 'Value / Claims' },
            { op: '=', label: title, value: k.employerRetention },
          ],
          source: { label: 'Open Value / Claims', href: value },
        }
      }
      case 'subRetention': {
        const r = await db.execute({
          sql: `SELECT s.name, s.retention_pct as pct, MAX(c.gross_cumulative) as gross
                FROM sub_certs c JOIN subcontractors s ON c.subcontractor_id = s.id
                WHERE c.project_id=? GROUP BY c.subcontractor_id ORDER BY s.name`,
          args: [projectId],
        })
        const rows = r.rows as any[]
        const held = (x: any) => n(x.gross) * n(x.pct) / 100
        return {
          title, scope: whole, value: k.subRetentionHeld, rule: 'Certified to each sub x its retention %',
          table: {
            columns: [{ label: 'Subcontractor' }, { label: 'Certified', right: true }, { label: 'Retention %', right: true }, { label: 'Held', right: true }],
            rows: rows.map(x => ({ cells: [String(x.name), n(x.gross), `${n(x.pct)}%`, held(x)] })),
            total: ['Total', sum(rows, x => n(x.gross)), null, sum(rows, held)],
          },
          source: { label: 'Open Subcontractors', href: `${base}/subcontractors` },
        }
      }
      case 'netRetention': return {
        title, scope: whole, value: k.employerRetention - k.subRetentionHeld,
        rule: 'Held by employer less held against subs',
        parts: [
          { op: '',  label: 'Retention held by employer', value: k.employerRetention, drill: { figure: 'employerRetention' } },
          { op: '-', label: 'Retention held vs subs', value: k.subRetentionHeld, drill: { figure: 'subRetention' } },
          { op: '=', label: title, value: k.employerRetention - k.subRetentionHeld },
        ],
      }
    }
  }

  // ── One variation: the lines coded to it ─────────────────────────────────
  if (figure === 'variationCost') {
    if (!ref.id) return null
    const vr = await db.execute({ sql: 'SELECT id, ref, description, kind FROM variations WHERE id=? AND project_id=?', args: [ref.id, projectId] })
    const v = vr.rows[0] as any
    if (!v) return null
    const [c, o, f] = await Promise.all([
      db.execute({ sql: `SELECT cc.code, cc.description, (COALESCE(l.posted_cost,0) + COALESCE(l.accruals,0) + COALESCE(l.sub_recon,0)) as amt
                         FROM cost_lines l JOIN cost_codes cc ON l.cost_code_id=cc.id WHERE l.project_id=? AND l.variation_id=? ORDER BY cc.code`, args: [projectId, ref.id] }),
      db.execute({ sql: `SELECT cc.code, COALESCE(l.description, cc.description) as description, l.total as amt
                         FROM committed_lines l JOIN cost_codes cc ON l.cost_code_id=cc.id WHERE l.project_id=? AND l.variation_id=? AND ${liveOrders('l')} ORDER BY cc.code`, args: [projectId, ref.id] }),
      db.execute({ sql: `SELECT cc.code, cc.description, l.total as amt
                         FROM forecast_lines l JOIN cost_codes cc ON l.cost_code_id=cc.id WHERE l.project_id=? AND l.variation_id=? ORDER BY cc.code`, args: [projectId, ref.id] }),
    ])
    const rows = [
      ...(c.rows as any[]).map(x => [terms.costToDate, x] as const),
      ...(o.rows as any[]).map(x => [terms.committed, x] as const),
      ...(f.rows as any[]).map(x => [terms.forecast, x] as const),
    ]
    const total = sum(rows, ([, x]) => n(x.amt))
    return {
      title, scope: `${v.ref} ${v.description ?? ''}`.trim(), value: total,
      rule: `Cost, committed and forecast lines coded to this ${isClaim(v) ? 'claim' : 'variation'}`,
      table: {
        columns: [{ label: 'Sheet' }, { label: 'Code', mono: true }, { label: 'Description' }, { label: 'Amount', right: true }],
        rows: rows.map(([sheet, x]) => ({ cells: [sheet, String(x.code), String(x.description ?? ''), n(x.amt)] })),
        total: ['Total', null, null, total],
      },
    }
  }

  const trades = await getTradeSummaries(projectId)
  if (figure === 'budgetVariance') {
    const of = (t: TradeSummary) => t.budget - t.efc
    if (!element) return {
      title, scope: 'Whole project', value: sum(trades, of), rule: 'Budget less EFC, by element',
      table: {
        columns: [{ label: 'Element' }, { label: 'Budget', right: true }, { label: 'EFC', right: true }, { label: title, right: true }],
        rows: trades.map(t => ({ cells: [t.trade, t.budget, t.efc, of(t)], drill: { figure, element: t.trade } })),
        total: ['Total', sum(trades, t => t.budget), sum(trades, t => t.efc), sum(trades, of)],
      },
    }
    const t = trades.find(x => x.trade === element)
    if (!t) return null
    return {
      title, scope: element, value: of(t), rule: 'Budget less EFC',
      parts: [
        { op: '',  label: 'Budget', value: t.budget, drill: { figure: 'budget', element } },
        { op: '-', label: 'EFC', value: t.efc, drill: { figure: 'efc', element } },
        { op: '=', label: title, value: of(t) },
      ],
    }
  }
  const pick: Record<ElementFigure, (t: TradeSummary) => number> = {
    budget: t => t.budget, finalValue: t => t.finalValue, posted: t => t.postedCost,
    accruals: t => t.accruals, ctd: t => t.totalCTD, committed: t => t.committed,
    uncommitted: t => t.uncommitted, efc: t => t.efc, pl: t => t.projectedPL,
    leftToSpend: t => t.leftToSpend,
  }

  // ── One cost code: its lines ─────────────────────────────────────────────
  if (code) {
    if (figure !== 'ctd' && figure !== 'committed' && figure !== 'posted' && figure !== 'accruals') return null
    const ccR = await db.execute({
      sql: `SELECT cc.id, cc.code, cc.description, ${ELEMENT_NAME} AS trade FROM cost_codes cc WHERE cc.project_id=? AND cc.code=?`, args: [projectId, code],
    })
    const cc = ccR.rows[0] as any
    if (!cc) return null
    const el = `?element=${encodeURIComponent(String(cc.trade))}`
    const scope = `${cc.code} ${cc.description ?? ''}`.trim()
    if (figure === 'committed') {
      const t = await committedTable(projectId, 'c.cost_code_id=?', [cc.id])
      return { title, scope, value: n(t.total[t.total.length - 1]), table: t,
        source: { label: `Open ${terms.committed}`, href: `${base}/committed${el}` } }
    }
    const t = await costTable(projectId, 'cl.cost_code_id=?', [cc.id])
    const col = figure === 'posted' ? 2 : figure === 'accruals' ? 3 : 5
    return { title, scope, value: n(t.total[col]), table: t,
      source: { label: `Open ${terms.costToDate}`, href: `${base}/cost-to-date${el}` } }
  }

  // ── Whole project: one row per element, each opens its own build-up ──────
  if (!element) {
    if (!isElementFigure(figure)) return null
    const f = pick[figure]
    const value = sum(trades, f)
    const out: Buildup = {
      title, scope: 'Whole project', value,
      rule: 'Sum of the elements',
      table: {
        columns: [{ label: 'Element' }, { label: title, right: true }],
        rows: trades.map(t => ({ cells: [t.trade, f(t)], drill: { figure, element: t.trade } })),
        total: ['Total', value],
      },
    }
    if (figure === 'finalValue') out.rule = 'Projected Contract Sum, shared out by budget'
    if (figure === 'pl') out.rule = 'Projected Contract Sum less EFC, by element'
    return out
  }

  const t = trades.find(x => x.trade === element)
  if (!t) return null
  // Lines are found by the element's id, the link held on each cost code
  const where = 'cc.trade_id=?'

  switch (figure) {
    case 'budget':
      return { title, scope: element, value: t.budget, note: 'Entered on the Budget page.',
        source: { label: 'Open Budget', href: `${base}/budget` } }

    case 'finalValue':
    {
      const byBudget = trades.some(x => x.budget > 0)
      const base = byBudget ? 'budget' : 'EFC'
      const whole = t.valueShare ? t.finalValue / t.valueShare : sum(trades, x => x.finalValue)
      return {
        title, scope: element, value: t.finalValue,
        rule: `Projected Contract Sum x share of ${base}`,
        note: 'The contract sum is not held by element. Value certified is not used.',
        parts: [
          { op: '',  label: 'Projected Contract Sum', value: whole, drill: { figure: 'projectedSum' } },
          { op: 'x', label: `Share of total ${base}`, value: t.valueShare, text: `${(t.valueShare * 100).toFixed(2)}%`,
            note: byBudget ? `Budget ${Math.round(t.budget).toLocaleString('en-IE')} of ${Math.round(sum(trades, x => Math.max(0, x.budget))).toLocaleString('en-IE')}` : 'No budgets set' },
          { op: '=', label: title, value: t.finalValue },
        ],
      }
    }

    case 'posted': case 'accruals': case 'ctd': {
      const table = await costTable(projectId, where, [t.id])
      return {
        title, scope: element, value: pick[figure](t), table,
        rule: figure === 'ctd' ? 'Posted cost plus accruals plus sub reconciliation' : undefined,
        source: page('cost-to-date', terms.costToDate),
      }
    }

    case 'committed':
      return {
        title, scope: element, value: t.committed,
        rule: 'Orders still to be invoiced',
        table: await committedTable(projectId, where, [t.id]),
        source: page('committed', terms.committed),
      }

    case 'forecast': {
      const r = await db.execute({
        sql: `SELECT cc.code, cc.description, f.supplier, f.status, f.total
              FROM forecast_lines f JOIN cost_codes cc ON f.cost_code_id=cc.id
              WHERE f.project_id=? AND cc.trade_id=? ORDER BY cc.code, f.sort_order`,
        args: [projectId, t.id],
      })
      const rows = r.rows as any[]
      const total = sum(rows, x => n(x.total))
      return {
        title, scope: element, value: total,
        table: {
          columns: [{ label: 'Code', mono: true }, { label: 'Description' }, { label: 'Supplier' }, { label: 'Status' }, { label: 'Total', right: true }],
          rows: rows.map(x => ({ cells: [String(x.code), String(x.description ?? ''), String(x.supplier ?? ''), String(x.status ?? ''), n(x.total)] })),
          total: ['Total', null, null, null, total],
        },
        source: page('forecast', terms.forecast),
      }
    }

    case 'uncommitted': {
      const spent: BuildupPart[] = [
        { op: '-', label: terms.costToDate, value: t.totalCTD, drill: { figure: 'ctd', element } },
        { op: '-', label: terms.committed, value: t.committed, drill: { figure: 'committed', element } },
      ]
      const end: BuildupPart = { op: '=', label: title, value: t.uncommitted, note: 'Never below zero' }
      const method = `Method: ${METHOD_LABEL[t.forecastMethod]}`

      if (t.forecastMethod === 'prelims') {
        const items = (await getPrelimItems(projectId)).filter(i => i.amount || i.ctd || i.committed)
        const total = sum(items, i => i.amount)
        // An empty sheet falls back to budget remaining, as the engine does
        if (Math.abs(total - t.uncommitted) > 0.005) return {
          title, scope: element, value: t.uncommitted, note: `${method}. Sheet empty, so budget remaining is used.`,
          rule: 'Budget less cost to date less committed',
          parts: [{ op: '', label: 'Budget', value: t.budget, drill: { figure: 'budget', element } }, ...spent, end],
          source: { label: `Open ${terms.prelims}`, href: `${base}/prelims` },
        }
        return {
          title, scope: element, value: t.uncommitted, note: method,
          rule: 'Remaining spend on the prelims sheet',
          table: {
            // Remaining is each item's own figure from the engine (prelimCalc.ts):
            // weekly items are net of Committed, lump items follow their basis
            columns: [{ label: 'Code', mono: true }, { label: 'Item' }, { label: 'Qty', right: true }, { label: 'Unit' },
              { label: 'Rate', right: true }, { label: 'Weeks', mono: true }, { label: 'Cost to Date', right: true },
              { label: 'Committed', right: true }, { label: 'Remaining', right: true }],
            rows: items.map(i => ({ cells: [i.cost_code ?? '', i.description, String(i.qty), i.unit, i.rate,
              i.unit.toLowerCase() === 'weeks' ? `${i.start_week} to ${i.finish_week}` : '', i.ctd, i.committed, i.amount] })),
            total: ['Total', null, null, null, null, null, sum(items, i => i.ctd), sum(items, i => i.committed), total],
          },
          source: { label: `Open ${terms.prelims}`, href: `${base}/prelims` },
        }
      }
      if (t.forecastMethod === 'forecast_sheet') {
        const fc = await getBuildup(projectId, { figure: 'forecast', element }, terms)
        return {
          title, scope: element, value: t.uncommitted, note: method,
          rule: 'Forecast sheet less cost to date less committed',
          parts: [{ op: '', label: `${terms.forecast} sheet`, value: fc?.value ?? 0, drill: { figure: 'forecast', element } }, ...spent, end],
          source: page('forecast', terms.forecast),
        }
      }
      if (t.forecastMethod === 'hard_key' && t.forecastHardKey !== null) return {
        title, scope: element, value: t.uncommitted, note: method,
        rule: 'Hard key less cost to date less committed',
        parts: [{ op: '', label: 'Hard key final cost', value: t.forecastHardKey, note: `Entered on the ${terms.cvr}` }, ...spent, end],
      }
      return {
        title, scope: element, value: t.uncommitted, note: `Method: ${METHOD_LABEL.budget_remaining}`,
        rule: 'Budget less cost to date less committed',
        parts: [{ op: '', label: 'Budget', value: t.budget, drill: { figure: 'budget', element } }, ...spent, end],
      }
    }

    case 'efc':
      return {
        title, scope: element, value: t.efc,
        rule: 'Cost to Date + Committed + Uncommitted',
        parts: [
          { op: '',  label: terms.costToDate, value: t.totalCTD, drill: { figure: 'ctd', element } },
          { op: '+', label: terms.committed, value: t.committed, drill: { figure: 'committed', element } },
          { op: '+', label: 'Uncommitted', value: t.uncommitted, note: METHOD_LABEL[t.forecastMethod], drill: { figure: 'uncommitted', element } },
          { op: '=', label: title, value: t.efc },
        ],
      }

    case 'pl':
      return {
        title, scope: element, value: t.projectedPL,
        rule: 'Projected Value less EFC',
        parts: [
          { op: '',  label: 'Projected Value', value: t.finalValue, drill: { figure: 'finalValue', element } },
          { op: '-', label: 'EFC', value: t.efc, drill: { figure: 'efc', element } },
          { op: '=', label: title, value: t.projectedPL },
        ],
      }

    case 'leftToSpend':
      return {
        title, scope: element, value: t.leftToSpend,
        rule: 'EFC less Cost to Date',
        parts: [
          { op: '',  label: 'EFC', value: t.efc, drill: { figure: 'efc', element } },
          { op: '-', label: terms.costToDate, value: t.totalCTD, drill: { figure: 'ctd', element } },
          { op: '=', label: title, value: t.leftToSpend },
        ],
      }
  }
  return null
}

async function costTable(projectId: string, where: string, args: string[]): Promise<BuildupTable> {
  const r = await db.execute({
    sql: `SELECT cc.code, cc.description, cl.posted_cost, cl.accruals, cl.sub_recon, cl.notes
          FROM cost_lines cl JOIN cost_codes cc ON cl.cost_code_id=cc.id
          WHERE cl.project_id=? AND ${where} ORDER BY cc.code`,
    args: [projectId, ...args],
  })
  const rows = r.rows as any[]
  const line = (x: any) => n(x.posted_cost) + n(x.accruals) + n(x.sub_recon)
  return {
    columns: [{ label: 'Code', mono: true }, { label: 'Description' }, { label: 'Posted', right: true },
      { label: 'Accruals', right: true }, { label: 'Sub recon', right: true }, { label: 'Total', right: true }],
    rows: rows.map(x => ({ cells: [String(x.code), String(x.description ?? ''), n(x.posted_cost), n(x.accruals), n(x.sub_recon), line(x)] })),
    total: ['Total', null, sum(rows, x => n(x.posted_cost)), sum(rows, x => n(x.accruals)), sum(rows, x => n(x.sub_recon)), sum(rows, line)],
  }
}

async function committedTable(projectId: string, where: string, args: string[]): Promise<BuildupTable> {
  const r = await db.execute({
    sql: `SELECT cc.code, c.supplier, c.description, c.status, c.total
          FROM committed_lines c JOIN cost_codes cc ON c.cost_code_id=cc.id
          WHERE c.project_id=? AND ${where} AND ${liveOrders('c')} ORDER BY cc.code, c.supplier`,
    args: [projectId, ...args],
  })
  const rows = r.rows as any[]
  return {
    columns: [{ label: 'Code', mono: true }, { label: 'Supplier' }, { label: 'Description' }, { label: 'Status' }, { label: 'Remaining', right: true }],
    rows: rows.map(x => ({ cells: [String(x.code), String(x.supplier ?? ''), String(x.description ?? ''), String(x.status ?? ''), n(x.total)] })),
    total: ['Total', null, null, null, sum(rows, x => n(x.total))],
  }
}
