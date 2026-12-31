// Claims that are not variations: loss and expense, delay (v67).
// Run with: npm run build && npm test
// The database is tests/fixtures/v64.sql, a real v64 database, with two
// variations added to Twin as v64 stored them, so the update that tells a
// claim from a variation runs over rows that were there before it.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createClient } from '@libsql/client'
import ExcelJS from 'exceljs'
import { start, ROOT } from './server.mjs'

const FIX = path.join(ROOT, 'tests', 'fixtures')
const expected = JSON.parse(readFileSync(path.join(FIX, 'v64.expected.json'), 'utf8'))
const T = expected.tricky.id, U = expected.twin.id
const url = `/api/projects/${U}/claims`, vars = `/api/projects/${U}/variations`

let app, owner, viewer, first
before(async () => {
  app = await start({ prepare: async dbFile => {
    const c = createClient({ url: `file:${dbFile}` })
    await c.executeMultiple(readFileSync(path.join(FIX, 'v64.sql'), 'utf8'))
    // VO-001 approved in full at 10,000. VO-002 claimed at 20,000, 8,000 expected
    await c.execute({ sql: `INSERT INTO variations (id, project_id, ref, description, status, income_value, approved_value, expected_recovery, cost_estimate)
      VALUES ('old-vo-1', ?, 'VO-001', 'Extra steel', 'Approved', 10000, NULL, NULL, 6000), ('old-vo-2', ?, 'VO-002', 'Revised roof', 'Submitted', 20000, NULL, 8000, 0)`, args: [U, U] })
    c.close()
  } })
  owner = await app.signIn('o@example.com')
  const user = { name: 'viewer', email: 'viewer@example.com', password: app.PASSWORD, globalRole: 'viewer' }
  assert.equal((await owner.post('/api/admin/users', user)).status, 200)
  const id = (await owner.get('/api/admin/users')).json.users.find(u => u.email === user.email).id
  assert.equal((await owner.put('/api/admin/user-projects', { userId: id, projectId: U, role: 'viewer' })).status, 200)
  viewer = await app.signIn(user.email)
  first = (await dash(U)).kpis
})
after(async () => { await app?.stop() })

const get = async u => { const r = await owner.get(u); assert.equal(r.status, 200, `${u}: ${r.text}`); return r.json }
const dash = id => get(`/api/projects/${id}/dashboard`)
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.005, `${what}: ${a} vs ${b}`)
const sum = (rows, f) => rows.reduce((s, r) => s + f(r), 0)
const add = async body => { const r = await owner.post(url, body); assert.equal(r.status, 200, r.text); return r.json }
const save = async (id, change) => { const r = await owner.patch(url, { id, ...change }); assert.equal(r.status, 200, r.text) }
const claim = async id => (await get(url)).find(c => c.id === id)
const issue = async id => (await dash(U)).healthIssues.find(i => i.id === id)
const pane = figure => get(`/api/projects/${U}/buildup?figure=${figure}`)

test('the update ran clean and every row already there is a variation', async () => {
  assert.doesNotMatch(app.log(), /Migration failed/)
  assert.deepEqual((await get(vars)).map(v => [v.ref, v.kind]), [['VO-001', 'variation'], ['VO-002', 'variation']])
  assert.deepEqual(await get(url), [])
  near(first.approvedVars, 10000, 'approved variations'); near(first.adjustedSum, first.contractSum + 10000, 'adjusted')
  near(first.projectedSum, first.contractSum + 18000, 'projected')
  assert.equal(first.agreedClaims, 0); assert.equal(first.expectedClaims, 0)
  // The other project in the file shows what v64 showed
  const t = (await dash(T)).kpis
  for (const [k, v] of Object.entries(expected.tricky.kpis)) assert.equal(t[k], v, k)
})

test('a claim counts in the contract sum as a variation does, beside the variations', async () => {
  // 50,000 claimed, nothing agreed, nothing expected: no figure moves
  const { id, ref } = await add({ description: 'Prolongation, 6 weeks', category: 'Delay', income_value: 50000, days_claimed: 30, date_notified: '2026-11-02' })
  assert.equal(ref, 'CL-001')
  let k = (await dash(U)).kpis
  near(k.projectedSum, first.projectedSum, 'nothing expected'); near(k.adjustedSum, first.adjustedSum, 'nothing agreed'); near(k.forecastMargin, first.forecastMargin, 'margin')
  // 30,000 expected: the projected sum and the margin rise by it, the adjusted sum stays
  await save(id, { expected_recovery: 30000 })
  let d = await dash(U); k = d.kpis
  near(k.adjustedSum, first.adjustedSum, 'adjusted'); near(k.projectedSum, first.projectedSum + 30000, 'projected')
  near(k.forecastMargin, first.forecastMargin + 30000, 'margin'); near(k.expectedClaims, 30000, 'expected on claims')
  near(k.approvedVars, 10000, 'approved variations hold'); near(k.expectedVars, 18000, 'expected on variations holds')
  near(sum(d.trades, t => t.projectedPL), k.forecastMargin, 'elements add to the margin')
  // Part agreed at 12,000: that much moves into the adjusted sum
  await save(id, { approved_value: 12000 })
  k = (await dash(U)).kpis
  near(k.agreedClaims, 12000, 'agreed'); near(k.adjustedSum, first.adjustedSum + 12000, 'adjusted'); near(k.projectedSum, first.projectedSum + 30000, 'projected holds')
  near(k.approvedVars, 10000, 'approved variations hold')
  // Agreed: expected recovery is the agreed value. Blank agreed is the whole claim
  await save(id, { status: 'Agreed' })
  k = (await dash(U)).kpis
  near(k.adjustedSum, first.adjustedSum + 12000, 'agreed at 12,000'); near(k.projectedSum, first.projectedSum + 12000, 'projected follows')
  await save(id, { approved_value: null })
  k = (await dash(U)).kpis
  near(k.agreedClaims, 50000, 'whole claim'); near(k.projectedSum, first.projectedSum + 50000, 'projected, whole claim')
  // Rejected or withdrawn counts for nothing, whatever is typed
  for (const status of ['Rejected', 'Withdrawn']) {
    await save(id, { status, approved_value: 12000, expected_recovery: 30000 })
    k = (await dash(U)).kpis
    near(k.agreedClaims, 0, status); near(k.projectedSum, first.projectedSum, status); near(k.adjustedSum, first.adjustedSum, status)
  }
  // Back to live for the tests that follow: 12,000 agreed, 30,000 expected
  await save(id, { status: 'Under Review' })
  const row = await claim(id)
  assert.deepEqual([row.kind, row.category, row.days_claimed, row.date_notified, row.approved_value, row.expected_recovery], ['claim', 'Delay', 30, '2026-11-02', 12000, 30000])
})

test('the build-ups show claims on their own lines and add up', async () => {
  const k = (await dash(U)).kpis
  const adj = await pane('adjustedSum')
  near(adj.value, k.adjustedSum, 'adjusted pane')
  assert.deepEqual(adj.parts.map(p => [p.op, p.value]), [['', k.contractSum], ['+', 10000], ['+', 12000], ['=', k.adjustedSum]])
  assert.equal(adj.parts[2].drill.figure, 'agreedClaims')
  const agreed = await pane('agreedClaims')
  near(agreed.value, 12000, 'agreed pane'); assert.deepEqual(agreed.table.rows.map(r => r.cells[0]), ['CL-001']); assert.match(agreed.source.href, /\/claims$/)
  // Approved Variations lists variations only
  const av = await pane('approvedVars')
  near(av.value, 10000, 'approved variations pane'); assert.deepEqual(av.table.rows.map(r => r.cells[0]), ['VO-001'])
  // Expected, not yet approved: 8,000 on VO-002 and 18,000 on the claim
  const un = await pane('expectedUnapproved')
  near(un.value, 26000, 'not yet approved'); near(un.value, k.projectedSum - k.adjustedSum, 'is the gap on the dashboard')
  assert.deepEqual(un.table.rows.map(r => [r.cells[0], r.cells[3]]), [['VO-002', 8000], ['CL-001', 18000]])
  const proj = await pane('projectedSum')
  near(proj.value, k.projectedSum, 'projected pane'); near(proj.parts[1].value, 26000, 'projected pane part')
  near(proj.table.total.at(-1), 26000, 'projected pane rows'); near(proj.parts[0].value + proj.parts[1].value, proj.value, 'parts add up')
})

test('the two registers stay apart', async () => {
  const [c] = await get(url)
  assert.deepEqual((await get(vars)).map(v => v.ref), ['VO-001', 'VO-002'])
  // The variations route cannot change or delete a claim
  await owner.patch(vars, { ...c, description: 'Changed', status: 'Approved', income_value: 1 })
  await owner.del(vars, { id: c.id })
  assert.deepEqual([c.description, c.status, c.income_value], (r => [r.description, r.status, r.income_value])(await claim(c.id)))
  // The claims route cannot change or delete a variation
  assert.equal((await owner.patch(url, { id: 'old-vo-1', income_value: 1 })).status, 404)
  await owner.del(url, { id: 'old-vo-1' })
  assert.equal((await get(vars)).find(v => v.id === 'old-vo-1').income_value, 10000)
  // A new variation takes the next VO number, a new claim the next CL number
  assert.equal((await owner.post(vars, { description: 'Third', status: 'Instructed' })).json.ref, 'VO-003')
  const two = await add({ description: 'Second claim' }), three = await add({ description: 'Third claim' })
  assert.deepEqual([two.ref, three.ref], ['CL-002', 'CL-003'])
  // A deleted claim does not hand its ref to the next one
  assert.equal((await owner.del(url, { id: two.id })).status, 200)
  const four = await add({ description: 'Fourth claim' })
  assert.equal(four.ref, 'CL-004')
  for (const id of [three.id, four.id]) assert.equal((await owner.del(url, { id })).status, 200)
  assert.deepEqual((await get(url)).map(x => x.ref), ['CL-001'])
})

test('the server refuses what the sheet would not offer', async () => {
  const [c] = await get(url)
  const refused = async (method, body, status = 400) => assert.equal((await owner.send(method, url, body)).status, status, JSON.stringify(body))
  await refused('POST', { description: '  ' })
  await refused('POST', { description: 'x', status: 'Approved' })       // a variation status, not a claim one
  await refused('POST', { description: 'x', category: 'Dayworks' })
  await refused('POST', { description: 'x', ref: 'VO-001' })            // already a variation
  await refused('POST', { description: 'x', ref: 'cl-001' })
  await refused('PATCH', { id: c.id, status: 'On Hold' })
  await refused('PATCH', { id: c.id, description: '' })
  await refused('PATCH', { id: c.id, category: 'Nonsense' })
  await refused('PATCH', { id: 'no-such-claim', notes: 'x' }, 404)
  assert.deepEqual((await get(url)).map(x => x.ref), ['CL-001'])
  // A field that is not sent is left alone, and one that is not a claim field is ignored
  await save(c.id, { notes: 'Note', kind: 'variation', project_id: T, ref: 'VO-009' })
  const now = await claim(c.id)
  assert.deepEqual([now.notes, now.kind, now.ref, now.income_value, now.expected_recovery], ['Note', 'claim', 'CL-001', 50000, 30000])
  // Days are a number or blank, never negative
  await save(c.id, { days_awarded: -4 }); assert.equal((await claim(c.id)).days_awarded, null)
  await save(c.id, { days_awarded: 10 }); assert.equal((await claim(c.id)).days_awarded, 10)
})

test('a viewer reads the register and cannot change it, another project cannot reach it', async () => {
  const [c] = await get(url)
  assert.equal((await viewer.get(url)).status, 200)
  assert.equal((await viewer.get(`/${U}/claims`)).status, 200)
  assert.equal((await viewer.post(url, { description: 'x' })).status, 403)
  assert.equal((await viewer.patch(url, { id: c.id, income_value: 1 })).status, 403)
  assert.equal((await viewer.del(url, { id: c.id })).status, 403)
  assert.equal((await viewer.get(`/api/projects/${T}/claims`)).status, 403)
  // Through the other project's address the claim is not found
  assert.equal((await owner.patch(`/api/projects/${T}/claims`, { id: c.id, income_value: 1 })).status, 404)
  await owner.del(`/api/projects/${T}/claims`, { id: c.id })
  assert.equal((await claim(c.id)).income_value, 50000)
  assert.deepEqual(await get(`/api/projects/${T}/claims`), [])
})

test('cost is coded to a claim on the ledgers and reaches EFC once', async () => {
  const [c] = await get(url)
  const code = (await get(`/api/projects/${U}/cost-codes`)).find(x => x.trade_id).code
  const before = (await dash(U)).kpis
  const line = (await owner.post(`/api/projects/${U}/cost-to-date`, { code, postedCost: 7000, variationId: c.id })).json.id
  const k = (await dash(U)).kpis
  // The line is ordinary cost on its code. Coding it to the claim adds nothing more
  near(k.actualsTotal, before.actualsTotal + 7000, 'cost to date')
  near((await claim(c.id)).coded_cost, 7000, 'coded cost')
  const p = await get(`/api/projects/${U}/buildup?figure=variationCost&id=${c.id}`)
  near(p.value, 7000, 'coded cost pane'); assert.match(p.rule, /this claim$/)
  // The claim is offered on the ledgers beside the variations
  const page = (await owner.get(`/${U}/cost-to-date`)).text
  assert.match(page, /CL-001/); assert.match(page, /VO-001/)
  // A claim with cost coded to it cannot be deleted
  const r = await owner.del(url, { id: c.id })
  assert.equal(r.status, 409); assert.match(r.json.error, /1 line is coded to CL-001/)
  assert.ok(await claim(c.id))
  // Off the claim, the cost stays in the ledger and the claim can go
  const lines = await get(`/api/projects/${U}/cost-to-date`)
  const l = lines.find(x => x.id === line)
  assert.equal((await owner.patch(`/api/projects/${U}/cost-to-date`, { lineId: line, postedCost: 7000, accruals: 0, subRecon: 0, notes: l.notes ?? null, variationId: null })).status, 200)
  near((await claim(c.id)).coded_cost, 0, 'coded cost cleared'); near((await dash(U)).kpis.actualsTotal, before.actualsTotal + 7000, 'cost kept')
})

test('the checks watch notice dates, value with no cost and expected recovery out of range', async () => {
  // CL-001 has a notice date and 18,000 expected beyond what is agreed, with no cost coded
  assert.equal(await issue('claims-no-notice'), undefined)
  const noCost = await issue('claims-expected-no-cost')
  assert.equal(noCost.severity, 'info'); assert.match(noCost.title, /18,000/); assert.equal(noCost.href, 'claims')
  // The variation check does not count the claim, and the claim check does not count the variation
  assert.match((await issue('vars-expected-no-cost')).title, /8,000/)
  assert.equal(await issue('claims-expected-range'), undefined)
  // An open claim with no notice date is flagged until the date is entered or the claim is closed
  const { id } = await add({ description: 'Disruption to fit out', category: 'Disruption', income_value: 5000 })
  let w = await issue('claims-no-notice')
  assert.equal(w.severity, 'warning'); assert.match(w.detail, /^CL-002\./); assert.equal(w.href, 'claims')
  await save(id, { status: 'Withdrawn' }); assert.equal(await issue('claims-no-notice'), undefined)
  await save(id, { status: 'Submitted' }); assert.ok(await issue('claims-no-notice'))
  await save(id, { date_notified: '2026-12-01' }); assert.equal(await issue('claims-no-notice'), undefined)
  // Expecting more than was claimed
  await save(id, { expected_recovery: 9000 })
  assert.match((await issue('claims-expected-range')).detail, /CL-002 expects €9,000 on a claim of €5,000/)
  await save(id, { expected_recovery: null })
  assert.equal(await issue('claims-expected-range'), undefined)
  assert.equal((await owner.del(url, { id })).status, 200)
  // No check blocks the period lock on a claim
  assert.ok(!(await dash(U)).healthIssues.some(i => i.id.startsWith('claims-') && i.severity === 'error'))
})

test('the register page, the dashboard, the workbook and the report carry the claim', async () => {
  const page = (await owner.get(`/${U}/claims`)).text
  assert.match(page, /Claims Register/); assert.match(page, /CL-001/); assert.match(page, /Prolongation, 6 weeks/)
  assert.doesNotMatch(page, /Application error|__next_error__/)
  assert.doesNotMatch((await owner.get(`/${U}/variations`)).text, /Prolongation, 6 weeks/)
  assert.match((await owner.get(`/${U}/dashboard`)).text, /Agreed Claims/)
  assert.doesNotMatch((await owner.get(`/${T}/dashboard`)).text, /Agreed Claims/)

  const k = (await dash(U)).kpis
  const book = async id => { const wb = new ExcelJS.Workbook(); await wb.xlsx.load((await owner.get(`/api/projects/${id}/export`)).buf); return wb }
  const wb = await book(U)
  const ws = wb.getWorksheet('Claims')
  const rows = []; ws.eachRow(r => rows.push(r.values.slice(1)))
  const line = rows.find(r => r[0] === 'CL-001')
  assert.deepEqual([line[2], line[3], line[7], line[9], line[10], line[11]], ['Delay', 'Under Review', 30, 50000, 12000, 30000])
  assert.ok(!wb.getWorksheet('Variations').getSheetValues().flat().includes('CL-001'), 'claim on the Variations sheet')
  const front = []; wb.worksheets[0].eachRow(r => front.push(r.values))
  near(front.find(r => r.includes('Agreed Claims')).find(v => typeof v === 'number'), k.agreedClaims, 'workbook agreed claims')
  near(front.find(r => r.includes('Adjusted Contract Sum')).find(v => typeof v === 'number'), k.adjustedSum, 'workbook adjusted sum')
  // A project with no claims has no Claims sheet and no Agreed Claims row
  const plain = await book(T)
  assert.equal(plain.getWorksheet('Claims'), undefined)
  assert.ok(!plain.worksheets[0].getSheetValues().flat().includes('Agreed Claims'))

  const pdf = await owner.get(`/api/projects/${U}/report`)
  assert.equal(pdf.status, 200); assert.match(pdf.headers.get('content-type'), /pdf/)
})

test('a backup carries the claims and restores them as claims', async () => {
  const want = (await dash(U)).kpis
  const b = await get(`/api/projects/${U}/backup`)
  const r = await owner.post('/api/projects/restore', b)
  assert.equal(r.status, 200, r.text)
  const id = r.json.id
  const k = (await dash(id)).kpis
  for (const f of ['adjustedSum', 'projectedSum', 'agreedClaims', 'expectedClaims', 'approvedVars', 'efc', 'forecastMargin']) near(k[f], want[f], f)
  assert.deepEqual((await get(`/api/projects/${id}/claims`)).map(c => [c.ref, c.kind, c.days_claimed]), [['CL-001', 'claim', 30]])
  assert.deepEqual((await get(`/api/projects/${id}/variations`)).map(v => v.ref), ['VO-001', 'VO-002', 'VO-003'])
  // A backup made before v67 has no kind: every row in it is a variation
  const old = structuredClone(b)
  assert.ok(b.tables.variations.some(v => v.kind === 'claim'), 'the claim is in the backup')
  old.tables.variations = old.tables.variations.filter(v => v.kind !== 'claim')
  for (const v of old.tables.variations) for (const f of ['kind', 'date_notified', 'days_claimed', 'days_awarded']) delete v[f]
  const o = await owner.post('/api/projects/restore', old)
  assert.equal(o.status, 200, o.text)
  const oid = o.json.id
  assert.deepEqual((await get(`/api/projects/${oid}/variations`)).map(v => [v.ref, v.kind]), [['VO-001', 'variation'], ['VO-002', 'variation'], ['VO-003', 'variation']])
  assert.deepEqual(await get(`/api/projects/${oid}/claims`), [])
})
