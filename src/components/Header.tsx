import { useState } from 'react'
import { useActiveSession, useDB, useAuth } from '@/store/useDB'
import { Icon } from './Icons'
import { useNavigate } from 'react-router-dom'
import { Modal } from './Modal'
import { exportDB, importDB, resetDB } from '@/store/useDB'
import { useToast } from './Toast'

export function Header({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  const session = useActiveSession()
  const { user, logout, switchSession } = useAuth()
  const db = useDB()
  const navigate = useNavigate()
  const toast = useToast()
  const [sessionOpen, setSessionOpen] = useState(false)
  const [userOpen, setUserOpen] = useState(false)
  const [dataOpen, setDataOpen] = useState(false)

  return (
    <>
      <header className="bg-white border-b border-slate-200 px-6 py-3 flex items-center justify-between gap-4 sticky top-0 z-30">
        <div className={title ? '' : 'min-h-[28px]'}>
          {title && <h1 className="text-lg font-semibold text-slate-900 leading-tight">{title}</h1>}
          {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
        </div>

        <div className="flex items-center gap-2">
          {actions}

          <button
            type="button"
            onClick={() => setSessionOpen(true)}
            className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm hover:bg-slate-50"
          >
            <Icon.Session />
            <span className="font-medium">{session?.name ?? 'No Session'}</span>
            {session?.active && <span className="badge-blue">Active</span>}
            {session?.archived && <span className="badge-slate">Archived</span>}
          </button>

          <button
            type="button"
            onClick={() => setDataOpen(true)}
            className="btn-secondary btn-sm"
            title="Data tools"
          >
            <Icon.Refresh /> Data
          </button>

          <button
            type="button"
            onClick={() => setUserOpen(true)}
            className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm hover:bg-slate-50"
          >
            <div className="h-6 w-6 rounded-full bg-brand-600 text-white flex items-center justify-center text-xs font-semibold">
              {user?.name?.[0] ?? '?'}
            </div>
            <span className="font-medium">{user?.name}</span>
            <span className="text-xs text-slate-500 capitalize">{user?.role.replace('_', ' ')}</span>
          </button>
        </div>
      </header>

      {/* Session switcher */}
      <Modal
        open={sessionOpen}
        onClose={() => setSessionOpen(false)}
        title="Switch Academic Session"
        description="All session-dependent pages will reload with the chosen session."
        size="md"
        footer={
          <button onClick={() => setSessionOpen(false)} className="btn-secondary">
            Close
          </button>
        }
      >
        <ul className="divide-y divide-slate-100">
          {db.sessions.map((s) => (
            <li key={s.id} className="flex items-center justify-between py-2">
              <div>
                <div className="font-medium text-slate-900">{s.name}</div>
                <div className="text-xs text-slate-500">
                  {s.startDate} → {s.endDate} {s.archived ? '· archived' : s.active ? '· active' : ''}
                </div>
              </div>
              <button
                className="btn-secondary btn-sm"
                onClick={() => {
                  switchSession(s.id)
                  toast.push(`Switched to ${s.name}`, 'success')
                  setSessionOpen(false)
                }}
              >
                {session?.id === s.id ? 'Current' : 'Switch'}
              </button>
            </li>
          ))}
        </ul>
      </Modal>

      {/* User menu */}
      <Modal
        open={userOpen}
        onClose={() => setUserOpen(false)}
        title="Account"
        size="sm"
        footer={
          <button
            className="btn-danger"
            onClick={() => {
              logout()
              navigate('/login')
            }}
          >
            <Icon.Logout /> Logout
          </button>
        }
      >
        <div className="space-y-1 text-sm">
          <div><span className="text-slate-500">Name:</span> <span className="font-medium">{user?.name}</span></div>
          <div><span className="text-slate-500">Username:</span> <span className="font-medium">{user?.username}</span></div>
          <div><span className="text-slate-500">Role:</span> <span className="font-medium capitalize">{user?.role.replace('_', ' ')}</span></div>
          <div><span className="text-slate-500">Email:</span> <span className="font-medium">{user?.email}</span></div>
        </div>
      </Modal>

      {/* Data tools */}
      <Modal
        open={dataOpen}
        onClose={() => setDataOpen(false)}
        title="Data Tools"
        description="Backup, restore or reset the local database."
        size="md"
        footer={<button onClick={() => setDataOpen(false)} className="btn-secondary">Close</button>}
      >
        <div className="space-y-3">
          <button
            className="btn-secondary w-full justify-center"
            onClick={() => {
              const blob = new Blob([exportDB()], { type: 'application/json' })
              const url = URL.createObjectURL(blob)
              const a = document.createElement('a')
              a.href = url
              a.download = `ncs-erp-backup-${new Date().toISOString().slice(0, 10)}.json`
              a.click()
              URL.revokeObjectURL(url)
              toast.push('Backup downloaded', 'success')
            }}
          >
            <Icon.Export /> Export full database (JSON)
          </button>

          <label className="btn-secondary w-full justify-center cursor-pointer">
            <Icon.Import /> Import database (JSON)
            <input
              type="file"
              accept="application/json"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0]
                if (!file) return
                try {
                  const text = await file.text()
                  importDB(text)
                  toast.push('Database imported. Reloading…', 'success')
                  setTimeout(() => location.reload(), 800)
                } catch (err) {
                  toast.push('Invalid file: ' + (err as Error).message, 'error')
                }
              }}
            />
          </label>

          <button
            className="btn-danger w-full justify-center"
            onClick={() => {
              resetDB()
              toast.push('Database reset. Reloading…', 'warning')
              setTimeout(() => location.reload(), 800)
            }}
          >
            <Icon.Refresh /> Wipe and reseed (demo)
          </button>
          <p className="text-xs text-slate-500">
            Data is stored in your browser's localStorage. Clearing browser data or switching browsers will require a backup import.
          </p>
        </div>
      </Modal>
    </>
  )
}
