import { getSession } from '@/lib/getSession'
import { initDB, db } from '@/lib/db'
import { getEffectiveRole } from '@/lib/roles'
import { redirect } from 'next/navigation'
import { parseTerminology } from '@/lib/terminology'
import type { Metadata } from 'next'
import LayoutClient from './LayoutClient'

// The browser tab carries the project name, so two jobs open side by side can
// be told apart. Only a member of the project is given its name.
export async function generateMetadata(
  { params: paramsPromise }: { params: Promise<{ id: string }> },
): Promise<Metadata> {
  const params = await paramsPromise
  const session = await getSession()
  if (!session) return {}
  await initDB()
  const role = await getEffectiveRole(session.userId, session.globalRole, params.id)
  if (!role) return {}
  const r = await db.execute({ sql: 'SELECT name FROM projects WHERE id=?', args: [params.id] })
  const name = String((r.rows[0] as any)?.name || '').trim()
  return name ? { title: `${name} - ExtraOver` } : {}
}

export default async function AppLayout({
  children,
  params: paramsPromise,
}: {
  children: React.ReactNode
  params: Promise<{ id: string }>
}) {
  const params = await paramsPromise
  const session = await getSession()
  if (!session) redirect('/login')

  await initDB()

  const role = await getEffectiveRole(session.userId, session.globalRole, params.id)
  if (!role) redirect('/portfolio')

  const projR = await db.execute({ sql: 'SELECT name, code, terminology FROM projects WHERE id=?', args: [params.id] })
  const proj  = projR.rows[0] as any
  const terms = parseTerminology(proj?.terminology)
  const project = { name: String(proj?.name || ''), code: String(proj?.code || '') }

  return (
    <LayoutClient params={params} role={role} userName={session.name} terms={terms} project={project}>
      {children}
    </LayoutClient>
  )
}
