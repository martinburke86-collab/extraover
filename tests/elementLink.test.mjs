// A cost code is tied to its element by id (v66). Run with: npm run build && npm test
// The database is loaded from tests/fixtures/v64.sql, a real v64 database as
// SQL text, so the update that adds the link runs here as it does in
// production. v64.expected.json holds the figures v64 itself showed for it.
//
// The two projects, Tricky and Twin, share element names. Both had Frame
// renamed to Structural Frame and External Drainage to Drainage. Tricky also
// has codes no element matches: F2 on 'Fraem', R2 on 'roof', U1 on
// 'Upper Floors ' (trailing space), D2 on a blank, and Z1 on 'Twin Only', a
// name that is an element of Twin alone.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, rmSync, copyFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createClient } from '@libsql/client'
import { start, ROOT } from './server.mjs'

const FIX = path.join(ROOT, 'tests', 'fixtures')
const expected = JSON.parse(readFileSync(path.join(FIX, 'v64.expected.json'), 'utf8'))
const T = expected.tricky.id, U = expected.twin.id

let app, owner
before(async () => {
  app = await start({ prepare: async dbFile => {
    const c = createClient({ url: `file:${dbFile}` })
    await c.executeMultiple(readFileSync(path.join(FIX, 'v64.sql'), 'utf8'))
    c.close()
  } })
  owner = await app.signIn('o@example.com')
})
after(async () => { await app?.stop() })

const sql = async (q, args = []) => {
  const c = createClient({ url: `file:${app.dbFile}` })
  try { return (await c.execute({ sql: q, args })).rows } finally { c.close() }
}
const get = async url => { const r = await owner.get(url); assert.equal(r.status, 200, `${url}: ${r.text}`); return r.json }
const dash = id => get(`/api/projects/${id}/dashboard`)
const figures = j => j.trades.map(t => ({ trade: t.trade, totalCTD: t.totalCTD, committed: t.committed, uncommitted: t.uncommitted, efc: t.efc, projectedPL: t.projectedPL }))
const codes = async id => Object.fromEntries((await get(`/api/projects/${id}/cost-codes`)).map(c => [c.code, c]))
const tradeId = async (id, name) => (await get(`/api/projects/${id}/trades`)).find(t => t.name === name)?.id
const importCsv = (id, type, csv) => owner.upload(`/api/projects/${id}/import`, { type, file: new Blob([csv], { type: 'text/csv' }) })

test('the update ran clean on a v64 database', async () => {
  assert.doesNotMatch(app.log(), /Migration failed/)
  assert.ok(!(await dash(T)).healthIssues.some(i => i.id === 'database-update-failed'))
})

test('a v64 database shows the same figures, to the cent', async t => {
  for (const [label, want] of Object.entries(expected)) await t.test(label, async () => {
    const j = await dash(want.id)
    assert.deepEqual(figures(j), want.trades)
    for (const [k, v] of Object.entries(want.kpis)) assert.equal(j.kpis[k], v, k)
    assert.equal(j.healthIssues.find(i => i.id === 'codes-without-element')?.detail ?? null, want.codesOffElement)
    const b = await get(`/api/projects/${want.id}/efc-breakdown`)
    assert.equal(b.efc, want.breakdown.efc)
    assert.deepEqual(b.lines.map(l => [l.code, l.trade, l.ctd, l.committed]), want.breakdown.lines)
  })
})

test('every code is linked to its own project\'s element, and only to that', async () => {
  const rows = await sql(`SELECT cc.project_id, cc.code, cc.trade, cc.trade_id,
      (SELECT t.id FROM trades t WHERE t.project_id=cc.project_id AND t.name=cc.trade) AS by_name
    FROM cost_codes cc WHERE cc.project_id IN (?,?)`, [T, U])
  assert.ok(rows.length >= 16)
  for (const r of rows) assert.equal(r.trade_id, r.by_name, `${r.code} ${r.trade}`)
  const off = rows.filter(r => r.project_id === T && r.trade_id === null).map(r => r.code).sort()
  assert.deepEqual(off, ['D2', 'F2', 'R2', 'U1', 'Z1'])
  // Twin Only is an element of the other project. The name alone is no link
  assert.ok(await tradeId(U, 'Twin Only')); assert.equal((await codes(T)).Z1.trade, 'Twin Only')
  assert.ok(!rows.some(r => r.project_id === U && r.trade_id === null))
})

test('sums follow the link, not the name kept on the code', async () => {
  const before = figures(await dash(U))
  await sql(`UPDATE cost_codes SET trade='Nonsense' WHERE project_id=? AND code='R1'`, [U])
  assert.deepEqual(figures(await dash(U)), before)
  // Every screen reads the element through the link
  assert.equal((await codes(U)).R1.trade, 'Roof')
  for (const sheet of ['cost-to-date', 'committed'])
    assert.ok((await get(`/api/projects/${U}/${sheet}`)).filter(l => l.code === 'R1').every(l => l.trade === 'Roof'), sheet)
  const b = await get(`/api/projects/${U}/buildup?figure=ctd&element=Roof`)
  assert.ok(b.table.rows.some(r => r.cells[0] === 'R1'))
  await sql(`UPDATE cost_codes SET trade='Roof' WHERE project_id=? AND code='R1'`, [U])
})

test('renaming an element keeps its cost, its codes and its cash flow', async () => {
  const url = `/api/projects/${U}`
  const before = figures(await dash(U))
  const roof = await tradeId(U, 'Roof')
  assert.equal((await owner.patch(`${url}/trades`, { tradeId: roof, name: ' Roofing ' })).status, 200)
  assert.deepEqual(figures(await dash(U)), before.map(t => t.trade === 'Roof' ? { ...t, trade: 'Roofing' } : t))
  const c = await codes(U)
  assert.deepEqual([c.R1.trade, c.R2.trade, c.R1.trade_id], ['Roofing', 'Roofing', roof])
  assert.deepEqual((await sql(`SELECT trade FROM cost_codes WHERE project_id=? AND code='R1'`, [U]))[0].trade, 'Roofing')
  // Cash flow dates and monthly figures are held by name and follow the rename
  const cash = await get(`${url}/cashflow`)
  assert.equal(cash.bands.find(b => b.trade_name === 'Roofing')?.finish_date, '2026-12-31')
  assert.ok(!cash.bands.some(b => b.trade_name === 'Roof'))
  assert.deepEqual((await sql(`SELECT trade_name, amount FROM cashflow_month_overrides WHERE project_id=?`, [U])).map(r => [r.trade_name, r.amount]), [['Roofing', 12345]])
  // The other project's Roof is untouched
  assert.ok(await tradeId(T, 'Roof')); assert.equal((await codes(T)).R1.trade, 'Roof')

  // A name already in use is refused and nothing changes, through either route
  for (const [route, body] of [['trades', { name: 'drainage' }], ['elements', { name: 'Drainage', budget: 1, sortOrder: 1 }]]) {
    const r = await owner.patch(`${url}/${route}`, { tradeId: roof, ...body })
    assert.equal(r.status, 409, route); assert.match(r.json.error, /already called/i)
  }
  assert.deepEqual(figures(await dash(U)), before.map(t => t.trade === 'Roof' ? { ...t, trade: 'Roofing' } : t))
  assert.equal((await owner.patch(`${url}/elements`, { tradeId: roof, name: 'Roof', budget: 120000, sortOrder: 13 })).status, 200)
  assert.deepEqual(figures(await dash(U)).map(t => [t.trade, t.efc]), before.map(t => [t.trade, t.efc]))
})

test('a code waiting under a name joins the element that takes it', async () => {
  // F2 on Tricky was typed as Fraem and carries 12,000 of cost
  const frame = async () => (await dash(T)).trades.find(t => t.id === frameId)
  const frameId = await tradeId(T, 'Structural Frame')
  assert.equal((await frame()).totalCTD, 45000)
  assert.equal((await owner.patch(`/api/projects/${T}/trades`, { tradeId: frameId, name: 'Fraem' })).status, 200)
  assert.equal((await frame()).totalCTD, 57000)
  assert.equal((await codes(T)).F2.trade_id, frameId)
  assert.equal((await owner.patch(`/api/projects/${T}/trades`, { tradeId: frameId, name: 'Structural Frame' })).status, 200)
  assert.equal((await frame()).totalCTD, 57000, 'once linked, a code stays with its element')
  assert.equal((await codes(T)).F2.trade, 'Structural Frame')

  // U1 waits under 'Upper Floors ' with a trailing space. A new element of
  // exactly that name cannot be made (names are trimmed), so it stays off
  const up = await owner.upload(`/api/projects/${T}/elements`, { mode: 'add', file: new Blob(['Element,Budget\nStairs,1000\n']) })
  assert.equal(up.json.inserted, 1)
  assert.equal((await codes(T)).U1.trade_id, null)
  // D2 is moved onto the new element by the QS and its cost follows
  const d2 = (await codes(T)).D2
  assert.equal((await owner.patch(`/api/projects/${T}/cost-codes/${d2.id}`, { trade: 'Stairs' })).status, 200)
  const stairs = (await dash(T)).trades.find(t => t.trade === 'Stairs')
  assert.equal(stairs.totalCTD, 4250); assert.equal((await codes(T)).D2.trade_id, stairs.id)
})

test('a code is linked when it is added, edited or imported', async () => {
  const url = `/api/projects/${U}`
  const roof = await tradeId(U, 'Roof'), drain = await tradeId(U, 'Drainage')
  assert.equal((await owner.post(`${url}/cost-codes`, { code: 'N1', description: 'New', trade: 'Roof' })).status, 200)
  assert.equal((await owner.post(`${url}/cost-codes`, { code: 'N0', description: 'Bad', trade: 'roof' })).status, 400)
  let c = await codes(U)
  assert.equal(c.N1.trade_id, roof)
  await owner.post(`${url}/cost-to-date`, { code: 'N1', postedCost: 1000 })
  const ctd = async name => (await dash(U)).trades.find(t => t.trade === name).totalCTD
  const [r0, d0] = [await ctd('Roof'), await ctd('Drainage')]
  // Moving the code moves its cost, and an edit that names the same element moves nothing
  assert.equal((await owner.patch(`${url}/cost-codes/${c.N1.id}`, { trade: 'Drainage' })).status, 200)
  assert.deepEqual([await ctd('Roof'), await ctd('Drainage')], [r0 - 1000, d0 + 1000])
  assert.equal((await owner.patch(`${url}/cost-codes/${c.N1.id}`, { trade: 'Drainage', description: 'Still here' })).status, 200)
  assert.equal((await owner.patch(`${url}/cost-codes/${c.N1.id}`, { trade: 'Nope' })).status, 400)
  assert.equal((await codes(U)).N1.trade_id, drain)
  // Import: the project's spelling is found, a blank keeps the element, an unknown one is not stored
  const imp = await importCsv(U, 'cost-codes', 'Code,Description,Element\nN1,Back,roof\nN2,Fresh,DRAINAGE\nN3,Lost,Nowhere\nF1,Kept,\n')
  assert.equal(imp.json.errors.length, 1)
  c = await codes(U)
  assert.deepEqual([c.N1.trade_id, c.N2.trade_id, c.N3.trade_id, c.F1.trade], [roof, drain, null, 'Structural Frame'])
  assert.deepEqual([await ctd('Roof'), await ctd('Drainage')], [r0, d0])
})

test('removing an element takes its unused codes and unlinks the ones the prelims sheet uses', async () => {
  const p = (await owner.post('/api/projects', { name: 'Gone', code: 'GO', contractSum: 1000,
    selectedElements: ['Roof', 'Preliminaries'], budgets: { Roof: 1000, Preliminaries: 500 } })).json.id
  const url = `/api/projects/${p}`
  assert.equal((await owner.post(`${url}/cost-codes`, { code: 'A.01', description: 'On the sheet', trade: 'Preliminaries' })).status, 200)
  assert.equal((await owner.post(`${url}/cost-codes`, { code: 'PX', description: 'Spare', trade: 'Preliminaries' })).status, 200)
  assert.equal((await owner.del(`${url}/elements`, { tradeId: await tradeId(p, 'Preliminaries') })).status, 200)
  const c = await codes(p)
  assert.equal(c.PX, undefined)
  assert.deepEqual([c['A.01'].trade, c['A.01'].trade_id], ['Preliminaries', null])
  // The element comes back under the same name and the kept code rejoins it
  const up = await owner.upload(`${url}/elements`, { mode: 'add', file: new Blob(['Element,Budget\nPreliminaries,500\n']) })
  assert.equal(up.json.inserted, 1)
  assert.equal((await codes(p))['A.01'].trade_id, await tradeId(p, 'Preliminaries'))
})

test('a backup made before v66 restores with every code on its element', async () => {
  const want = figures(await dash(U))
  const b = (await owner.get(`/api/projects/${U}/backup`)).json
  assert.ok(b.tables.cost_codes.every(c => 'trade_id' in c))
  const restore = async file => {
    const r = await owner.post('/api/projects/restore', file)
    assert.equal(r.status, 200, r.text); return r.json.id
  }
  // As made today: the links are remapped to the new project's own elements
  const now = await restore(b)
  assert.deepEqual(figures(await dash(now)), want)
  const own = new Set((await get(`/api/projects/${now}/trades`)).map(t => t.id))
  assert.ok(Object.values(await codes(now)).every(c => c.trade_id === null || own.has(c.trade_id)))
  // As made by v64: no link in the file at all
  const old = structuredClone(b)
  for (const c of old.tables.cost_codes) delete c.trade_id
  assert.deepEqual(figures(await dash(await restore(old))), want)
})

test('what an older version writes is picked up on the next start', async () => {
  // After a roll back, v64 would run on this database for a while. It knows
  // nothing of the link: it adds codes without one and moves a code by name
  const p = (await owner.post('/api/projects', { name: 'Rolled back', code: 'RB', contractSum: 1000,
    selectedElements: ['Frame', 'Roof'], budgets: { Frame: 1000, Roof: 1000 } })).json.id
  const url = `/api/projects/${p}`
  assert.equal((await owner.post(`${url}/cost-codes`, { code: 'M1', description: 'Moved', trade: 'Frame' })).status, 200)
  await owner.post(`${url}/cost-to-date`, { code: 'M1', postedCost: 700 })
  await sql(`UPDATE cost_codes SET trade='Roof' WHERE project_id=? AND code='M1'`, [p])
  await sql(`INSERT INTO cost_codes (id, project_id, code, description, trade, category, notes) VALUES ('old1',?,'O1','Added','Roof','Labour',NULL)`, [p])
  await sql(`INSERT INTO cost_lines (id, project_id, cost_code_id, posted_cost, accruals, sub_recon) VALUES ('oldl',?,'old1',50,0,0)`, [p])
  const ctd = async (who, name) => (await who.get(`${url}/dashboard`)).json.trades.find(t => t.trade === name).totalCTD
  assert.deepEqual([await ctd(owner, 'Frame'), await ctd(owner, 'Roof')], [700, 0], 'not seen until the next start')

  const dir = mkdtempSync(path.join(tmpdir(), 'extraover-copy-'))
  const copy = path.join(dir, 'copy.db')
  await sql(`VACUUM INTO '${copy}'`)
  const next = await start({ prepare: dbFile => copyFileSync(copy, dbFile) })
  try {
    const o = await next.signIn('o@example.com')
    assert.deepEqual([await ctd(o, 'Frame'), await ctd(o, 'Roof')], [0, 750])
    assert.doesNotMatch(next.log(), /Migration failed/)
  } finally { await next.stop(); rmSync(dir, { recursive: true, force: true }) }
})
