// Starts the built app against a throwaway database for the smoke tests.
// The app opens cvr.db in its working directory, so the server runs from a
// temp folder. Blank Turso settings beat any .env file, so production data
// can never be reached. start() refuses to go on unless both hold.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PASSWORD = 'smoke-test-password'
export const SECRET = 'smoke-test-secret'

const freePort = () => new Promise((resolve, reject) => {
  const s = createServer().once('error', reject)
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) })
})

// prepare(dbFile) runs before the server starts, to set up the throwaway database
export async function start({ prepare } = {}) {
  if (!existsSync(path.join(ROOT, '.next', 'BUILD_ID'))) throw new Error('No build found. Run npm run build first.')
  const dir = mkdtempSync(path.join(tmpdir(), 'extraover-test-'))
  if (prepare) await prepare(path.join(dir, 'cvr.db'))
  const port = await freePort()
  const base = `http://localhost:${port}`
  let log = ''
  const child = spawn(process.execPath, [path.join(ROOT, 'node_modules/next/dist/bin/next'), 'start', ROOT, '-p', String(port)], {
    cwd: dir,
    env: { ...process.env, NODE_ENV: 'production', TURSO_DATABASE_URL: '', TURSO_AUTH_TOKEN: '', NEXTAUTH_SECRET: SECRET },
  })
  child.stdout.on('data', d => { log += d }); child.stderr.on('data', d => { log += d })
  const stop = async () => {
    if (child.exitCode === null) { const gone = new Promise(r => child.once('exit', r)); child.kill(); await gone }
    rmSync(dir, { recursive: true, force: true })
  }

  // One client per user. redirect: manual, so a bounce to login is visible
  const client = (cookie = '') => {
    const send = async (method, url, body) => {
      const res = await fetch(base + url, {
        method, redirect: 'manual',
        headers: { ...(cookie && { cookie }), ...(body !== undefined && { 'content-type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      const buf = Buffer.from(await res.arrayBuffer())
      const text = buf.toString('utf8')
      let json = null
      try { json = JSON.parse(text) } catch {}
      return { status: res.status, headers: res.headers, buf, text, json }
    }
    return {
      upload: async (url, fields) => {
        const form = new FormData()
        for (const [k, v] of Object.entries(fields)) v instanceof Blob ? form.append(k, v, v.name ?? 'file.csv') : form.append(k, v)
        const res = await fetch(base + url, { method: 'POST', headers: { cookie }, body: form })
        return { status: res.status, json: await res.json().catch(() => null) }
      },
      get: u => send('GET', u), post: (u, b = {}) => send('POST', u, b), patch: (u, b = {}) => send('PATCH', u, b),
      put: (u, b = {}) => send('PUT', u, b), del: (u, b) => send('DELETE', u, b), send,
    }
  }
  const signIn = async email => {
    const r = await client().post('/api/auth/signin', { email, password: PASSWORD })
    if (r.status !== 200) throw new Error(`Sign in failed for ${email}: ${r.status} ${r.text}`)
    return client(r.headers.get('set-cookie').split(';')[0])
  }

  try {
    for (let i = 0; ; i++) {
      if (child.exitCode !== null) throw new Error(`Server exited:\n${log}`)
      if (await fetch(base + '/login').then(r => r.ok, () => false)) break
      if (i > 150) throw new Error(`Server did not start:\n${log}`)
      await new Promise(r => setTimeout(r, 200))
    }
    // A sign in with no such user opens the database without adding any data
    await client().post('/api/auth/signin', { email: 'nobody@example.com', password: 'x' })
    const file = path.join(dir, 'cvr.db')
    if (!existsSync(file) || statSync(file).size === 0) throw new Error('The app is not using the test database. Stopped.')
  } catch (e) { await stop(); throw e }

  return { base, dbFile: path.join(dir, 'cvr.db'), client, signIn, stop, PASSWORD, log: () => log }
}
