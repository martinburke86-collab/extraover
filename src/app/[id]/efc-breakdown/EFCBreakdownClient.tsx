'use client'
import { useState, useMemo } from 'react'
import { fmt, clx, CATEGORIES, CATEGORY_COLOURS } from '@/lib/utils'
import { PageHeader, Badge } from '@/components/ui'
import { Figure } from '@/components/Figure'
import type { FigureRef } from '@/lib/buildup'

import type { BreakdownLine, BreakdownElement } from '@/lib/efcBreakdown'

// A cost code, or the Uncommitted of one element. Uncommitted exists per
// element only, so it has a row of its own and no cost type.
type Line = {
  cost_code_id: string
  code: string
  description: string
  trade: string
  category: string
  ctd: number
  committed: number
  uncommitted: number
  efc: number
  isCode: boolean
}

const METHOD_LABELS: Record<BreakdownElement['method'], string> = {
  budget_remaining: 'Budget remaining',
  forecast_sheet:   'Forecast sheet',
  hard_key:         'Hard key',
  prelims:          'Prelims sheet',
}

type View = 'element' | 'costcode' | 'type'

const VIEW_LABELS: Record<View, string> = {
  element:  'By element',
  costcode: 'By cost code',
  type:     'By type',
}

// Colour helpers for CTD/committed/uncommitted/EFC columns
const COL = {
  ctd:       'text-[#5b626e] font-medium',
  committed: 'text-[#856c0b] font-medium',
  uncommitted: 'text-on-surface-variant',
  efc:       'text-on-surface font-semibold',
}

// Uncommitted is held per element, so By type shows it on one row
const UNCOMMITTED = 'Uncommitted, by element'

const TYPE_COLOURS: Record<string, string> = {
  Labour:        'bg-blue-50 text-blue-800',
  Materials:     'bg-green-50 text-green-800',
  Subcontractor: 'bg-amber-50 text-amber-800',
  Indirect:      'bg-gray-100 text-gray-700',
  Unassigned:    'bg-red-50 text-red-700',
}

const codeCount = (rows: Line[]) => rows.filter(l => l.isCode).length

// With `of`, the figure opens its build-up
function Money({ v, cls, of }: { v: number; cls?: string; of?: FigureRef }) {
  const text = v === 0 ? '–' : fmt(v)
  return (
    <span className={clx('tabular-nums', cls, v === 0 ? 'text-on-surface-variant/40' : '')}>
      {of ? <Figure {...of}>{text}</Figure> : text}
    </span>
  )
}

function VarBadge({ budget, efc }: { budget: number; efc: number }) {
  if (!budget) return <span className="text-on-surface-variant/40 text-xs">–</span>
  const diff = efc - budget
  const pct  = budget ? ((diff / budget) * 100).toFixed(1) : '0'
  if (Math.abs(diff) < 1) return <span className="text-on-surface-variant/40 text-xs">–</span>
  return (
    <span className={clx('text-xs font-medium tabular-nums', diff > 0 ? 'text-error' : 'text-tertiary')}>
      {diff > 0 ? '+' : ''}{fmt(diff)}
      <span className="text-[10px] ml-1 opacity-70">({diff > 0 ? '+' : ''}{pct}%)</span>
    </span>
  )
}

// ─── By Element (trade) ──────────────────────────────────────────────────────
function ByElement({ lines, elements }: { lines: Line[]; elements: BreakdownElement[] }) {
  const groups = useMemo(() => elements.map(e => [e.trade, {
    ctd: e.ctd, committed: e.committed, uncommitted: e.uncommitted, efc: e.efc, method: e.method,
    count: lines.filter(l => l.isCode && l.trade === e.trade).length,
  }] as const), [lines, elements])

  const totals = useMemo(() => groups.reduce((s, [, v]) => ({
    ctd: s.ctd + v.ctd, committed: s.committed + v.committed,
    uncommitted: s.uncommitted + v.uncommitted, efc: s.efc + v.efc, count: s.count + v.count,
  }), { ctd: 0, committed: 0, uncommitted: 0, efc: 0, count: 0 }), [groups])

  return (
    <table className="w-full text-sm border-collapse">
      <thead className="sticky top-0 z-10">
        <tr>
          {[
            ['Element', 'left', 'w-[28%]'],
            ['Cost codes',      'right','w-16'],
            ['CTD',             'right','w-[15%]'],
            ['Committed',       'right','w-[15%]'],
            ['Uncommitted',     'right','w-[15%]'],
            ['EFC',             'right','w-[15%]'],
            ['% of total',      'right','w-[12%]'],
          ].map(([h, align, w]) => (
            <th key={h} className={clx('px-4 py-2.5 text-[10px] font-bold text-white bg-[#5b626e] uppercase tracking-wide', w, `text-${align}`)}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {groups.map(([trade, v], idx) => (
          <tr key={trade} className={clx('border-b border-outline-variant/10 hover:bg-blue-50/20 transition-colors', idx % 2 === 0 ? 'bg-white' : 'bg-surface-container-low/30')}>
            <td className="px-4 py-2.5 font-semibold text-on-surface">
              {trade}
              <span className="block font-mono text-[10px] font-normal uppercase tracking-wide text-on-surface-variant">{METHOD_LABELS[v.method]}</span>
            </td>
            <td className="px-4 py-2.5 text-right text-xs text-on-surface-variant">{v.count}</td>
            <td className="px-4 py-2.5 text-right"><Money v={v.ctd} cls={COL.ctd} of={{ figure: 'ctd', element: trade }} /></td>
            <td className="px-4 py-2.5 text-right"><Money v={v.committed} cls={COL.committed} of={{ figure: 'committed', element: trade }} /></td>
            <td className="px-4 py-2.5 text-right"><Money v={v.uncommitted} cls={COL.uncommitted} of={{ figure: 'uncommitted', element: trade }} /></td>
            <td className="px-4 py-2.5 text-right"><Money v={v.efc} cls={COL.efc} of={{ figure: 'efc', element: trade }} /></td>
            <td className="px-4 py-2.5 text-right">
              <div className="flex flex-col items-end gap-1">
                <span className="text-xs tabular-nums text-on-surface-variant">
                  {totals.efc ? ((v.efc / totals.efc) * 100).toFixed(1) : '0'}%
                </span>
                <div className="w-16 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                  <div className="h-full bg-[#5b626e] rounded-full" style={{ width: `${totals.efc ? Math.min((v.efc / totals.efc) * 100, 100) : 0}%` }} />
                </div>
              </div>
            </td>
          </tr>
        ))}
        <tr className="bg-[#5b626e]/5 border-t-2 border-[#5b626e]/30">
          <td className="px-4 py-2.5 font-bold text-on-surface text-sm">Total</td>
          <td className="px-4 py-2.5 text-right text-xs text-on-surface-variant">{totals.count}</td>
          <td className="px-4 py-2.5 text-right font-bold text-sm"><Money v={totals.ctd} cls={COL.ctd} of={{ figure: 'ctd' }} /></td>
          <td className="px-4 py-2.5 text-right font-bold text-sm"><Money v={totals.committed} cls={COL.committed} of={{ figure: 'committed' }} /></td>
          <td className="px-4 py-2.5 text-right font-bold text-sm"><Money v={totals.uncommitted} cls={COL.uncommitted} of={{ figure: 'uncommitted' }} /></td>
          <td className="px-4 py-2.5 text-right font-bold text-sm text-on-surface"><Money v={totals.efc} of={{ figure: 'efc' }} /></td>
          <td className="px-4 py-2.5 text-right text-xs font-bold text-on-surface-variant">100%</td>
        </tr>
      </tbody>
    </table>
  )
}

// ─── By Cost Code ────────────────────────────────────────────────────────────
function ByCostCode({ lines }: { lines: Line[] }) {
  const [search, setSearch] = useState('')
  const [tradeFilter, setTradeFilter] = useState('All')
  const [catFilter, setCatFilter]     = useState('All')

  const trades = useMemo(() => ['All', ...Array.from(new Set(lines.map(l => l.trade))).sort()], [lines])
  const cats   = useMemo(() => ['All', ...Array.from(new Set(lines.filter(l => l.isCode).map(l => l.category))).sort()], [lines])

  const filtered = useMemo(() => lines.filter(l => {
    if (tradeFilter !== 'All' && l.trade !== tradeFilter) return false
    if (catFilter   !== 'All' && l.category !== catFilter) return false
    if (search) {
      const q = search.toLowerCase()
      return l.code.toLowerCase().includes(q) || l.description.toLowerCase().includes(q)
    }
    return true
  }), [lines, tradeFilter, catFilter, search])

  const totals = useMemo(() => filtered.reduce((s, l) => ({
    ctd: s.ctd + l.ctd, committed: s.committed + l.committed,
    uncommitted: s.uncommitted + l.uncommitted, efc: s.efc + l.efc,
  }), { ctd: 0, committed: 0, uncommitted: 0, efc: 0 }), [filtered])

  const grandEfc = useMemo(() => lines.reduce((s, l) => s + l.efc, 0), [lines])

  return (
    <>
      {/* Sub-filters */}
      <div className="bg-white border-b px-4 py-2 flex items-center gap-2 flex-shrink-0">
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search code or description…"
          className="border rounded px-3 py-1.5 text-xs w-56 focus:outline-none focus:ring-1 focus:ring-[#5b626e]" />
        <select value={tradeFilter} onChange={e => setTradeFilter(e.target.value)}
          className="border rounded px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-[#5b626e]">
          {trades.map(t => <option key={t}>{t}</option>)}
        </select>
        <select value={catFilter} onChange={e => setCatFilter(e.target.value)}
          className="border rounded px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-[#5b626e]">
          {cats.map(c => <option key={c}>{c}</option>)}
        </select>
        <span className="text-xs text-on-surface-variant ml-auto">{codeCount(filtered)} of {codeCount(lines)} codes</span>
      </div>

      <table className="w-full text-sm border-collapse">
        <thead className="sticky top-0 z-10">
          <tr>
            {[
              ['Code',        'left', 'w-24'],
              ['Description', 'left', 'w-[22%]'],
              ['Element',     'left', 'w-[14%]'],
              ['Category',    'left', 'w-[11%]'],
              ['CTD',         'right','w-[12%]'],
              ['Committed',   'right','w-[12%]'],
              ['Uncommitted', 'right','w-[12%]'],
              ['EFC',         'right','w-[12%]'],
              ['% of total',  'right','w-[9%]'],
            ].map(([h, align, w]) => (
              <th key={h} className={clx('px-3 py-2.5 text-[10px] font-bold text-white bg-[#5b626e] uppercase tracking-wide', w, `text-${align}`)}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filtered.map((l, idx) => (
            <tr key={l.cost_code_id} className={clx('border-b border-outline-variant/10 hover:bg-blue-50/20 transition-colors', idx % 2 === 0 ? 'bg-white' : 'bg-surface-container-low/30')}>
              <td className="px-3 py-2 font-mono font-bold text-[#5b626e] text-xs">{l.code}</td>
              <td className="px-3 py-2 text-on-surface max-w-0"><span className="block truncate">{l.description}</span></td>
              <td className="px-3 py-2 text-xs text-on-surface-variant">{l.trade}</td>
              <td className="px-3 py-2">
                {l.isCode && (
                  <span className={clx('px-1.5 py-0.5 rounded text-[10px] font-medium', TYPE_COLOURS[l.category] || 'bg-gray-100 text-gray-600')}>
                    {l.category}
                  </span>
                )}
              </td>
              <td className="px-3 py-2 text-right text-xs"><Money v={l.ctd} cls={COL.ctd} of={l.isCode ? { figure: 'ctd', code: l.code } : undefined} /></td>
              <td className="px-3 py-2 text-right text-xs"><Money v={l.committed} cls={COL.committed} of={l.isCode ? { figure: 'committed', code: l.code } : undefined} /></td>
              <td className="px-3 py-2 text-right text-xs"><Money v={l.uncommitted} cls={COL.uncommitted} of={l.isCode ? undefined : { figure: 'uncommitted', element: l.trade }} /></td>
              <td className="px-3 py-2 text-right text-xs"><Money v={l.efc} cls={COL.efc} /></td>
              <td className="px-3 py-2 text-right">
                <div className="flex flex-col items-end gap-1">
                  <span className="text-[10px] tabular-nums text-on-surface-variant">
                    {grandEfc ? ((l.efc / grandEfc) * 100).toFixed(1) : '0'}%
                  </span>
                  <div className="w-12 h-1 bg-gray-100 rounded-full overflow-hidden">
                    <div className="h-full bg-[#5b626e] rounded-full" style={{ width: `${grandEfc ? Math.min((l.efc / grandEfc) * 100, 100) : 0}%` }} />
                  </div>
                </div>
              </td>
            </tr>
          ))}
          {filtered.length === 0 && (
            <tr><td colSpan={9} className="px-4 py-12 text-center text-on-surface-variant text-sm">No cost codes match the current filter.</td></tr>
          )}
          {filtered.length > 0 && (
            <tr className="bg-[#5b626e]/5 border-t-2 border-[#5b626e]/30">
              <td colSpan={4} className="px-3 py-2.5 font-bold text-on-surface text-sm">Total ({codeCount(filtered)} codes)</td>
              <td className="px-3 py-2.5 text-right font-bold text-sm"><Money v={totals.ctd} cls={COL.ctd} /></td>
              <td className="px-3 py-2.5 text-right font-bold text-sm"><Money v={totals.committed} cls={COL.committed} /></td>
              <td className="px-3 py-2.5 text-right font-bold text-sm"><Money v={totals.uncommitted} cls={COL.uncommitted} /></td>
              <td className="px-3 py-2.5 text-right font-bold text-sm text-on-surface">{fmt(totals.efc)}</td>
              <td className="px-3 py-2.5 text-right text-xs font-bold text-on-surface-variant">
                {grandEfc ? ((totals.efc / grandEfc) * 100).toFixed(1) : '100'}%
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  )
}

// ─── By Type ─────────────────────────────────────────────────────────────────
function ByType({ lines }: { lines: Line[] }) {

  const groups = useMemo(() => {
    const m: Record<string, { ctd: number; committed: number; uncommitted: number; efc: number; count: number }> = {}
    lines.forEach(l => {
      const key = l.isCode ? (l.category || 'Unassigned') : UNCOMMITTED
      if (!m[key]) m[key] = { ctd: 0, committed: 0, uncommitted: 0, efc: 0, count: 0 }
      m[key].ctd       += l.ctd
      m[key].committed += l.committed
      m[key].uncommitted += l.uncommitted
      m[key].efc       += l.efc
      m[key].count     += l.isCode ? 1 : 0
    })
    // Every category in use gets a row, so the total always matches the lines
    const known: string[] = [...CATEGORIES]
    const others = Object.keys(m).filter(k => !known.includes(k) && k !== 'Unassigned' && k !== UNCOMMITTED).sort()
    return [...known, ...others, 'Unassigned', UNCOMMITTED]
      .filter(k => m[k])
      .map(k => [k, m[k]] as [string, typeof m[string]])
  }, [lines])

  const totals = useMemo(() => groups.reduce((s, [, v]) => ({
    ctd: s.ctd + v.ctd, committed: s.committed + v.committed,
    uncommitted: s.uncommitted + v.uncommitted, efc: s.efc + v.efc,
  }), { ctd: 0, committed: 0, uncommitted: 0, efc: 0 }), [groups])

  return (
    <table className="w-full text-sm border-collapse">
      <thead className="sticky top-0 z-10">
        <tr>
          {[
            ['Cost type',   'left', 'w-[22%]'],
            ['Codes',       'right','w-16'],
            ['CTD',         'right','w-[16%]'],
            ['Committed',   'right','w-[16%]'],
            ['Uncommitted','right','w-[16%]'],
            ['EFC',         'right','w-[16%]'],
            ['% of EFC',    'right','w-[14%]'],
          ].map(([h, align, w]) => (
            <th key={h} className={clx('px-4 py-2.5 text-[10px] font-bold text-white bg-[#5b626e] uppercase tracking-wide', w, `text-${align}`)}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {groups.map(([category, v]) => (
          <tr key={category} className="border-b border-outline-variant/10 hover:bg-blue-50/20 transition-colors bg-white">
            <td className="px-4 py-3">
              <span className={clx('px-2.5 py-1 rounded text-xs font-semibold', TYPE_COLOURS[category] || 'bg-gray-100 text-gray-600')}>
                {category}
              </span>
            </td>
            <td className="px-4 py-3 text-right text-xs text-on-surface-variant">{category === UNCOMMITTED ? '' : v.count}</td>
            <td className="px-4 py-3 text-right"><Money v={v.ctd} cls={COL.ctd} /></td>
            <td className="px-4 py-3 text-right"><Money v={v.committed} cls={COL.committed} /></td>
            <td className="px-4 py-3 text-right"><Money v={v.uncommitted} cls={COL.uncommitted} /></td>
            <td className="px-4 py-3 text-right font-semibold text-on-surface">{fmt(v.efc)}</td>
            <td className="px-4 py-3 text-right">
              <div className="flex flex-col items-end gap-1.5">
                <span className="text-sm font-semibold tabular-nums text-on-surface">
                  {totals.efc ? ((v.efc / totals.efc) * 100).toFixed(1) : '0'}%
                </span>
                <div className="w-20 h-2 bg-gray-100 rounded-full overflow-hidden">
                  <div className={clx('h-full rounded-full', {
                    Labour:        'bg-blue-400',
                    Materials:     'bg-green-400',
                    Subcontractor: 'bg-amber-400',
                    Indirect:      'bg-gray-400',
                  }[category] || 'bg-[#5b626e]')} style={{ width: `${totals.efc ? Math.min((v.efc / totals.efc) * 100, 100) : 0}%` }} />
                </div>
              </div>
            </td>
          </tr>
        ))}
        <tr className="bg-[#5b626e]/5 border-t-2 border-[#5b626e]/30">
          <td className="px-4 py-2.5 font-bold text-on-surface text-sm">Total</td>
          <td className="px-4 py-2.5 text-right text-xs text-on-surface-variant">{codeCount(lines)}</td>
          <td className="px-4 py-2.5 text-right font-bold text-sm"><Money v={totals.ctd} cls={COL.ctd} /></td>
          <td className="px-4 py-2.5 text-right font-bold text-sm"><Money v={totals.committed} cls={COL.committed} /></td>
          <td className="px-4 py-2.5 text-right font-bold text-sm"><Money v={totals.uncommitted} cls={COL.uncommitted} /></td>
          <td className="px-4 py-2.5 text-right font-bold text-sm text-on-surface">{fmt(totals.efc)}</td>
          <td className="px-4 py-2.5 text-right text-sm font-bold text-on-surface-variant">100%</td>
        </tr>
      </tbody>
    </table>
  )
}

// ─── Main Client ─────────────────────────────────────────────────────────────
export default function EFCBreakdownClient({ lines: codes, elements }: { lines: BreakdownLine[]; elements: BreakdownElement[] }) {
  const [view, setView] = useState<View>('element')

  // Each element's codes, then its Uncommitted from the forecast method
  const lines = useMemo(() => elements.flatMap(e => {
    const rows: Line[] = codes.filter(c => c.trade === e.trade).map(c => ({
      cost_code_id: c.cost_code_id, code: c.code, description: c.description,
      trade: c.trade, category: c.category,
      ctd: c.ctd, committed: c.committed, uncommitted: 0, efc: c.ctd + c.committed, isCode: true,
    }))
    if (e.uncommitted) rows.push({
      cost_code_id: `uncommitted:${e.trade}`, code: '', description: `Uncommitted, ${METHOD_LABELS[e.method].toLowerCase()}`,
      trade: e.trade, category: '',
      ctd: 0, committed: 0, uncommitted: e.uncommitted, efc: e.uncommitted, isCode: false,
    })
    return rows
  }), [codes, elements])

  const totals = useMemo(() => elements.reduce((s, e) => ({
    ctd: s.ctd + e.ctd, committed: s.committed + e.committed,
    uncommitted: s.uncommitted + e.uncommitted, efc: s.efc + e.efc,
  }), { ctd: 0, committed: 0, uncommitted: 0, efc: 0 }), [elements])

  const KPI_ITEMS = [
    { label: 'Total CTD',             value: totals.ctd,       sub: 'posted + accruals + sub recon', colour: 'text-[#5b626e]' },
    { label: 'Total committed',       value: totals.committed, sub: 'orders still to invoice',       colour: 'text-[#856c0b]' },
    { label: 'Uncommitted',           value: totals.uncommitted, sub: 'by forecast method',          colour: 'text-on-surface-variant' },
    { label: 'EFC',                   value: totals.efc,       sub: 'estimate final cost',           colour: 'text-on-surface' },
  ]

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PageHeader
        title="EFC Breakdown"
        subtitle="Estimate final cost · CTD + Committed + Uncommitted · read-only"
      />

      {/* KPI strip */}
      <div className="bg-[#5b626e] px-6 py-3 flex items-center gap-8 flex-shrink-0">
        {KPI_ITEMS.map(({ label, value, sub }) => (
          <div key={label} className="text-white">
            <div className="text-[10px] uppercase tracking-wide opacity-60">{label}</div>
            <div className="text-lg font-bold tabular-nums">{fmt(value)}</div>
            <div className="text-[10px] opacity-50">{sub}</div>
          </div>
        ))}
        <div className="ml-auto flex items-center gap-4 text-white/60">
          <div className="flex items-center gap-1.5 text-[11px]"><span className="w-3 h-2 bg-[#5b626e] border border-white/30 rounded-sm inline-block" /> CTD</div>
          <div className="flex items-center gap-1.5 text-[11px]"><span className="w-3 h-2 bg-[#856c0b] rounded-sm inline-block" /> Committed</div>
          <div className="flex items-center gap-1.5 text-[11px]"><span className="w-3 h-2 bg-gray-400 rounded-sm inline-block" /> Uncommitted</div>
          <div className="flex items-center gap-1.5 text-[11px]"><span className="w-3 h-2 bg-white/80 rounded-sm inline-block" /> EFC</div>
        </div>
      </div>

      {/* View switcher */}
      <div className="bg-white border-b px-6 py-2.5 flex items-center gap-2 flex-shrink-0">
        {(Object.keys(VIEW_LABELS) as View[]).map(v => (
          <button key={v} onClick={() => setView(v)}
            className={clx(
              'px-4 py-1.5 rounded-full text-xs font-semibold border transition-colors',
              view === v
                ? 'bg-[#5b626e] text-white border-[#5b626e]'
                : 'border-outline-variant/40 text-on-surface-variant hover:bg-surface-container-low'
            )}>
            {VIEW_LABELS[v]}
          </button>
        ))}
        <span className="ml-auto text-xs text-on-surface-variant">{codes.length} cost codes</span>
      </div>

      {/* Panel with accent bar */}
      <div className="flex-1 overflow-auto scrollbar-thin">
        <div className="h-1 bg-[#5b626e]" />
        {elements.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64 text-on-surface-variant gap-3">
            <span className="material-symbols-outlined text-4xl opacity-30">table_chart</span>
            <p className="text-sm">No elements set up yet.</p>
            <p className="text-xs opacity-70">Add elements in Settings, then enter costs on the CTD and Committed sheets.</p>
          </div>
        ) : (
          <>
            {view === 'element'  && <ByElement  lines={lines} elements={elements} />}
            {view === 'costcode' && <ByCostCode lines={lines} />}
            {view === 'type'     && <ByType     lines={lines} />}
          </>
        )}
      </div>

      {/* Footer note */}
      <div className="bg-surface-container-low border-t px-6 py-2 text-[11px] text-on-surface-variant flex-shrink-0">
        EFC = Cost to Date + Committed + Uncommitted · Uncommitted follows each element's forecast method, as on the dashboard
      </div>
    </div>
  )
}
