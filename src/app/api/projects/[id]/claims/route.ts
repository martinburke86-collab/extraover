import { getSession } from '@/lib/getSession'
import { NextResponse } from 'next/server'
import { db, initDB, cuid } from '@/lib/db'
import { writeAudit, auditChanges, auditMoney } from '@/lib/audit'
import { requireProjectApi } from '@/lib/apiAuth'
import { nullableMoney, CLAIM, CLAIM_STATUSES, CLAIM_TYPES } from '@/lib/variationValue'
import { getVariationCodedSummaries } from '@/lib/calculations'

// Claims that are not variations: loss and expense, delay and the like (v67).
// A claim is a row of the variations table with kind 'claim', so it carries
// the same three values, takes cost through the same variation_id tag on the
// ledgers and is counted in the contract sum by getAdjustedSum() alone.

const blankOr = (v: unknown) => v === null || v === undefined ? 'Blank' : auditMoney(Number(v))
const text    = (v: unknown) => { const s = String(v ?? '').trim(); return s === '' ? null : s }
const days    = (v: unknown) => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? n : null
}
const bad = (error: string) => NextResponse.json({ error }, { status: 400 })

export async function GET(_: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'viewer')
  if (!guard.ok) return guard.res
  await initDB()
  const [r, coded] = await Promise.all([
    db.execute({ sql: `SELECT * FROM variations WHERE project_id=? AND kind=? ORDER BY ref`, args: [params.id, CLAIM] }),
    getVariationCodedSummaries(params.id),
  ])
  const cost = Object.fromEntries(coded.map(c => [c.id, c.coded_cost]))
  return NextResponse.json((r.rows as any[]).map(v => ({ ...v, coded_cost: cost[String(v.id)] || 0 })))
}

export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'editor')
  if (!guard.ok) return guard.res
  await initDB()
  const b = await req.json()

  const description = text(b.description)
  if (!description) return bad('Enter a description')
  const status = b.status || 'Notified'
  if (!CLAIM_STATUSES.includes(status)) return bad('Pick a status from the list')
  const type = text(b.category)
  if (type && !CLAIM_TYPES.includes(type as any)) return bad('Pick a claim type from the list')

  // Next free CL number, so a deleted claim never hands its ref to a new one
  let ref = text(b.ref)
  const refs = await db.execute({ sql: `SELECT ref FROM variations WHERE project_id=?`, args: [params.id] })
  const taken = new Set((refs.rows as any[]).map(r => String(r.ref).toLowerCase()))
  if (ref && taken.has(ref.toLowerCase())) return bad(`${ref} is already on a register`)
  if (!ref) {
    let n = 0
    for (const r of refs.rows as any[]) {
      const m = /^CL-(\d+)$/i.exec(String(r.ref))
      if (m) n = Math.max(n, Number(m[1]))
    }
    ref = `CL-${String(n + 1).padStart(3, '0')}`
  }

  const id = cuid()
  await db.execute({
    sql: `INSERT INTO variations
          (id, project_id, kind, ref, description, status, category,
           date_notified, date_submitted, date_approved, days_claimed, days_awarded,
           income_value, approved_value, expected_recovery, cost_estimate, cost_actual, pct_complete, notes)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    args: [
      id, params.id, CLAIM, ref, description, status, type,
      text(b.date_notified), text(b.date_submitted), text(b.date_approved),
      days(b.days_claimed), days(b.days_awarded),
      Number(b.income_value) || 0, nullableMoney(b.approved_value), nullableMoney(b.expected_recovery),
      0, 0, 0, text(b.notes),
    ],
  })
  const session = await getSession()
  await writeAudit(params.id, 'Claim', 'Created', `${ref} · ${description}`, 'Status', null, status, session?.name ?? 'Unknown')
  return NextResponse.json({ id, ref })
}

// Changes only the fields it is sent
export async function PATCH(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'editor')
  if (!guard.ok) return guard.res
  await initDB()
  const b = await req.json()

  const old = await db.execute({
    sql: `SELECT * FROM variations WHERE id=? AND project_id=? AND kind=?`,
    args: [b.id, params.id, CLAIM],
  })
  const o = old.rows[0] as any
  if (!o) return NextResponse.json({ error: 'Claim not found' }, { status: 404 })

  const set: Record<string, string | number | null> = {}
  if ('description' in b) {
    const d = text(b.description)
    if (!d) return bad('Enter a description')
    set.description = d
  }
  if ('status' in b) {
    if (!CLAIM_STATUSES.includes(b.status)) return bad('Pick a status from the list')
    set.status = b.status
  }
  if ('category' in b) {
    const t = text(b.category)
    if (t && !CLAIM_TYPES.includes(t as any)) return bad('Pick a claim type from the list')
    set.category = t
  }
  for (const f of ['date_notified', 'date_submitted', 'date_approved', 'notes'] as const) if (f in b) set[f] = text(b[f])
  for (const f of ['days_claimed', 'days_awarded'] as const) if (f in b) set[f] = days(b[f])
  if ('income_value' in b) set.income_value = Number(b.income_value) || 0
  for (const f of ['approved_value', 'expected_recovery'] as const) if (f in b) set[f] = nullableMoney(b[f])

  const cols = Object.keys(set)
  if (cols.length === 0) return NextResponse.json({ ok: true })
  await db.execute({
    sql: `UPDATE variations SET ${cols.map(c => `${c}=?`).join(', ')} WHERE id=? AND project_id=? AND kind=?`,
    args: [...cols.map(c => set[c]), b.id, params.id, CLAIM],
  })

  const now = { ...o, ...set }
  const session = await getSession()
  await auditChanges(params.id, 'Claim', `${o.ref} · ${o.description}`, [
    { field: 'Status',            old: String(o.status || ''),             next: String(now.status || '') },
    { field: 'Claimed value',     old: auditMoney(Number(o.income_value)), next: auditMoney(Number(now.income_value)) },
    { field: 'Agreed value',      old: blankOr(o.approved_value),          next: blankOr(now.approved_value) },
    { field: 'Expected recovery', old: blankOr(o.expected_recovery),       next: blankOr(now.expected_recovery) },
    { field: 'Days claimed',      old: o.days_claimed ?? null,             next: now.days_claimed ?? null },
    { field: 'Days awarded',      old: o.days_awarded ?? null,             next: now.days_awarded ?? null },
    { field: 'Notice date',       old: o.date_notified ?? null,            next: now.date_notified ?? null },
  ], session?.name ?? 'Unknown')
  return NextResponse.json({ ok: true })
}

// A claim with cost coded to it is kept: move the lines off it first, so cost
// never points at a claim that is gone
export async function DELETE(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const guard = await requireProjectApi(params.id, 'editor')
  if (!guard.ok) return guard.res
  await initDB()
  const { id } = await req.json()
  const old = await db.execute({
    sql: `SELECT ref, description FROM variations WHERE id=? AND project_id=? AND kind=?`,
    args: [id, params.id, CLAIM],
  })
  const o = old.rows[0] as any
  if (!o) return NextResponse.json({ ok: true })

  const used = await db.execute({
    sql: `SELECT (SELECT COUNT(*) FROM cost_lines      WHERE project_id=? AND variation_id=?)
               + (SELECT COUNT(*) FROM committed_lines WHERE project_id=? AND variation_id=?)
               + (SELECT COUNT(*) FROM forecast_lines  WHERE project_id=? AND variation_id=?)
               + (SELECT COUNT(*) FROM sub_certs       WHERE project_id=? AND variation_id=?) AS n`,
    args: [params.id, id, params.id, id, params.id, id, params.id, id],
  })
  const n = Number((used.rows[0] as any)?.n) || 0
  if (n > 0) {
    return NextResponse.json({ error: `${n} line${n === 1 ? ' is' : 's are'} coded to ${o.ref}. Move them first.` }, { status: 409 })
  }

  await db.execute({ sql: `DELETE FROM variations WHERE id=? AND project_id=? AND kind=?`, args: [id, params.id, CLAIM] })
  const session = await getSession()
  await writeAudit(params.id, 'Claim', 'Deleted', `${o.ref} · ${o.description}`, undefined, undefined, undefined, session?.name ?? 'Unknown')
  return NextResponse.json({ ok: true })
}
