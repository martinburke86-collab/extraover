// A schema update that fails must be seen, not swallowed. Run with: npm run build && npm test
// The failure is forced on a throwaway local database: a view already holds the
// name cashflow_bands, so SQLite refuses to add a column to it.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@libsql/client'
import { start } from './server.mjs'

let app, owner, project

before(async () => {
  app = await start({ prepare: async dbFile => {
    const c = createClient({ url: `file:${dbFile}` })
    await c.execute('CREATE VIEW cashflow_bands AS SELECT 1 AS id')
    c.close()
  } })
  const user = { name: 'owner', email: 'owner@example.com', password: app.PASSWORD, globalRole: 'owner', _setup: true }
  assert.equal((await app.client().post('/api/admin/users', user)).status, 200)
  owner = await app.signIn('owner@example.com')
  const p = await owner.post('/api/projects', { name: 'Failed update', code: 'FU', contractSum: 100000 })
  assert.equal(p.status, 200, p.text); project = p.json.id
})
after(async () => { await app?.stop() })

const issue = async () => {
  const r = await owner.get(`/api/projects/${project}/dashboard`)
  assert.equal(r.status, 200, r.text)
  return r.json.healthIssues.find(i => i.id === 'database-update-failed')
}

test('a failed update is in the server log, once, with the statement and the reason', () => {
  const lines = app.log().split('\n').filter(l => l.includes('Migration failed'))
  assert.equal(lines.length, 1, app.log())
  assert.match(lines[0], /ALTER TABLE cashflow_bands ADD COLUMN s_curve_shape.*Cannot add a column to a view/)
})

test('updates that have already run stay quiet', () => {
  // gifa is in the first CREATE TABLE and added again as a column on every start
  assert.doesNotMatch(app.log(), /duplicate column/i)
})

test('a failed update is an error on the dashboard, the Checks page and the portfolio', async () => {
  const i = await issue()
  assert.ok(i, 'no database-update-failed issue')
  assert.equal(i.severity, 'error'); assert.equal(i.title, '1 database update failed')
  assert.match(i.detail, /cashflow_bands.*Cannot add a column to a view/)
  for (const url of [`/${project}/dashboard`, `/${project}/checks`])
    assert.ok((await owner.get(url)).text.includes(i.title), `${url} does not show it`)
  assert.equal((await owner.get('/portfolio')).status, 200)
})

test('a failed update blocks the period lock unless overridden', async () => {
  const url = `/api/projects/${project}/periods`
  const blocked = await owner.post(url, { newLabel: 'Next', newDate: '2030-01-31' })
  assert.equal(blocked.status, 409); assert.ok(blocked.json.issues.some(i => i.id === 'database-update-failed'))
  assert.equal((await owner.post(url, { newLabel: 'Next', newDate: '2030-01-31', override: true })).status, 200)
})

test('the updates after the failed one still ran, and nothing was dropped', async () => {
  const c = createClient({ url: `file:${app.dbFile}` })
  const names = (await c.execute(`SELECT name, type FROM sqlite_master`)).rows.map(r => `${r.type}:${r.name}`)
  c.close()
  for (const n of ['table:login_attempts', 'table:cashflow_income_items', 'view:cashflow_bands'])
    assert.ok(names.includes(n), `${n} is missing`)
})
