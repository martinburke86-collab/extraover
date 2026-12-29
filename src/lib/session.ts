import crypto from 'crypto'

// The signing secret. Production must set NEXTAUTH_SECRET: the fallback below
// is in the repository, so a session signed with it could be made by anyone.
function secret(): string {
  const s = process.env.NEXTAUTH_SECRET
  if (s) return s
  if (process.env.NODE_ENV === 'production') throw new Error('NEXTAUTH_SECRET is not set')
  return 'extraover-dev-secret-change-me-32c'
}

export interface SessionData {
  userId: string
  email: string
  name: string
  globalRole: string
}

// What the cookie holds: who signed in, when, and a mark of the password they
// signed in with. Name and role are read from the users table on each request
// (see getSession), so the cookie alone never grants anything.
export interface SessionToken { userId: string; pv: string; iat: number }

export const SESSION_DAYS = 90

export function passwordMark(hashedPassword: string): string {
  return crypto.createHash('sha256').update(hashedPassword).digest('hex').slice(0, 16)
}

function sign(payload: string): string {
  return crypto.createHmac('sha256', secret()).update(payload).digest('hex')
}

export function encodeSession(userId: string, hashedPassword: string): string {
  const token: SessionToken = { userId, pv: passwordMark(hashedPassword), iat: Date.now() }
  const payload = Buffer.from(JSON.stringify(token)).toString('base64url')
  return `${payload}.${sign(payload)}`
}

export function decodeSession(token: string): SessionToken | null {
  try {
    const dot = token.lastIndexOf('.')
    if (dot === -1) return null
    const payload  = token.slice(0, dot)
    const given    = Buffer.from(token.slice(dot + 1))
    const expected = Buffer.from(sign(payload))
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString())
    // Cookies from before v56 carry no password mark: they sign in again once
    if (typeof data?.userId !== 'string' || typeof data.pv !== 'string' || typeof data.iat !== 'number') return null
    if (Date.now() - data.iat > SESSION_DAYS * 86_400_000) return null
    return { userId: data.userId, pv: data.pv, iat: data.iat }
  } catch {
    return null
  }
}

export const COOKIE_NAME = 'eo_session'
export const COOKIE_OPTS = {
  httpOnly:  true,
  secure:    process.env.NODE_ENV === 'production',
  sameSite:  'lax' as const,
  path:      '/',
  maxAge:    60 * 60 * 24 * SESSION_DAYS,
}
