import { useSyncExternalStore, useEffect, useState, useCallback, useMemo } from 'react'
import {
  store,
  getActiveUserId,
  setActiveUserId,
  getActiveSessionId,
  setActiveSessionId,
} from './db'
import type { DB } from '@/types'

const subscribe = (cb: () => void) => store.subscribe(cb)
const getSnapshot = () => store.getState()

export function useDB(): DB {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

export function useActiveUser() {
  const db = useDB()
  const [userId, setUserId] = useState<string | null>(getActiveUserId())
  useEffect(() => {
    const onAuth = () => setUserId(getActiveUserId())
    window.addEventListener('ncs-auth', onAuth)
    window.addEventListener('storage', onAuth)
    return () => {
      window.removeEventListener('ncs-auth', onAuth)
      window.removeEventListener('storage', onAuth)
    }
  }, [])
  return useMemo(() => db.users.find((u) => u.id === userId) ?? null, [db, userId])
}

export function useActiveSession() {
  const db = useDB()
  const [sessionId, setSessionId] = useState<string | null>(() => {
    const stored = getActiveSessionId()
    if (stored && db.sessions.some((s) => s.id === stored)) return stored
    return db.sessions.find((s) => s.active && !s.archived)?.id ?? db.sessions[0]?.id ?? null
  })
  useEffect(() => {
    const onChange = () => {
      const stored = getActiveSessionId()
      if (stored && db.sessions.some((s) => s.id === stored)) {
        setSessionId(stored)
      } else {
        const fallback =
          db.sessions.find((s) => s.active && !s.archived)?.id ?? db.sessions[0]?.id ?? null
        setSessionId(fallback)
      }
    }
    window.addEventListener('ncs-session', onChange)
    window.addEventListener('storage', onChange)
    return () => {
      window.removeEventListener('ncs-session', onChange)
      window.removeEventListener('storage', onChange)
    }
  }, [db])
  return useMemo(
    () => db.sessions.find((s) => s.id === sessionId) ?? null,
    [db, sessionId],
  )
}

export function useAuth() {
  const user = useActiveUser()
  const login = useCallback(
    (username: string, password: string): { ok: boolean; error?: string } => {
      const db = store.getState()
      const u = db.users.find((x) => x.username.toLowerCase() === username.toLowerCase())
      if (!u) return { ok: false, error: 'Invalid username or password' }
      if (!u.active) return { ok: false, error: 'Account disabled' }
      const cred = db.credentials.find((c) => c.userId === u.id)
      if (!cred || cred.password !== password)
        return { ok: false, error: 'Invalid username or password' }
      setActiveUserId(u.id)
      return { ok: true }
    },
    [],
  )
  const logout = useCallback(() => setActiveUserId(null), [])
  const switchSession = useCallback((id: string) => setActiveSessionId(id), [])
  return { user, login, logout, switchSession }
}

// ------- High-level CRUD helpers -------

export function useAudit() {
  const db = useDB()
  return {
    log: (
      args: Omit<DB['audit'][number], 'id' | 'at' | 'userId' | 'userName'>,
      user: { id: string; name: string } | null,
    ) => {
      const entry = {
        id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        at: new Date().toISOString(),
        userId: user?.id ?? 'system',
        userName: user?.name ?? 'System',
        ...args,
      }
      store.setState((s) => ({ ...s, audit: [entry, ...s.audit] }))
    },
    list: db.audit,
  }
}

// ------- Mutation helpers -------

export function updateDB(updater: (s: DB) => DB) {
  store.setState(updater)
}

// ------- Reset (dev only) -------

export function resetDB() {
  if (confirm('This will wipe ALL data and reseed. Continue?')) {
    store.reset()
  }
}

export function exportDB(): string {
  return store.exportJson()
}

export function importDB(raw: string) {
  store.importJson(raw)
}
