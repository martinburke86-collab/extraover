'use client'
// Cells shared by the Variations and Claims registers
import { useRef } from 'react'

export const whole = (n: number) => Math.round(n).toLocaleString('en-IE')

// Text cell, kept outside the page component so a re-render never remounts it
export function TextCell({ value, onSave, placeholder = '', disabled }: {
  value: string; onSave: (s: string) => void; placeholder?: string; disabled?: boolean
}) {
  return (
    <input defaultValue={value} onBlur={e => onSave(e.target.value)} className="grid-input"
      style={{ textAlign: 'left' }} placeholder={placeholder} disabled={disabled} />
  )
}

// Money cell that can be left blank. Blank is saved as null and the greyed
// figure shows what the app uses in its place
export function MoneyOrBlank({ value, fallback, onSave, disabled }: {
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
