'use client'
import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { fmt } from '@/lib/utils'
import { useToast } from '@/components/Toast'
import type { OrphanLine, OrphanSheet } from '@/lib/orphanLines'

type Code = { code: string; description: string }
interface Props { projectId: string; lines: OrphanLine[]; codes: Code[]; sheetNames: Record<OrphanSheet, string> }

const key = (l: OrphanLine) => `${l.sheet}/${l.id}`

export default function OrphanLines({ projectId, lines, codes, sheetNames }: Props) {
  const router = useRouter()
  const { toast } = useToast()
  const [refreshing, startTransition] = useTransition()
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [code, setCode]     = useState('')
  const [saving, setSaving] = useState(false)

  // The old code's name is gone, but lines that shared one still belong together
  const groups = useMemo(() => {
    const m = new Map<string, OrphanLine[]>()
    lines.forEach(l => m.set(l.oldCodeId, [...(m.get(l.oldCodeId) ?? []), l]))
    return Array.from(m.values())
  }, [lines])

  const chosen = lines.filter(l => picked.has(key(l)))
  const busy   = saving || refreshing

  function set(ls: OrphanLine[], on: boolean) {
    setPicked(prev => {
      const next = new Set(prev)
      ls.forEach(l => on ? next.add(key(l)) : next.delete(key(l)))
      return next
    })
  }

  async function move() {
    setSaving(true)
    const res = await fetch(`/api/projects/${projectId}/orphan-lines`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, lines: chosen.map(({ sheet, id }) => ({ sheet, id })) }),
    }).catch(() => null)
    const d = await res?.json().catch(() => null)
    setSaving(false)
    if (!res?.ok) { toast(d?.error ?? 'Could not move the lines', 'error'); return }
    toast(`${d.moved} line${d.moved === 1 ? '' : 's'} moved to ${code}`)
    setPicked(new Set())
    startTransition(() => router.refresh())
  }

  return (
    <div className="bg-white rounded-xl border border-outline-variant mb-6 overflow-hidden">
      <div className="px-5 py-3 border-b border-outline-variant flex items-center gap-3 flex-wrap">
        <div className="flex-1 min-w-[180px]">
          <div className="text-sm font-semibold text-on-surface">Lines with no valid cost code</div>
          <div className="text-[11px] text-on-surface-variant">
            {lines.length} line{lines.length === 1 ? '' : 's'}, {fmt(lines.reduce((s, l) => s + l.amount, 0))} in no total
          </div>
        </div>
        <select value={code} onChange={e => setCode(e.target.value)} aria-label="Move to cost code"
          className="border border-outline-variant rounded px-2 py-1.5 text-xs max-w-[260px] focus:outline-none focus:ring-1 focus:ring-primary"
          style={{ background: '#eef2ff' }}>
          <option value="">Move to code…</option>
          {codes.map(c => <option key={c.code} value={c.code}>{c.code} {c.description}</option>)}
        </select>
        <button onClick={move} disabled={busy || !code || !chosen.length}
          className="bg-primary text-on-primary px-4 py-1.5 rounded text-xs font-bold hover:bg-primary-dim disabled:opacity-40">
          Move {chosen.length || ''} line{chosen.length === 1 ? '' : 's'}
        </button>
      </div>
      <div className="max-h-[360px] overflow-auto">
        <table className="w-full text-xs">
          {groups.map((ls, i) => {
            const n = ls.filter(l => picked.has(key(l))).length
            return (
              <tbody key={ls[0].oldCodeId}>
                <tr className="bg-surface-container-low border-b border-outline-variant">
                  <td className="w-10 px-4 py-1.5">
                    <input type="checkbox" aria-label={`Select deleted code ${i + 1}`} checked={n === ls.length}
                      ref={el => { if (el) el.indeterminate = n > 0 && n < ls.length }}
                      onChange={e => set(ls, e.target.checked)} />
                  </td>
                  <td colSpan={2} className="px-2 py-1.5 font-semibold text-on-surface">Deleted code {i + 1}</td>
                  <td className="px-4 py-1.5 text-right font-semibold tabular-nums">{fmt(ls.reduce((s, l) => s + l.amount, 0))}</td>
                </tr>
                {ls.map(l => (
                  <tr key={key(l)} className="border-b border-outline-variant/40">
                    <td className="px-4 py-1.5">
                      <input type="checkbox" aria-label={`Select ${l.label || sheetNames[l.sheet]}`} checked={picked.has(key(l))}
                        onChange={e => set([l], e.target.checked)} />
                    </td>
                    <td className="px-2 py-1.5 w-32 text-on-surface-variant">{sheetNames[l.sheet]}</td>
                    <td className="px-2 py-1.5 text-on-surface">{l.label || '-'}</td>
                    <td className="px-4 py-1.5 text-right tabular-nums">{fmt(l.amount)}</td>
                  </tr>
                ))}
              </tbody>
            )
          })}
        </table>
      </div>
    </div>
  )
}
