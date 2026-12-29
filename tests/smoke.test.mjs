// Smoke tests for every page and API route. Run with: npm run build && npm test
// Pages and routes are read from src/app, so new ones are covered on arrival.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { createClient } from '@libsql/client'
import { start, ROOT } from './server.mjs'

const APP = path.join(ROOT, 'src', 'app')
const filesNamed = name => readdirSync(APP, { recursive: true }).map(String).filter(f => path.basename(f) === name)
  .map(f => ({ file: path.join(APP, f), url: '/' + path.dirname(f).split(path.sep).join('/') }))
const PAGES = filesNamed('page.tsx').map(p => p.url === '/.' ? '/' : p.url)
const ROUTES = filesNamed('route.ts').flatMap(({ file, url }) =>
  [...readFileSync(file, 'utf8').matchAll(/export async function (GET|POST|PUT|PATCH|DELETE)\b/g)].map(m => ({ method: m[1], url })))
const fill = (url, id) => url.replace('[id]', id).replace('[codeId]', 'none')

let app, owner, viewer, outsider, anon, demo, hand

before(async () => {
  app = await start()
  anon = app.client()
  const user = (name, globalRole, extra) => ({ name, email: `${name}@example.com`, password: app.PASSWORD, globalRole, ...extra })
  assert.equal((await anon.post('/api/admin/users', user('owner', 'owner', { _setup: true }))).status, 200)
  owner = await app.signIn('owner@example.com')
  for (const n of ['viewer', 'outsider']) assert.equal((await owner.post('/api/admin/users', user(n, 'viewer'))).status, 200)
  viewer = await app.signIn('viewer@example.com'); outsider = await app.signIn('outsider@example.com')

  const d = await owner.post('/api/projects/demo')
  assert.equal(d.status, 200, d.text); demo = d.json.id
  const list = await owner.get('/api/admin/users')
  const viewerId = list.json.users.find(u => u.email === 'viewer@example.com').id
  assert.equal((await owner.put('/api/admin/user-projects', { userId: viewerId, projectId: demo, role: 'viewer' })).status, 200)

  // Hand-worked project: two elements, both on the budget remaining method
  const h = await owner.post('/api/projects', { name: 'Hand worked', code: 'HW', contractSum: 200000,
    selectedElements: ['Frame', 'Roof'], budgets: { Frame: 100000, Roof: 50000 } })
  assert.equal(h.status, 200, h.text); hand = h.json.id
  for (const [code, trade] of [['F1', 'Frame'], ['R1', 'Roof']])
    assert.equal((await owner.post(`/api/projects/${hand}/cost-codes`, { code, description: trade, trade })).status, 200)
  assert.equal((await owner.post(`/api/projects/${hand}/cost-to-date`, { code: 'F1', postedCost: 40000, accruals: 5000 })).status, 200)
  assert.equal((await owner.post(`/api/projects/${hand}/cost-to-date`, { code: 'R1', postedCost: 35000 })).status, 200)
  assert.equal((await owner.post(`/api/projects/${hand}/committed`, { code: 'F1', supplier: 'S1', total: 30000 })).status, 200)
  assert.equal((await owner.post(`/api/projects/${hand}/committed`, { code: 'R1', supplier: 'S2', total: 25000 })).status, 200)
})
after(async () => { await app?.stop() })

const dash = async id => { const r = await owner.get(`/api/projects/${id}/dashboard`); assert.equal(r.status, 200, r.text); return r.json }
const sum = (rows, f) => rows.reduce((s, r) => s + f(r), 0)

test('found the pages and routes', () => { assert.ok(PAGES.length >= 20); assert.ok(ROUTES.length >= 60) })

test('every page loads for the owner', async t => {
  for (const url of PAGES) await t.test(url, async () => {
    const r = await owner.get(fill(url, demo))
    // Login sends a signed-in user to the portfolio
    if (['/', '/new-project', '/login'].includes(url)) return assert.equal(r.status, 307)
    // The setup page is for the first user only
    if (url === '/admin/setup') return assert.ok([200, 307].includes(r.status))
    assert.equal(r.status, 200)
    assert.match(r.headers.get('content-type'), /html/)
    assert.doesNotMatch(r.text, /Application error|__next_error__/)
  })
})

test('pages send signed-out visitors to login', async t => {
  for (const url of PAGES.filter(u => !['/login', '/admin/setup'].includes(u))) await t.test(url, async () => {
    const r = await anon.get(fill(url, demo))
    assert.equal(r.status, 302); assert.match(r.headers.get('location'), /\/login\?from=/)
  })
})

test('no project data reaches a user without access', async t => {
  // A redirect alone is not enough: the page must not render its data behind it
  const invalid = app.client('eo_session=invalid')
  for (const url of PAGES.filter(u => u.startsWith('/[id]')))
    for (const [who, c] of [['no access', outsider], ['invalid session', invalid]]) await t.test(`${url}, ${who}`, async () => {
      const r = await c.get(fill(url, demo))
      assert.equal(r.status, 307)
      const found = r.text.match(/Harbour View|Substructure|contractSum|totalCTD|cost_code/)
      assert.ok(!found, `response contains "${found}"`)
    })
})

test('every project page checks access itself', () => {
  for (const { file, url } of filesNamed('page.tsx').filter(p => p.url.startsWith('/[id]')))
    assert.match(readFileSync(file, 'utf8'), /await requireProjectRole\(/, url)
})

test('every API read works for the owner', async t => {
  for (const { url } of ROUTES.filter(r => r.method === 'GET')) await t.test(url, async () => {
    const q = url.endsWith('/breakdowns') ? '?parentId=none&parentType=committed&parentField=total' : ''
    const r = await owner.get(fill(url, demo) + q)
    assert.equal(r.status, 200, r.text.slice(0, 200))
  })
})

const OPEN = new Set(['/api/auth/signin', '/api/auth/signout'])
test('API routes refuse signed-out requests', async t => {
  for (const { method, url } of ROUTES.filter(r => !OPEN.has(r.url))) await t.test(`${method} ${url}`, async () => {
    const r = await anon.send(method, fill(url, demo), method === 'GET' ? undefined : { id: demo })
    assert.ok([401, 403].includes(r.status), `got ${r.status} ${r.text.slice(0, 120)}`)
  })
})

test('project API writes refuse viewers, reads refuse outsiders', async t => {
  for (const { method, url } of ROUTES.filter(r => r.url.includes('[id]'))) await t.test(`${method} ${url}`, async () => {
    const who = method === 'GET' ? outsider : viewer
    assert.equal((await who.send(method, fill(url, demo), method === 'GET' ? undefined : {})).status, 403)
  })
  await t.test('DELETE /api/projects', async () => {
    assert.equal((await viewer.del('/api/projects', { id: demo })).status, 403)
  })
})

test('EFC = Cost to Date + Committed + Uncommitted, to the euro', async () => {
  // Frame 45,000 + 30,000 + 25,000 left of budget. Roof 35,000 + 25,000, over budget
  const { kpis, trades } = await dash(hand)
  const by = Object.fromEntries(trades.map(t => [t.trade, t]))
  assert.equal(by.Frame.efc, 100000); assert.equal(by.Roof.efc, 60000)
  assert.equal(kpis.efc, 160000); assert.equal(kpis.actualsTotal, 80000); assert.equal(kpis.forecastMargin, 40000)
})

test('invoicing an order moves cost without changing EFC', async () => {
  const lines = (await owner.get(`/api/projects/${hand}/committed`)).json
  const line = (lines.lines ?? lines).find(l => l.supplier === 'S1')
  assert.equal((await owner.patch(`/api/projects/${hand}/committed`, { lineId: line.id, supplier: 'S1', status: 'Placed', total: 20000 })).status, 200)
  assert.equal((await owner.post(`/api/projects/${hand}/cost-to-date`, { code: 'F1', postedCost: 10000 })).status, 200)
  const { kpis } = await dash(hand)
  assert.equal(kpis.actualsTotal, 90000); assert.equal(kpis.efc, 160000)
})

test('the demo agrees with itself and has no health issues', async () => {
  const { kpis, trades, healthIssues } = await dash(demo)
  assert.ok(kpis.efc > 0)
  assert.equal(Math.round(sum(trades, t => t.efc)), Math.round(kpis.efc))
  assert.equal(Math.round(sum(trades, t => t.totalCTD)), Math.round(kpis.actualsTotal))
  for (const t of trades) assert.equal(Math.round(t.totalCTD + t.committed + t.uncommitted), Math.round(t.efc), t.trade)
  assert.deepEqual(healthIssues.filter(i => i.severity !== 'info'), [])
})

test('cost codes: page payload saves, duplicate and in-use refused', async () => {
  const url = `/api/projects/${hand}/cost-codes`
  const added = await owner.post(url, { code: 'X1', description: 'Spare', trade: 'Roof', notes: '' })
  assert.equal(added.status, 200)
  assert.equal((await owner.post(url, { code: 'X1', description: 'Again', trade: 'Roof' })).status, 409)
  assert.equal((await owner.patch(`${url}/${added.json.id}`, { code: 'X1', description: 'Renamed', trade: 'Roof', notes: null })).status, 200)
  const codes = (await owner.get(url)).json; const list = codes.codes ?? codes
  assert.equal(list.find(c => c.id === added.json.id).description, 'Renamed')
  assert.equal((await owner.del(`${url}/${list.find(c => c.code === 'F1').id}`)).status, 409)
  assert.equal((await owner.del(`${url}/${added.json.id}`)).status, 200)
})

const codesOf = async id => (await owner.get(`/api/projects/${id}/cost-codes`)).json
const importCsv = (id, type, csv) => owner.upload(`/api/projects/${id}/import`, { type, file: new Blob([csv], { type: 'text/csv' }) })

test('cost code category: one cell saves alone, unknown refused', async () => {
  const url = `/api/projects/${hand}/cost-codes`
  const { json: { id } } = await owner.post(url, { code: 'C1', description: 'Cat', trade: 'Roof', category: 'Plant', notes: 'keep me' })
  const row = async () => (await codesOf(hand)).find(c => c.id === id)
  assert.equal((await row()).category, 'Plant')
  assert.equal((await owner.patch(`${url}/${id}`, { category: 'Labour' })).status, 200)
  const r = await row()
  assert.deepEqual([r.code, r.description, r.trade, r.category, r.notes], ['C1', 'Cat', 'Roof', 'Labour', 'keep me'])
  assert.equal((await owner.patch(`${url}/${id}`, { category: 'Nonsense' })).status, 400)
  assert.equal((await owner.patch(`${url}/${id}`, { category: '' })).status, 200)
  assert.equal((await row()).category, '')
  assert.equal((await owner.del(`${url}/${id}`)).status, 200)
})

test('cost code import reads category and keeps what a blank cell holds', async () => {
  const first = await importCsv(hand, 'cost-codes', 'Code,Description,Element,Category,Notes\nI1,One,Roof,material,n1\nI2,Two,Roof,Labour,n2\n')
  assert.equal(first.json.inserted, 2, JSON.stringify(first.json))
  const again = await importCsv(hand, 'cost-codes', 'Code,Description,Category\nI1,One new,\nI2,Two new,Wrong\n')
  assert.equal(again.json.errors.length, 1); assert.match(again.json.errors[0], /Row 3.*Wrong/)
  const by = Object.fromEntries((await codesOf(hand)).map(c => [c.code, c]))
  assert.deepEqual([by.I1.description, by.I1.trade, by.I1.category, by.I1.notes], ['One new', 'Roof', 'Materials', 'n1'])
  assert.deepEqual([by.I2.description, by.I2.category], ['Two new', 'Labour'])
})

test('line imports: committed and forecast from a spreadsheet', async () => {
  const p = (await owner.post('/api/projects', { name: 'Imports', code: 'IM', contractSum: 1000, selectedElements: ['Roof'], budgets: { Roof: 1000 } })).json.id
  await owner.post(`/api/projects/${p}/cost-codes`, { code: 'R1', description: 'Roof', trade: 'Roof' })
  const c = await importCsv(p, 'committed', 'Code,Supplier,Qty,Unit Rate\nR1,Acme,10,12.5\nZZ,Nobody,1,1\n')
  assert.deepEqual([c.json.inserted, c.json.skipped], [1, 1])
  assert.equal((await importCsv(p, 'forecast', 'Code,Factor,Qty,Rate\nR1,2,10,3\n')).json.inserted, 1)
  const t = (await dash(p)).trades.find(x => x.trade === 'Roof')
  assert.equal(t.committed, 125); assert.equal(t.efc, 1000)
})

test('lines on a deleted code: found, block the lock, move back to the euro', async () => {
  const p = (await owner.post('/api/projects', { name: 'Orphans', code: 'OR', contractSum: 500000, selectedElements: ['Roof'], budgets: { Roof: 10000 } })).json.id
  const url = `/api/projects/${p}`
  for (const code of ['OLD', 'NEW']) await owner.post(`${url}/cost-codes`, { code, description: code, trade: 'Roof' })
  await owner.post(`${url}/cost-to-date`, { code: 'OLD', postedCost: 40000, accruals: 2000 })
  await owner.post(`${url}/committed`, { code: 'OLD', supplier: 'Acme', total: 30000 })
  await owner.post(`${url}/forecast`, { code: 'OLD', supplier: 'Acme', rate: 5000 })
  await owner.post(`${url}/committed`, { code: 'NEW', supplier: 'Good', total: 1000 })
  const full = (await dash(p)).kpis
  assert.equal(full.efc, 73000)

  // Delete the code behind the app's back, as an older version could
  const raw = createClient({ url: `file:${app.dbFile}` })
  await raw.executeMultiple(`PRAGMA foreign_keys=OFF; DELETE FROM cost_codes WHERE project_id='${p}' AND code='OLD';`)
  raw.close()

  const lost = (await owner.get(`${url}/orphan-lines`)).json
  assert.deepEqual(lost.map(l => [l.sheet, l.amount]), [['cost-to-date', 42000], ['committed', 30000], ['forecast', 5000]])
  assert.ok((await dash(p)).healthIssues.some(i => i.id === 'lines-without-code'))
  assert.equal((await owner.post(`${url}/periods`, { newLabel: 'N', newDate: '2030-01-31' })).status, 409)
  // The portfolio runs the same checks as the dashboard
  assert.match((await owner.get('/portfolio')).text, /Lines with no valid cost code/)
  assert.match((await owner.get(`/${p}/checks`)).text, /Move to code/)

  const good = (await owner.get(`${url}/committed`)).json; const goodLine = (good.lines ?? good).find(l => l.supplier === 'Good')
  assert.equal((await owner.post(`${url}/orphan-lines`, { code: 'NOPE', lines: lost })).status, 400)
  assert.equal((await owner.post(`${url}/orphan-lines`, { code: 'NEW', lines: [{ sheet: 'committed', id: goodLine.id }] })).status, 409)
  assert.equal((await owner.post(`/api/projects/${hand}/orphan-lines`, { code: 'R1', lines: lost })).status, 409)

  assert.equal((await owner.post(`${url}/orphan-lines`, { code: 'NEW', lines: lost.slice(0, 1) })).json.moved, 1)
  assert.equal((await owner.get(`${url}/orphan-lines`)).json.length, 2)
  assert.equal((await owner.post(`${url}/orphan-lines`, { code: 'NEW', lines: lost })).json.moved, 2)
  assert.deepEqual((await owner.get(`${url}/orphan-lines`)).json, [])
  assert.equal((await dash(p)).kpis.efc, full.efc)
  assert.match((await owner.get(`/${p}/audit`)).text, /Deleted code/)
})

test('portfolio and dashboard count the same issues', async () => {
  const text = (await owner.get('/portfolio')).text.replaceAll('\\"', '"')
  for (const id of [hand, demo]) {
    const count = text.slice(text.lastIndexOf(`"id":"${id}"`)).match(/"issueCount":(\d+)/)
    assert.equal(Number(count?.[1]), (await dash(id)).healthIssues.length)
  }
})

test('forecast filter lists the project elements', async () => {
  const html = (await owner.get(`/${hand}/forecast`)).text
  assert.match(html, /<option[^>]*>Frame<\/option>/); assert.doesNotMatch(html, /Mechanical Works/)
})

test('period lock: errors block, override locks and is audited', async () => {
  const e = (await owner.post('/api/projects', { name: 'No sum', code: 'NS', contractSum: 0 })).json.id
  const url = `/api/projects/${e}/periods`
  const blocked = await owner.post(url, { newLabel: 'Next', newDate: '2030-01-31' })
  assert.equal(blocked.status, 409); assert.ok(blocked.json.issues.some(i => i.id === 'no-contract-sum'))
  assert.equal((await owner.post(url, { newLabel: 'Next', newDate: '2030-01-31', override: 'yes' })).status, 409)
  assert.equal((await owner.post(url, { newLabel: 'Next', newDate: '2030-01-31', override: true })).status, 200)
  assert.match((await owner.get(`/${e}/audit`)).text, /Locked with errors/)
})

test('a lock snapshots the dashboard EFC', async () => {
  const { kpis } = await dash(hand)
  assert.equal((await owner.post(`/api/projects/${hand}/periods`, { newLabel: 'Next', newDate: '2030-01-31' })).status, 200)
  const p = (await owner.get(`/api/projects/${hand}/periods`)).json
  const locked = (p.periods ?? p).filter(x => x.lockedAt)
  assert.equal(locked.length, 1); assert.equal(locked[0].efc, kpis.efc)
})

test('exports are real files', async () => {
  const x = await owner.get(`/api/projects/${demo}/export`), pdf = await owner.get(`/api/projects/${demo}/report`)
  assert.equal(x.buf.subarray(0, 2).toString(), 'PK'); assert.ok(x.buf.length > 10000)
  assert.equal(pdf.buf.subarray(0, 5).toString(), '%PDF-'); assert.ok(pdf.buf.length > 10000)
  assert.match(x.headers.get('content-disposition'), /\.xlsx"/)
})

test('a backup restores as a new project with the same EFC', async () => {
  const b = await owner.get(`/api/projects/${demo}/backup`)
  const r = await owner.post('/api/projects/restore', b.json)
  assert.equal(r.status, 200, r.text.slice(0, 200)); assert.notEqual(r.json.id, demo)
  assert.equal((await dash(r.json.id)).kpis.efc, (await dash(demo)).kpis.efc)
})

test('writes show on the next page load', async () => {
  // Guards against a framework upgrade serving a cached page
  await owner.get(`/${hand}/cost-codes`)
  await owner.post(`/api/projects/${hand}/cost-codes`, { code: 'FRESH-1', description: 'Fresh', trade: 'Roof' })
  assert.match((await owner.get(`/${hand}/cost-codes`)).text, /FRESH-1/)
})

test('sign out clears the session', async () => {
  const r = await owner.post('/api/auth/signout')
  assert.match(r.headers.get('set-cookie'), /eo_session=;/)
})

test('login page loads for a signed-out visitor', async () => {
  const r = await anon.get('/login')
  assert.equal(r.status, 200); assert.match(r.text, /type="password"/)
})

test('the server logged no errors', () => { assert.doesNotMatch(app.log(), /⨯|TypeError|Unhandled|Migration failed/) })
