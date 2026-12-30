'use client'
import { useRef, useState, useTransition, useMemo } from 'react'
import { fmt, pct, clx } from '@/lib/utils'
import type { TradeSummary } from '@/lib/calculations'
import { PageHeader } from '@/components/ui'
import { useRouter } from 'next/navigation'
import { useGridNav } from '@/lib/tableUtils'
import GridInput from '@/components/GridInput'
import { useTerms } from '@/lib/termsContext'
import { Figure } from '@/components/Figure'
import type { FigureKey } from '@/lib/buildup'
import Link from 'next/link'

interface Props { trades: TradeSummary[]; projectId: string }

const METHOD_BG: Record<string, string> = {
  prelims:          '#c3e8d3',
  budget_remaining: '#dae2fd',
  forecast_sheet:   '#DEE5B5',
  hard_key:         '#fcf2e2',
}

export default function TradeClient({ trades, projectId }: Props) {
  const terms = useTerms()
  const router = useRouter()
  const [, startTransition] = useTransition()
  const gridNav = useGridNav()

  // ── Local edits (ref = no re-renders per keystroke) ───────────────────────
  type TradeEdit = { vc: number; vna: number; adj: number; method: string; hardKey: number | null }
  const localEdits = useRef<Record<string, Partial<TradeEdit>>>({})
  const [tick, setTick] = useState(0)

  const [methods, setMethods] = useState<Record<string, string>>(() =>
    Object.fromEntries(trades.map(t => [t.id, t.forecastMethod]))
  )

  function getEdit(id: string): TradeEdit {
    const local = localEdits.current[id] || {}
    const t = trades.find(t => t.id === id)!
    return {
      vc:      local.vc      ?? t.valueCertified,
      vna:     local.vna     ?? t.varsNotAgreed,
      adj:     local.adj     ?? t.adjustments,
      method:  methods[id]   ?? t.forecastMethod,
      hardKey: local.hardKey ?? t.forecastHardKey,
    }
  }

  // Fire-and-forget save
  function saveTrade(tradeId: string) {
    const e = getEdit(tradeId)
    fetch(`/api/projects/${projectId}/trades`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tradeId,
        valueCertified: e.vc, varsNotAgreed: e.vna, adjustments: e.adj,
        forecastMethod: e.method, forecastHardKey: e.hardKey,
      }),
    })
  }

  function saveCell(id: string, field: keyof TradeEdit, value: any) {
    localEdits.current[id] = { ...(localEdits.current[id] || {}), [field]: value }
    setTick(t => t + 1)
    saveTrade(id)
  }

  function liveEfc(t: TradeSummary): number {
    const e = getEdit(t.id)
    if (e.method === 'prelims') return t.efc
    if (e.method === 'hard_key' && e.hardKey !== null)
      return t.totalCTD + t.committed + Math.max(0, e.hardKey - t.totalCTD - t.committed)
    if (e.method === 'forecast_sheet') return t.totalCTD + t.committed + t.uncommitted
    return t.totalCTD + t.committed + Math.max(0, t.budget - t.totalCTD - t.committed)
  }

  // Projected final value: the element's share of the adjusted contract sum
  function liveFV(t: TradeSummary): number {
    return t.finalValue
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const totals = useMemo(() => trades.reduce((acc, t) => ({
    budget: acc.budget + t.budget,
    fv: acc.fv + liveFV(t), ctd: acc.ctd + t.totalCTD,
    committed: acc.committed + t.committed, uncommitted: acc.uncommitted + t.uncommitted,
    efc: acc.efc + liveEfc(t), pl: acc.pl + (liveFV(t) - liveEfc(t)),
  }), { budget:0, fv:0, ctd:0, committed:0, uncommitted:0, efc:0, pl:0 }), [tick, trades]) // eslint-disable-line

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PageHeader
        title={terms.cvr}
        subtitle="EFC = Cost to Date + Committed + Uncommitted Forecast · Proj P/L = Proj Value less EFC"
        actions={
          <div className="flex items-center gap-1.5">
            {Object.entries({ 'Prelims Calc': '#c3e8d3', 'Budget Remaining': '#dae2fd', 'Forecast Sheet': '#DEE5B5', 'Hard Key': '#fcf2e2' }).map(([k, bg]) => (
              <span key={k} className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide rounded border border-outline-variant/30"
                style={{ background: bg, color: '#26343d' }}>{k}</span>
            ))}
          </div>
        }
      />

      {/* Totals bar */}
      <div className="flex-shrink-0 border-b border-outline-variant/20 bg-white">
        <div className="flex items-stretch divide-x divide-outline-variant/20">
          {[
            { label: 'Proj Value',   val: totals.fv,          accent: '#5b626e', figure: 'finalValue' as const },
            { label: 'Cost to Date', val: totals.ctd,         accent: '#5b626e', figure: 'ctd' as const },
            { label: 'Committed',    val: totals.committed,   accent: '#5b626e', figure: 'committed' as const },
            { label: 'Uncommitted',  val: totals.uncommitted, accent: '#5b626e', figure: 'uncommitted' as const },
            { label: 'EFC',          val: totals.efc,         accent: '#1a1d23', figure: 'efc' as const },
            { label: 'Proj P/L',     val: totals.pl,          accent: totals.pl >= 0 ? '#0a8a54' : '#c8412a', figure: 'pl' as const },
          ].map(({ label, val, accent, figure }) => (
            <div key={label} className="px-5 py-3 flex-1 bg-surface-container-low/30">
              <div className="text-[9px] font-bold uppercase tracking-widest text-on-surface-variant">{label}</div>
              <div className="text-base font-black tabular-nums mt-0.5" style={{ color: accent }}><Figure figure={figure}>{fmt(val)}</Figure></div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-auto scrollbar-thin">
        <table className="ss-table ss-two-head" style={{ minWidth: 1300 }} onKeyDown={gridNav}>
          <thead>
            <tr>
              <th className="ss-freeze" style={{ textAlign: 'left' }}>Element</th>
              <th></th>
              <th colSpan={4} style={{ background: '#2d5a9a', textAlign: 'center' }}>Value</th>
              <th colSpan={3} style={{ background: '#253f6a', textAlign: 'center' }}>Costs to Date</th>
              <th colSpan={3} style={{ background: '#3a6b4a', textAlign: 'center' }}>EFC Build-Up</th>
              <th colSpan={4} style={{ background: '#7a4a15', textAlign: 'center' }}>Profit / Loss</th>
            </tr>
            <tr>
              <th className="ss-freeze" style={{ textAlign: 'left', width: 150 }}>Name</th>
              <th style={{ width: 140 }}>Method</th>
              <th style={{ textAlign: 'right', width: 110 }}>Budget</th>
              <th style={{ textAlign: 'right', width: 110, background: '#2d5a9a' }}>Val Certified</th>
              <th style={{ textAlign: 'right', width: 110, background: '#2d5a9a' }}>Vars N/A</th>
              <th style={{ textAlign: 'right', width: 110, background: '#2d5a9a' }}>Proj Value</th>
              <th style={{ textAlign: 'right', width: 110, background: '#253f6a' }}>Posted</th>
              <th style={{ textAlign: 'right', width: 110, background: '#253f6a' }}>Accruals</th>
              <th style={{ textAlign: 'right', width: 110, background: '#253f6a' }}>Total CTD</th>
              <th style={{ textAlign: 'right', width: 110, background: '#3a6b4a' }}>Committed</th>
              <th style={{ textAlign: 'right', width: 110, background: '#3a6b4a' }}>Uncommitted</th>
              <th style={{ textAlign: 'right', width: 110, background: '#3a6b4a' }}>EFC</th>
              <th style={{ textAlign: 'right', width: 110, background: '#7a4a15' }}>Proj P/L</th>
              <th style={{ textAlign: 'right', width: 80,  background: '#7a4a15' }}>P/L %</th>
              <th style={{ textAlign: 'right', width: 110, background: '#7a4a15' }}>Left to Spend</th>
              <th style={{ width: 30, background: '#7a4a15' }}></th>
            </tr>
          </thead>
          <tbody>
            {trades.map((t, idx) => {
              const e   = getEdit(t.id)
              const fv  = liveFV(t)
              const efc = liveEfc(t)
              const pl  = fv - efc
              const F = ({ figure, children }: { figure: FigureKey; children: React.ReactNode }) =>
                <Figure figure={figure} element={t.trade}>{children}</Figure>
              const isOver = t.budget > 0 && efc > t.budget

              return (
                <tr key={t.id} data-row={idx}
                  style={isOver ? { background: '#FFF5F5' } : idx % 2 === 1 ? { background: '#fafcff' } : {}}>
                  <td className="ss-freeze" style={{ background: isOver ? '#FFF5F5' : idx % 2 === 1 ? '#fafcff' : '#fff' }}>
                    <div className="ss-cell-ro font-semibold" title={t.trade}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 145 }}>{t.trade}</span>
                    </div>
                  </td>
                  <td style={{ padding: '3px 6px' }}>
                    <div className="flex flex-col gap-1">
                      <select value={e.method}
                        onChange={ev => {
                          const m = ev.target.value
                          setMethods(prev => ({ ...prev, [t.id]: m }))
                          localEdits.current[t.id] = { ...(localEdits.current[t.id] || {}), method: m }
                          setTick(x => x + 1)
                          if (m !== 'hard_key') saveTrade(t.id)
                        }}
                        className="border rounded px-1 py-0.5 text-[10px] font-bold focus:outline-none focus:ring-1 focus:ring-primary uppercase"
                        style={{ background: METHOD_BG[e.method] || '#f6f7f9' }}>
                        <option value="budget_remaining">Budget Remaining</option>
                        <option value="forecast_sheet">Forecast Sheet</option>
                        <option value="hard_key">Hard Key</option>
                        <option value="prelims" disabled={t.trade !== 'Preliminaries'}>Prelims Calc</option>
                      </select>
                      {e.method === 'hard_key' && (
                        <GridInput value={e.hardKey ?? 0}
                          onSave={v => saveCell(t.id, 'hardKey', v)}
                          className="grid-input-sm" />
                      )}
                    </div>
                  </td>
                  <td><div className="ss-cell-ro ss-cell-ro-r"><F figure="budget">{fmt(t.budget)}</F></div></td>
                  <td data-col={0}><GridInput value={e.vc}     onSave={v => saveCell(t.id, 'vc', v)} /></td>
                  <td data-col={1}><GridInput value={e.vna}    onSave={v => saveCell(t.id, 'vna', v)} /></td>
                  <td><div className="ss-cell-total"><F figure="finalValue">{fmt(fv)}</F></div></td>
                  <td><div className="ss-cell-ro ss-cell-ro-r" style={{ color: '#5b626e' }}><F figure="posted">{fmt(t.postedCost)}</F></div></td>
                  <td><div className="ss-cell-ro ss-cell-ro-r" style={{ color: '#5b626e' }}><F figure="accruals">{fmt(t.accruals)}</F></div></td>
                  <td><div className="ss-cell-total"><F figure="ctd">{fmt(t.totalCTD)}</F></div></td>
                  <td><div className="ss-cell-ro ss-cell-ro-r" style={{ color: '#5b626e' }}><F figure="committed">{fmt(t.committed)}</F></div></td>
                  <td>
                    <div className="ss-cell-ro ss-cell-ro-r" style={{ color: '#5b626e' }}>
                      <F figure="uncommitted">{fmt(t.uncommitted)}</F>
                      {e.method === 'prelims' && <span className="ml-1 text-[9px] px-1 rounded font-bold bg-green-100 text-green-800">P</span>}
                    </div>
                  </td>
                  <td><div className="ss-cell-total" style={{ fontWeight: 900, color: '#1a1d23' }}><F figure="efc">{fmt(efc)}</F></div></td>
                  <td><div className="ss-cell-ro ss-cell-ro-r font-bold" style={{ color: pl >= 0 ? '#0a6e44' : '#a23015' }}><F figure="pl">{fmt(pl)}</F></div></td>
                  <td><div className="ss-cell-ro ss-cell-ro-r text-[11px]" style={{ color: pl >= 0 ? '#0a8a54' : '#c8412a' }}>{fv ? pct(pl/fv) : '—'}</div></td>
                  <td><div className="ss-cell-ro ss-cell-ro-r" style={{ color: '#5b626e' }}><F figure="leftToSpend">{fmt(efc - t.totalCTD)}</F></div></td>
                  <td />
                </tr>
              )
            })}
            <tr style={{ background: '#fbfbfc', borderTop: '2px solid #1a1d23' }}>
              <td className="ss-freeze" style={{ background: '#fbfbfc' }}><div className="ss-cell-ro font-bold text-[#1a1d23] uppercase tracking-wide text-[10px]">Portfolio Total</div></td>
              <td />
              <td><div className="ss-cell-ro ss-cell-ro-r font-bold"><Figure figure="budget">{fmt(totals.budget)}</Figure></div></td>
              <td colSpan={2} />
              <td><div className="ss-cell-ro ss-cell-ro-r font-bold"><Figure figure="finalValue">{fmt(totals.fv)}</Figure></div></td>
              <td colSpan={2} />
              <td><div className="ss-cell-ro ss-cell-ro-r font-bold"><Figure figure="ctd">{fmt(totals.ctd)}</Figure></div></td>
              <td><div className="ss-cell-ro ss-cell-ro-r font-bold"><Figure figure="committed">{fmt(totals.committed)}</Figure></div></td>
              <td><div className="ss-cell-ro ss-cell-ro-r font-bold"><Figure figure="uncommitted">{fmt(totals.uncommitted)}</Figure></div></td>
              <td><div className="ss-cell-ro ss-cell-ro-r font-black text-[#1a1d23]"><Figure figure="efc">{fmt(totals.efc)}</Figure></div></td>
              <td><div className="ss-cell-ro ss-cell-ro-r font-bold" style={{ color: totals.pl >= 0 ? '#0a6e44' : '#a23015' }}><Figure figure="pl">{fmt(totals.pl)}</Figure></div></td>
              <td><div className="ss-cell-ro ss-cell-ro-r text-[11px]" style={{ color: totals.pl >= 0 ? '#0a8a54' : '#c8412a' }}>{totals.fv ? pct(totals.pl/totals.fv) : '—'}</div></td>
              <td colSpan={2} />
            </tr>
          </tbody>
        </table>
      </div>

      <div className="px-6 py-2 bg-surface-container-low border-t text-[10px] text-on-surface-variant flex-shrink-0">
        Blue cells are editable · Click any other figure for its build-up · Budget is set on the{' '}
        <Link href={`/${projectId}/budget`} className="text-primary hover:underline">Budget page</Link>
      </div>
    </div>
  )
}
