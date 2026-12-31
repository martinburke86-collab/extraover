import { NextResponse } from 'next/server'
import { db, initDB, cuid } from '@/lib/db'
import * as XLSX from 'xlsx'
import { elementIds } from '@/lib/elements'
import { requireProjectApi } from '@/lib/apiAuth'
import { matchCategory } from '@/lib/utils'

type ImportType = 'cost-codes' | 'committed' | 'forecast' | 'prelims'

export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'editor')
  if (!guard.ok) return guard.res
  await initDB()
  const pid = params.id

  const formData = await req.formData()
  const file     = formData.get('file') as File
  const type     = formData.get('type') as ImportType

  if (!file || !type) {
    return NextResponse.json({ error: 'Missing file or type' }, { status: 400 })
  }

  const buf  = Buffer.from(await file.arrayBuffer())
  const wb   = XLSX.read(buf, { type: 'buffer' })
  const ws   = wb.Sheets[wb.SheetNames[0]]
  const rows = XLSX.utils.sheet_to_json<Record<string, any>>(ws, { defval: '' })

  // Normalise header keys
  const norm = rows.map(r =>
    Object.fromEntries(
      Object.entries(r).map(([k, v]) => [
        k.toString().trim().toLowerCase().replace(/[\s\/\-\(\)%]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, ''),
        v,
      ])
    )
  )

  let inserted = 0
  let skipped  = 0
  const errors: string[] = []

  // Helper: get cost code id by code string
  async function codeIdForCode(code: string): Promise<string | null> {
    const r = await db.execute({
      sql:  `SELECT id FROM cost_codes WHERE project_id=? AND code=?`,
      args: [pid, code.trim()],
    })
    return (r.rows[0]?.id as string) ?? null
  }

  // ══════════════════════════════════════════════════════════════════════
  if (type === 'cost-codes') {
    const ids = await elementIds(pid)
    const elements = new Map([...ids.keys()].map(n => [n.toLowerCase(), n]))
    for (let i = 0; i < norm.length; i++) {
      const r    = norm[i]
      const code = String(r.code ?? r.cost_code ?? '').trim()
      const desc = String(r.description ?? r.desc ?? '').trim()
      const typed= String(r.trade ?? r.trade_element ?? r.element ?? '').trim()
      // Match the project's own spelling. An element the project does not have
      // is not stored: a code on it would be left out of every total
      const trade= elements.get(typed.toLowerCase()) ?? ''
      const notes= String(r.notes ?? r.note ?? '').trim()
      const category = matchCategory(r.category)

      if (!code || !desc) { skipped++; continue }
      if (typed && !trade) errors.push(`Row ${i + 2}: Element "${typed}" is not on this project, left as it was`)
      if (category === null) errors.push(`Row ${i + 2}: Category "${r.category}" not recognised, left as it was`)

      try {
        // A blank or missing column keeps what the code already has
        await db.execute({
          sql:  `INSERT INTO cost_codes (id, project_id, code, description, trade, trade_id, category, notes) VALUES (?,?,?,?,?,?,?,?)
                 ON CONFLICT(project_id, code) DO UPDATE SET
                   description=excluded.description,
                   trade=COALESCE(NULLIF(excluded.trade, ''), trade),
                   trade_id=COALESCE(excluded.trade_id, trade_id),
                   category=COALESCE(NULLIF(excluded.category, ''), category),
                   notes=COALESCE(excluded.notes, notes)`,
          args: [cuid(), pid, code, desc, trade, ids.get(trade) ?? null, category ?? '', notes || null],
        })
        inserted++
      } catch (e: any) {
        errors.push(`Row ${i + 2}: ${e.message}`)
        skipped++
      }
    }
  }

  // ══════════════════════════════════════════════════════════════════════
  else if (type === 'committed') {
    for (let i = 0; i < norm.length; i++) {
      const r    = norm[i]
      const code = String(r.code ?? r.cost_code ?? '').trim()
      if (!code) { skipped++; continue }

      const ccId = await codeIdForCode(code)
      if (!ccId) {
        errors.push(`Row ${i + 2}: Code "${code}" not found in Cost Codes`)
        skipped++; continue
      }

      const qty      = Number(r.qty ?? r.quantity ?? '') || null
      const unitRate = Number(r.unit_rate ?? r.rate ?? r.price ?? '') || null
      const lump     = Number(r.total ?? r.total_price ?? r.amount ?? '') || 0
      const total    = qty && unitRate ? qty * unitRate : lump

      const validStatuses = ['Placed','Pending','Provisional','Forecast','On Hold','Cancelled']
      const status = validStatuses.find(s => s.toLowerCase() === String(r.status ?? '').trim().toLowerCase()) ?? 'Placed'

      try {
        await db.execute({
          sql:  `INSERT INTO committed_lines
                   (id, project_id, cost_code_id, supplier, description, status, quantity, unit, unit_rate, total, notes)
                 VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
          args: [cuid(), pid, ccId,
                 String(r.supplier ?? r.vendor ?? '').trim() || null,
                 String(r.description ?? r.item ?? r.desc ?? '').trim() || null,
                 status, qty, String(r.unit ?? '').trim() || null,
                 unitRate, total, String(r.notes ?? '').trim() || null],
        })
        inserted++
      } catch (e: any) {
        errors.push(`Row ${i + 2}: ${e.message}`)
        skipped++
      }
    }
  }

  // ══════════════════════════════════════════════════════════════════════
  else if (type === 'forecast') {
    const validStatuses = ['Estimate','Quote','Final','Variation - Recoverable','Variation - Non Recoverable','Contingency']
    const maxOrd = await db.execute({
      sql:  `SELECT MAX(sort_order) as m FROM forecast_lines WHERE project_id=?`,
      args: [pid],
    })
    let sortOrder = (Number((maxOrd.rows[0] as any)?.m) || 0) + 1

    for (let i = 0; i < norm.length; i++) {
      const r    = norm[i]
      const code = String(r.code ?? r.cost_code ?? '').trim()
      if (!code) { skipped++; continue }

      const ccId = await codeIdForCode(code)
      if (!ccId) {
        errors.push(`Row ${i + 2}: Code "${code}" not found in Cost Codes`)
        skipped++; continue
      }

      const factor   = Number(r.factor ?? '') || null
      const qty      = Number(r.qty ?? r.quantity ?? '') || null
      const rate     = Number(r.rate ?? r.unit_rate ?? r.price ?? '') || null
      const lump     = Number(r.total ?? r.amount ?? '') || null
      const total    = lump ?? (factor && qty && rate ? factor * qty * rate : qty && rate ? qty * rate : rate ?? 0)
      const status   = validStatuses.find(s => s.toLowerCase() === String(r.status ?? '').trim().toLowerCase()) ?? 'Estimate'

      try {
        await db.execute({
          sql:  `INSERT INTO forecast_lines
                   (id, project_id, cost_code_id, parent_id, sort_order, supplier, status, factor, quantity, unit, rate, total, comment)
                 VALUES (?,?,?,NULL,?,?,?,?,?,?,?,?,?)`,
          args: [cuid(), pid, ccId, sortOrder++,
                 String(r.supplier ?? '').trim() || null,
                 status, factor, qty,
                 String(r.unit ?? '').trim() || null,
                 rate, total,
                 String(r.comment ?? r.notes ?? '').trim() || null],
        })
        inserted++
      } catch (e: any) {
        errors.push(`Row ${i + 2}: ${e.message}`)
        skipped++
      }
    }
  }

  // ══════════════════════════════════════════════════════════════════════
  else if (type === 'prelims') {
    // Expected: Section, Code, Description, Budget, CTD, Committed, Qty, Unit, Rate, Util%, Start Week, Finish Week, Notes
    const maxOrd = await db.execute({
      sql:  `SELECT MAX(sort_order) as m FROM prelim_items WHERE project_id=?`,
      args: [pid],
    })
    let sortOrder = (Number((maxOrd.rows[0] as any)?.m) ?? -1) + 1

    let ignoredCost = 0
    const VALID_UNITS = ['Weeks','weeks','nr','each','m','m2','m²','m3','m³','t','kg','Item','item','LS','ls','Months','months']

    for (let i = 0; i < norm.length; i++) {
      const r    = norm[i]
      const desc = String(r.description ?? r.desc ?? '').trim()
      if (!desc) { skipped++; continue }

      const section  = String(r.section ?? r.element ?? r.area ?? 'Other').trim()
      const code     = String(r.code ?? r.cost_code ?? '').trim() || null
      const budget   = Number(r.budget ?? '') || 0
      // CTD / Committed columns are ignored: prelims cost comes from the
      // Cost to Date and Committed lines on the item's cost code
      if ((Number(r.ctd ?? r.cost_to_date ?? '') || 0) || (Number(r.committed ?? '') || 0)) ignoredCost++
      const qty      = Number(r.qty ?? r.quantity ?? 1) || 1
      const rawUnit  = String(r.unit ?? 'Weeks').trim()
      // Normalise unit — accept case-insensitive
      const unit     = VALID_UNITS.find(u => u.toLowerCase() === rawUnit.toLowerCase()) ?? 'Weeks'
      const rate     = Number(r.rate ?? r.unit_rate ?? '') || 0
      const util     = Number(r.util ?? r.util_ ?? r.utilisation ?? r.utilisation_pct ?? 100)
      const startWk  = Number(r.start_week ?? r.start ?? r.start_wk ?? 1) || 1
      const finishWk = Number(r.finish_week ?? r.finish ?? r.finish_wk ?? r.end ?? 52) || 52
      const notes    = String(r.notes ?? r.note ?? '').trim() || null

      try {
        await db.execute({
          sql:  `INSERT INTO prelim_items (id, project_id, section, cost_code, description, budget, ctd, committed, qty, unit, rate, utilisation_pct, start_week, finish_week, sort_order, notes, lump_basis) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'total')`,
          args: [cuid(), pid, section, code, desc,
                 budget, 0, 0,
                 qty, unit, rate, util,
                 startWk, finishWk, sortOrder++, notes],
        })
        inserted++
      } catch (e: any) {
        errors.push(`Row ${i + 2}: ${e.message}`)
        skipped++
      }
    }
    if (ignoredCost > 0) errors.unshift(`CTD and Committed ignored on ${ignoredCost} row${ignoredCost > 1 ? 's' : ''}. Enter them on their own sheets.`)
  }

  return NextResponse.json({
    ok:      true,
    inserted,
    skipped,
    errors:  errors.slice(0, 20),
    total:   norm.length,
  })
}
