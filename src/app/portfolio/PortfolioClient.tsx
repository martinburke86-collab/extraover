'use client'
import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { fmt, clx, marginRag, MARGIN_RAG, type MarginRag } from '@/lib/utils'
import DemoProjectButton from '@/components/DemoProjectButton'
import RestoreBackupButton from '@/components/RestoreBackupButton'

type Issue = { id: string; severity: 'error' | 'warning' | 'info'; title: string; href?: string }

type ProjectSummary = {
  id: string
  name: string
  code: string
  client: string
  contractSum: number
  approvedVars: number
  originalMargin: number
  efc: number
  adjustedSum: number
  forecastMargin: number
  forecastPct: number
  totalCtd: number
  cashPosition: number
  periodLabel: string
  issueCount: number
  errorCount: number
  issues: Issue[]
}

type Filter = 'all' | 'loss' | 'below' | 'ontrack' | 'flags'

type Status = MarginRag | 'none'

// Shared margin rule from utils; 'none' until the project has an EFC
function rag(p: ProjectSummary): Status {
  if (!(p.efc > 0)) return 'none'
  return marginRag(p.forecastPct, p.originalMargin, p.adjustedSum)
}

const RAG_COLOURS: Record<Status, { dot: string; text: string; label: string }> = {
  green: { dot: MARGIN_RAG.green.colour, text: MARGIN_RAG.green.text, label: MARGIN_RAG.green.label },
  amber: { dot: MARGIN_RAG.amber.colour, text: MARGIN_RAG.amber.text, label: MARGIN_RAG.amber.label },
  red:   { dot: MARGIN_RAG.red.colour,   text: MARGIN_RAG.red.text,   label: MARGIN_RAG.red.label },
  none:  { dot: '#8b93a1',               text: '#5b626e',             label: 'No data' },
}

function Dot({ status }: { status: Status }) {
  return (
    <span style={{
      width: 10, height: 10, borderRadius: '50%',
      background: RAG_COLOURS[status].dot,
      display: 'inline-block', flexShrink: 0,
    }} />
  )
}

export default function PortfolioClient({ summaries, canManageUsers = false }: { summaries: ProjectSummary[]; canManageUsers?: boolean }) {
  const router = useRouter()
  const [filter, setFilter] = useState<Filter>('all')
  const [expandedFlags, setExpandedFlags] = useState(false)
  const [sort, setSort] = useState<'name' | 'margin' | 'efc' | 'flags'>('name')
  const [view, setView] = useState<'table' | 'cards'>('table')
  const [sortDir, setSortDir] = useState<1 | -1>(1)

  function setSort2(col: typeof sort) {
    if (sort === col) setSortDir(d => d === 1 ? -1 : 1)
    else { setSort(col); setSortDir(1) }
  }

  // Portfolio totals
  const totals = useMemo(() => ({
    portfolioValue: summaries.reduce((s, p) => s + p.adjustedSum, 0),
    totalEfc:       summaries.reduce((s, p) => s + p.efc,         0),
    totalMargin:    summaries.reduce((s, p) => s + p.forecastMargin, 0),
    totalCtd:       summaries.reduce((s, p) => s + p.totalCtd,    0),
    inProfit:       summaries.filter(p => p.forecastPct >= 0 && p.efc > 0).length,
    atRisk:         summaries.filter(p => p.forecastPct < 0  && p.efc > 0).length,
    totalFlags:     summaries.reduce((s, p) => s + p.issueCount,  0),
    totalErrors:    summaries.reduce((s, p) => s + p.errorCount,  0),
  }), [summaries])

  const weightedMarginPct = totals.portfolioValue
    ? totals.totalMargin / totals.portfolioValue : 0

  // All red flags across all projects
  const allFlags = useMemo(() =>
    summaries.flatMap(p =>
      p.issues
        .filter(i => i.severity === 'error' || i.severity === 'warning')
        .map(i => ({ ...i, projectName: p.name, projectId: p.id }))
    ), [summaries])

  // Filter + sort
  const filtered = useMemo(() => {
    let list = [...summaries]
    if (filter === 'loss')    list = list.filter(p => rag(p) === 'red')
    if (filter === 'below')   list = list.filter(p => rag(p) === 'amber')
    if (filter === 'ontrack') list = list.filter(p => rag(p) === 'green')
    if (filter === 'flags')  list = list.filter(p => p.errorCount > 0)
    list.sort((a, b) => {
      let v = 0
      if (sort === 'name')   v = a.name.localeCompare(b.name)
      if (sort === 'margin') v = a.forecastPct - b.forecastPct
      if (sort === 'efc')    v = a.efc - b.efc
      if (sort === 'flags')  v = a.issueCount - b.issueCount
      return v * sortDir
    })
    return list
  }, [summaries, filter, sort, sortDir])

  function SortTh({ col, label, right }: { col: typeof sort; label: string; right?: boolean }) {
    const active = sort === col
    return (
      <th
        onClick={() => setSort2(col)}
        style={{ cursor: 'pointer', userSelect: 'none', textAlign: right ? 'right' : 'left',
          padding: '9px 12px', fontSize: 10, fontWeight: 500, color: active ? '#1a1d23' : '#5b626e',
          textTransform: 'uppercase', letterSpacing: '0.07em',
          background: '#f8f9fb', borderBottom: '0.5px solid #e7e9ee',
          whiteSpace: 'nowrap' }}>
        {label} {active ? (sortDir === 1 ? '↑' : '↓') : ''}
      </th>
    )
  }

  return (
    <div style={{ minHeight: '100vh', background: '#f4f6f9', fontFamily: 'var(--font-sans)' }}>

      {/* Top bar */}
      <div style={{ background: '#1a1d23', padding: '14px 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <img src="/logo.png" alt="ExtraOver" style={{ width: 110, height: 'auto', filter: 'invert(1) brightness(2)' }} />
          <div style={{ width: 1, height: 18, background: 'rgba(255,255,255,0.2)' }} />
          <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)', letterSpacing: '0.06em' }}>Portfolio Overview</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)' }}>
            {summaries.length} project{summaries.length !== 1 ? 's' : ''} · {new Date().toLocaleDateString('en-IE', { month: 'long', year: 'numeric' })}
          </span>
          {canManageUsers && (
            <a href="/admin/users"
              className="text-xs font-medium px-3.5 py-1.5 rounded-md text-white/80 hover:text-white hover:bg-white/10 transition-colors flex items-center gap-1.5">
              <span className="material-symbols-outlined" style={{ fontSize: 15 }}>admin_panel_settings</span>
              Manage users
            </a>
          )}
          <RestoreBackupButton />
          <DemoProjectButton />
          <button
            onClick={() => router.push('/setup')}
            style={{ fontSize: 12, padding: '6px 14px', borderRadius: 6,
              background: '#0a8a54', border: 'none', color: '#fff', cursor: 'pointer', fontWeight: 500 }}>
            + New project
          </button>
        </div>
      </div>

      <div style={{ padding: '24px 32px' }}>

        {/* Portfolio KPI strip */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 20 }}>
          {[
            { label: 'Portfolio value',   val: fmt(totals.portfolioValue), sub: `${summaries.length} projects`, col: '' },
            { label: 'Total EFC',         val: fmt(totals.totalEfc),        sub: 'estimate final cost',          col: '' },
            { label: 'Forecast margin',   val: fmt(totals.totalMargin),
              sub: `${(weightedMarginPct * 100).toFixed(1)}% weighted avg`,
              col: totals.totalMargin >= 0 ? '#0a6e44' : '#791F1F' },
            { label: 'Projects in profit',val: `${totals.inProfit} / ${summaries.length}`,
              sub: totals.atRisk > 0 ? `${totals.atRisk} forecasting a loss` : 'all in profit',
              col: totals.atRisk > 0 ? MARGIN_RAG.red.text : MARGIN_RAG.green.text },
            { label: 'Red flags',         val: String(totals.totalFlags),
              sub: totals.totalErrors > 0 ? `${totals.totalErrors} critical` : 'no critical issues',
              col: totals.totalErrors > 0 ? '#791F1F' : '#0a6e44' },
          ].map(k => (
            <div key={k.label} style={{ background: '#fff', border: '0.5px solid #e7e9ee',
              borderRadius: 10, padding: '12px 14px' }}>
              <div style={{ fontSize: 10, color: '#5b626e', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6 }}>{k.label}</div>
              <div style={{ fontSize: 20, fontWeight: 500, color: k.col || '#1a1a1a' }}>{k.val}</div>
              <div style={{ fontSize: 11, color: '#8b93a1', marginTop: 3 }}>{k.sub}</div>
            </div>
          ))}
        </div>

        {/* Red flags strip */}
        {allFlags.length > 0 && (
          <div style={{ background: '#FEF2F2', border: '0.5px solid #FECACA', borderRadius: 8,
            padding: '10px 14px', marginBottom: 20 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
              <span style={{ color: '#a23015', fontSize: 13, marginTop: 1, flexShrink: 0 }}>⚑</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 12, fontWeight: 500, color: '#a23015', marginBottom: 6 }}>
                  Portfolio flags requiring attention · {allFlags.length} issue{allFlags.length !== 1 ? 's' : ''} across {new Set(allFlags.map(f => f.projectId)).size} project{new Set(allFlags.map(f => f.projectId)).size !== 1 ? 's' : ''}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {(expandedFlags ? allFlags : allFlags.slice(0, 8)).map((f, i) => (
                    <button
                      key={i}
                      onClick={() => router.push(`/${f.projectId}/${f.href || 'dashboard'}`)}
                      style={{ fontSize: 11, padding: '2px 9px', borderRadius: 20,
                        background: f.severity === 'error' ? '#fbeae6' : '#FEF3C7',
                        color: f.severity === 'error' ? '#a23015' : '#b6740a',
                        border: 'none', cursor: 'pointer', fontWeight: 500 }}>
                      {f.projectName.split(' ').slice(0, 3).join(' ')} — {f.title}
                    </button>
                  ))}
                  {allFlags.length > 8 && (
                    <button
                      onClick={() => setExpandedFlags(e => !e)}
                      style={{ fontSize: 11, padding: '2px 9px', borderRadius: 20,
                        background: 'none', border: '0.5px solid #FECACA',
                        color: '#a23015', cursor: 'pointer' }}>
                      {expandedFlags ? 'Show less' : `+${allFlags.length - 8} more`}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* View toggle */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10 }}>
          <div style={{ display: 'inline-flex', background: '#f1f2f5', borderRadius: 9999, padding: 3 }}>
            {(['table', 'cards'] as const).map(m => (
              <button key={m} onClick={() => setView(m)}
                style={{ fontSize: 11, fontWeight: 600, padding: '4px 14px', borderRadius: 9999, border: 'none',
                  cursor: 'pointer', textTransform: 'capitalize',
                  background: view === m ? '#fff' : 'transparent',
                  color: view === m ? '#1a1d23' : '#5b626e',
                  boxShadow: view === m ? '0 1px 2px rgba(0,0,0,0.08)' : 'none' }}>
                {m}
              </button>
            ))}
          </div>
        </div>

        {/* Card view */}
        {view === 'cards' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 14, marginBottom: 20 }}>
            {filtered.map(s2 => {
              const status = rag(s2)
              const rc = RAG_COLOURS[status]
              return (
                <div key={s2.id} onClick={() => router.push(`/${s2.id}/dashboard`)}
                  style={{ background: '#fff', border: '1px solid #e7e9ee', borderRadius: 12, padding: '16px 16px 14px',
                    cursor: 'pointer', transition: 'box-shadow 0.15s, transform 0.15s' }}
                  onMouseEnter={e => { e.currentTarget.style.boxShadow = '0 4px 14px rgba(26,29,35,0.08)' }}
                  onMouseLeave={e => { e.currentTarget.style.boxShadow = 'none' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 600, color: '#1a1d23', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s2.name}</div>
                      <div style={{ fontSize: 10.5, color: '#8b93a1', fontFamily: "'IBM Plex Mono', monospace", marginTop: 2 }}>
                        {s2.code} · {s2.client || '\u2013'}
                      </div>
                    </div>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 10, fontWeight: 700,
                      padding: '3px 9px', borderRadius: 9999, background: '#fbfbfc', border: '1px solid #eef0f3',
                      color: rc.text, whiteSpace: 'nowrap' }}>
                      <Dot status={status} /> {rc.label}
                    </span>
                  </div>
                  <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.015em', color: '#1a1d23', margin: '10px 0 2px' }}>
                    {fmt(s2.adjustedSum || s2.contractSum)}
                  </div>
                  <div style={{ fontSize: 10.5, color: '#8b93a1', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 12 }}>
                    Adjusted contract sum
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8,
                    borderTop: '1px solid #f1f2f5', paddingTop: 10 }}>
                    {[
                      { k: 'Margin', v: `${(s2.forecastPct * 100).toFixed(1)}%`,
                        c: s2.forecastMargin >= 0 ? '#0a6e44' : '#a23015' },
                      { k: 'CTD', v: s2.totalCtd > 0 ? fmt(s2.totalCtd) : '\u2013', c: '#1a1d23' },
                      { k: 'Cash', v: s2.cashPosition !== 0 ? fmt(s2.cashPosition) : '\u2013',
                        c: s2.cashPosition >= 0 ? '#1a1d23' : '#a23015' },
                    ].map(m => (
                      <div key={m.k}>
                        <div style={{ fontSize: 9.5, color: '#8b93a1', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{m.k}</div>
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: m.c, fontVariantNumeric: 'tabular-nums', marginTop: 2 }}>{m.v}</div>
                      </div>
                    ))}
                  </div>
                  {s2.issueCount > 0 && (
                    <div style={{ marginTop: 10, fontSize: 10.5, fontWeight: 600,
                      color: s2.errorCount > 0 ? '#a23015' : '#b6740a' }}>
                      ⚑ {s2.issueCount} flag{s2.issueCount !== 1 ? 's' : ''}{s2.errorCount > 0 ? ` · ${s2.errorCount} critical` : ''}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {/* Filter + table */}
        <div style={{ background: '#fff', border: '0.5px solid #e7e9ee', borderRadius: 10, overflow: 'hidden' }}>

          {/* Table header */}
          <div style={{ padding: '12px 16px', borderBottom: '0.5px solid #e7e9ee',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 11, fontWeight: 500, color: '#5b626e', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
              All projects
            </span>
            <div style={{ display: 'flex', gap: 5 }}>
              {([['all', 'All'], ['ontrack', MARGIN_RAG.green.label], ['below', MARGIN_RAG.amber.label], ['loss', MARGIN_RAG.red.label], ['flags', 'Critical flags']] as [Filter, string][]).map(([f, label]) => (
                <button key={f} onClick={() => setFilter(f)}
                  style={{ fontSize: 11, padding: '4px 11px', borderRadius: 20, border: '0.5px solid',
                    borderColor: filter === f ? '#1a1d23' : '#aeb4bf',
                    background: filter === f ? '#1a1d23' : 'none',
                    color: filter === f ? '#fff' : '#5b626e',
                    cursor: 'pointer' }}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 900, display: view === 'cards' ? 'none' : undefined }}>
              <thead>
                <tr>
                  <SortTh col="name"   label="Project" />
                  <th style={{ padding: '9px 12px', fontSize: 10, fontWeight: 500, color: '#5b626e',
                    textTransform: 'uppercase', letterSpacing: '0.07em', background: '#f8f9fb',
                    borderBottom: '0.5px solid #e7e9ee', textAlign: 'right' }}>Status</th>
                  <th style={{ padding: '9px 12px', fontSize: 10, fontWeight: 500, color: '#5b626e',
                    textTransform: 'uppercase', letterSpacing: '0.07em', background: '#f8f9fb',
                    borderBottom: '0.5px solid #e7e9ee', textAlign: 'right' }}>Contract sum</th>
                  <SortTh col="efc"    label="EFC"    right />
                  <SortTh col="margin" label="Forecast margin" right />
                  <th style={{ padding: '9px 12px', fontSize: 10, fontWeight: 500, color: '#5b626e',
                    textTransform: 'uppercase', letterSpacing: '0.07em', background: '#f8f9fb',
                    borderBottom: '0.5px solid #e7e9ee', textAlign: 'right' }}>Margin %</th>
                  <th style={{ padding: '9px 12px', fontSize: 10, fontWeight: 500, color: '#5b626e',
                    textTransform: 'uppercase', letterSpacing: '0.07em', background: '#f8f9fb',
                    borderBottom: '0.5px solid #e7e9ee', textAlign: 'right' }}>Total CTD</th>
                  <SortTh col="flags"  label="Flags"  right />
                  <th style={{ padding: '9px 12px', fontSize: 10, fontWeight: 500, color: '#5b626e',
                    textTransform: 'uppercase', letterSpacing: '0.07em', background: '#f8f9fb',
                    borderBottom: '0.5px solid #e7e9ee', textAlign: 'right' }}>Period</th>
                  <th style={{ padding: '9px 12px', background: '#f8f9fb', borderBottom: '0.5px solid #e7e9ee' }} />
                </tr>
              </thead>
              <tbody>
                {filtered.map((p, idx) => {
                  const status = rag(p)
                  const cfg = RAG_COLOURS[status]
                  const hasFinancial = p.efc > 0 || p.contractSum > 0
                  return (
                    <tr
                      key={p.id}
                      onClick={() => router.push(`/${p.id}/dashboard`)}
                      style={{ cursor: 'pointer', background: idx % 2 === 1 ? '#fafbfc' : '#fff',
                        borderBottom: '0.5px solid #f0f0f0' }}
                      onMouseEnter={e => (e.currentTarget.style.background = '#fbfbfc')}
                      onMouseLeave={e => (e.currentTarget.style.background = idx % 2 === 1 ? '#fafbfc' : '#fff')}>

                      {/* Project name */}
                      <td style={{ padding: '12px 12px' }}>
                        <div style={{ fontSize: 13, fontWeight: 500, color: '#111' }}>{p.name}</div>
                        <div style={{ fontSize: 11, color: '#8b93a1', marginTop: 2 }}>
                          {p.code}{p.client ? ` · ${p.client}` : ''}
                        </div>
                      </td>

                      {/* RAG */}
                      <td style={{ padding: '12px', textAlign: 'right' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, justifyContent: 'flex-end' }}>
                          <span style={{ width: 9, height: 9, borderRadius: '50%', background: cfg.dot, display: 'inline-block' }} />
                          <span style={{ fontSize: 11, color: cfg.text, fontWeight: 500 }}>{cfg.label}</span>
                        </div>
                      </td>

                      {/* Contract sum */}
                      <td style={{ padding: '12px', textAlign: 'right', fontSize: 12, color: '#5b626e' }}>
                        {p.adjustedSum > 0 ? fmt(p.adjustedSum) : '—'}
                      </td>

                      {/* EFC */}
                      <td style={{ padding: '12px', textAlign: 'right', fontSize: 12, fontWeight: 500,
                        color: p.efc > p.adjustedSum && p.adjustedSum > 0 ? '#a23015' : '#1a1a1a' }}>
                        {p.efc > 0 ? fmt(p.efc) : '—'}
                      </td>

                      {/* Forecast margin */}
                      <td style={{ padding: '12px', textAlign: 'right', fontSize: 12, fontWeight: 500,
                        color: !hasFinancial ? '#8b93a1' : p.forecastMargin >= 0 ? '#0a6e44' : '#a23015' }}>
                        {hasFinancial ? fmt(p.forecastMargin) : '—'}
                      </td>

                      {/* Margin % */}
                      <td style={{ padding: '12px', textAlign: 'right', fontSize: 12, fontWeight: 500,
                        color: !hasFinancial ? '#8b93a1' : p.forecastPct >= 0 ? '#0a6e44' : '#a23015' }}>
                        {hasFinancial ? (p.forecastPct * 100).toFixed(1) + '%' : '—'}
                      </td>

                      {/* CTD */}
                      <td style={{ padding: '12px', textAlign: 'right', fontSize: 12, color: '#5b626e' }}>
                        {p.totalCtd > 0 ? fmt(p.totalCtd) : '—'}
                      </td>

                      {/* Flags */}
                      <td style={{ padding: '12px', textAlign: 'right' }}>
                        {p.issueCount > 0 ? (
                          <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 10,
                            background: p.errorCount > 0 ? '#fbeae6' : '#FEF3C7',
                            color: p.errorCount > 0 ? '#a23015' : '#b6740a',
                            fontWeight: 500 }}>
                            {p.issueCount}
                          </span>
                        ) : (
                          <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 10,
                            background: '#e7f6ee', color: '#0a6e44', fontWeight: 500 }}>✓</span>
                        )}
                      </td>

                      {/* Period */}
                      <td style={{ padding: '12px', textAlign: 'right', fontSize: 11, color: '#8b93a1' }}>
                        {p.periodLabel || '—'}
                      </td>

                      {/* Open */}
                      <td style={{ padding: '12px', textAlign: 'right' }}>
                        <span style={{ fontSize: 12, color: '#185FA5', fontWeight: 500 }}>Open →</span>
                      </td>
                    </tr>
                  )
                })}

                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={10} style={{ padding: '40px', textAlign: 'center', color: '#8b93a1', fontSize: 13 }}>
                      No projects match the current filter.
                    </td>
                  </tr>
                )}
              </tbody>

              {/* Portfolio totals footer */}
              {filtered.length > 1 && (
                <tfoot>
                  <tr style={{ background: '#fbfbfc', borderTop: '1.5px solid #c7d7ed' }}>
                    <td style={{ padding: '10px 12px', fontSize: 12, fontWeight: 500, color: '#1a1d23' }}>
                      Portfolio total ({filtered.length} projects)
                    </td>
                    <td />
                    <td style={{ padding: '10px 12px', textAlign: 'right', fontSize: 12, fontWeight: 500, color: '#1a1d23' }}>
                      {fmt(filtered.reduce((s, p) => s + p.adjustedSum, 0))}
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', fontSize: 12, fontWeight: 500, color: '#1a1d23' }}>
                      {fmt(filtered.reduce((s, p) => s + p.efc, 0))}
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', fontSize: 12, fontWeight: 500,
                      color: filtered.reduce((s, p) => s + p.forecastMargin, 0) >= 0 ? '#0a6e44' : '#a23015' }}>
                      {fmt(filtered.reduce((s, p) => s + p.forecastMargin, 0))}
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', fontSize: 12, fontWeight: 500,
                      color: '#5b626e' }}>
                      {(() => {
                        const totAdj = filtered.reduce((s, p) => s + p.adjustedSum, 0)
                        const totMar = filtered.reduce((s, p) => s + p.forecastMargin, 0)
                        return totAdj ? (totMar / totAdj * 100).toFixed(1) + '%' : '—'
                      })()}
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', fontSize: 12, fontWeight: 500, color: '#1a1d23' }}>
                      {fmt(filtered.reduce((s, p) => s + p.totalCtd, 0))}
                    </td>
                    <td colSpan={3} />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        {/* Footer note on access levels */}
        <div style={{ marginTop: 16, fontSize: 11, color: '#8b93a1', textAlign: 'center' }}>
          ExtraOver Portfolio · All figures live from project data · Access control coming soon
        </div>
      </div>
    </div>
  )
}
