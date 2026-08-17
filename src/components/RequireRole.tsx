import { ReactNode } from 'react'
import { useAuth } from '@/store/useDB'
import { canAccess, PageKey } from '@/store/roles'

/**
 * Wraps a page so only users in the allowed roles can render it.
 *  - If no user → navigate to /login (handled by RequireAuth in App.tsx)
 *  - If user role not allowed → show a friendly "no access" message.
 */
export function RequireRole({ page, children }: { page: PageKey; children: ReactNode }) {
  const { user } = useAuth()
  if (!canAccess(user?.role, page)) {
    return (
      <div className="card card-pad text-center text-slate-500">
        <p className="text-sm">You don't have access to this page.</p>
        <p className="text-xs mt-1">Ask the school admin to grant you the right role.</p>
      </div>
    )
  }
  return <>{children}</>
}
