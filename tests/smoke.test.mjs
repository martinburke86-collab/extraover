// Smoke tests for every page and API route. Run with: npm run build && npm test
// Pages and routes are read from src/app, so new ones are covered on arrival.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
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

test('administrator pages reach administrators only', async t => {
  // The admin layout check alone does not stop the page rendering its data
  const invalid = app.client('eo_session=invalid')
  for (const url of PAGES.filter(u => u.startsWith('/admin') && u !== '/admin/setup'))
    for (const [who, c] of [['project member', viewer], ['no access', outsider], ['invalid session', invalid]]) await t.test(`${url}, ${who}`, async () => {
      const r = await c.get(url)
      assert.equal(r.status, 307)
      const found = r.text.match(/owner@example\.com|outsider@example\.com|Harbour View|global_role|globalRole/)
      assert.ok(!found, `response contains "${found}"`)
    })
  assert.equal((await owner.get('/admin/users')).status, 200)
  for (const { file, url } of filesNamed('page.tsx').filter(p => p.url.startsWith('/admin') && p.url !== '/admin/setup'))
    assert.match(readFileSync(file, 'utf8'), /await requireGlobalOwner\(/, url)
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

test('the server logged no errors', () => { assert.doesNotMatch(app.log(), /⨯|TypeError|Unhandled/) })
