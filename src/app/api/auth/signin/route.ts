import { NextResponse } from 'next/server'
import { db, initDB } from '@/lib/db'
import bcrypt from 'bcryptjs'
import { encodeSession, COOKIE_NAME, COOKIE_OPTS } from '@/lib/session'

// Wrong passwords allowed for one email before sign-in pauses for that email
const MAX_FAILS = 10
const WINDOW_MS = 15 * 60_000
// Compared against when the email is unknown, so both cases take as long
const NO_USER_HASH = '$2a$10$ISwlBux9WvxHg83Y3gf9fOiwvhEr.Ebl3XFN7.RkzPWAO3tsFgh1a'

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const email    = String(body.email    ?? '').toLowerCase().trim().slice(0, 200)
    const password = String(body.password ?? '')

    if (!email || !password)
      return NextResponse.json({ error: 'Email and password required' }, { status: 400 })

    await initDB()

    const now = Date.now()
    const failsR = await db.execute({
      sql: 'SELECT COUNT(*) as n FROM login_attempts WHERE email=? AND at>?', args: [email, now - WINDOW_MS],
    })
    if (Number((failsR.rows[0] as any).n) >= MAX_FAILS)
      return NextResponse.json({ error: 'Too many attempts. Try again in 15 minutes.' }, { status: 429 })

    const r    = await db.execute({ sql: 'SELECT * FROM users WHERE email=?', args: [email] })
    const user = r.rows[0] as any

    const valid = await bcrypt.compare(password, user ? String(user.hashed_password) : NO_USER_HASH)
    if (!user || !valid) {
      await db.batch([
        { sql: 'INSERT INTO login_attempts (email, at) VALUES (?,?)', args: [email, now] },
        { sql: 'DELETE FROM login_attempts WHERE at<?', args: [now - 24 * 60 * 60_000] },
      ], 'write')
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 })
    }
    await db.execute({ sql: 'DELETE FROM login_attempts WHERE email=?', args: [email] })

    const res = NextResponse.json({ ok: true, name: String(user.name) })
    res.cookies.set(COOKIE_NAME, encodeSession(String(user.id), String(user.hashed_password)), COOKIE_OPTS)
    return res
  } catch (err: any) {
    console.error('[signin]', err)
    return NextResponse.json({ error: 'Sign-in failed. Try again.' }, { status: 500 })
  }
}
