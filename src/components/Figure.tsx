'use client'
// Click any figure to see what it is made of. <Figure> wraps a number on any
// page under the project layout; the pane rises from the bottom with the sum,
// the lines behind it and a link to the sheet where they are entered.
import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowUpRight, X } from 'lucide-react'
import { fmt, clx } from '@/lib/utils'
import type { Buildup, FigureKey, FigureRef } from '@/lib/buildup'

const Ctx = createContext<(ref: FigureRef) => void>(() => {})
export const useInspect = () => useContext(Ctx)

export function Figure({ figure, element, code, children, className, style }: {
  figure: FigureKey; element?: string; code?: string
  children: React.ReactNode; className?: string; style?: React.CSSProperties
}) {
  const inspect = useInspect()
  return (
    <button type="button" className={clx('fig', className)} style={style} title="Show build-up"
      onClick={e => { e.stopPropagation(); inspect({ figure, element, code }) }}>
      {children}
    </button>
  )
}

type State = { ref: FigureRef; data?: Buildup; error?: string }

export function FigureProvider({ projectId, children }: { projectId: string; children: React.ReactNode }) {
  // A stack, so a part of a sum can be opened and stepped back from
  const [stack, setStack] = useState<State[]>([])
  const top = stack[stack.length - 1]

  const load = useCallback((ref: FigureRef, push: boolean) => {
    setStack(s => push ? [...s, { ref }] : [{ ref }])
    const q = new URLSearchParams({ figure: ref.figure })
    if (ref.element) q.set('element', ref.element)
    if (ref.code) q.set('code', ref.code)
    fetch(`/api/projects/${projectId}/buildup?${q}`)
      .then(async r => r.ok ? { data: await r.json() as Buildup } : { error: 'No build-up for this figure' })
      .catch(() => ({ error: 'Could not load the build-up' }))
      .then(res => setStack(s => s.map(x => x.ref === ref ? { ...x, ...res } : x)))
  }, [projectId])

  const inspect = useCallback((ref: FigureRef) => load(ref, false), [load])
  const close = useCallback(() => setStack([]), [])

  useEffect(() => {
    if (!top) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [top, close])

  return (
    <Ctx.Provider value={inspect}>
      {children}
      {top && (
        <Pane state={top} canBack={stack.length > 1}
          onBack={() => setStack(s => s.slice(0, -1))}
          onDrill={ref => load(ref, true)} onClose={close} />
      )}
    </Ctx.Provider>
  )
}

function Pane({ state, canBack, onBack, onDrill, onClose }: {
  state: State; canBack: boolean
  onBack: () => void; onDrill: (ref: FigureRef) => void; onClose: () => void
}) {
  const d = state.data
  // Show cents only where a figure in the pane has them
  const nums = d ? [d.value, ...(d.parts ?? []).filter(p => !p.text).map(p => p.value),
    ...(d.table?.rows ?? []).flatMap(r => r.cells.filter((c): c is number => typeof c === 'number'))] : []
  const dp = nums.some(v => Math.abs(v - Math.round(v)) > 0.004) ? 2 : 0
  const money = (v: number) => v === 0 ? '0' : fmt(v, dp)

  return (
    <div role="dialog" aria-label="Figure build-up"
      className="fixed bottom-0 right-0 left-0 lg:left-[208px] z-40 flex flex-col bg-surface border-t border-outline-variant shadow-2xl"
      style={{ maxHeight: '60vh' }}>
      <div className="flex items-center gap-3 px-5 py-2.5 bg-inverse-surface text-white flex-shrink-0">
        {canBack && (
          <button type="button" onClick={onBack} title="Back" className="text-white/70 hover:text-white">
            <ArrowLeft size={16} />
          </button>
        )}
        <div className="min-w-0">
          <div className="font-mono text-[10px] uppercase tracking-widest text-white/60 truncate">{d?.scope ?? 'Build-up'}</div>
          <div className="text-sm font-bold truncate">{d?.title ?? (state.error ? 'Build-up' : 'Loading')}</div>
        </div>
        <div className="ml-auto text-lg font-bold tabular-nums">{d ? money(d.value) : ''}</div>
        {d?.source && (
          <Link href={d.source.href} onClick={onClose}
            className="flex items-center gap-1 rounded bg-primary hover:bg-primary-dim px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap">
            {d.source.label} <ArrowUpRight size={13} />
          </Link>
        )}
        <button type="button" onClick={onClose} title="Close" className="text-white/70 hover:text-white">
          <X size={18} />
        </button>
      </div>

      <div className="overflow-auto scrollbar-thin px-5 py-3 text-xs">
        {state.error && <div className="text-on-surface-variant py-4">{state.error}</div>}
        {!d && !state.error && <div className="text-on-surface-variant py-4">Loading</div>}
        {d && (
          <>
            {(d.rule || d.note) && (
              <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1">
                {d.rule && <span className="font-mono text-[10px] uppercase tracking-wide text-on-surface-variant">{d.rule}</span>}
                {d.note && <span className="text-on-surface-variant">{d.note}</span>}
              </div>
            )}

            {d.parts && (
              <table className="mb-3 border-collapse" style={{ minWidth: 420 }}>
                <tbody>
                  {d.parts.map((p, i) => (
                    <tr key={i} className={clx(p.op === '=' ? 'border-t-2 border-on-surface font-bold' : 'border-t border-outline-variant/40')}>
                      <td className="py-1.5 pr-2 w-5 font-mono text-on-surface-variant">{p.op === '-' ? 'less' : p.op}</td>
                      <td className="py-1.5 pr-6">
                        {p.label}
                        {p.note && <span className="ml-2 text-[11px] font-normal text-on-surface-variant">{p.note}</span>}
                      </td>
                      <td className="py-1.5 text-right tabular-nums">
                        {p.drill
                          ? <button type="button" className="fig" title="Show build-up" onClick={() => onDrill(p.drill!)}>{money(p.value)}</button>
                          : p.text ?? money(p.value)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {d.table && (d.table.rows.length === 0
              ? <div className="text-on-surface-variant py-2">No lines behind this figure.</div>
              : (
                <table className="w-full border-collapse">
                  <thead>
                    <tr>
                      {d.table.columns.map((c, i) => (
                        <th key={i} className={clx('sticky top-0 bg-surface-container-low px-2 py-1.5 font-mono text-[10px] uppercase tracking-wide text-on-surface-variant border-b border-outline-variant',
                          c.right ? 'text-right' : 'text-left')}>{c.label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {d.table.rows.map((r, ri) => (
                      <tr key={ri} className="border-b border-outline-variant/40">
                        {r.cells.map((c, ci) => {
                          const col = d.table!.columns[ci]
                          const text = typeof c === 'number' ? money(c) : (c ?? '')
                          return (
                            <td key={ci} className={clx('px-2 py-1.5', col.right && 'text-right tabular-nums', col.mono && 'font-mono text-[11px]')}>
                              {r.drill && typeof c === 'number'
                                ? <button type="button" className="fig" title="Show build-up" onClick={() => onDrill(r.drill!)}>{text}</button>
                                : text}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-on-surface font-bold">
                      {d.table.total.map((c, ci) => (
                        <td key={ci} className={clx('px-2 py-2', d.table!.columns[ci].right && 'text-right tabular-nums')}>
                          {typeof c === 'number' ? money(c) : (c ?? '')}
                        </td>
                      ))}
                    </tr>
                  </tfoot>
                </table>
              ))}
          </>
        )}
      </div>
    </div>
  )
}
