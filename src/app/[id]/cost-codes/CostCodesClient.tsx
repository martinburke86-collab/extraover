'use client'
import { useRef, useState, useTransition } from 'react'
import { clx, CATEGORIES } from '@/lib/utils'
import { PageHeader } from '@/components/ui'
import { Plus, Pencil, Trash2, Check, X, Upload } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useGridNav } from '@/lib/tableUtils'
import UploadModal from '@/components/UploadModal'
import { useToast } from '@/components/Toast'

type Code = { id: string; code: string; description: string; trade: string; category: string; notes: string | null }
interface Props { codes: Code[]; projectId: string; trades: string[] }

function CategorySelect({ value, label, onPick }: { value?: string; label: string; onPick: (v: string) => void }) {
  // Older codes can hold a category that is no longer on the list. Show it as it is
  const other = value && !(CATEGORIES as readonly string[]).includes(value) ? [value] : []
  return (
    <select value={value || ''} aria-label={label} onChange={e => onPick(e.target.value)}
      className="w-full border rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary bg-cvr-input">
      <option value="">{'\u2013'}</option>
      {[...other, ...CATEGORIES].map(k => <option key={k}>{k}</option>)}
    </select>
  )
}

export default function CostCodesClient({ codes: initial, projectId, trades }: Props) {
  const router = useRouter()
  const [, start] = useTransition()
  const gridNav = useGridNav()
  const { toast } = useToast()
  const [codes, setCodes]         = useState<Code[]>(initial)
  const [search, setSearch]       = useState('')
  const [tradeFilter, setTrade]   = useState('All')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editForm, setEditForm]   = useState<Partial<Code>>({})
  const [newForm, setNewForm]     = useState<Partial<Code>>({ code:'', description:'', trade: trades[0]||'', category:'', notes:'' })
  const [noCategory, setNoCategory] = useState(false)
  const [noElement, setNoElement]   = useState(false)
  const [adding, setAdding]       = useState(false)
  const [saving, setSaving]       = useState(false)
  const [showUpload, setShowUpload] = useState(false)

  const filtered = codes.filter(c => {
    if (tradeFilter !== 'All' && c.trade !== tradeFilter) return false
    if (noCategory && c.category) return false
    if (noElement && trades.includes(c.trade)) return false
    if (search && !c.code.toLowerCase().includes(search.toLowerCase()) && !c.description.toLowerCase().includes(search.toLowerCase())) return false
    return true
  })

  const missing = codes.filter(c => !c.category).length
  // A code on an element the project does not have is in no total
  const adrift  = codes.filter(c => !trades.includes(c.trade)).length
  const uniqueTrades = ['All', ...Array.from(new Set(codes.map(c => c.trade).filter(Boolean))).sort()]

  // Show the server's reason; true when the request failed
  async function failed(res: Response, fallback: string) {
    if (res.ok) return false
    const d = await res.json().catch(() => ({}))
    toast(d.error ?? fallback, 'error')
    return true
  }

  async function saveEdit(id: string) {
    setSaving(true)
    // An unchanged category is not sent, so an old one off the list is kept
    const { category, ...rest } = editForm
    const changed = category !== (codes.find(c => c.id === id)?.category || '')
    const res = await fetch(`/api/projects/${projectId}/cost-codes/${id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(changed ? editForm : rest),
    })
    if (await failed(res, 'Could not save the code')) { setSaving(false); return }
    setCodes(p => p.map(c => c.id === id ? { ...c, ...editForm } as Code : c))
    setEditingId(null); setSaving(false)
    start(() => router.refresh())
  }

  // Category saves as soon as it is picked, so a long list is quick to fill
  async function saveCategory(c: Code, category: string) {
    setCodes(p => p.map(x => x.id === c.id ? { ...x, category } : x))
    // Put the old value back only if the cell still shows this attempt
    const undo = () => setCodes(p => p.map(x => x.id === c.id && x.category === category ? { ...x, category: c.category } : x))
    const res = await fetch(`/api/projects/${projectId}/cost-codes/${c.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ category }),
    }).catch(() => null)
    if (!res) { toast('Could not save the category', 'error'); undo(); return }
    if (await failed(res, 'Could not save the category')) undo()
  }

  async function add() {
    if (!newForm.code || !newForm.description) return
    setSaving(true)
    const res = await fetch(`/api/projects/${projectId}/cost-codes`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newForm),
    })
    if (await failed(res, 'Could not add the code')) { setSaving(false); return }
    const { id } = await res.json()
    setCodes(p => [...p, { id, code: newForm.code!, description: newForm.description!, trade: newForm.trade||'', category: newForm.category||'', notes: newForm.notes||null }])
    setAdding(false)
    setNewForm({ code:'', description:'', trade: trades[0]||'', category:'', notes:'' })
    setSaving(false)
    start(() => router.refresh())
  }

  async function del(id: string, code: string) {
    if (!confirm(`Delete cost code ${code}?`)) return
    const res = await fetch(`/api/projects/${projectId}/cost-codes/${id}`, { method: 'DELETE' })
    if (await failed(res, 'Could not delete the code')) return
    setCodes(p => p.filter(c => c.id !== id))
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PageHeader title="Cost Codes"
        subtitle={`${codes.length} codes · ${uniqueTrades.length - 1} elements`}
        actions={
          <div className="flex items-center gap-2">
            <button onClick={() => setShowUpload(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 border border-outline rounded text-xs font-bold text-on-surface-variant hover:bg-surface-container transition-colors">
              <Upload size={13} /> Import
            </button>
            <button onClick={() => { setAdding(true); setNewForm({ code:'', description:'', trade: trades[0]||'', category:'', notes:'' }) }}
              className="flex items-center gap-1.5 px-4 py-1.5 bg-primary text-on-primary rounded text-xs font-bold hover:bg-primary-dim transition-colors">
              <Plus size={13} /> Add code
            </button>
          </div>
        }
      />

      {/* Filter bar */}
      <div className="bg-white border-b px-4 py-2 flex items-center gap-3 flex-shrink-0 flex-wrap">
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search code or description…"
          className="border border-outline-variant/40 rounded px-3 py-1.5 text-xs w-60 focus:outline-none focus:ring-1 focus:ring-primary" />
        <div className="flex items-center gap-1.5 flex-wrap">
          {uniqueTrades.map(t => (
            <button key={t} onClick={() => setTrade(t)}
              className={clx('px-2.5 py-1 rounded text-[11px] font-medium border transition-all',
                tradeFilter === t
                  ? 'bg-primary text-on-primary border-primary'
                  : 'bg-white text-on-surface-variant border-outline-variant/40 hover:bg-surface-container-low')}>
              {t}{t !== 'All' && <span className="ml-1 opacity-60">{codes.filter(c=>c.trade===t).length}</span>}
            </button>
          ))}
          {(missing > 0 || noCategory) && (
            <button onClick={() => setNoCategory(v => !v)}
              className={clx('px-2.5 py-1 rounded text-[11px] font-medium border transition-all',
                noCategory
                  ? 'bg-primary text-on-primary border-primary'
                  : 'bg-white text-on-surface-variant border-outline-variant/40 hover:bg-surface-container-low')}>
              No category<span className="ml-1 opacity-60">{missing}</span>
            </button>
          )}
          {(adrift > 0 || noElement) && (
            <button onClick={() => setNoElement(v => !v)}
              className={clx('px-2.5 py-1 rounded text-[11px] font-medium border transition-all',
                noElement
                  ? 'bg-primary text-on-primary border-primary'
                  : 'bg-white text-on-surface-variant border-outline-variant/40 hover:bg-surface-container-low')}>
              No element<span className="ml-1 opacity-60">{adrift}</span>
            </button>
          )}
        </div>
        <span className="ml-auto text-xs text-on-surface-variant">{filtered.length} of {codes.length}</span>
      </div>

      <div className="flex-1 overflow-auto scrollbar-thin">
        <table className="ss-table" onKeyDown={gridNav}>
          <thead>
            <tr>
              <th style={{ width: 32, textAlign: 'center' }}>#</th>
              <th style={{ width: 100, textAlign: 'left' }}>Code</th>
              <th style={{ minWidth: 280, textAlign: 'left' }}>Description</th>
              <th style={{ width: 180, textAlign: 'left' }}>Element</th>
              <th style={{ width: 130, textAlign: 'left' }}>Category</th>
              <th style={{ minWidth: 180, textAlign: 'left' }}>Notes</th>
              <th style={{ width: 60 }}></th>
            </tr>
          </thead>
          <tbody>
            {/* Add row */}
            {adding && (
              <tr data-row={-1} style={{ background: '#FFFDE8' }}>
                <td className="row-num">+</td>
                <td data-col={0} style={{ padding: '3px 4px' }}>
                  <input defaultValue={newForm.code} onBlur={e => setNewForm(p=>({...p,code:e.target.value}))}
                    className="grid-input" style={{ textAlign: 'left', fontFamily: 'monospace' }} placeholder="PRE-010" />
                </td>
                <td data-col={1} style={{ padding: '3px 4px' }}>
                  <input defaultValue={newForm.description} onBlur={e => setNewForm(p=>({...p,description:e.target.value}))}
                    className="grid-input" style={{ textAlign: 'left' }} placeholder="Description…" />
                </td>
                <td data-col={2} style={{ padding: '3px 4px' }}>
                  <select value={newForm.trade||''} onChange={e=>setNewForm(p=>({...p,trade:e.target.value}))}
                    className="w-full border rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                    style={{ background: '#eef2ff' }}>
                    {trades.map(t => <option key={t}>{t}</option>)}
                  </select>
                </td>
                <td data-col={3} style={{ padding: '3px 4px' }}>
                  <CategorySelect value={newForm.category} label="Category" onPick={v => setNewForm(p => ({ ...p, category: v }))} />
                </td>
                <td data-col={4} style={{ padding: '3px 4px' }}>
                  <input defaultValue={newForm.notes||''} onBlur={e => setNewForm(p=>({...p,notes:e.target.value}))}
                    className="grid-input" style={{ textAlign: 'left' }} placeholder="Notes…" />
                </td>
                <td style={{ padding: '3px 6px' }}>
                  <div className="flex gap-1">
                    <button onClick={add} disabled={saving||!newForm.code||!newForm.description}
                      className="p-1 rounded text-white disabled:opacity-40" style={{ background: '#0a8a54' }}><Check size={13}/></button>
                    <button onClick={() => setAdding(false)} className="p-1 rounded bg-gray-200"><X size={13}/></button>
                  </div>
                </td>
              </tr>
            )}

            {filtered.length === 0 && !adding && (
              <tr><td colSpan={7} style={{ padding: '48px', textAlign: 'center', color: '#8b93a1', fontSize: 13 }}>
                {search || noCategory || noElement || tradeFilter !== 'All' ? 'No codes match the current filter.' : 'No cost codes yet. Click Add code or Import.'}
              </td></tr>
            )}

            {filtered.map((c, idx) => {
              const isEditing = editingId === c.id
              return (
                <tr key={c.id} data-row={idx} className="group" style={idx % 2 === 1 ? { background: '#fafcff' } : {}}>
                  <td className="row-num">{idx + 1}</td>
                  {isEditing ? (
                    <>
                      <td data-col={0} style={{ padding: '3px 4px' }}>
                        <input defaultValue={editForm.code} onBlur={e=>setEditForm(p=>({...p,code:e.target.value}))}
                          className="grid-input" style={{ textAlign: 'left', fontFamily: 'monospace' }} />
                      </td>
                      <td data-col={1} style={{ padding: '3px 4px' }}>
                        <input defaultValue={editForm.description} onBlur={e=>setEditForm(p=>({...p,description:e.target.value}))}
                          className="grid-input" style={{ textAlign: 'left' }} />
                      </td>
                      <td data-col={2} style={{ padding: '3px 4px' }}>
                        <select value={trades.includes(editForm.trade||'') ? editForm.trade : ''} onChange={e=>setEditForm(p=>({...p,trade:e.target.value}))}
                          className="w-full border rounded px-2 py-1 text-xs focus:outline-none"
                          style={{ background: '#eef2ff' }}>
                          {!trades.includes(editForm.trade||'') && <option value="">{'\u2013'}</option>}
                          {trades.map(t => <option key={t}>{t}</option>)}
                        </select>
                      </td>
                      <td data-col={3} style={{ padding: '3px 4px' }}>
                        <CategorySelect value={editForm.category} label="Category" onPick={v => setEditForm(p => ({ ...p, category: v }))} />
                      </td>
                      <td data-col={4} style={{ padding: '3px 4px' }}>
                        <input defaultValue={editForm.notes||''} onBlur={e=>setEditForm(p=>({...p,notes:e.target.value}))}
                          className="grid-input" style={{ textAlign: 'left' }} />
                      </td>
                      <td style={{ padding: '3px 6px' }}>
                        <div className="flex gap-1">
                          <button onClick={() => saveEdit(c.id)} className="p-1 rounded text-white" style={{ background: '#0a8a54' }}><Check size={13}/></button>
                          <button onClick={() => setEditingId(null)} className="p-1 rounded bg-gray-200"><X size={13}/></button>
                        </div>
                      </td>
                    </>
                  ) : (
                    <>
                      <td><div className="ss-cell-ro" style={{ fontFamily: 'monospace', fontWeight: 700, color: '#5b626e', fontSize: 11 }}>{c.code}</div></td>
                      <td><div className="ss-cell-ro" style={{ color: '#111' }}>{c.description}</div></td>
                      <td><div className="ss-cell-ro" style={{ color: '#5b626e' }}>{c.trade || <span style={{ color: '#a23015', fontSize: 10, fontWeight: 700 }}>Missing</span>}</div></td>
                      <td data-col={3} style={{ padding: '3px 4px' }}>
                        <CategorySelect value={c.category} label={`Category for ${c.code}`} onPick={v => saveCategory(c, v)} />
                      </td>
                      <td><div className="ss-cell-ro" style={{ color: '#5b626e', fontSize: 11 }}>{c.notes || ''}</div></td>
                      <td style={{ padding: '0 6px', textAlign: 'center' }}>
                        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity justify-center">
                          <button onClick={() => { setEditingId(c.id); setEditForm({ code:c.code, description:c.description, trade:c.trade, category:c.category||'', notes:c.notes||'' }) }}
                            className="p-1 rounded text-slate-400 hover:text-primary hover:bg-blue-50"><Pencil size={12}/></button>
                          <button onClick={() => del(c.id, c.code)}
                            className="p-1 rounded text-red-200 hover:text-red-500 hover:bg-red-50"><Trash2 size={12}/></button>
                        </div>
                      </td>
                    </>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="flex-shrink-0 bg-white border-t px-6 py-2 text-[10px] text-on-surface-variant">
        Tab or arrow keys to move · Enter to edit
      </div>

      {showUpload && <UploadModal projectId={projectId} type="cost-codes" onClose={() => { setShowUpload(false); start(() => router.refresh()) }} />}
    </div>
  )
}
