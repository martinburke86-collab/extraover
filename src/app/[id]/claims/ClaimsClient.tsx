'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { fmt, clx } from '@/lib/utils'
import { PageHeader } from '@/components/ui'
import { useGridNav } from '@/lib/tableUtils'
import GridInput from '@/components/GridInput'
import ViewerBanner from '@/components/ViewerBanner'
import { TextCell, MoneyOrBlank, whole } from '@/components/GridCells'
import { useToast } from '@/components/Toast'
import { Plus, Trash2 } from 'lucide-react'
import type { Role } from '@/lib/roleUtils'
import { useTerms } from '@/lib/termsContext'
import { Figure } from '@/components/Figure'
import type { Buildup } from '@/lib/buildup'
import {
  approvedValue, claimedValue, expectedRecovery, expectedIsOpen, isNil, isSettled,
  CLAIM_STATUSES, CLAIM_TYPES,
} from '@/lib/variationValue'

type Claim = {
  id: string; ref: string; description: string; status: string; category: string | null
  date_notified: string | null; date_submitted: string | null; date_approved: string | null
  days_claimed: number | null; days_awarded: number | null
  income_value: number
  // Blank (null) means not entered: see variationValue.ts for how each reads
  approved_value: number | null; expected_recovery: number | null
  notes: string | null
  coded_cost: number
}
type Draft = Partial<Claim>

const statusTone = (s: string) => isSettled(s) ? 'text-tertiary-dim' : s === 'Rejected' ? 'text-error-dim' : 'text-on-surface'
const selectCls = 'w-full h-8 border-0 bg-cvr-input px-2 text-[11px] font-semibold focus:outline-none focus:ring-2 focus:ring-inset focus:ring-primary'
const dateCls = 'grid-input text-[11px]'

export default function ClaimsClient({ claims: initial, projectId, role = 'editor' }: {
  claims: Claim[]; projectId: string; role?: Role
}) {
  const terms   = useTerms()
  const router  = useRouter()
  const gridNav = useGridNav()
  const { toast } = useToast()
  const viewer  = role === 'viewer'
  const url     = `/api/projects/${projectId}/claims`

  const [rows, setRows]       = useState<Claim[]>(initial)
  const [filter, setFilter]   = useState('All')
  const [adding, setAdding]   = useState(false)
  const [draft, setDraft]     = useState<Draft>({ status: 'Notified' })
  const [saving, setSaving]   = useState(false)
  const [epoch, setEpoch]     = useState(0)   // redraws the cells after a save is refused

  async function send(method: string, body: unknown) {
    try {
      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const data = await res.json().catch(() => ({}))
      return res.ok ? { ok: true as const, data } : { ok: false as const, error: String(data.error ?? 'Could not save') }
    } catch {
      return { ok: false as const, error: 'Could not save' }
    }
  }

  // One cell, one field. The sheet shows the new value at once and puts the
  // old one back if the server refuses it
  async function save<K extends keyof Claim>(id: string, field: K, value: Claim[K]) {
    const was = rows.find(r => r.id === id)
    if (!was || (was[field] ?? null) === (value ?? null)) return
    setRows(p => p.map(r => r.id === id ? { ...r, [field]: value } : r))
    const res = await send('PATCH', { id, [field]: value })
    if (res.ok) { router.refresh(); return }
    setRows(p => p.map(r => r.id === id ? { ...r, [field]: was[field] } : r))
    setEpoch(n => n + 1)
    toast(res.error, 'error')
  }

  async function add() {
    if (!draft.description?.trim()) return
    setSaving(true)
    const res = await send('POST', draft)
    setSaving(false)
    if (!res.ok) { toast(res.error, 'error'); return }
    setRows(p => [...p, {
      id: res.data.id, ref: res.data.ref, description: draft.description!.trim(), status: draft.status ?? 'Notified',
      category: draft.category || null, date_notified: draft.date_notified || null, date_submitted: null, date_approved: null,
      days_claimed: draft.days_claimed ?? null, days_awarded: null,
      income_value: draft.income_value ?? 0, approved_value: draft.approved_value ?? null,
      expected_recovery: draft.expected_recovery ?? null, notes: draft.notes || null, coded_cost: 0,
    }])
    setAdding(false); setDraft({ status: 'Notified' })
    router.refresh()
  }

  async function del(c: Claim) {
    if (!confirm(`Delete ${c.ref}? Its value leaves the projected contract sum.`)) return
    const res = await send('DELETE', { id: c.id })
    if (!res.ok) { toast(res.error, 'error'); return }
    setRows(p => p.filter(r => r.id !== c.id))
    router.refresh()
  }

  const shown = filter === 'All' ? rows : rows.filter(r => r.status === filter)
  const live  = rows.filter(r => !isNil(r.status))
  const sum   = (f: (c: Claim) => number, list: Claim[]) => list.reduce((s, c) => s + f(c), 0)
  const notYet = (c: Claim) => expectedRecovery(c) - approvedValue(c)
  const daysOf = (f: 'days_claimed' | 'days_awarded', list: Claim[]) => sum(c => c[f] ?? 0, list)

  // Build-ups from the register rows on this sheet
  const listOf = (title: string, f: (c: Claim) => number, list: Claim[], rule = 'Sum of the claims'): Buildup => {
    const hit = list.filter(c => f(c))
    const total = sum(f, hit)
    return {
      title, scope: list === shown && filter !== 'All' ? 'Claims shown' : 'Whole register', value: total, rule,
      table: {
        columns: [{ label: 'Ref', mono: true }, { label: 'Description' }, { label: 'Status' }, { label: title, right: true }],
        rows: hit.map(c => ({ cells: [c.ref, c.description, c.status, f(c)] })),
        total: ['Total', null, null, total],
      },
    }
  }

  const strip: { label: string; value: string; local?: () => Buildup }[] = [
    { label: 'Claimed, still live', value: fmt(sum(claimedValue, live)), local: () => listOf('Claimed', claimedValue, live, 'Claims not rejected or withdrawn') },
    { label: 'Agreed', value: fmt(sum(approvedValue, rows)), local: () => listOf('Agreed', approvedValue, rows) },
    { label: 'Expected recovery', value: fmt(sum(expectedRecovery, rows)), local: () => listOf('Expected recovery', expectedRecovery, rows) },
    { label: 'Expected, not yet agreed', value: fmt(sum(notYet, rows)), local: () => listOf('Expected, not yet agreed', notYet, rows, 'Expected recovery less agreed value') },
    { label: 'Days claimed', value: whole(daysOf('days_claimed', live)) },
    { label: 'Days awarded', value: whole(daysOf('days_awarded', rows)) },
  ]

  const count = (s: string) => rows.filter(r => r.status === s).length
  const pill = (active: boolean) => clx(
    'flex-shrink-0 px-3 py-1.5 rounded-full border text-[11px] font-semibold transition-colors',
    active ? 'bg-inverse-surface text-white border-inverse-surface' : 'bg-white text-on-surface-variant border-outline')

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PageHeader
        title={terms.claims}
        subtitle="Loss and expense, delay and other claims that are not variations"
        actions={viewer ? null : (
          <button onClick={() => { setAdding(true); setDraft({ status: 'Notified' }) }}
            className="flex items-center gap-1.5 px-4 py-2 rounded text-sm font-semibold text-white bg-primary hover:bg-primary-dim">
            <Plus size={14} /> Add claim
          </button>
        )}
      />
      <ViewerBanner role={role} />

      {/* Summary strip */}
      <div className="bg-inverse-surface px-6 py-2.5 flex items-center gap-6 flex-shrink-0 flex-wrap">
        {strip.map(k => (
          <div key={k.label} className="flex-shrink-0">
            <div className="text-[10px] uppercase tracking-wide mb-0.5 text-inverse-on-surface/60">{k.label}</div>
            <div className="text-sm font-bold tabular-nums text-white">
              {k.local ? <Figure local={k.local}>{k.value}</Figure> : k.value}
            </div>
          </div>
        ))}
      </div>

      {/* Status filter */}
      <div className="bg-white border-b border-outline px-4 py-2 flex items-center gap-2 flex-shrink-0 overflow-x-auto">
        <button onClick={() => setFilter('All')} className={pill(filter === 'All')}>All ({rows.length})</button>
        {CLAIM_STATUSES.map(s => (
          <button key={s} onClick={() => setFilter(filter === s ? 'All' : s)} className={pill(filter === s)}>
            {s} ({count(s)})
          </button>
        ))}
        <span className="ml-auto text-[11px] text-on-surface-variant flex-shrink-0">{shown.length} of {rows.length}</span>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto scrollbar-thin">
        <table className="ss-table" style={{ minWidth: 1700 }} onKeyDown={gridNav}>
          <thead>
            <tr>
              <th style={{ width: 32, textAlign: 'center' }}>#</th>
              <th style={{ width: 70, textAlign: 'left' }}>Ref</th>
              <th style={{ minWidth: 220, textAlign: 'left' }}>Description</th>
              <th style={{ minWidth: 150, textAlign: 'left' }}>Type</th>
              <th style={{ minWidth: 130, textAlign: 'left' }}>Status</th>
              <th style={{ minWidth: 125, textAlign: 'center' }} title="Date notice was given to the client">Notified</th>
              <th style={{ minWidth: 125, textAlign: 'center' }}>Submitted</th>
              <th style={{ minWidth: 125, textAlign: 'center' }}>Agreed on</th>
              <th style={{ width: 80, textAlign: 'right' }} title="Extension of time claimed, in days">Days claimed</th>
              <th style={{ width: 80, textAlign: 'right' }} title="Extension of time awarded, in days">Days awarded</th>
              <th style={{ minWidth: 110, textAlign: 'right' }} title="Value submitted to the client">Claimed</th>
              <th style={{ minWidth: 110, textAlign: 'right' }} title="Blank on Agreed means the whole claim">Agreed</th>
              <th style={{ width: 120, textAlign: 'right' }} title="Counted in the projected contract sum">Expected recovery</th>
              <th style={{ minWidth: 110, textAlign: 'right' }} title="Lines coded to this claim">Coded cost</th>
              <th style={{ minWidth: 160, textAlign: 'left' }}>Notes</th>
              <th style={{ width: 40 }} />
            </tr>
          </thead>
          <tbody>
            {adding && (
              <tr data-row={-1}>
                <td className="row-num">+</td>
                <td><div className="ss-cell-ro font-mono text-[11px] text-on-surface-variant">Auto</div></td>
                <td data-col={0}>
                  <input className="grid-input" style={{ textAlign: 'left' }} placeholder="Description" autoFocus
                    onChange={e => setDraft(p => ({ ...p, description: e.target.value }))} />
                </td>
                <td>
                  <select className={selectCls} defaultValue="" onChange={e => setDraft(p => ({ ...p, category: e.target.value || null }))}>
                    <option value="">Type</option>
                    {CLAIM_TYPES.map(t => <option key={t}>{t}</option>)}
                  </select>
                </td>
                <td>
                  <select className={selectCls} defaultValue="Notified" onChange={e => setDraft(p => ({ ...p, status: e.target.value }))}>
                    {CLAIM_STATUSES.map(s => <option key={s}>{s}</option>)}
                  </select>
                </td>
                <td><input type="date" className={dateCls} onChange={e => setDraft(p => ({ ...p, date_notified: e.target.value || null }))} /></td>
                <td /><td />
                <td data-col={1}><MoneyOrBlank value={null} fallback={0} onSave={n => setDraft(p => ({ ...p, days_claimed: n }))} /></td>
                <td />
                <td data-col={2}><GridInput value={0} onSave={n => setDraft(p => ({ ...p, income_value: n }))} /></td>
                <td /><td />
                <td />
                <td data-col={3}>
                  <input className="grid-input" style={{ textAlign: 'left' }} placeholder="Notes"
                    onChange={e => setDraft(p => ({ ...p, notes: e.target.value }))} />
                </td>
                <td colSpan={1} />
              </tr>
            )}
            {adding && (
              <tr>
                <td colSpan={16}>
                  <div className="flex items-center gap-2 px-3 py-1.5">
                    <button onClick={add} disabled={saving || !draft.description?.trim()}
                      className="px-3 py-1 rounded text-xs font-semibold text-white bg-primary hover:bg-primary-dim disabled:opacity-50">
                      Add
                    </button>
                    <button onClick={() => setAdding(false)}
                      className="px-3 py-1 rounded text-xs font-semibold bg-white border border-outline text-on-surface hover:bg-surface-container-high">
                      Cancel
                    </button>
                  </div>
                </td>
              </tr>
            )}

            {shown.length === 0 && !adding && (
              <tr><td colSpan={16}>
                <div className="py-12 text-center text-[13px] text-on-surface-variant">
                  {rows.length === 0
                    ? 'No claims yet. Add loss and expense, delay or other claims that are not variations.'
                    : `No claims on status ${filter}.`}
                </div>
              </td></tr>
            )}

            {shown.map((c, idx) => (
              <tr key={`${c.id}:${epoch}`} data-row={idx} className="group">
                <td className="row-num">{idx + 1}</td>
                <td><div className="ss-cell-ro font-mono text-[11px] font-bold text-on-surface-variant">{c.ref}</div></td>
                <td data-col={0}><TextCell value={c.description} onSave={t => save(c.id, 'description', t.trim())} placeholder="Description" disabled={viewer} /></td>
                <td>
                  <select className={selectCls} defaultValue={c.category ?? ''} disabled={viewer}
                    onChange={e => save(c.id, 'category', e.target.value || null)}>
                    <option value="">Type</option>
                    {CLAIM_TYPES.map(t => <option key={t}>{t}</option>)}
                  </select>
                </td>
                <td>
                  <select className={clx(selectCls, statusTone(c.status))} defaultValue={c.status} disabled={viewer}
                    onChange={e => save(c.id, 'status', e.target.value)}>
                    {CLAIM_STATUSES.map(s => <option key={s}>{s}</option>)}
                  </select>
                </td>
                {(['date_notified', 'date_submitted', 'date_approved'] as const).map(f => (
                  <td key={f}>
                    <input type="date" className={dateCls} defaultValue={c[f] ?? ''} disabled={viewer}
                      onBlur={e => save(c.id, f, e.target.value || null)} />
                  </td>
                ))}
                <td data-col={1}><MoneyOrBlank value={c.days_claimed} fallback={0} onSave={n => save(c.id, 'days_claimed', n)} disabled={viewer} /></td>
                <td data-col={2}><MoneyOrBlank value={c.days_awarded} fallback={0} onSave={n => save(c.id, 'days_awarded', n)} disabled={viewer} /></td>
                <td data-col={3}><GridInput value={c.income_value} onSave={n => save(c.id, 'income_value', n)} readOnly={viewer} /></td>
                <td data-col={4}>
                  {isNil(c.status)
                    ? <div className="ss-cell-ro ss-cell-ro-r" title={`${c.status}, nothing agreed`}>0</div>
                    : <MoneyOrBlank key={c.status} value={c.approved_value} fallback={approvedValue({ ...c, approved_value: null })}
                        onSave={n => save(c.id, 'approved_value', n)} disabled={viewer} />}
                </td>
                <td data-col={5}>
                  {expectedIsOpen(c)
                    ? <MoneyOrBlank key={`${c.status}:${approvedValue(c)}`} value={c.expected_recovery} fallback={approvedValue(c)}
                        onSave={n => save(c.id, 'expected_recovery', n)} disabled={viewer} />
                    : <div className="ss-cell-ro ss-cell-ro-r" title={isSettled(c.status) ? 'Agreed, so the agreed value' : `${c.status}, nothing expected`}>
                        {whole(expectedRecovery(c))}
                      </div>}
                </td>
                <td>
                  <div className={clx('ss-cell-ro ss-cell-ro-r font-semibold', c.coded_cost === 0 && 'text-on-surface-variant')}
                    title={c.coded_cost > 0 ? `Lines coded to ${c.ref}` : `No lines coded to ${c.ref}`}>
                    {c.coded_cost > 0 ? <Figure figure="variationCost" id={c.id}>{fmt(c.coded_cost)}</Figure> : '-'}
                  </div>
                </td>
                <td data-col={6}><TextCell value={c.notes ?? ''} onSave={t => save(c.id, 'notes', t.trim() || null)} placeholder="Notes" disabled={viewer} /></td>
                <td className="text-center">
                  {!viewer && (
                    <button onClick={() => del(c)} title={`Delete ${c.ref}`}
                      className="p-1 rounded text-on-surface-variant hover:text-error hover:bg-error-container opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity">
                      <Trash2 size={12} />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>

          {shown.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={8} className="uppercase tracking-wider text-[11px]">Totals ({shown.length} {shown.length === 1 ? 'claim' : 'claims'})</td>
                <td className="text-right">{whole(daysOf('days_claimed', shown))}</td>
                <td className="text-right">{whole(daysOf('days_awarded', shown))}</td>
                <td className="text-right"><Figure local={() => listOf('Claimed', claimedValue, shown)}>{fmt(sum(claimedValue, shown))}</Figure></td>
                <td className="text-right"><Figure local={() => listOf('Agreed', approvedValue, shown)}>{fmt(sum(approvedValue, shown))}</Figure></td>
                <td className="text-right"><Figure local={() => listOf('Expected recovery', expectedRecovery, shown)}>{fmt(sum(expectedRecovery, shown))}</Figure></td>
                <td className="text-right"><Figure local={() => listOf('Coded cost', c => c.coded_cost, shown)}>{fmt(sum(c => c.coded_cost, shown))}</Figure></td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <div className="px-6 py-2 bg-white border-t border-outline text-[10px] text-on-surface-variant flex-shrink-0">
        Blue cells are editable · Tab, Enter or arrow keys to move · Saves automatically
      </div>
    </div>
  )
}
