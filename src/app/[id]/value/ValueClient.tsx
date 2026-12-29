'use client'
import { useRef, useState } from 'react'
import { fmt, clx } from '@/lib/utils'
import { PageHeader } from '@/components/ui'
import { useGridNav } from '@/lib/tableUtils'
import GridInput from '@/components/GridInput'
import { Figure, sumOf } from '@/components/Figure'
import type { Buildup } from '@/lib/buildup'

interface Props { vp: any; proj: any; adjustedSum: number; projectId: string }

const APP_VERSION = 'v25b'

export default function ValueClient({ vp, proj, adjustedSum, projectId }: Props) {
  const gridNav = useGridNav()
  const vals = useRef<{
    cumul_claimed: number; cumul_certified: number; front_loading: number
    unapproved_claims: number; other_adjustments: number; revenue_received: number
    total_paid: number; risk_value: number; opportunity_value: number; app_ref: string
  }>({
    cumul_claimed:     Number(vp?.cumul_claimed)     || 0,
    cumul_certified:   Number(vp?.cumul_certified)   || 0,
    front_loading:     Number(vp?.front_loading)     || 0,
    unapproved_claims: Number(vp?.unapproved_claims) || 0,
    other_adjustments: Number(vp?.other_adjustments) || 0,
    revenue_received:  Number(vp?.revenue_received)  || 0,
    total_paid:        Number(vp?.total_paid)         || 0,
    risk_value:        Number(vp?.risk_value)         || 0,
    opportunity_value: Number(vp?.opportunity_value) || 0,
    app_ref:           String(vp?.app_ref            || ''),
  })
  const [tick, setTick] = useState(0)
  const [status, setStatus] = useState<'idle'|'saving'|'saved'>('idle')
  const [retPct, setRetPct] = useState<number>(Number(proj?.retention_pct ?? 3))
  const [defMonths, setDefMonths] = useState<number>(Number(proj?.defects_months ?? 12))

  async function saveRetentionSettings(pct: number, months: number) {
    setRetPct(pct); setDefMonths(months)
    await fetch(`/api/projects/${projectId}/value`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ retentionPct: pct, defectsMonths: months }),
    })
  }

  function setVal(key: Exclude<keyof typeof vals.current, 'app_ref'>, v: number) {
    vals.current[key] = v
    setTick(t => t + 1)
  }

  const v = vals.current
  const totalAssessedValue = v.cumul_claimed + v.unapproved_claims + v.front_loading + v.other_adjustments
  const cashPosition       = v.revenue_received - v.total_paid
  const overUnder          = v.cumul_claimed - v.cumul_certified

  // Build-ups from the figures on this sheet, as typed, saved or not
  const HERE = { scope: 'This sheet', note: 'Typed in the blue cells above.' }
  const overUnderOf = () => sumOf('Over / (Under) Claim', 'Whole project', [
    ['', 'Total claimed to date', v.cumul_claimed], ['-', 'Total certified', v.cumul_certified], ['=', 'Over / (under) claim', overUnder]], HERE)
  const cashOf = () => sumOf('Cash Position', 'Whole project', [
    ['', 'Revenue received to date', v.revenue_received], ['-', 'Total paid to date', v.total_paid], ['=', 'Cash position', cashPosition]], HERE)
  const assessedOf = () => sumOf('Total Assessed Value', 'Whole project', [
    ['', 'Total claimed to date', v.cumul_claimed], ['+', 'Unapproved claims', v.unapproved_claims],
    ['+', 'Front / rate loading', v.front_loading], ['+', 'Other adjustments', v.other_adjustments],
    ['=', 'Total assessed value', totalAssessedValue]], HERE)
  const roOf = () => sumOf('Nett R&O Effect', 'Whole project', [
    ['', 'Risk, most likely', v.risk_value], ['+', 'Opportunity, most likely', v.opportunity_value],
    ['=', 'Nett effect', v.risk_value + v.opportunity_value]], HERE)
  const entered = (title: string, value: number): (() => Buildup) => () => ({
    title, scope: 'Whole project', value, note: 'Typed in the blue cell on this sheet. Nothing sits behind it.' })

  async function save() {
    setStatus('saving')
    await fetch(`/api/projects/${projectId}/value`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(vals.current),
    })
    setStatus('saved')
    setTimeout(() => setStatus('idle'), 2000)
  }

  type NumField = Exclude<keyof typeof vals.current, 'app_ref'>
  function Inp({ field, label }: { field: NumField; label: string }) {
    return (
      <tr className="border-b border-gray-100" data-row={Object.keys(vals.current).indexOf(field)}>
        <td className="px-4 py-2 text-xs font-medium text-gray-700">{label}</td>
        <td className="p-0" data-col={0} style={{ width: 140 }}>
          <GridInput
            value={vals.current[field] as number}
            onSave={v => setVal(field, v)}
          />
        </td>
        <td className="px-4 py-2 text-xs text-right tabular-nums font-semibold text-gray-700" style={{ width: 130 }}>
          {fmt(vals.current[field] as number)}
        </td>
      </tr>
    )
  }

  function Total({ label, value, accent, local }: { label: string; value: number; accent?: string; local?: () => Buildup }) {
    const col = accent ?? (value < 0 ? '#a23015' : '#1a1d23')
    return (
      <tr style={{ background: '#fbfbfc', borderTop: '1.5px solid #c7d7ed' }}>
        <td className="px-4 py-2 text-xs font-bold text-[#1a1d23]" colSpan={2}>{label}</td>
        <td className="px-4 py-2 text-xs text-right tabular-nums font-bold" style={{ color: col }}><Figure local={local}>{fmt(value)}</Figure></td>
      </tr>
    )
  }

  function Section({ title, bg, children }: { title: string; bg: string; children: React.ReactNode }) {
    return (
      <div className="bg-white rounded-lg overflow-hidden" style={{ border: '0.5px solid #e7e9ee' }}>
        <div className="px-4 py-2.5 text-white font-bold text-xs uppercase tracking-wide" style={{ background: bg }}>{title}</div>
        <table className="w-full" onKeyDown={gridNav}>
          <thead>
            <tr style={{ background: '#f8f9fb' }}>
              <th className="px-4 py-1.5 text-left text-[10px] font-bold text-gray-500 uppercase tracking-wide">Item</th>
              <th className="px-4 py-1.5 text-right text-[10px] font-bold text-gray-500 uppercase tracking-wide">Input</th>
              <th className="px-4 py-1.5 text-right text-[10px] font-bold text-gray-500 uppercase tracking-wide">Formatted</th>
            </tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PageHeader
        title="Value / Claims"
        subtitle={`${proj?.name ?? ''} · ${proj?.code ?? ''}`}
        actions={
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <label style={{ fontSize: 11, fontWeight: 500, color: '#5b626e', whiteSpace: 'nowrap' }}>App. Ref</label>
              <input
                defaultValue={vals.current.app_ref}
                onBlur={e => { vals.current.app_ref = e.target.value }}
                placeholder="e.g. Application No. 6"
                style={{
                  border: '0.5px solid #aeb4bf', borderRadius: 6, padding: '5px 10px',
                  fontSize: 12, width: 200, background: '#eef2ff', outline: 'none',
                }}
                onFocus={e => e.target.style.boxShadow = '0 0 0 2px #1a1d2330'}
              />
            </div>
            <button onClick={save} disabled={status === 'saving'}
              className="bg-primary text-white px-4 py-2 rounded text-sm flex items-center gap-1.5 hover:bg-[#1A3A7A] disabled:opacity-50 font-semibold">
              {status === 'saving' ? 'Saving…' : status === 'saved' ? '✓ Saved' : 'Save Changes'}
            </button>
          </div>
        }
      />

      {/* Summary strip */}
      <div className="bg-[#1a1d23] px-6 py-3 flex items-center gap-8 flex-shrink-0">
        {[
          { label: 'Application Ref',     val: vals.current.app_ref || '—', col: '#DEE5B5' },
          { label: 'Adjusted Contract Sum', val: fmt(adjustedSum),       col: '#9aa3b2', figure: 'adjustedSum' as const },
          { label: 'Cumulative Claimed',    val: fmt(v.cumul_claimed),   col: '#9aa3b2', local: entered('Cumulative Claimed', v.cumul_claimed) },
          { label: 'Cumulative Certified',  val: fmt(v.cumul_certified), col: '#9aa3b2', local: entered('Cumulative Certified', v.cumul_certified) },
          { label: 'Cash Position',         val: fmt(cashPosition),      col: cashPosition < 0 ? '#FECACA' : '#DEE5B5', local: cashOf },
          { label: 'Over / (Under) Claim',  val: fmt(overUnder),         col: overUnder < -50_000 ? '#FECACA' : '#DEE5B5', local: overUnderOf },
        ].map(({ label, val, col, figure, local }: { label: string; val: string; col: string; figure?: 'adjustedSum'; local?: () => Buildup }) => (
          <div key={label} className="flex-shrink-0">
            <div className="text-[10px] uppercase tracking-wide mb-0.5" style={{ color: '#6f7787' }}>{label}</div>
            <div className="text-sm font-bold tabular-nums" style={{ color: col }}><Figure figure={figure} local={local}>{val}</Figure></div>
          </div>
        ))}
      </div>

      <div className="flex-1 overflow-auto px-6 py-5">
        <div className="grid grid-cols-3 gap-4 max-w-5xl">

          <Section title="Application" bg="#1a1d23">
            <Inp field="cumul_claimed" label="Total Claimed to Date" />
            <Total label="Sub-Total Application" value={v.cumul_claimed} />
          </Section>

          <Section title="Certificate / Invoiced" bg="#253f6a">
            <Inp field="cumul_certified" label="Measurement BOQ - Own Work" />
            <Total label="Total Certified" value={v.cumul_certified} />
            <tr style={{ background: '#fafbfc', borderTop: '0.5px solid #e7e9ee' }}>
              <td className="px-4 py-2 text-xs text-gray-500 italic" colSpan={2}>Variance (App - Cert)</td>
              <td className="px-4 py-2 text-xs text-right tabular-nums font-semibold"
                style={{ color: overUnder >= 0 ? '#0a6e44' : '#a23015' }}><Figure local={overUnderOf}>{fmt(overUnder)}</Figure></td>
            </tr>
          </Section>

          <Section title="Value Adjustments" bg="#444441">
            <Inp field="front_loading"     label="Front / Rate Loading" />
            <Inp field="unapproved_claims" label="Unapproved Claims" />
            <Inp field="other_adjustments" label="Other Adjustments" />
            <Total label="Total Assessed Value" value={totalAssessedValue} accent="#856c0b" local={assessedOf} />
          </Section>

          <Section title="Cash Position" bg="#1a1d23">
            <Inp field="revenue_received" label="Revenue Received to Date" />
            <Inp field="total_paid"       label="Total Paid to Date (Costs Out)" />
            <Total label="Cash Position" value={cashPosition} accent={cashPosition >= 0 ? '#0a6e44' : '#a23015'} local={cashOf} />
          </Section>

          <Section title="Risk & Opportunity" bg="#253f6a">
            <Inp field="risk_value"        label="Risk - Most Likely Value" />
            <Inp field="opportunity_value" label="Opportunity - Most Likely" />
            <Total label="Nett R&O Effect" value={v.risk_value + v.opportunity_value} local={roOf} />
          </Section>

        </div>
        <p className="text-[11px] text-gray-400 mt-4">
          Edit the blue cells (Tab, Enter or arrow keys to move), then click Save Changes.
        </p>
      </div>

      {/* ── Retention ──────────────────────────────────────────────────── */}
      {(() => {
        const held = Math.max(0, v.cumul_certified * retPct / 100)
        const moiety = held / 2
        const pc = proj?.revised_finish ? new Date(String(proj.revised_finish)) : null
        const eod = pc ? new Date(new Date(pc).setMonth(pc.getMonth() + defMonths)) : null
        const now = new Date()
        const fmtD = (d: Date | null) => d
          ? d.toLocaleDateString('en-IE', { day: '2-digit', month: 'short', year: 'numeric' })
          : 'set completion date in Settings'
        const heldOf = () => sumOf('Retention held to date', 'Whole project', [
          ['', 'Total certified', v.cumul_certified], ['x', 'Retention rate', retPct / 100, { text: `${retPct}%` }],
          ['=', 'Retention held', held]])
        const moietyOf = (label: string) => () => sumOf(label, 'Whole project', [
          ['', 'Retention held to date', held, { local: heldOf() }], ['/', 'Two moieties', 2, { text: '2' }], ['=', label, moiety]])
        const Row = ({ label, amount, date, due }: { label: string; amount: number; date: Date | null; due: boolean }) => (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            padding: '9px 14px', borderBottom: '1px solid #f1f2f5', fontSize: 12 }}>
            <div>
              <div style={{ fontWeight: 600, color: '#1a1d23' }}>{label}</div>
              <div style={{ fontSize: 11, color: '#8b93a1', fontFamily: "'IBM Plex Mono', monospace" }}>{fmtD(date)}</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {due && amount > 0 && (
                <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 7,
                  background: '#e7f6ee', color: '#0a6e44', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Due for release
                </span>
              )}
              <span style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums',
                color: due ? '#0a6e44' : '#b6740a' }}><Figure local={moietyOf(label.split(' · ')[0])}>{fmt(amount)}</Figure></span>
            </div>
          </div>
        )
        return (
          <div style={{ background: '#fff', border: '1px solid #e7e9ee', borderRadius: 12, marginTop: 16, overflow: 'hidden', maxWidth: 560 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              padding: '10px 14px', background: '#fbfbfc', borderBottom: '1px solid #e7e9ee' }}>
              <span style={{ fontSize: 10.5, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.07em',
                color: '#8b93a1', fontFamily: "'IBM Plex Mono', monospace" }}>Retention</span>
              <div style={{ display: 'flex', gap: 14, alignItems: 'center', fontSize: 11, color: '#5b626e' }}>
                <label style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                  Rate
                  <input type="number" step="0.5" min={0} max={10} value={retPct}
                    onChange={e => saveRetentionSettings(Number(e.target.value) || 0, defMonths)}
                    style={{ width: 48, border: '1px solid #e7e9ee', borderRadius: 6, padding: '2px 6px',
                      fontSize: 11, textAlign: 'right', background: '#eef2ff' }} />%
                </label>
                <label style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                  Defects
                  <input type="number" min={0} max={36} value={defMonths}
                    onChange={e => saveRetentionSettings(retPct, Number(e.target.value) || 0)}
                    style={{ width: 42, border: '1px solid #e7e9ee', borderRadius: 6, padding: '2px 6px',
                      fontSize: 11, textAlign: 'right', background: '#eef2ff' }} /> mo
                </label>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 14px',
              borderBottom: '1px solid #f1f2f5', fontSize: 12 }}>
              <span style={{ color: '#5b626e' }}>Retention held to date ({retPct}% of certified)</span>
              <span style={{ fontWeight: 700, color: '#b6740a', fontVariantNumeric: 'tabular-nums' }}><Figure local={heldOf}>{fmt(held)}</Figure></span>
            </div>
            <Row label="First moiety · practical completion" amount={moiety} date={pc}  due={!!pc  && now >= pc} />
            <Row label="Second moiety · end of defects"      amount={moiety} date={eod} due={!!eod && now >= eod} />
            <div style={{ padding: '8px 14px', fontSize: 11, color: '#8b93a1' }}>
              Net certified after retention: <strong style={{ color: '#1a1d23' }}><Figure local={() => sumOf('Net certified after retention', 'Whole project', [
                ['', 'Total certified', v.cumul_certified], ['-', 'Retention held', held, { local: heldOf() }],
                ['=', 'Net certified', v.cumul_certified - held]])}>{fmt(v.cumul_certified - held)}</Figure></strong>
            </div>
          </div>
        )
      })()}
    </div>
  )
}
