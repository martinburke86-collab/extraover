'use client'
import React from 'react'
import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { fmt, clx } from '@/lib/utils'
import { PageHeader } from '@/components/ui'
import { useGridNav } from '@/lib/tableUtils'
import GridInput from '@/components/GridInput'
import ViewerBanner from '@/components/ViewerBanner'
import { Plus, Trash2 } from 'lucide-react'
import type { Role } from '@/lib/roleUtils'
import { useTerms } from '@/lib/termsContext'
import { Figure, sumOf as partsOf } from '@/components/Figure'
import type { Buildup } from '@/lib/buildup'
import { approvedValue, claimedValue, expectedRecovery, expectedIsOpen, marginValue } from '@/lib/variationValue'

type Variation = {
  id: string; ref: string; description: string; status: string
  instructed_by: string | null; category: string | null
  date_instructed: string | null; date_submitted: string | null; date_approved: string | null
  income_value: number; cost_estimate: number; cost_actual: number
  // Blank (null) means not entered: see variationValue.ts for how each reads
  approved_value: number | null; expected_recovery: number | null
  pct_complete: number; notes: string | null
  coded_cost: number
}

const STATUSES = ['Instructed','Submitted','Under Review','Approved','Rejected','On Hold'] as const
const CATEGORIES = [
  "Architect's Instruction","Engineer's Instruction","Client Direct Instruction",
  "Provisional Sum","Dayworks","Employer's Requirement Change",
  "RFI Response","Unforeseen Condition","Omission","Other",
]

const STATUS_CFG: Record<string, { bg: string; text: string; dot: string }> = {
  'Instructed':   { bg: '#eef2ff', text: '#1a45c0', dot: '#1c4ed8' },
  'Submitted':    { bg: '#eef2ff', text: '#5b626e', dot: '#5b626e' },
  'Under Review': { bg: '#fcf2e2', text: '#854F0B', dot: '#CA8A04' },
  'Approved':     { bg: '#f3faf6', text: '#0a8a54', dot: '#3B6D11' },
  'Rejected':     { bg: '#fbeae6', text: '#a23015', dot: '#A32D2D' },
  'On Hold':      { bg: '#f1f2f5', text: '#5b626e', dot: '#8b93a1' },
}

function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CFG[status] ?? STATUS_CFG['Submitted']
  return (
    <span style={{ background: cfg.bg, color: cfg.text, padding: '2px 8px', borderRadius: 12,
      fontSize: 11, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: cfg.dot, flexShrink: 0 }} />
      {status}
    </span>
  )
}

const whole = (n: number) => Math.round(n).toLocaleString('en-IE')

// Text cell, kept outside the page component so a re-render never remounts it
function TextCell({ value, onSave, placeholder = '', disabled }: {
  value: string; onSave: (s: string) => void; placeholder?: string; disabled?: boolean
}) {
  return (
    <input defaultValue={value} onBlur={e => onSave(e.target.value)} className="grid-input"
      style={{ textAlign: 'left' }} placeholder={placeholder} disabled={disabled} />
  )
}

// Money cell that can be left blank. Blank is saved as null and the greyed
// figure shows what the app uses in its place
function MoneyOrBlank({ value, fallback, onSave, disabled }: {
  value: number | null; fallback: number; onSave: (n: number | null) => void; disabled?: boolean
}) {
  const held = useRef(value)
  const show = (n: number | null) => n == null ? '' : whole(n)
  function commit(el: HTMLInputElement) {
    const t = el.value.trim()
    const parsed = t === '' ? null : parseFloat(t.replace(/[^0-9.-]/g, ''))
    const next = parsed == null || Number.isNaN(parsed) ? null : parsed
    el.value = show(next)
    if (next !== held.current) { held.current = next; onSave(next) }
  }
  return (
    <input type="text" inputMode="numeric" className="grid-input" defaultValue={show(value)}
      placeholder={whole(fallback)} disabled={disabled}
      onFocus={e => { e.target.value = held.current == null ? '' : String(Math.round(held.current)); e.target.select() }}
      onBlur={e => commit(e.target)}
      onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
  )
}

export default function VariationsClient({ variations: initial, projectId, role = 'editor' }: {
  variations: Variation[]; projectId: string; role?: Role
}) {
  const terms = useTerms()
  const router = useRouter()
  const [, startTransition] = useTransition()
  const gridNav = useGridNav()

  // ── Local state (uncontrolled per-cell) ────────────────────────────────────
  const localVals = useRef<Record<string, any>>({})
  const [vars, setVars]         = useState<Variation[]>(initial)
  const [statusFilter, setFilter] = useState('All')
  const [adding, setAdding]     = useState(false)
  const [newRow, setNewRow]     = useState<Partial<Variation>>({ status: 'Instructed', pct_complete: 0 })
  const [saving, setSaving]     = useState(false)
  const [, redraw]              = useState(0)   // derived cells follow a saved value

  // A row as it now stands, saved edits included
  function live(v: Variation): Variation {
    const o: any = { ...v }
    for (const f of ['status', 'income_value', 'approved_value', 'expected_recovery', 'cost_estimate']) o[f] = getVal(v.id, f)
    return o
  }

  function getVal(id: string, field: string): any {
    const key = `${id}:${field}`
    if (key in localVals.current) return localVals.current[key]
    return (vars.find(v => v.id === id) as any)?.[field]
  }

  // Fire-and-forget cell save
  function saveCell(id: string, field: string, value: any) {
    localVals.current[`${id}:${field}`] = value
    const v = vars.find(v => v.id === id)!
    const body: any = {}
    const fields = ['ref','description','status','category','instructed_by',
      'date_instructed','date_submitted','date_approved','income_value',
      'approved_value','expected_recovery',
      'cost_estimate','cost_actual','pct_complete','notes']
    for (const f of fields) body[f] = f === field ? value : getVal(id, f)
    redraw(n => n + 1)
    fetch(`/api/projects/${projectId}/variations`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...body }),
    })
  }

  async function add() {
    if (!newRow.description) return
    setSaving(true)
    const res = await fetch(`/api/projects/${projectId}/variations`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newRow),
    })
    const { id, ref } = await res.json()
    setVars(p => [...p, { ...newRow, id, ref } as Variation])
    setAdding(false); setNewRow({ status: 'Instructed', pct_complete: 0 }); setSaving(false)
    startTransition(() => router.refresh())
  }

  async function del(id: string, ref: string) {
    if (!confirm(`Delete ${ref}?`)) return
    await fetch(`/api/projects/${projectId}/variations`, {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    })
    setVars(p => p.filter(v => v.id !== id))
  }

  const filtered = statusFilter === 'All' ? vars : vars.filter(v => v.status === statusFilter)

  const byStatus: Record<string, number> = {}
  for (const v of vars) byStatus[live(v).status] = (byStatus[live(v).status] ?? 0) + 1
  const rows = vars.map(live)
  const sumOf = (f: (v: Variation) => number, list = rows) => list.reduce((s, v) => s + f(v), 0)
  // Cost of a variation: lines coded to it, the estimate until there are any
  const costOf = (v: Variation) => v.coded_cost > 0 ? v.coded_cost : v.cost_estimate
  const shown = filtered.map(live)
  const totals = {
    byStatus,
    claimed:      sumOf(claimedValue, rows.filter(v => v.status !== 'Rejected')),
    approved:     sumOf(approvedValue),
    expected:     sumOf(expectedRecovery),
    totalCostEst: sumOf(v => v.cost_estimate),
  }

  // Build-ups from the register rows on this sheet
  const listOf = (title: string, f: (v: Variation) => number, list: Variation[], rule?: string): Buildup => {
    const hit = list.filter(v => f(v))
    const total = hit.reduce((s, v) => s + f(v), 0)
    return {
      title, scope: list === rows ? 'Whole register' : 'Variations shown', value: total, rule: rule ?? 'Sum of the variations',
      table: {
        columns: [{ label: 'Ref', mono: true }, { label: 'Description' }, { label: 'Status' }, { label: title, right: true }],
        rows: hit.map(v => ({ cells: [v.ref, v.description, v.status, f(v)] })),
        total: ['Total', null, null, total],
      },
    }
  }
  const marginOf = (v: Variation): Buildup => partsOf('Margin', v.ref, [
    ['', v.status === 'Approved' ? 'Approved value' : 'Expected recovery', marginValue(v)],
    ['-', v.coded_cost > 0 ? 'Coded cost' : 'Cost estimate', costOf(v), v.coded_cost > 0 ? { drill: { figure: 'variationCost', id: v.id } } : { note: 'No lines coded yet' }],
    ['=', 'Margin', marginValue(v) - costOf(v)],
  ])

  // Select cell
  function SelectCell({ id, field, opts }: { id: string; field: string; opts: readonly string[] }) {
    const val = getVal(id, field) ?? opts[0]
    return (
      <select
        defaultValue={val}
        onChange={e => saveCell(id, field, e.target.value)}
        disabled={role === 'viewer'}
        className="w-full border-0 text-[11px] focus:outline-none focus:ring-1 focus:ring-primary px-1 py-1"
        style={{ background: '#eef2ff', fontWeight: 600, color: STATUS_CFG[val]?.text ?? '#1a1d23' }}>
        {opts.map(o => <option key={o}>{o}</option>)}
      </select>
    )
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PageHeader
        title={terms.variations}
        subtitle="Status, income, cost and recovery for each variation"
        actions={
          role !== 'viewer' ? (
            <button onClick={() => { setAdding(true); setNewRow({ status: 'Instructed', pct_complete: 0 }) }}
              className="flex items-center gap-1.5 px-4 py-2 rounded text-sm font-semibold text-white bg-primary hover:bg-primary-dim">
              <Plus size={14} /> Add variation
            </button>
          ) : null
        }
      />
      <ViewerBanner role={role} />

      {/* Summary strip */}
      <div className="bg-[#1a1d23] px-6 py-2.5 flex items-center gap-6 flex-shrink-0 flex-wrap">
        {[
          { label: 'Claimed (excl. rejected)', val: fmt(totals.claimed),  col: '#9aa3b2', local: () => listOf('Claimed', claimedValue, rows.filter(v => v.status !== 'Rejected')) },
          { label: 'Approved',           val: fmt(totals.approved),        col: '#DEE5B5', local: () => listOf('Approved', approvedValue, rows) },
          { label: 'Expected recovery',  val: fmt(totals.expected),        col: '#ffffff', local: () => listOf('Expected recovery', expectedRecovery, rows) },
          { label: 'Expected, not yet approved', val: fmt(totals.expected - totals.approved), col: '#FDE68A',
            local: () => listOf('Expected, not yet approved', v => expectedRecovery(v) - approvedValue(v), rows, 'Expected recovery less approved value') },
          { label: 'Total cost estimate', val: fmt(totals.totalCostEst),   col: '#9aa3b2', local: () => listOf('Cost estimate', v => v.cost_estimate, rows) },
        ].map(k => (
          <div key={k.label} className="flex-shrink-0">
            <div className="text-[10px] uppercase tracking-wide mb-0.5" style={{ color: '#6f7787' }}>{k.label}</div>
            <div className="text-sm font-bold tabular-nums" style={{ color: k.col }}><Figure local={k.local}>{k.val}</Figure></div>
          </div>
        ))}
      </div>

      {/* Status filter pills */}
      <div className="bg-white border-b px-4 py-2 flex items-center gap-2 flex-shrink-0 overflow-x-auto">
        <button onClick={() => setFilter('All')}
          className={clx('flex-shrink-0 px-3 py-1.5 rounded-full border text-[11px] font-semibold transition-all',
            statusFilter === 'All' ? 'bg-[#1a1d23] text-white border-[#1a1d23]' : 'bg-white text-[#5b626e] border-[#e7e9ee]')}>
          All ({vars.length})
        </button>
        {STATUSES.map(s => {
          const cfg = STATUS_CFG[s]
          const count = totals.byStatus[s] ?? 0
          const active = statusFilter === s
          return (
            <button key={s} onClick={() => setFilter(active ? 'All' : s)}
              className="flex-shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-[11px] font-semibold transition-all"
              style={active
                ? { background: cfg.bg, color: cfg.text, borderColor: cfg.dot, boxShadow: `0 0 0 2px ${cfg.bg}` }
                : { background: '#fff', color: '#5b626e', borderColor: '#e7e9ee' }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: cfg.dot }} />
              {s}
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold"
                style={{ background: active ? cfg.dot : '#f1f2f5', color: active ? '#fff' : '#5b626e' }}>
                {count}
              </span>
            </button>
          )
        })}
        <span className="ml-auto text-[11px] text-on-surface-variant flex-shrink-0">{filtered.length} of {vars.length}</span>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto scrollbar-thin">
        <table className="ss-table" style={{ minWidth: 1420 }} onKeyDown={gridNav}>
          <thead>
            <tr>
              <th style={{ width: 32, textAlign: 'center' }}>#</th>
              <th style={{ width: 70,  textAlign: 'left' }}>Ref</th>
              <th style={{ minWidth: 220, textAlign: 'left' }}>Description</th>
              <th style={{ width: 130, textAlign: 'left' }}>Category</th>
              <th style={{ width: 120, textAlign: 'center' }}>Status</th>
              <th style={{ width: 100, textAlign: 'left' }}>Instructed by</th>
              <th style={{ width: 95,  textAlign: 'center' }}>Date instr.</th>
              <th style={{ width: 95,  textAlign: 'center' }}>Date subm.</th>
              <th style={{ width: 95,  textAlign: 'center' }}>Date appr.</th>
              <th style={{ width: 110, textAlign: 'right' }} title="Value submitted to the client">Claimed</th>
              <th style={{ width: 110, textAlign: 'right' }} title="Blank on Approved means the whole claim">Approved</th>
              <th style={{ width: 120, textAlign: 'right' }} title="Counted in the projected contract sum">Expected recovery</th>
              <th style={{ width: 110, textAlign: 'right' }}>Cost est.</th>
              <th style={{ width: 110, textAlign: 'right' }} title="Sum of lines coded to this VO">Coded cost</th>
              <th style={{ width: 80,  textAlign: 'right' }}>% Complete</th>
              <th style={{ width: 110, textAlign: 'right' }} title="Claimed less cost until recovery is set">Margin</th>
              <th style={{ minWidth: 150, textAlign: 'left' }}>Notes</th>
              <th style={{ width: 40 }} />
            </tr>
          </thead>
          <tbody>
            {/* Add row */}
            {adding && (
              <tr data-row={-1} style={{ background: '#FFFDE8' }}>
                <td className="row-num">+</td>
                <td style={{ padding: '3px 4px' }}>
                  <input className="grid-input" style={{ textAlign: 'left' }} placeholder="Auto"
                    onBlur={e => setNewRow(p => ({ ...p, ref: e.target.value }))} />
                </td>
                <td data-col={0} style={{ padding: '3px 4px' }}>
                  <input className="grid-input" style={{ textAlign: 'left' }} placeholder="Description of variation…" autoFocus
                    onBlur={e => setNewRow(p => ({ ...p, description: e.target.value }))} />
                </td>
                <td style={{ padding: '3px 4px' }}>
                  <select onChange={e => setNewRow(p => ({ ...p, category: e.target.value }))}
                    className="w-full border rounded px-1 py-1 text-xs focus:outline-none" style={{ background: '#eef2ff' }}>
                    <option value="">—</option>
                    {CATEGORIES.map(c => <option key={c}>{c}</option>)}
                  </select>
                </td>
                <td style={{ padding: '3px 4px' }}>
                  <select defaultValue="Instructed" onChange={e => setNewRow(p => ({ ...p, status: e.target.value }))}
                    className="w-full border rounded px-1 py-1 text-xs focus:outline-none" style={{ background: '#eef2ff' }}>
                    {STATUSES.map(s => <option key={s}>{s}</option>)}
                  </select>
                </td>
                <td style={{ padding: '3px 4px' }}>
                  <input className="grid-input" style={{ textAlign: 'left' }} placeholder="e.g. AI-012"
                    onBlur={e => setNewRow(p => ({ ...p, instructed_by: e.target.value }))} />
                </td>
                <td style={{ padding: '3px 4px' }}>
                  <input type="date" className="grid-input" onChange={e => setNewRow(p => ({ ...p, date_instructed: e.target.value }))} />
                </td>
                <td /><td />
                <td data-col={2}><GridInput value={0} onSave={v => setNewRow(p => ({ ...p, income_value: v }))} /></td>
                <td data-col={3}><MoneyOrBlank value={null} fallback={0} onSave={v => setNewRow(p => ({ ...p, approved_value: v }))} /></td>
                <td data-col={4}><MoneyOrBlank value={null} fallback={0} onSave={v => setNewRow(p => ({ ...p, expected_recovery: v }))} /></td>
                <td data-col={5}><GridInput value={0} onSave={v => setNewRow(p => ({ ...p, cost_estimate: v }))} /></td>
                <td><div className="ss-cell-ro ss-cell-ro-r" style={{ color: '#8b93a1' }}>{'\u2014'}</div></td>
                <td data-col={6}><GridInput value={0} onSave={v => setNewRow(p => ({ ...p, pct_complete: v }))} /></td>
                <td />
                <td style={{ padding: '3px 4px' }}>
                  <input className="grid-input" style={{ textAlign: 'left' }} placeholder="Notes…"
                    onBlur={e => setNewRow(p => ({ ...p, notes: e.target.value }))} />
                </td>
                <td style={{ padding: '3px 6px' }}>
                  <div className="flex gap-1">
                    <button onClick={add} disabled={saving || !newRow.description}
                      style={{ background: '#0a8a54', color: '#fff', border: 'none', borderRadius: 5, padding: '4px 8px', fontSize: 12, cursor: 'pointer', opacity: !newRow.description ? 0.5 : 1 }}>
                      Add
                    </button>
                    <button onClick={() => setAdding(false)}
                      style={{ background: '#f1f2f5', border: 'none', borderRadius: 5, padding: '4px 8px', fontSize: 12, cursor: 'pointer' }}>
                      ✕
                    </button>
                  </div>
                </td>
              </tr>
            )}

            {filtered.length === 0 && !adding && (
              <tr><td colSpan={18} style={{ padding: '48px', textAlign: 'center', color: '#8b93a1', fontSize: 13 }}>
                No variations{statusFilter !== 'All' ? ` with status "${statusFilter}"` : ''}. Click Add variation to get started.
              </td></tr>
            )}

            {filtered.map((v, idx) => {
              const now      = live(v)
              const costEst  = now.cost_estimate
              const coded    = v.coded_cost || 0
              // Margin is on expected recovery once set, the claim until then,
              // less coded cost (the estimate until lines are coded)
              const margin   = marginValue(now) - costOf(now)
              const codedGap = coded > 0 && costEst > 0 ? coded - costEst : 0
              const status   = now.status
              const viewer   = role === 'viewer'

              return (
                <tr key={v.id} data-row={idx} className="group"
                  style={idx % 2 === 1 ? { background: '#fafcff' } : {}}>
                  <td className="row-num">{idx + 1}</td>
                  <td><div className="ss-cell-ro" style={{ fontFamily: 'monospace', fontWeight: 700, color: '#5b626e', fontSize: 11 }}>{v.ref}</div></td>
                  <td data-col={0} style={{ padding: '2px 4px' }}><TextCell value={v.description} onSave={t => saveCell(v.id, 'description', t)} placeholder="Description…" disabled={viewer} /></td>
                  <td style={{ padding: '2px 4px' }}>
                    <select defaultValue={v.category ?? ''}
                      onChange={e => saveCell(v.id, 'category', e.target.value)}
                      disabled={role === 'viewer'}
                      className="w-full text-[11px] focus:outline-none focus:ring-1 focus:ring-primary rounded px-1 py-1"
                      style={{ background: '#eef2ff', border: '0.5px solid #e7e9ee' }}>
                      <option value="">—</option>
                      {CATEGORIES.map(c => <option key={c}>{c}</option>)}
                    </select>
                  </td>
                  <td style={{ padding: '2px 4px' }}>
                    <select defaultValue={v.status}
                      onChange={e => saveCell(v.id, 'status', e.target.value)}
                      disabled={role === 'viewer'}
                      className="w-full text-[11px] focus:outline-none focus:ring-1 focus:ring-primary rounded px-1 py-1"
                      style={{ background: STATUS_CFG[status]?.bg ?? '#eef2ff', color: STATUS_CFG[status]?.text ?? '#1a1d23', fontWeight: 600, border: '0.5px solid #e7e9ee' }}>
                      {STATUSES.map(s => <option key={s}>{s}</option>)}
                    </select>
                  </td>
                  <td data-col={1} style={{ padding: '2px 4px' }}><TextCell value={v.instructed_by ?? ''} onSave={t => saveCell(v.id, 'instructed_by', t)} placeholder="AI-012" disabled={viewer} /></td>
                  <td style={{ padding: '2px 4px' }}>
                    <input type="date" defaultValue={v.date_instructed ?? ''}
                      onBlur={e => saveCell(v.id, 'date_instructed', e.target.value)}
                      disabled={role === 'viewer'}
                      className="grid-input" style={{ fontSize: 11 }} />
                  </td>
                  <td style={{ padding: '2px 4px' }}>
                    <input type="date" defaultValue={v.date_submitted ?? ''}
                      onBlur={e => saveCell(v.id, 'date_submitted', e.target.value)}
                      disabled={role === 'viewer'}
                      className="grid-input" style={{ fontSize: 11 }} />
                  </td>
                  <td style={{ padding: '2px 4px' }}>
                    <input type="date" defaultValue={v.date_approved ?? ''}
                      onBlur={e => saveCell(v.id, 'date_approved', e.target.value)}
                      disabled={role === 'viewer'}
                      className="grid-input" style={{ fontSize: 11 }} />
                  </td>
                  <td data-col={2}><GridInput value={v.income_value}  onSave={v2 => saveCell(v.id, 'income_value',  v2)} /></td>
                  <td data-col={3}>
                    {status === 'Rejected'
                      ? <div className="ss-cell-ro ss-cell-ro-r" title="Rejected, nothing approved">0</div>
                      : <MoneyOrBlank value={now.approved_value} fallback={approvedValue({ ...now, approved_value: null })}
                          onSave={n => saveCell(v.id, 'approved_value', n)} disabled={viewer} />}
                  </td>
                  <td data-col={4}>
                    {expectedIsOpen(now)
                      ? <MoneyOrBlank value={now.expected_recovery} fallback={approvedValue(now)}
                          onSave={n => saveCell(v.id, 'expected_recovery', n)} disabled={viewer} />
                      : <div className="ss-cell-ro ss-cell-ro-r" title={status === 'Approved' ? 'Approved, so the approved value' : 'Rejected, nothing expected'}>
                          {whole(expectedRecovery(now))}
                        </div>}
                  </td>
                  <td data-col={5}><GridInput value={v.cost_estimate} onSave={v2 => saveCell(v.id, 'cost_estimate', v2)} /></td>
                  <td>
                    <div className="ss-cell-ro ss-cell-ro-r"
                      title={coded > 0
                        ? `Lines coded to ${v.ref}.${codedGap !== 0 ? ` ${codedGap > 0 ? '+' : ''}${Math.round(codedGap).toLocaleString('en-IE')} vs estimate.` : ''}`
                        : `No lines coded to ${v.ref} yet`}
                      style={{ fontVariantNumeric: 'tabular-nums', color: coded === 0 ? '#8b93a1' : (codedGap > 0 ? '#a23015' : '#1a1d23'), fontWeight: 600 }}>
                      {coded > 0 ? <Figure figure="variationCost" id={v.id}>{fmt(coded)}</Figure> : '\u2014'}
                    </div>
                  </td>
                  <td data-col={6}><GridInput value={v.pct_complete ?? 0} onSave={v2 => saveCell(v.id, 'pct_complete', v2)} /></td>
                  <td>
                    <div className="ss-cell-ro ss-cell-ro-r font-bold"
                      style={{ color: margin >= 0 ? '#0a6e44' : '#a23015' }}>
                      <Figure local={() => marginOf(now)}>{fmt(margin)}</Figure>
                    </div>
                  </td>
                  <td data-col={7} style={{ padding: '2px 4px' }}><TextCell value={v.notes ?? ''} onSave={t => saveCell(v.id, 'notes', t)} placeholder="Notes…" disabled={viewer} /></td>
                  <td style={{ textAlign: 'center', padding: '0 4px' }}>
                    {role !== 'viewer' && (
                      <button onClick={() => del(v.id, v.ref)}
                        className="p-1 rounded text-red-200 hover:text-red-500 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-all">
                        <Trash2 size={12} />
                      </button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>

          {/* Totals footer */}
          {filtered.length > 0 && (
            <tfoot>
              <tr style={{ background: '#fbfbfc', borderTop: '2px solid #1a1d23' }}>
                <td colSpan={9} style={{ padding: '6px 12px', fontWeight: 700, fontSize: 11, color: '#1a1d23', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Totals ({filtered.length} variations)
                </td>
                <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: '#1a1d23' }}>
                  <Figure local={() => listOf('Claimed', claimedValue, shown)}>{fmt(sumOf(claimedValue, shown))}</Figure>
                </td>
                <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: '#1a1d23' }}>
                  <Figure local={() => listOf('Approved', approvedValue, shown)}>{fmt(sumOf(approvedValue, shown))}</Figure>
                </td>
                <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: '#1a1d23' }}>
                  <Figure local={() => listOf('Expected recovery', expectedRecovery, shown)}>{fmt(sumOf(expectedRecovery, shown))}</Figure>
                </td>
                <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: '#5b626e' }}>
                  <Figure local={() => listOf('Cost estimate', v => v.cost_estimate, shown)}>{fmt(sumOf(v => v.cost_estimate, shown))}</Figure>
                </td>
                <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: '#1a1d23' }}>
                  <Figure local={() => listOf('Coded cost', v => v.coded_cost || 0, shown)}>{fmt(sumOf(v => v.coded_cost || 0, shown))}</Figure>
                </td>
                <td />
                <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                  {(() => {
                    const m = sumOf(v => marginValue(v) - costOf(v), shown)
                    return <span style={{ color: m >= 0 ? '#0a6e44' : '#a23015' }}><Figure local={() => listOf('Margin', v => marginValue(v) - costOf(v), shown, 'Value less cost, each variation')}>{fmt(m)}</Figure></span>
                  })()}
                </td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <div className="px-6 py-2 bg-white border-t text-[10px] text-on-surface-variant flex-shrink-0">
        Blue cells are editable · Tab, Enter or arrow keys to move · Saves automatically
      </div>
    </div>
  )
}
