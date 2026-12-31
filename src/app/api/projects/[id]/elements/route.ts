import { NextResponse } from 'next/server'
import { db, initDB, cuid } from '@/lib/db'
import * as XLSX from 'xlsx'
import { removeElement, renameElement, relinkCodes } from '@/lib/elements'
import { requireProjectApi } from '@/lib/apiAuth'
import { getSession } from '@/lib/getSession'
import { auditChanges, auditMoney } from '@/lib/audit'

// GET — list all trades for this project
export async function GET(_: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'viewer')
  if (!guard.ok) return guard.res
  await initDB()
  const r = await db.execute({
    sql: 'SELECT * FROM trades WHERE project_id=? ORDER BY sort_order',
    args: [params.id],
  })
  return NextResponse.json(r.rows)
}

// POST — upload CSV/XLSX to add/replace elements (trades)
export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'editor')
  if (!guard.ok) return guard.res
  await initDB()
  const formData  = await req.formData()
  const file      = formData.get('file') as File
  const mode      = String(formData.get('mode') ?? 'add') // 'add' | 'replace'

  if (!file) return NextResponse.json({ error: 'No file' }, { status: 400 })

  const buf  = Buffer.from(await file.arrayBuffer())
  const wb   = XLSX.read(buf, { type: 'buffer' })
  const ws   = wb.Sheets[wb.SheetNames[0]]
  const rows = XLSX.utils.sheet_to_json<Record<string, any>>(ws, { defval: '' })

  // Normalise keys
  const norm = rows.map(r =>
    Object.fromEntries(Object.entries(r).map(([k, v]) => [
      k.toString().trim().toLowerCase().replace(/[\s\/\-\(\)%]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, ''),
      v,
    ]))
  )

  const inserted: string[] = []
  const updated:  string[] = []
  const errors:   string[] = []

  // Get existing trades to check for duplicates
  const existingR = await db.execute({
    sql: 'SELECT id, name FROM trades WHERE project_id=?',
    args: [params.id],
  })
  const existingMap = new Map((existingR.rows as any[]).map(r => [String(r.name).toLowerCase(), String(r.id)]))

  let sortOrder = (existingR.rows as any[]).length

  for (let i = 0; i < norm.length; i++) {
    const row = norm[i]

    // Accept Name, Element, Trade as the primary name column
    const name = String(row.name || row.element || row.trade || row.section || '').trim()
    if (!name) { errors.push(`Row ${i + 2}: missing name`); continue }

    const budget    = parseFloat(String(row.budget     || row.total || 0))   || 0
    const sortVal   = parseInt(String(row.sort_order   || row.sort  || 0))   || sortOrder
    const code      = String(row.code_prefix || row.code || '').trim()

    const existing = existingMap.get(name.toLowerCase())
    if (existing) {
      // Update budget only, in both modes: an element's value certified and
      // forecast method are entered elsewhere and must survive an import
      await db.execute({
        sql: 'UPDATE trades SET budget=? WHERE id=? AND project_id=?',
        args: [budget || 0, existing, params.id],
      })
      updated.push(name)
    } else if (!existing) {
      const id = cuid()
      await db.execute({
        sql: `INSERT INTO trades (id, project_id, name, code_prefix, sort_order,
              value_certified, vars_not_agreed, adjustments, forecast_method, forecast_hard_key, budget)
              VALUES (?,?,?,?,?,0,0,0,'budget_remaining',NULL,?)`,
        args: [id, params.id, name, code, sortVal || sortOrder, budget],
      })
      inserted.push(name)
      sortOrder++
    }
  }

  // Replace: elements missing from the file are removed, unless they carry cost
  if (mode === 'replace') {
    const inFile = new Set(norm.map(row => String(row.name || row.element || row.trade || row.section || '').trim().toLowerCase()))
    for (const [name, id] of existingMap) {
      if (inFile.has(name)) continue
      const gone = await removeElement(params.id, id)
      if (!gone.ok) errors.push(`Kept: ${gone.error}`)
    }
  }

  // A code already carrying a new element's name joins it
  if (inserted.length) await relinkCodes(params.id)

  // Ensure every element has at least one cost code so CTD/Committed entry works immediately
  const codeless = await db.execute({
    sql: `SELECT t.id, t.name, t.code_prefix FROM trades t
          WHERE t.project_id=? AND NOT EXISTS
            (SELECT 1 FROM cost_codes cc WHERE cc.project_id=t.project_id AND cc.trade_id=t.id)`,
    args: [params.id],
  })
  for (const t of codeless.rows as any[]) {
    const prefix = (t.code_prefix && String(t.code_prefix).trim())
      || String(t.name).replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'GEN'
    await db.execute({
      sql: `INSERT INTO cost_codes (id, project_id, code, description, trade, trade_id, category, notes) VALUES (?,?,?,?,?,?,?,?)`,
      args: [cuid(), params.id, `${prefix}-GEN`, `${t.name} general`, t.name, t.id, 'Subcontractor', null],
    })
  }

    return NextResponse.json({
    ok: true,
    inserted: inserted.length,
    updated:  updated.length,
    errors,
    total: norm.length,
  })
}

// PATCH — update a single trade's budget
export async function PATCH(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'editor')
  if (!guard.ok) return guard.res
  await initDB()
  const body = await req.json()
  const { tradeId, budget, sortOrder } = body
  const name = String(body.name ?? '').trim()

  const oldR = await db.execute({ sql: 'SELECT name, budget FROM trades WHERE id=? AND project_id=?', args: [tradeId, params.id] })
  const old = oldR.rows[0] as any
  if (!old) return NextResponse.json({ error: 'Element not found' }, { status: 404 })
  const oldName = String(old.name ?? '')

  if (name) {
    // The rename goes first: if the name is taken, nothing else is changed
    const renamed = await renameElement(params.id, String(tradeId), name)
    if (!renamed.ok) return NextResponse.json({ error: renamed.error }, { status: 409 })
    await db.execute({
      sql: 'UPDATE trades SET sort_order=?, budget=? WHERE id=? AND project_id=?',
      args: [sortOrder ?? 0, budget ?? 0, tradeId, params.id],
    })
  } else {
    await db.execute({
      sql: 'UPDATE trades SET budget=? WHERE id=? AND project_id=?',
      args: [budget ?? 0, tradeId, params.id],
    })
  }
  const session = await getSession()
  await auditChanges(params.id, 'Budget', name || oldName, [
    { field: 'Element name', old: oldName, next: name || oldName },
    { field: 'Budget', old: auditMoney(Number(old.budget)), next: auditMoney(Number(budget ?? 0)) },
  ], session?.name ?? 'Unknown')
  return NextResponse.json({ ok: true })
}

// DELETE — remove a trade element
export async function DELETE(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'editor')
  if (!guard.ok) return guard.res
  await initDB()
  const { tradeId } = await req.json()
  const gone = await removeElement(params.id, String(tradeId))
  if (!gone.ok) return NextResponse.json({ error: gone.error }, { status: 409 })
  return NextResponse.json({ ok: true })
}
