import { cache } from 'react'
import { cookies } from 'next/headers'
import { db, initDB } from './db'
import { decodeSession, passwordMark, COOKIE_NAME, type SessionData } from './session'

// The signed-in user, or null. The cookie says who signed in; everything else
// is read from the users table on each request, so removing a user, changing
// their role or changing their password takes effect on their next click.
export const getSession = cache(async (): Promise<SessionData | null> => {
  const cookieStore = await cookies()
  const token = cookieStore.get(COOKIE_NAME)?.value
  if (!token) return null
  const signed = decodeSession(token)
  if (!signed) return null

  await initDB()
  const r = await db.execute({
    sql: 'SELECT email, name, global_role, hashed_password FROM users WHERE id=?',
    args: [signed.userId],
  })
  const user = r.rows[0] as any
  if (!user || passwordMark(String(user.hashed_password)) !== signed.pv) return null
  return {
    userId: signed.userId, email: String(user.email), name: String(user.name),
    globalRole: String(user.global_role),
  }
})
