import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth, useDB } from '@/store/useDB'
import { Icon } from '@/components/Icons'
import { useToast } from '@/components/Toast'

export default function Login() {
  const { login, user } = useAuth()
  const db = useDB()
  const navigate = useNavigate()
  const toast = useToast()
  const [u, setU] = useState('admin')
  const [p, setP] = useState('admin123')
  const [err, setErr] = useState<string | null>(null)

  if (user) {
    setTimeout(() => navigate('/', { replace: true }), 0)
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setErr(null)
    const r = login(u, p)
    if (r.ok) {
      toast.push(`Welcome, ${u}!`, 'success')
      navigate('/', { replace: true })
    } else {
      setErr(r.error || 'Login failed')
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-100 via-white to-brand-50 p-4">
      <div className="w-full max-w-md card card-pad">
        <div className="flex items-center gap-3 mb-6">
          {db.settings.logoDataUrl ? (
            <img src={db.settings.logoDataUrl} className="h-10 w-10 rounded object-contain" alt="logo" />
          ) : (
            <div className="h-10 w-10 rounded bg-brand-600 text-white flex items-center justify-center">
              <Icon.School />
            </div>
          )}
          <div>
            <div className="text-base font-semibold text-slate-900">{db.settings.name}</div>
            <div className="text-xs text-slate-500">School ERP — Sign in to continue</div>
          </div>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="label">Username</label>
            <input className="input" value={u} onChange={(e) => setU(e.target.value)} autoFocus />
          </div>
          <div>
            <label className="label">Password</label>
            <input
              className="input"
              type="password"
              value={p}
              onChange={(e) => setP(e.target.value)}
            />
          </div>
          {err && <div className="text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded p-2">{err}</div>}
          <button type="submit" className="btn-primary w-full justify-center">
            <Icon.User /> Sign in
          </button>
        </form>

        <div className="mt-6 border-t border-slate-100 pt-4">
          <p className="text-xs text-slate-500 mb-2 font-medium">Demo accounts</p>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <button
              type="button"
              onClick={() => { setU('admin'); setP('admin123') }}
              className="rounded border border-slate-200 bg-slate-50 p-2 text-left hover:bg-slate-100"
            >
              <div className="font-semibold text-slate-700">admin / admin123</div>
              <div className="text-slate-500">Super Admin</div>
            </button>
            <button
              type="button"
              onClick={() => { setU('reception'); setP('reception123') }}
              className="rounded border border-slate-200 bg-slate-50 p-2 text-left hover:bg-slate-100"
            >
              <div className="font-semibold text-slate-700">reception / reception123</div>
              <div className="text-slate-500">Reception</div>
            </button>
          </div>
        </div>

        <p className="mt-4 text-[10px] text-slate-400 text-center">
          Module 1 — Core + Student. Data is stored locally in your browser.
        </p>
      </div>
    </div>
  )
}
