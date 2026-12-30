// Smoke tests for every page and API route. Run with: npm run build && npm test
// Pages and routes are read from src/app, so new ones are covered on arrival.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { createClient } from '@libsql/client'
import { createHmac } from 'node:crypto'
import { start, ROOT, SECRET } from './server.mjs'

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

test('every project page checks access before it reads data', () => {
  for (const { file, url } of filesNamed('page.tsx').filter(p => p.url.startsWith('/[id]'))) {
    const src = readFileSync(file, 'utf8')
    const check = src.indexOf('await requireProjectRole(')
    const read = src.search(/\bdb\.(execute|batch)\(|await (?!getSession\b)(get|load)[A-Z]\w*\(/)
    assert.ok(check > 0, `${url} has no access check`)
    assert.ok(read === -1 || check < read, `${url} reads data before its access check`)
  }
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
  // First-run setup cannot be used again to add an administrator
  assert.equal((await anon.post('/api/admin/users', { _setup: true, name: 'x', email: 'x@example.com', password: app.PASSWORD, globalRole: 'owner' })).status, 403)
})

test('members get what their role allows, no more and no less', async () => {
  const p = (await owner.post('/api/projects', { name: 'Roles', code: 'RO', contractSum: 1000, selectedElements: ['Roof'], budgets: { Roof: 1000 } })).json.id
  assert.equal((await owner.post('/api/admin/users', { name: 'editor', email: 'editor@example.com', password: app.PASSWORD, globalRole: 'user' })).status, 200)
  const ids = Object.fromEntries((await owner.get('/api/admin/users')).json.users.map(u => [u.email.split('@')[0], u.id]))
  for (const role of ['editor', 'viewer'])
    assert.equal((await owner.put('/api/admin/user-projects', { userId: ids[role], projectId: p, role })).status, 200)
  const editor = await app.signIn('editor@example.com'), url = `/api/projects/${p}`
  const code = n => ({ code: n, description: n, trade: 'Roof' })
  assert.equal((await editor.get(`${url}/dashboard`)).status, 200)
  assert.equal((await editor.get(`/${p}/dashboard`)).status, 200)
  assert.equal((await editor.post(`${url}/cost-codes`, code('E1'))).status, 200)
  assert.equal((await editor.patch(`${url}/settings`, { name: 'Renamed' })).status, 403)
  assert.equal((await editor.del('/api/projects', { id: p })).status, 403)
  assert.equal((await editor.get('/api/admin/users')).status, 403)
  assert.equal((await viewer.get(`${url}/dashboard`)).status, 200)
  assert.equal((await viewer.post(`${url}/cost-codes`, code('V1'))).status, 403)
  assert.equal((await outsider.get(`${url}/dashboard`)).status, 403)
  // Membership is per project: the editor has no way into another one
  assert.equal((await editor.get(`/api/projects/${hand}/dashboard`)).status, 403)
  assert.deepEqual((await editor.get('/api/projects')).json.map(x => x.id), [p])
})

test('every API read works for the owner', async t => {
  for (const { url } of ROUTES.filter(r => r.method === 'GET')) await t.test(url, async () => {
    const q = url.endsWith('/breakdowns') ? '?parentId=none&parentType=committed&parentField=total'
      : url.endsWith('/buildup') ? '?figure=efc' : ''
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

test('every build-up matches the figure on screen, to the cent', async () => {
  // The pane reads its lines separately from the engine, so the two must agree
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.005, `${what}: ${a} vs ${b}`)
  const last = t => t.total[t.total.length - 1]
  for (const id of [hand, demo]) {
    const { kpis, trades } = await dash(id)
    const get = async q => { const r = await owner.get(`/api/projects/${id}/buildup?${q}`); assert.equal(r.status, 200, `${q} ${r.text}`); return r.json }
    const keys = { budget: 'budget', finalValue: 'finalValue', posted: 'postedCost', accruals: 'accruals', ctd: 'totalCTD',
      committed: 'committed', uncommitted: 'uncommitted', efc: 'efc', pl: 'projectedPL', leftToSpend: 'leftToSpend' }
    for (const [figure, field] of Object.entries(keys)) {
      const all = await get(`figure=${figure}`)
      near(all.value, sum(trades, t => t[field]), `${figure} project`)
      near(last(all.table), all.value, `${figure} project rows`)
      for (const t of trades) {
        const b = await get(`figure=${figure}&element=${encodeURIComponent(t.trade)}`)
        near(b.value, t[field], `${figure} ${t.trade}`)
        // A sum must end on the figure, and so must the lines where they are the figure
        if (b.parts) near(b.parts.at(-1).value, b.value, `${figure} ${t.trade} parts`)
        if (b.parts && figure !== 'uncommitted') near(b.parts.reduce((s, p) => p.op === '=' ? s : p.op === '-' ? s - p.value : p.op === 'x' ? s * p.value : s + p.value, 0), b.value, `${figure} ${t.trade} sum`)
        if (figure === 'ctd' || figure === 'committed') near(last(b.table), b.value, `${figure} ${t.trade} lines`)
        if (figure === 'posted') near(b.table.total[2], b.value, `posted ${t.trade} lines`)
        if (figure === 'uncommitted' && b.table) near(last(b.table), b.value, `prelims ${t.trade} lines`)
      }
    }
    near((await get('figure=adjustedSum')).value, kpis.adjustedSum, 'adjusted sum')
    // Projected P/L is contract sum less EFC, so the elements add up to the dashboard margin
    near((await get('figure=projectedSum')).value, kpis.projectedSum, 'projected sum')
    near(sum(trades, t => t.finalValue), kpis.projectedSum, 'projected value total')
    near(sum(trades, t => t.projectedPL), kpis.forecastMargin, 'projected P/L total')
    near((await get('figure=forecastMargin')).value, kpis.forecastMargin, 'forecast margin')
    // v64: the rest of the dashboard opens too, and each pane lands on the dashboard figure
    const whole = { contractSum: kpis.contractSum, originalBudget: kpis.originalBudget, originalMargin: kpis.originalMargin,
      claimed: kpis.totalClaimed, certified: kpis.cumulCertified, received: kpis.revenueReceived, paid: kpis.totalPaid,
      actuals: kpis.actualsTotal, overUnder: kpis.overUnderClaim, cashPosition: kpis.cashPosition,
      employerRetention: kpis.employerRetention, subRetention: kpis.subRetentionHeld,
      netRetention: kpis.employerRetention - kpis.subRetentionHeld, approvedVars: kpis.approvedVars, expectedUnapproved: kpis.expectedVars - kpis.approvedVars, budgetVariance: sum(trades, t => t.budget) - kpis.efc }
    for (const [figure, want] of Object.entries(whole)) {
      const b = await get(`figure=${figure}`)
      near(b.value, want, figure)
      if (b.parts) near(b.parts.at(-1).value, b.value, `${figure} parts`)
      if (b.table?.total) near(last(b.table), b.value, `${figure} rows`)
    }
    await get('figure=wip')
    for (const t of trades) near((await get(`figure=budgetVariance&element=${encodeURIComponent(t.trade)}`)).value, t.budget - t.efc, `variance ${t.trade}`)
    // A variation's coded cost is the lines tagged to it, as the register shows it
    const vars = (await owner.get(`/api/projects/${id}/variations`)).json
    for (const v of (Array.isArray(vars) ? vars : vars.variations ?? [])) {
      near((await get(`figure=variationCost&id=${v.id}`)).value, Number(v.coded_cost) || 0, `coded cost ${v.ref}`)
    }
  }
  // Hand worked: 200,000 contract sum shared 100,000 : 50,000 by budget, less EFC of 100,000 and 60,000
  const by = Object.fromEntries((await dash(hand)).trades.map(t => [t.trade, t]))
  near(by.Frame.finalValue, 200000 * 2 / 3, 'Frame value'); near(by.Frame.projectedPL, 200000 * 2 / 3 - 100000, 'Frame P/L')
  near(by.Roof.projectedPL, 200000 / 3 - 60000, 'Roof P/L')
  // Value certified to date moves neither
  const frameId = (await owner.get(`/api/projects/${hand}/trades`)).json.find(t => t.name === 'Frame').id
  await owner.patch(`/api/projects/${hand}/trades`, { tradeId: frameId, valueCertified: 77777 })
  near((await dash(hand)).trades.find(t => t.trade === 'Frame').projectedPL, by.Frame.projectedPL, 'P/L after certifying')
  await owner.patch(`/api/projects/${hand}/trades`, { tradeId: frameId, valueCertified: 0 })
  const f1 = await owner.get(`/api/projects/${hand}/buildup?figure=committed&code=F1`)
  assert.equal(f1.json.value, 30000)
  assert.equal((await owner.get(`/api/projects/${hand}/buildup?figure=nonsense`)).status, 400)
  assert.equal((await owner.get(`/api/projects/${hand}/buildup?figure=efc&element=Nope`)).status, 404)
})

test('expected recovery on a variation feeds the projected contract sum', async () => {
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.005, `${what}: ${a} vs ${b}`)
  const url = `/api/projects/${hand}/variations`
  const before = (await dash(hand)).kpis
  near(before.projectedSum, before.adjustedSum, 'no variations, projected is adjusted')
  // 20,000 claimed, nothing approved, nothing expected yet: no figure moves
  const { id } = (await owner.post(url, { description: 'Claim', status: 'Submitted', income_value: 20000 })).json
  const row = async () => (await owner.get(url)).json.find(v => v.id === id)
  const save = async change => assert.equal((await owner.patch(url, { ...(await row()), ...change })).status, 200)
  let k = (await dash(hand)).kpis
  near(k.forecastMargin, before.forecastMargin, 'margin with nothing expected'); near(k.projectedSum, before.projectedSum, 'sum with nothing expected')
  // 17,000 expected: the adjusted sum stays, the projected sum and the margin rise by 17,000
  await save({ expected_recovery: 17000 })
  const { kpis, trades, healthIssues } = await dash(hand)
  near(kpis.adjustedSum, before.adjustedSum, 'adjusted sum'); near(kpis.approvedVars, 0, 'approved')
  near(kpis.projectedSum, before.projectedSum + 17000, 'projected sum')
  near(kpis.forecastMargin, before.forecastMargin + 17000, 'margin')
  near(sum(trades, t => t.projectedPL), kpis.forecastMargin, 'elements add to the margin')
  const pane = (await owner.get(`/api/projects/${hand}/buildup?figure=projectedSum`)).json
  near(pane.value, kpis.projectedSum, 'pane'); near(pane.parts[1].value, 17000, 'pane not yet approved'); near(pane.table.total.at(-1), 17000, 'pane rows')
  // Value counted with no cost coded to it is flagged
  assert.ok(healthIssues.some(i => i.id === 'vars-expected-no-cost'), 'no cost warning')
  // Part approved: 5,000 approved moves into the adjusted sum, the projected sum holds
  await save({ approved_value: 5000 })
  k = (await dash(hand)).kpis
  near(k.adjustedSum, before.adjustedSum + 5000, 'part approved'); near(k.projectedSum, before.projectedSum + 17000, 'projected after part approval')
  // Approved in full at 15,000: expected recovery becomes the approved value
  await save({ status: 'Approved', approved_value: 15000 })
  k = (await dash(hand)).kpis
  near(k.adjustedSum, before.adjustedSum + 15000, 'approved'); near(k.projectedSum, before.projectedSum + 15000, 'projected once approved')
  // Approved with the approved value blank means the whole claim, as before v62
  await save({ approved_value: null })
  near((await dash(hand)).kpis.adjustedSum, before.adjustedSum + 20000, 'approved, blank')
  // Rejected counts nothing
  await save({ status: 'Rejected' })
  k = (await dash(hand)).kpis
  near(k.projectedSum, before.projectedSum, 'rejected'); near(k.adjustedSum, before.adjustedSum, 'rejected adjusted')
  assert.equal((await owner.del(url, { id })).status, 200)
  near((await dash(hand)).kpis.forecastMargin, before.forecastMargin, 'margin restored')
})

test('the budget is changed on the Budget page only, and audited', async () => {
  const url = `/api/projects/${hand}`
  const frame = async () => (await owner.get(`${url}/trades`)).json.find(t => t.name === 'Frame')
  const before = await frame()
  // The CVR Table route ignores a budget, and leaves alone what it is not sent
  assert.equal((await owner.patch(`${url}/trades`, { tradeId: before.id, budget: 1, valueCertified: 5000 })).status, 200)
  let now = await frame()
  assert.equal(now.budget, 100000); assert.equal(now.value_certified, 5000); assert.equal(now.forecast_method, before.forecast_method)
  assert.equal((await owner.patch(`${url}/trades`, { tradeId: before.id, valueCertified: before.value_certified })).status, 200)
  assert.equal((await owner.patch(`${url}/elements`, { tradeId: before.id, budget: 100001 })).status, 200)
  assert.equal((await frame()).budget, 100001)
  const log = await owner.get(`${url}/audit`)
  if (log.status === 200) assert.match(JSON.stringify(log.json), /100,001/)
  assert.equal((await owner.patch(`${url}/elements`, { tradeId: before.id, budget: 100000 })).status, 200)
})

test('EFC Breakdown totals the dashboard EFC, to the euro', async () => {
  // The demo has elements on the budget remaining, forecast sheet and prelims methods
  for (const id of [hand, demo]) {
    const { kpis, trades } = await dash(id)
    const r = await owner.get(`/api/projects/${id}/efc-breakdown`); assert.equal(r.status, 200, r.text)
    const { lines, elements, efc } = r.json
    assert.equal(Math.round(efc), Math.round(kpis.efc))
    assert.equal(Math.round(sum(lines, l => l.ctd + l.committed) + sum(elements, e => e.uncommitted)), Math.round(kpis.efc))
    for (const e of elements) {
      const t = trades.find(t => t.trade === e.trade), own = lines.filter(l => l.trade === e.trade)
      assert.deepEqual([sum(own, l => l.ctd), sum(own, l => l.committed), e.uncommitted, e.efc],
        [t.totalCTD, t.committed, t.uncommitted, t.efc], e.trade)
    }
  }
})

test('invoicing an order moves cost without changing EFC', async () => {
  // Roof is over budget, so its EFC is cost plus committed: counting the
  // invoiced 10,000 twice would show here. Frame has headroom and would hide it
  const lines = (await owner.get(`/api/projects/${hand}/committed`)).json
  const line = (lines.lines ?? lines).find(l => l.supplier === 'S2')
  const roof = async () => (await dash(hand)).trades.find(t => t.trade === 'Roof')
  assert.equal((await roof()).efc, 60000)
  assert.equal((await owner.patch(`/api/projects/${hand}/committed`, { lineId: line.id, supplier: 'S2', status: 'Placed', total: 15000 })).status, 200)
  assert.equal((await owner.post(`/api/projects/${hand}/cost-to-date`, { code: 'R1', postedCost: 10000 })).status, 200)
  const r = await roof()
  assert.deepEqual([r.totalCTD, r.committed, r.efc], [45000, 15000, 60000])
  const { kpis } = await dash(hand)
  assert.equal(kpis.actualsTotal, 90000); assert.equal(kpis.efc, 160000)
})

test('sub recon counts in the dashboard cost to date, as it does on the CVR Table', async () => {
  const before = (await dash(hand)).kpis.actualsTotal
  const made = await owner.post(`/api/projects/${hand}/cost-to-date`, { code: 'R1', subRecon: 500 })
  assert.equal(made.status, 200)
  const { kpis, trades } = await dash(hand)
  assert.equal(kpis.subReconTotal, 500)
  assert.equal(kpis.actualsTotal, before + 500)
  assert.equal(sum(trades, t => t.totalCTD), kpis.actualsTotal)
  assert.equal(kpis.overUnderClaim, kpis.totalClaimed - kpis.actualsTotal)
  const { id } = made.json
  assert.equal((await owner.del(`/api/projects/${hand}/cost-to-date`, { lineId: id })).status, 200)
  assert.equal((await dash(hand)).kpis.actualsTotal, before)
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

test('an element with cost cannot be removed or lost', async () => {
  const p = (await owner.post('/api/projects', { name: 'Elements', code: 'EL', contractSum: 500000,
    selectedElements: ['Frame', 'Roof', 'Upper Floors'], budgets: { Frame: 1000, Roof: 1000, 'Upper Floors': 1000 } })).json.id
  const url = `/api/projects/${p}`
  for (const [code, trade] of [['F1', 'Frame'], ['R1', 'Roof'], ['S1', 'Upper Floors']])
    assert.equal((await owner.post(`${url}/cost-codes`, { code, description: trade, trade })).status, 200)
  await owner.post(`${url}/cost-to-date`, { code: 'R1', postedCost: 30000 })
  const ctd = async () => (await dash(p)).kpis.actualsTotal
  const trades = async () => (await owner.get(`${url}/trades`)).json
  const codes = async () => Object.fromEntries((await codesOf(p)).map(c => [c.code, c]))
  const idOf = async name => (await trades()).find(t => t.name === name).id

  const refused = await owner.del(`${url}/elements`, { tradeId: await idOf('Roof') })
  assert.equal(refused.status, 409); assert.match(refused.json.error, /Roof has cost on 1 code/)
  assert.equal(await ctd(), 30000)
  assert.equal((await owner.del(`${url}/elements`, { tradeId: await idOf('Upper Floors') })).status, 200)
  assert.deepEqual((await trades()).map(t => t.name).sort(), ['Frame', 'Roof'])
  assert.equal((await codes()).S1, undefined, 'the unused code went with its element')

  // A code cannot be put on an element the project does not have
  assert.equal((await owner.post(`${url}/cost-codes`, { code: 'X1', description: 'x', trade: 'Nope' })).status, 400)
  const f1 = (await codes()).F1
  assert.equal((await owner.patch(`${url}/cost-codes/${f1.id}`, { trade: 'Nope' })).status, 400)
  assert.equal((await owner.patch(`${url}/cost-codes/${f1.id}`, { description: 'Frame 2' })).status, 200)
  const imp = await importCsv(p, 'cost-codes', 'Code,Description,Element\nT1,Typo,Fraem\nT2,Case,frame\n')
  assert.equal(imp.json.errors.length, 1); assert.match(imp.json.errors[0], /Row 2.*Fraem/)
  assert.deepEqual([(await codes()).T1.trade, (await codes()).T2.trade], ['', 'Frame'])

  // Older versions could leave a costed code on a removed element
  const raw = createClient({ url: `file:${app.dbFile}` })
  await raw.execute({ sql: `UPDATE cost_codes SET trade='Gone' WHERE project_id=? AND code='R1'`, args: [p] })
  raw.close()
  assert.equal(await ctd(), 0)
  const issue = (await dash(p)).healthIssues.find(i => i.id === 'codes-without-element')
  assert.equal(issue?.severity, 'error'); assert.match(issue.detail, /R1/)
  assert.equal((await owner.post(`${url}/periods`, { newLabel: 'N', newDate: '2030-01-31' })).status, 409)
  assert.match((await owner.get(`/${p}/checks`)).text, /1 cost code with cost on no element/)
  // The repair tool will not move lines onto such a code either
  assert.equal((await owner.post(`${url}/orphan-lines`, { code: 'R1', lines: [] })).status, 400)
  const r1 = (await codes()).R1
  assert.equal((await owner.patch(`${url}/cost-codes/${r1.id}`, { trade: 'Roof' })).status, 200)
  assert.equal(await ctd(), 30000)
  assert.ok(!(await dash(p)).healthIssues.some(i => i.id === 'codes-without-element'))
})

test('element import in replace mode keeps certified values and methods', async () => {
  const p = (await owner.post('/api/projects/demo')).json.id, url = `/api/projects/${p}`
  const upload = (mode, rows) => owner.upload(`${url}/elements`, { mode, file: new Blob(['Element,Budget\n' + rows.map(r => `"${r[0]}",${r[1]}`).join('\n') + '\n']) })
  const state = async () => Object.fromEntries((await owner.get(`${url}/trades`)).json.map(t =>
    [t.name, [t.budget, t.value_certified ?? t.valueCertified, t.forecast_method ?? t.forecastMethod]]))
  const before = await state(), efc = (await dash(p)).kpis.efc
  assert.ok(Object.values(before).some(v => v[1] > 0) && new Set(Object.values(before).map(v => v[2])).size > 1)
  assert.equal((await upload('add', [['Spare', 500]])).json.inserted, 1)
  assert.ok((await codesOf(p)).some(c => c.trade === 'Spare'))

  // The file leaves out Spare (unused) and Roof (has cost)
  const r = await upload('replace', Object.entries(before).filter(([n]) => n !== 'Roof').map(([n, v]) => [n, v[0]]))
  assert.equal(r.json.ok, true); assert.match(r.json.errors.join(), /Kept: Roof has cost/)
  assert.deepEqual(await state(), before)
  assert.ok(!(await codesOf(p)).some(c => c.trade === 'Spare'))
  assert.equal((await dash(p)).kpis.efc, efc)
})

test('the Checks page lists what the dashboard and the lock list', async () => {
  const text = s => s.replaceAll('&amp;', '&').replaceAll('&#x27;', "'").replaceAll('<!-- -->', '')
  for (const id of [hand, demo]) {
    const page = text((await owner.get(`/${id}/checks`)).text)
    for (const i of (await dash(id)).healthIssues) assert.ok(page.includes(i.title), `Checks is missing "${i.title}"`)
  }
})

test('sessions end when a user is removed, demoted or given a new password', async () => {
  const admin = n => ({ name: n, email: `${n}@example.com`, password: app.PASSWORD, globalRole: 'owner' })
  for (const n of ['gone', 'demoted', 'changed', 'self']) assert.equal((await owner.post('/api/admin/users', admin(n))).status, 200)
  const [gone, demoted, changed, self] = await Promise.all(['gone', 'demoted', 'changed', 'self'].map(n => app.signIn(`${n}@example.com`)))
  const ids = Object.fromEntries((await owner.get('/api/admin/users')).json.users.map(u => [u.email.split('@')[0], u.id]))
  for (const c of [gone, demoted, changed, self]) assert.equal((await c.get('/api/admin/users')).status, 200)

  assert.equal((await owner.del('/api/admin/users', { id: ids.gone })).status, 200)
  assert.equal((await owner.patch('/api/admin/users', { id: ids.demoted, globalRole: 'user' })).status, 200)
  assert.equal((await owner.patch('/api/admin/users', { id: ids.changed, password: 'a-new-password-1' })).status, 200)

  assert.equal((await gone.get(`/api/projects/${demo}/dashboard`)).status, 401)
  assert.equal((await gone.post('/api/admin/users', admin('made-by-gone'))).status, 403)
  assert.equal((await gone.post('/api/projects/demo')).status, 401)
  const page = await gone.get(`/${demo}/dashboard`)
  assert.equal(page.status, 307); assert.match(page.headers.get('location'), /\/login/); assert.doesNotMatch(page.text, /Harbour View/)
  assert.equal((await demoted.get('/api/admin/users')).status, 403)
  assert.equal((await demoted.get(`/api/projects/${demo}/dashboard`)).status, 403)
  assert.equal((await changed.get('/api/projects')).status, 401)

  // Administrators who change their own password stay signed in, on a new cookie
  const own = await self.patch('/api/admin/users', { id: ids.self, password: 'a-new-password-2' })
  assert.equal(own.status, 200)
  assert.equal((await self.get('/api/projects')).status, 401)
  assert.equal((await app.client(own.headers.get('set-cookie').split(';')[0]).get('/api/projects')).status, 200)

  // A cookie cannot claim a role: one in the pre-v56 shape, correctly signed
  // and naming an administrator, is refused. So is one with the wrong password mark
  const forge = data => { const payload = Buffer.from(JSON.stringify(data)).toString('base64url')
    return app.client(`eo_session=${payload}.${createHmac('sha256', SECRET).update(payload).digest('hex')}`) }
  assert.equal((await forge({ userId: ids.owner, email: 'owner@example.com', name: 'owner', globalRole: 'owner' }).get('/api/admin/users')).status, 403)
  assert.equal((await forge({ userId: ids.owner, pv: '0'.repeat(16), iat: Date.now() }).get('/api/projects')).status, 401)
  assert.equal((await forge({ userId: ids.owner, pv: '0'.repeat(16), iat: Date.now() }).get('/admin/users')).status, 307)
})

test('sign-in pauses after too many wrong passwords', async () => {
  assert.equal((await owner.post('/api/admin/users', { name: 'locked', email: 'locked@example.com', password: app.PASSWORD, globalRole: 'user' })).status, 200)
  const attempt = password => anon.post('/api/auth/signin', { email: 'locked@example.com', password })
  for (let i = 0; i < 10; i++) assert.equal((await attempt('wrong-' + i)).status, 401)
  const paused = await attempt(app.PASSWORD)
  assert.equal(paused.status, 429); assert.equal(paused.headers.get('set-cookie'), null)
  // Other people are not affected
  assert.equal((await anon.post('/api/auth/signin', { email: 'viewer@example.com', password: app.PASSWORD })).status, 200)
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

test('prelims: orders and lump cost count once, weeks follow the period, programme moves only when told', async () => {
  // 10 week job, 4 weeks in. One weekly item, one lump holding its whole forecast, one lump on the old "to go" basis
  const day = n => new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate() + n)).toISOString().slice(0, 10)
  const p = (await owner.post('/api/projects', { name: 'Prelims', code: 'PRE', contractSum: 100000, startDate: day(-28), finishDate: day(42),
    selectedElements: ['Preliminaries'], budgets: { Preliminaries: 1800 } })).json.id
  const url = `/api/projects/${p}`
  for (const code of ['PX1', 'PX2', 'PX3'])
    assert.equal((await owner.post(`${url}/cost-codes`, { code, description: code, trade: 'Preliminaries' })).status, 200)
  const item = (cost_code, extra) => owner.post(`${url}/prelims`, { section: 'Other', description: cost_code, cost_code, qty: 1, ...extra })
  assert.equal((await item('PX1', { unit: 'Weeks', rate: 100, budget: 1000, start_week: 1, finish_week: 10 })).status, 200)
  assert.equal((await item('PX2', { unit: 'nr', rate: 500, budget: 500 })).status, 200)
  assert.equal((await item('PX3', { unit: 'nr', rate: 300, budget: 300, lump_basis: 'remaining' })).status, 200)
  const pre = async () => (await dash(p)).trades.find(t => t.trade === 'Preliminaries')
  const sheet = async () => Object.fromEntries((await owner.get(`${url}/prelims`)).json.items.map(i => [i.cost_code, i]))
  const issues = async () => (await dash(p)).healthIssues.map(i => i.id)

  // Nothing spent: 6 weeks at 100, plus both lumps
  assert.deepEqual([(await pre()).uncommitted, (await pre()).efc], [1400, 1400])
  assert.equal((await sheet()).PX2.lump_basis, 'total')

  // The lump invoice and an order for part of the weekly hire land. Neither is counted twice
  assert.equal((await owner.post(`${url}/cost-to-date`, { code: 'PX2', postedCost: 500 })).status, 200)
  assert.equal((await owner.post(`${url}/committed`, { code: 'PX1', supplier: 'Hire', total: 250 })).status, 200)
  let t = await pre()
  assert.deepEqual([t.totalCTD, t.committed, t.uncommitted, t.efc], [500, 250, 650, 1400])
  assert.equal(t.efc, t.totalCTD + t.committed + t.uncommitted)

  // A "to go" lump is left as typed, and flagged once cost lands on it
  assert.ok(!(await issues()).includes('prelims-lump-twice'))
  assert.equal((await owner.post(`${url}/cost-to-date`, { code: 'PX3', postedCost: 300 })).status, 200)
  assert.equal((await pre()).efc, 1700); assert.ok((await issues()).includes('prelims-lump-twice'))
  const px3 = (await sheet()).PX3
  assert.equal((await owner.patch(`${url}/prelims`, { ...px3, lump_basis: 'total' })).status, 200)
  assert.equal((await pre()).efc, 1400); assert.ok(!(await issues()).includes('prelims-lump-twice'))

  // Two weeks added to the programme in Settings: no finish week moves, the check says what moving would do
  assert.ok(!(await issues()).includes('prelims-programme-weeks'))
  assert.equal((await owner.patch(`${url}/settings`, { name: 'Prelims', code: 'PRE', client: '', contractType: '', preparedBy: '', contractSum: 100000, approvedVars: 0, originalBudget: 0, originalMargin: 0,
    contractStart: day(-28), contractFinish: day(42), revisedStart: day(-28), revisedFinish: day(56) })).status, 200)
  assert.equal((await pre()).efc, 1400)
  const flag = (await dash(p)).healthIssues.find(i => i.id === 'prelims-programme-weeks')
  assert.match(flag.title, /stop at week 10.*week 12/); assert.match(flag.detail, /adds €200/)
  assert.equal((await owner.post(`${url}/prelims/align`, { to: 11 })).status, 409)
  assert.equal((await pre()).efc, 1400)
  const moved = await owner.post(`${url}/prelims/align`, { to: 12 })
  assert.deepEqual([moved.status, moved.json.moved, moved.json.effect], [200, 1, 200])
  assert.equal((await sheet()).PX1.finish_week, 12); assert.equal((await pre()).efc, 1600)
  assert.ok(!(await issues()).includes('prelims-programme-weeks'))
  assert.match((await owner.get(`/${p}/audit`)).text, /Finish week/)

  // The next period ended two weeks ago: weeks are held at its end, 2 elapsed, not 4
  assert.ok(!(await issues()).includes('prelims-period-ended'))
  assert.equal((await owner.post(`${url}/periods`, { newLabel: 'Held', newDate: day(-14), override: true })).status, 200)
  const held = (await owner.get(`${url}/prelims`)).json
  assert.deepEqual([held.weeksElapsed, held.programme.held, held.programme.asAt], [2, true, day(-14)])
  t = await pre()
  assert.deepEqual([t.uncommitted, t.efc], [750, 1800])
  assert.ok((await issues()).includes('prelims-period-ended'))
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
