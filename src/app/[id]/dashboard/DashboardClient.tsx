'use client'
import Link from 'next/link'
import { fmt, pct, clx, marginRag, marginRagSub } from '@/lib/utils'
import type { DashboardKPIs, TradeSummary } from '@/lib/calculations'
import type { HealthIssue } from '@/lib/healthCheck'
import { PageHeader, Panel, SectionTitle, KpiCard, MovCell, RagChip } from '@/components/ui'
import { Figure, sumOf } from '@/components/Figure'
import type { Buildup, FigureKey } from '@/lib/buildup'
import HealthBanner from '@/components/HealthBanner'
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, ReferenceLine, ResponsiveContainer, Area, ComposedChart,
} from 'recharts'

type TrendPoint = {
  label: string
  efc: number
  forecastMargin: number
  totalCtd: number
  totalClaimed: number
}

interface Props {
  kpis: DashboardKPIs
  trades: TradeSummary[]
  projectId: string
  healthIssues: HealthIssue[]
  trendData: TrendPoint[]
  adjustedSum: number
}

function fmtM(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `€${(n / 1_000_000).toFixed(2)}m`
  if (Math.abs(n) >= 1_000)     return `€${(n / 1_000).toFixed(0)}k`
  return `€${Math.round(n)}`
}

function TrendTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null
  return (
    <div style={{
      background: '#fff', border: '0.5px solid #e7e9ee', borderRadius: 8,
      padding: '10px 14px', fontSize: 12, boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
    }}>
      <div style={{ fontWeight: 700, marginBottom: 6, color: '#1a1d23' }}>{label}</div>
      {payload.map((p: any) => (
        <div key={p.dataKey} style={{ display: 'flex', justifyContent: 'space-between', gap: 24, color: p.color, marginBottom: 2 }}>
          <span>{p.name}</span>
          <span style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{fmtM(p.value)}</span>
        </div>
      ))}
    </div>
  )
}

export default function DashboardClient({ kpis, trades, projectId, healthIssues, trendData, adjustedSum }: Props) {
  // Margin is measured on the projected contract sum: adjusted sum plus
  // expected recovery on variations not yet approved (v62)
  const projectedSum   = kpis.projectedSum
  const unapproved     = projectedSum - adjustedSum
  const forecastMargin = kpis.forecastMargin
  const fmPct          = kpis.forecastMarginPct
  const savingsOverrun = forecastMargin - kpis.originalMargin
  const cashPos        = kpis.revenueReceived - kpis.totalPaid
  const overUnder      = kpis.totalClaimed - kpis.actualsTotal
  const rag            = marginRag(fmPct, kpis.originalMargin, projectedSum)

  const hasTrend = trendData.length > 1

  // EFC direction — compare first locked snapshot to current
  const firstSnap  = trendData.length > 1 ? trendData[0] : null
  const efcTrend   = firstSnap ? kpis.efc - firstSnap.efc : 0
  const efcDirUp   = efcTrend > 0 // EFC going up = bad

  function DataRow({ label, curr, prev, bold, accent, pctFmt, figure, local, lowerIsBetter }: {
    label: string; curr: number; prev?: number; bold?: boolean; lowerIsBetter?: boolean
    accent?: 'profit' | 'loss' | 'highlight'; pctFmt?: boolean
    figure?: FigureKey; local?: () => Buildup
  }) {
    const f  = pctFmt ? pct : fmt
    const mv = prev !== undefined ? curr - prev : null
    return (
      <tr style={
        accent === 'highlight' ? { background: '#EEF4FA' } :
        accent === 'profit'    ? { background: '#F0FCE0' } :
        accent === 'loss'      ? { background: '#fbeae6' } : {}
      }>
        <td className={clx('py-2 text-[11px]', bold ? 'font-bold text-on-surface' : 'font-medium text-on-surface-variant')}>{label}</td>
        <td className={clx('py-2 text-right tabular-nums text-[11px]', bold ? 'font-black' : 'font-semibold',
          accent === 'profit' ? 'text-tertiary' : accent === 'loss' ? 'text-error' : 'text-on-surface')}>
          <Figure figure={figure} local={local}>{f(curr)}</Figure>
        </td>
        <td className="py-2 text-right tabular-nums text-[11px] text-on-surface-variant hidden sm:table-cell">
          {prev !== undefined ? f(prev) : '–'}
        </td>
        <td className="py-2 text-right text-[10px] hidden sm:table-cell">
          {mv !== null && mv !== 0 ? <MovCell value={mv} formatted={f(Math.abs(mv))} lowerIsBetter={lowerIsBetter} /> : <span className="text-outline-variant">–</span>}
        </td>
      </tr>
    )
  }

  const WHOLE = 'Whole project'
  const subReconOf = () => sumOf('Sub Recon', WHOLE, [
    ...trades.filter(t => t.subRecon).map((t, i) => [i ? '+' : '', t.trade, t.subRecon] as any),
    ['=', 'Sub Recon', kpis.subReconTotal],
  ], { rule: 'Sub recon on Cost to Date, by element' })
  // Claimed vs certified bar, as shares of the adjusted sum. Pending takes
  // whatever room certified leaves, so a large uncertified claim shows at size.
  const certShare    = adjustedSum > 0 ? Math.min(100, Math.max(0, (kpis.cumulCertified / adjustedSum) * 100)) : 0
  const pendingShare = adjustedSum > 0
    ? Math.min(100 - certShare, Math.max(0, ((kpis.totalClaimed - kpis.cumulCertified) / adjustedSum) * 100)) : 0
  // Element Performance: biggest variance first, so the worst overrun is never off the list
  const SHOWN = 4
  const withVar = trades.filter(t => t.efc > 0).map(t => ({ ...t, variance: t.budget - t.efc }))
  const gains    = withVar.filter(t => t.variance > 0).sort((a, b) => b.variance - a.variance)
  const overruns = withVar.filter(t => t.variance < 0).sort((a, b) => a.variance - b.variance)
  const financialPctOf = () => sumOf('Financial % Complete', WHOLE, [
    ['',  'Actuals incl. Accruals', kpis.actualsTotal, { drill: { figure: 'actuals' } }],
    ['/', 'EFC', kpis.efc, { drill: { figure: 'efc' } }],
    ['=', 'Financial % Complete', kpis.financialPct, { text: pct(kpis.financialPct) }],
  ], { valueText: pct(kpis.financialPct), rule: 'Actual cost over EFC' })
  const marginPctOf = () => sumOf('Forecast Margin %', WHOLE, [
    ['',  'Forecast Margin', forecastMargin, { drill: { figure: 'forecastMargin' } }],
    ['/', 'Projected Contract Sum', projectedSum, { drill: { figure: 'projectedSum' } }],
    ['=', 'Forecast Margin %', fmPct, { text: pct(fmPct) }],
  ], { valueText: pct(fmPct), rule: 'Forecast margin over projected contract sum' })
  const savingsOf = () => sumOf('Savings / (Overrun)', WHOLE, [
    ['',  'Forecast Margin', forecastMargin, { drill: { figure: 'forecastMargin' } }],
    ['-', 'Original Margin', kpis.originalMargin, { drill: { figure: 'originalMargin' } }],
    ['=', 'Savings / (Overrun)', savingsOverrun],
  ], { rule: 'Forecast margin less original margin' })

  function ColHdrs() {
    return (
      <thead>
        <tr className="border-b border-outline-variant/10">
          <th className="py-2 text-[9px] font-bold text-on-surface-variant uppercase tracking-wide text-left">Metric</th>
          <th className="py-2 text-[9px] font-bold text-on-surface-variant uppercase tracking-wide text-right">This period</th>
          <th className="py-2 text-[9px] font-bold text-on-surface-variant uppercase tracking-wide text-right hidden sm:table-cell">Prev</th>
          <th className="py-2 text-[9px] font-bold text-on-surface-variant uppercase tracking-wide text-right hidden sm:table-cell">Δ</th>
        </tr>
      </thead>
    )
  }

  function SubHdr({ label }: { label: string }) {
    return <tr><td colSpan={4} className="pt-3 pb-1 text-[9px] font-black uppercase tracking-widest text-on-surface-variant">{label}</td></tr>
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PageHeader
        title="Dashboard"
        subtitle={kpis.projectName
          ? kpis.projectName + ' · ' + new Date().toLocaleDateString('en-IE', { month: 'long', year: 'numeric' })
          : new Date().toLocaleDateString('en-IE', { month: 'long', year: 'numeric' })}
        actions={<RagChip status={rag} />}
      />

      {healthIssues.length > 0 && (
        <HealthBanner issues={healthIssues} projectId={projectId} />
      )}

      <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4 md:space-y-5 bg-background">

        {/* ── KPI strip ──────────────────────────────────────────────────── */}
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 md:gap-3">
          {unapproved !== 0
            ? <KpiCard label="Projected Contract Sum" value={fmt(projectedSum)} figure="projectedSum"
                sub={`${fmt(adjustedSum)} approved`} />
            : <KpiCard label="Adjusted Contract Sum" value={fmt(adjustedSum)} figure="adjustedSum" />}
          <KpiCard label="Estimated Final Cost"  value={kpis.efc ? fmt(kpis.efc) : '–'} figure="efc" />
          <KpiCard
            label="Forecast Margin"
            figure="forecastMargin"
            value={`${fmt(forecastMargin)} · ${pct(fmPct)}`}
            accent={rag === 'green' ? 'profit' : rag === 'red' ? 'loss' : 'warning'}
            trend={rag === 'green' ? 'up' : rag === 'red' ? 'down' : 'neutral'}
            sub={marginRagSub(fmPct, kpis.originalMargin, projectedSum)} />
          <KpiCard label="Financial % Complete" value={pct(kpis.financialPct)} sub={`${fmt(kpis.actualsTotal)} spent`} local={financialPctOf} />
          <KpiCard
            label="Over / (Under) Claim"
            value={overUnder ? fmt(overUnder) : '–'}
            figure="overUnder"
            accent={overUnder > 0 ? 'loss' : 'default'} />
          {(() => {
            const wip = kpis.cumulCertified - kpis.revenueReceived
            return (
              <KpiCard
                label={wip >= 0 ? 'WIP' : 'Overbilling'}
                value={fmt(Math.abs(wip))}
                figure="wip"
                sub={wip >= 0 ? 'Certified not yet received' : 'Received exceeds certified'}
                accent={wip >= 0 ? 'default' : 'warning'}
              />
            )
          })()}
        </section>

        {/* ── EFC Trend chart ────────────────────────────────────────────── */}
        {hasTrend && (
          <Panel accent="primary">
            <div className="p-4 md:p-5">
              <div className="flex items-start justify-between mb-4 gap-4">
                <div>
                  <SectionTitle>EFC trend</SectionTitle>
                  <p className="text-[10px] text-on-surface-variant mt-0.5">
                    Estimated Final Cost movement across locked periods
                  </p>
                </div>

                {/* Mini summary tiles */}
                <div className="flex gap-3 flex-shrink-0">
                  {firstSnap && (
                    <div className="text-right">
                      <div className="text-[9px] uppercase tracking-wide text-on-surface-variant font-bold">EFC movement</div>
                      <div className={clx('text-sm font-black tabular-nums', efcDirUp ? 'text-error' : 'text-tertiary')}>
                        {efcDirUp ? '+' : ''}{fmtM(efcTrend)}
                      </div>
                      <div className="text-[9px] text-on-surface-variant">since {firstSnap.label}</div>
                    </div>
                  )}
                  <div className="text-right">
                    <div className="text-[9px] uppercase tracking-wide text-on-surface-variant font-bold">Periods locked</div>
                    <div className="text-sm font-black text-on-surface">{trendData.length - 1}</div>
                  </div>
                </div>
              </div>

              <div style={{ height: 240 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={trendData} margin={{ top: 8, right: 16, bottom: 0, left: 50 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f4f8" />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 10, fill: '#5b626e' }}
                      axisLine={{ stroke: '#e7e9ee' }}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={fmtM}
                      tick={{ fontSize: 10, fill: '#5b626e' }}
                      axisLine={false}
                      tickLine={false}
                      width={48}
                    />
                    <Tooltip content={<TrendTooltip />} />
                    <Legend
                      wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
                      formatter={(value) => <span style={{ color: '#5b626e' }}>{value}</span>}
                    />

                    {/* Contract sum reference line */}
                    <ReferenceLine
                      y={adjustedSum}
                      stroke="#1a1d23"
                      strokeDasharray="5 3"
                      strokeWidth={1}
                      label={{ value: 'Contract sum', position: 'insideTopRight', fontSize: 9, fill: '#1a1d23', dy: -4 }}
                    />

                    {/* Shaded area under EFC */}
                    <Area
                      type="monotone"
                      dataKey="efc"
                      name="EFC"
                      stroke="#c8412a"
                      strokeWidth={2.5}
                      fill="#c8412a"
                      fillOpacity={0.06}
                      dot={{ r: 3, fill: '#c8412a', stroke: '#fff', strokeWidth: 1.5 }}
                      activeDot={{ r: 5 }}
                    />

                    {/* CTD line */}
                    <Line
                      type="monotone"
                      dataKey="totalCtd"
                      name="Cost to date"
                      stroke="#1a1d23"
                      strokeWidth={2}
                      dot={{ r: 3, fill: '#1a1d23', stroke: '#fff', strokeWidth: 1.5 }}
                      activeDot={{ r: 5 }}
                      strokeDasharray="0"
                    />

                    {/* Claimed line */}
                    <Line
                      type="monotone"
                      dataKey="totalClaimed"
                      name="Claimed"
                      stroke="#0a8a54"
                      strokeWidth={2}
                      dot={{ r: 3, fill: '#0a8a54', stroke: '#fff', strokeWidth: 1.5 }}
                      activeDot={{ r: 5 }}
                      strokeDasharray="4 2"
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>

              {/* Legend explanation */}
              <div className="flex flex-wrap gap-4 mt-3 text-[10px] text-on-surface-variant">
                <span className="flex items-center gap-1.5">
                  <span style={{ width: 20, height: 2.5, background: '#c8412a', display: 'inline-block', borderRadius: 2 }} />
                  EFC
                </span>
                <span className="flex items-center gap-1.5">
                  <span style={{ width: 20, height: 2, background: '#1a1d23', display: 'inline-block', borderRadius: 2 }} />
                  Cost to date
                </span>
                <span className="flex items-center gap-1.5">
                  <span style={{ width: 20, height: 2, background: '#0a8a54', display: 'inline-block', borderRadius: 2, backgroundImage: 'repeating-linear-gradient(90deg, #0a8a54 0, #0a8a54 4px, transparent 4px, transparent 6px)' }} />
                  Claimed
                </span>
              </div>
            </div>
          </Panel>
        )}

        {/* ── No periods locked yet ───────────────────────────────────────── */}
        {!hasTrend && (
          <Panel accent="outline">
            <div className="p-4 flex items-center gap-4">
              <span className="material-symbols-outlined text-on-surface-variant" style={{ fontSize: 28, opacity: 0.4 }}>timeline</span>
              <div>
                <div className="text-sm font-semibold text-on-surface">EFC trend will appear here</div>
                <div className="text-[11px] text-on-surface-variant mt-0.5">
                  Lock a period on Period History to track EFC movement.
                </div>
              </div>
            </div>
          </Panel>
        )}

        {/* ── Earned Value panel ────────────────────────────────────────── */}
        {(kpis.cumulCertified > 0 || kpis.actualsTotal > 0) && (() => {
          const ev   = kpis.cumulCertified          // Earned Value = cumulative certified
          const ac   = kpis.actualsTotal            // Actual Cost to date
          const pv   = adjustedSum * kpis.financialPct // Planned Value proxy
          const cv   = ev - ac                      // Cost Variance
          const sv   = ev - pv                      // Schedule Variance
          const cpi  = ac > 0 ? ev / ac : null
          const spi  = pv > 0 ? ev / pv : null

          // Profit earned = projected margin % × certified value to date
          // This is the portion of the forecast profit that has been "earned" through certified work
          const projMarginPct  = projectedSum > 0 ? forecastMargin / projectedSum : 0
          const profitEarned   = ev * projMarginPct
          const profitGood     = profitEarned >= 0
          const cvGood         = cv >= 0
          const svGood         = sv >= 0

          return (
            <Panel accent={cvGood ? 'primary' : 'error'}>
              <div className="p-4 md:p-5">
                <div className="flex items-center justify-between mb-3">
                  <SectionTitle>Earned Value: Profit to Date</SectionTitle>
                  <div className={clx('px-2.5 py-1 rounded text-[11px] font-bold',
                    profitGood ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800')}>
                    {profitGood ? '▲ Profitable' : '▼ Loss position'}
                  </div>
                </div>

                {/* Main EV figures */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
                  {[
                    { label: 'Certified to date',  val: fmt(ev),           sub: 'Cumulative certified',             col: 'text-on-surface', figure: 'certified' as FigureKey },
                    { label: 'Cost to date',        val: fmt(ac),           sub: 'Actual cost incurred',             col: 'text-on-surface', figure: 'actuals' as FigureKey },
                    { label: 'Profit earned',       val: fmt(profitEarned), sub: `${pct(projMarginPct)} margin × certified`, col: profitGood ? 'text-tertiary' : 'text-error',
                      local: () => sumOf('Profit earned', WHOLE, [
                        ['',  'Cumulative Certified', ev, { drill: { figure: 'certified' } }],
                        ['x', 'Forecast margin %', projMarginPct, { text: pct(projMarginPct), local: marginPctOf() }],
                        ['=', 'Profit earned', profitEarned],
                      ], { rule: 'Certified to date x forecast margin %' }) },
                    { label: 'CPI',                 val: cpi ? cpi.toFixed(2) : '—',
                      local: cpi ? () => sumOf('CPI', WHOLE, [
                        ['',  'Cumulative Certified', ev, { drill: { figure: 'certified' } }],
                        ['/', 'Actuals incl. Accruals', ac, { drill: { figure: 'actuals' } }],
                        ['=', 'CPI', cpi, { text: cpi.toFixed(2) }],
                      ], { valueText: cpi.toFixed(2), rule: 'Certified over actual cost' }) : undefined,
                      sub: cpi ? (cpi >= 1 ? 'Cost efficient' : 'Cost overrun') : 'No cost data',
                      col: !cpi ? 'text-on-surface-variant' : cpi >= 1 ? 'text-tertiary' : 'text-error' },
                  ].map(k => (
                    <div key={k.label} className="bg-surface-container-low p-4 flex flex-col justify-between h-20">
                      <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">{k.label}</span>
                      <div>
                        <span className={`text-2xl font-black tabular-nums tracking-tight ${k.col}`}><Figure figure={(k as any).figure} local={(k as any).local}>{k.val}</Figure></span>
                        <div className="text-[10px] font-bold text-on-surface-variant mt-0.5">{k.sub}</div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Variance bars */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between text-[10px] mb-1 font-bold uppercase text-on-surface-variant">
                      <span>Cost Variance (EV − AC)</span>
                      <span style={{ color: cvGood ? '#0a6e44' : '#a23015' }}><Figure local={() => sumOf('Cost Variance', WHOLE, [
                        ['',  'Cumulative Certified', ev, { drill: { figure: 'certified' } }],
                        ['-', 'Actuals incl. Accruals', ac, { drill: { figure: 'actuals' } }],
                        ['=', 'Cost Variance', cv],
                      ], { rule: 'Certified less actual cost' })}>{fmt(cv)}</Figure></span>
                    </div>
                    <div style={{ height: 6, background: '#e7e9ee', borderRadius: 3, overflow: 'hidden' }}>
                      <div style={{
                        height: '100%', borderRadius: 3,
                        background: cvGood ? '#0a8a54' : '#c8412a',
                        width: `${Math.min(100, ev > 0 ? Math.abs(cv) / ev * 100 : 0)}%`,
                        marginLeft: cvGood ? 0 : 'auto',
                      }} />
                    </div>
                    <div className="text-[9px] text-on-surface-variant mt-1">
                      {cvGood ? 'Spending less than value earned' : 'Spending more than value earned'}
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] mb-1 font-bold uppercase text-on-surface-variant">
                      <span>Schedule Variance (EV − PV)</span>
                      <span style={{ color: svGood ? '#0a6e44' : '#a23015' }}><Figure local={() => sumOf('Schedule Variance', WHOLE, [
                        ['',  'Cumulative Certified', ev, { drill: { figure: 'certified' } }],
                        ['-', 'Planned value', pv, { note: `Adjusted Contract Sum x ${pct(kpis.financialPct)} financially complete`, local: financialPctOf() }],
                        ['=', 'Schedule Variance', sv],
                      ], { rule: 'Certified less planned value' })}>{fmt(sv)}</Figure></span>
                    </div>
                    <div style={{ height: 6, background: '#e7e9ee', borderRadius: 3, overflow: 'hidden' }}>
                      <div style={{
                        height: '100%', borderRadius: 3,
                        background: svGood ? '#0a8a54' : '#c8412a',
                        width: `${Math.min(100, pv > 0 ? Math.abs(sv) / pv * 100 : 0)}%`,
                      }} />
                    </div>
                    <div className="text-[9px] text-on-surface-variant mt-1">
                      SPI {spi ? spi.toFixed(2) : '—'} · {svGood ? 'Ahead of planned spend profile' : 'Behind planned spend profile'}
                    </div>
                  </div>
                </div>

                <p className="text-[10px] text-on-surface-variant mt-3">
                  Profit earned = projected margin % ({pct(projMarginPct)}) × cumulative certified · CPI = certified ÷ actual cost · SPI = certified ÷ planned value
                </p>
              </div>
            </Panel>
          )
        })()}


        <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 md:gap-5 items-start">

          {/* Financial Position */}
          <Panel accent="primary">
            <div className="p-4 md:p-5">
              <SectionTitle action={<RagChip status={rag} />}>Financial Position</SectionTitle>
              <p className="text-[10px] text-on-surface-variant mb-3">Read-only. Edit on the relevant input sheets.</p>
              <div className="overflow-x-auto -mx-1">
                <table className="w-full min-w-[280px]">
                  <ColHdrs />
                  <tbody className="divide-y divide-outline-variant/5">
                    <SubHdr label="Contract" />
                    <DataRow label="Original Contract Sum" curr={kpis.contractSum} figure="contractSum" />
                    <DataRow label="Approved Variations"   curr={kpis.approvedVars} figure="approvedVars" />
                    <DataRow label="Adjusted Contract Sum" curr={adjustedSum}        bold accent="highlight" figure="adjustedSum" />
                    <DataRow label="Expected, Not Yet Approved" curr={unapproved} figure="expectedUnapproved" />
                    <DataRow label="Projected Contract Sum" curr={projectedSum}      bold accent="highlight" figure="projectedSum" />
                    <SubHdr label="Forecast" />
                    <DataRow label="Estimated Final Cost"  curr={kpis.efc}           prev={kpis.prevEfc} figure="efc" lowerIsBetter />
                    <DataRow label="Forecast Margin (€)"   curr={forecastMargin}     prev={kpis.prevForecastMargin} bold accent={forecastMargin >= 0 ? 'profit' : 'loss'} figure="forecastMargin" />
                    <DataRow label="Forecast Margin (%)"   curr={fmPct}              pctFmt local={marginPctOf} />
                    <SubHdr label="vs Budget" />
                    <DataRow label="Original Budget"        curr={kpis.originalBudget} figure="originalBudget" />
                    <DataRow label="Original Margin"        curr={kpis.originalMargin} figure="originalMargin" />
                    <DataRow label="Savings / (Overrun)"    curr={savingsOverrun}      bold accent={savingsOverrun >= 0 ? 'profit' : 'loss'} local={savingsOf} />
                  </tbody>
                </table>
              </div>
            </div>
          </Panel>

          {/* Progress Claims & Cash */}
          <Panel accent="error">
            <div className="p-4 md:p-5">
              <SectionTitle>Progress Claims & Cash</SectionTitle>
              <p className="text-[10px] text-on-surface-variant mb-3">Update on the Value / Claims sheet.</p>

              <div className="mb-4">
                <div className="flex justify-between text-[10px] mb-1.5 font-bold uppercase text-on-surface-variant">
                  <span>Cumulative Claimed</span>
                  <span className="tabular-nums"><Figure figure="claimed">{fmt(kpis.totalClaimed)}</Figure> / <Figure figure="adjustedSum">{fmt(adjustedSum)}</Figure></span>
                </div>
                <div className="w-full bg-surface-container h-2 overflow-hidden flex rounded-full">
                  <div className="bg-tertiary h-full"
                    style={{ width: `${certShare}%` }} />
                  <div className="bg-primary h-full opacity-40"
                    style={{ width: `${pendingShare}%` }} />
                </div>
                <div className="mt-1.5 flex gap-4 text-[9px] uppercase font-bold text-on-surface-variant">
                  <div className="flex items-center gap-1.5"><span className="w-2 h-2 bg-tertiary inline-block rounded-full" />Certified</div>
                  <div className="flex items-center gap-1.5"><span className="w-2 h-2 bg-primary opacity-40 inline-block rounded-full" />Pending</div>
                </div>
              </div>

              <div className="overflow-x-auto -mx-1">
                <table className="w-full min-w-[280px]">
                  <ColHdrs />
                  <tbody className="divide-y divide-outline-variant/5">
                    <SubHdr label="Applications & Certs" />
                    <DataRow label="Total Claimed"          curr={kpis.totalClaimed}   prev={kpis.prevTotalClaimed} figure="claimed" />
                    <DataRow label="Cumul. Certified"       curr={kpis.cumulCertified}  bold figure="certified" />
                    <SubHdr label="WIP / Cash Position" />
                    <DataRow label="Retention held by employer" curr={kpis.employerRetention} figure="employerRetention" />
                    <DataRow label="Retention held vs subs"     curr={-kpis.subRetentionHeld} figure="subRetention" />
                    <DataRow label="Net retention position"     curr={kpis.employerRetention - kpis.subRetentionHeld} bold figure="netRetention"
                      accent={kpis.employerRetention - kpis.subRetentionHeld >= 0 ? 'profit' : 'loss'} />
                    <DataRow label="Revenue Received"       curr={kpis.revenueReceived} figure="received" />
                    <DataRow label="Total Paid"             curr={kpis.totalPaid} figure="paid" />
                    <DataRow label="Cash Position"          curr={cashPos} prev={kpis.prevCashPosition} bold accent={cashPos >= 0 ? 'profit' : 'loss'} figure="cashPosition" />
                    {(() => {
                      const wip         = kpis.cumulCertified - kpis.revenueReceived
                      const wipGood     = wip >= 0   // positive = money owed to us (normal)
                      return (
                        <>
                          <DataRow
                            label={wip >= 0 ? 'WIP (certified not received)' : 'Overbilling (received > certified)'}
                            curr={Math.abs(wip)}
                            figure="wip"
                            bold
                            accent={wipGood ? 'profit' : 'highlight'}
                          />
                        </>
                      )
                    })()}
                    <SubHdr label="Cost Analysis" />
                    <DataRow label="Posted Costs"           curr={kpis.postedCostTotal} figure="posted" />
                    <DataRow label="Accruals"               curr={kpis.accrualsTotal} figure="accruals" />
                    {kpis.subReconTotal !== 0 && (
                      <DataRow label="Sub Recon"            curr={kpis.subReconTotal} local={subReconOf} />
                    )}
                    <DataRow label="Actuals incl. Accruals" curr={kpis.actualsTotal}    bold figure="actuals" />
                    <DataRow label="Financial % Complete"   curr={kpis.financialPct}    pctFmt local={financialPctOf} />
                    <DataRow label="Over / (Under) Claim"   curr={overUnder} prev={kpis.prevOverUnder} bold accent={overUnder > 0 ? 'loss' : 'profit'} figure="overUnder" lowerIsBetter />
                  </tbody>
                </table>
              </div>
            </div>
          </Panel>

          {/* Trade Performance + Programme */}
          <div className="flex flex-col gap-4">
            <Panel accent="amber">
              <div className="p-4 md:p-5">
                <SectionTitle>Element Performance</SectionTitle>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
                  <div>
                    <h4 className="text-[9px] font-black text-tertiary uppercase tracking-widest mb-2">Profit positions</h4>
                    <div className="space-y-1.5">
                      {gains.slice(0, SHOWN).map(t => (
                        <div key={t.trade} className="flex items-center justify-between p-2 rounded-sm" style={{ background: '#F0FCE0' }}>
                          <span className="text-[11px] font-bold uppercase truncate mr-2">{t.trade}</span>
                          <span className="text-[11px] font-black tabular-nums text-tertiary flex-shrink-0"><Figure figure="budgetVariance" element={t.trade}>+{fmt(t.budget - t.efc)}</Figure></span>
                        </div>
                      ))}
                      {gains.length === 0 && (
                        <p className="text-[10px] text-on-surface-variant text-center py-2">No profit positions</p>
                      )}
                      {gains.length > SHOWN && (
                        <Link href={`/${projectId}/trade`} className="block text-[10px] text-primary text-center pt-1 hover:underline">
                          {gains.length - SHOWN} more, {fmt(gains.slice(SHOWN).reduce((s, t) => s + t.variance, 0))}
                        </Link>
                      )}
                    </div>
                  </div>
                  <div>
                    <h4 className="text-[9px] font-black text-error uppercase tracking-widest mb-2">Overrun positions</h4>
                    <div className="space-y-1.5">
                      {overruns.slice(0, SHOWN).map(t => (
                        <div key={t.trade} className="flex items-center justify-between p-2 rounded-sm" style={{ background: '#fbeae6' }}>
                          <span className="text-[11px] font-bold uppercase truncate mr-2">{t.trade}</span>
                          <span className="text-[11px] font-black tabular-nums text-error flex-shrink-0"><Figure figure="budgetVariance" element={t.trade}>{fmt(t.budget - t.efc)}</Figure></span>
                        </div>
                      ))}
                      {overruns.length === 0 && (
                        <p className="text-[10px] text-on-surface-variant text-center py-2">No overruns</p>
                      )}
                      {overruns.length > SHOWN && (
                        <Link href={`/${projectId}/trade`} className="block text-[10px] text-primary text-center pt-1 hover:underline">
                          {overruns.length - SHOWN} more, {fmt(overruns.slice(SHOWN).reduce((s, t) => s + t.variance, 0))}
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </Panel>

            <Panel accent="outline">
              <div className="p-4">
                <SectionTitle>Programme</SectionTitle>
                <div className="grid grid-cols-2 gap-3">
                  {(() => {
                    const fmtDate = (d: string | null) => d
                      ? new Date(d).toLocaleDateString('en-IE', { day: '2-digit', month: 'short', year: '2-digit' }).replace(/ /g, '-')
                      : '\u2013'
                    const wk = 7 * 24 * 60 * 60 * 1000
                    const now = Date.now()
                    const start  = kpis.revisedStart  ? new Date(kpis.revisedStart).getTime()  : null
                    const finish = kpis.revisedFinish ? new Date(kpis.revisedFinish).getTime() : null
                    const elapsed   = start  !== null ? Math.max(0, Math.floor((now - start) / wk))    : null
                    const remaining = finish !== null ? Math.max(0, Math.ceil((finish - now) / wk))    : null
                    return [
                      ['Revised Start',  fmtDate(kpis.revisedStart)],
                      ['Revised Finish', fmtDate(kpis.revisedFinish)],
                      ['Wks Elapsed',    elapsed   !== null ? String(elapsed)   : '\u2013'],
                      ['Wks Remaining',  remaining !== null ? String(remaining) : '\u2013'],
                    ]
                  })().map(([label, value]) => (
                    <div key={label}>
                      <div className="text-[9px] uppercase font-bold text-on-surface-variant tracking-wide">{label}</div>
                      <div className="text-sm font-black text-on-surface mt-0.5">{value}</div>
                    </div>
                  ))}
                </div>
              </div>
            </Panel>
          </div>

        </section>
      </div>
    </div>
  )
}
