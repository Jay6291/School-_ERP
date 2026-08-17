import { useMemo, useState } from 'react'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { ConfirmDialog } from '@/components/Modal'
import { useDB, useActiveSession, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { fullName, formatDate } from '@/utils/format'
import { uid, nowISO } from '@/utils/id'
import { store } from '@/store/db'
import type { AttendanceStatus, StaffAttendanceRecord, DB } from '@/types'

const STATUS_OPTIONS: { value: AttendanceStatus; label: string; short: string; color: string }[] = [
  { value: 'present', label: 'Present', short: 'P', color: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
  { value: 'absent', label: 'Absent', short: 'A', color: 'bg-rose-100 text-rose-700 border-rose-200' },
  { value: 'late', label: 'Late', short: 'L', color: 'bg-amber-100 text-amber-700 border-amber-200' },
  { value: 'leave', label: 'On Leave', short: 'LV', color: 'bg-violet-100 text-violet-700 border-violet-200' },
  { value: 'half_day', label: 'Half-day', short: 'HD', color: 'bg-sky-100 text-sky-700 border-sky-200' },
]

export default function StaffAttendancePage() {
  const db = useDB()
  const active = useActiveSession()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [filter, setFilter] = useState<{ dept: string; des: string; statusFilter: '' | AttendanceStatus; search: string }>({
    dept: '',
    des: '',
    statusFilter: '',
    search: '',
  })
  const [clearOpen, setClearOpen] = useState(false)
  const [marked, setMarked] = useState<AttendanceStatus | null>(null)
  /** Pending edits — staffId -> { status, lateMinutes? } */
  const [pending, setPending] = useState<Record<string, { status: AttendanceStatus; lateMinutes?: number }>>({})
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null)

  // Staff shown in the table — excludes archived/alumni
  const staff = useMemo(
    () => db.staff.filter((s) => s.status !== 'archived' && s.status !== 'alumni'),
    [db.staff],
  )

  const filteredStaff = useMemo(() => {
    return staff
      .filter((s) => (filter.dept ? s.departmentId === filter.dept : true))
      .filter((s) => (filter.des ? s.designationId === filter.des : true))
      .filter((s) => {
        if (!filter.search.trim()) return true
        const q = filter.search.toLowerCase()
        return (
          s.firstName.toLowerCase().includes(q) ||
          s.lastName.toLowerCase().includes(q) ||
          s.employeeId.toLowerCase().includes(q)
        )
      })
      .sort((a, b) => {
        const da = db.departments.find((d) => d.id === a.departmentId)?.name ?? '~'
        const db_ = db.departments.find((d) => d.id === b.departmentId)?.name ?? '~'
        if (da !== db_) return da.localeCompare(db_)
        return a.firstName.localeCompare(b.firstName)
      })
  }, [staff, filter, db.departments])

  // Saved attendance map for the chosen date
  const attendanceForDate = useMemo(() => {
    const map = new Map<string, StaffAttendanceRecord>()
    ;(db.staffAttendance ?? [])
      .filter((a) => a.date === date && (!active || a.sessionId === active.id))
      .forEach((a) => map.set(a.staffId, a))
    return map
  }, [db.staffAttendance, date, active])

  // Per-staff attendance history (last 30 days, regardless of date)
  const last30 = useMemo(() => {
    const start = new Date()
    start.setDate(start.getDate() - 30)
    const startISO = start.toISOString().slice(0, 10)
    return (db.staffAttendance ?? []).filter((a) => a.date >= startISO && a.date <= date && (!active || a.sessionId === active.id))
  }, [db.staffAttendance, active, date])

  const perStaffSummary = useMemo(() => {
    const map = new Map<string, { present: number; absent: number; late: number; leave: number; halfDay: number; total: number }>()
    last30.forEach((a) => {
      const s = map.get(a.staffId) ?? { present: 0, absent: 0, late: 0, leave: 0, halfDay: 0, total: 0 }
      if (a.status === 'half_day') s.halfDay += 1
      else s[a.status] += 1
      s.total += 1
      map.set(a.staffId, s)
    })
    return map
  }, [last30])

  // Day stats — count of marked statuses (only for the currently filtered list)
  const dayStats = useMemo(() => {
    const stats = { present: 0, absent: 0, late: 0, leave: 0, half_day: 0, unmarked: 0 }
    filteredStaff.forEach((s) => {
      const a = attendanceForDate.get(s.id)
      if (!a) stats.unmarked++
      else stats[a.status]++
    })
    return stats
  }, [filteredStaff, attendanceForDate])

  function setStatus(staffId: string, status: AttendanceStatus) {
    if (!active) return
    // Buffer change — persist on explicit Save.
    setPending((p) => ({ ...p, [staffId]: { status, lateMinutes: status === 'late' ? (p[staffId]?.lateMinutes ?? 10) : undefined } }))
  }

  function markAll(status: AttendanceStatus) {
    if (!active) return
    setMarked(status)
    filteredStaff.forEach((s) => {
      setPending((p) => ({ ...p, [s.id]: { status, lateMinutes: status === 'late' ? 10 : undefined } }))
    })
  }

  function saveAll() {
    if (!active) return
    const entries = Object.entries(pending)
    if (entries.length === 0) {
      toast.push('No changes to save', 'warning')
      return
    }
    let created = 0
    let updated = 0
    store.setState((s: DB) => {
      let next = s.staffAttendance ?? []
      entries.forEach(([staffId, change]) => {
        const existing = next.find(
          (a) => a.date === date && a.sessionId === active!.id && a.staffId === staffId,
        )
        if (existing) {
          updated += 1
          next = next.map((a) =>
            a.id === existing.id
              ? { ...a, status: change.status, lateMinutes: change.lateMinutes, updatedAt: nowISO() }
              : a,
          )
        } else {
          created += 1
          next = [
            ...next,
            {
              id: uid('sat'),
              sessionId: active!.id,
              date,
              staffId,
              status: change.status,
              lateMinutes: change.lateMinutes,
              markedBy: user?.id,
              createdAt: nowISO(),
              updatedAt: nowISO(),
            },
          ]
        }
      })
      return { ...s, staffAttendance: next }
    })
    audit.log(
      {
        action: created > 0 && updated === 0 ? 'create' : 'update',
        entity: 'staff_attendance',
        entityLabel: date,
        description: `Saved staff attendance for ${date}: ${created} created, ${updated} updated`,
      },
      user,
    )
    setPending({})
    setLastSavedAt(new Date().toISOString())
    toast.push(`Saved — ${created} new, ${updated} updated`, 'success')
  }

  function effectiveStatus(staffId: string): AttendanceStatus | null {
    if (pending[staffId]) return pending[staffId].status
    return attendanceForDate.get(staffId)?.status ?? null
  }

  function clearDay() {
    if (!active) return
    store.setState((s: DB) => ({
      ...s,
      staffAttendance: s.staffAttendance!.filter(
        (a) => !(a.date === date && (!active || a.sessionId === active.id)),
      ),
    }))
    audit.log(
      { action: 'delete', entity: 'staff_attendance', entityLabel: date, description: `Cleared staff attendance for ${date}` },
      user,
    )
    toast.push('Staff attendance cleared', 'success')
    setClearOpen(false)
    setPending({})
    setLastSavedAt(new Date().toISOString())
  }

  // Drop pending when date/filters change
  useMemo(() => {
    setPending({})
  }, [date])

  return (
    <Layout
      title="Staff Attendance"
      subtitle="Mark daily attendance for staff and teachers. Auto-loads saved attendance — click a status to update, then press Save."
      actions={
        <div className="flex items-center gap-3">
          {Object.keys(pending).length > 0 && (
            <span className="badge-amber">{Object.keys(pending).length} unsaved</span>
          )}
          {lastSavedAt && Object.keys(pending).length === 0 && (
            <span className="text-xs text-emerald-700 flex items-center gap-1">
              <Icon.Check /> Saved {new Date(lastSavedAt).toLocaleTimeString()}
            </span>
          )}
          <button
            className="btn-primary"
            onClick={saveAll}
            disabled={Object.keys(pending).length === 0}
            title="Persist all marked statuses to the database"
          >
            <Icon.Check /> {Object.keys(pending).length > 0 ? `Save (${Object.keys(pending).length})` : 'Save Attendance'}
          </button>
        </div>
      }
    >
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3 mb-4">
        {STATUS_OPTIONS.map((s) => (
          <div key={s.value} className="stat-card text-left">
            <div>
              <div className="stat-label">{s.label}</div>
              <div className="stat-value">
                {s.value === 'half_day' ? dayStats.half_day : dayStats[s.value]}
              </div>
              <div className="stat-sub">{filteredStaff.length ? Math.round(((s.value === 'half_day' ? dayStats.half_day : dayStats[s.value]) / filteredStaff.length) * 100) : 0}%</div>
            </div>
            <div className={`h-10 w-10 rounded ${s.color} flex items-center justify-center text-xs font-semibold`}>{s.short}</div>
          </div>
        ))}
      </div>

      {attendanceForDate.size > 0 && filteredStaff.length > 0 && (
        <div className="mb-3 flex items-center gap-2 text-xs text-slate-600 bg-sky-50 border border-sky-200 rounded px-3 py-2">
          <Icon.Refresh />
          <span>
            <b>Editing existing attendance</b> — {attendanceForDate.size} staff already marked for {date}. Click any status to update, then press <b>Save Attendance</b>.
          </span>
        </div>
      )}

      <div className="card mb-4 card-pad">
        <div className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
          <div>
            <label className="label">Date</label>
            <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <label className="label">Department</label>
            <select className="input" value={filter.dept} onChange={(e) => setFilter({ ...filter, dept: e.target.value })}>
              <option value="">All</option>
              {db.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Designation</label>
            <select className="input" value={filter.des} onChange={(e) => setFilter({ ...filter, des: e.target.value })}>
              <option value="">All</option>
              {db.designations.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Status (today)</label>
            <select className="input" value={filter.statusFilter} onChange={(e) => setFilter({ ...filter, statusFilter: e.target.value as any })}>
              <option value="">All</option>
              {STATUS_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="label">Search</label>
            <input className="input" value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} placeholder="Name / employee id…" />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 items-center">
          <span className="text-xs text-slate-500">Bulk mark:</span>
          {STATUS_OPTIONS.map((s) => (
            <button
              key={s.value}
              className={`btn-secondary btn-sm ${marked === s.value ? 'ring-2 ring-brand-500' : ''}`}
              onClick={() => markAll(s.value)}
            >
              {s.label}
            </button>
          ))}
          <span className="text-xs text-slate-400 ml-auto">
            {dayStats.unmarked} of {filteredStaff.length} unmarked
          </span>
          <button className="btn-danger btn-sm" onClick={() => setClearOpen(true)} disabled={dayStats.unmarked === filteredStaff.length}>
            <Icon.Trash /> Clear day
          </button>
        </div>
      </div>

      <div className="card card-pad">
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Department / Designation</th>
                <th>Today</th>
                <th>Last 30 days</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredStaff
                .filter((s) => {
                  if (!filter.statusFilter) return true
                  const a = attendanceForDate.get(s.id)
                  return a?.status === filter.statusFilter
                })
                .map((s) => {
                  const status = effectiveStatus(s.id)
                  const summary = perStaffSummary.get(s.id) ?? { present: 0, absent: 0, late: 0, leave: 0, halfDay: 0, total: 0 }
                  const pct = summary.total === 0 ? 0 : Math.round(((summary.present + summary.halfDay * 0.5) / summary.total) * 100)
                  const dept = db.departments.find((d) => d.id === s.departmentId)?.name ?? '—'
                  const des = db.designations.find((d) => d.id === s.designationId)?.title ?? '—'
                  return (
                    <tr key={s.id}>
                      <td>
                        <div className="flex items-center gap-2">
                          {s.photo ? (
                            <img src={s.photo} className="h-8 w-8 rounded-full object-cover" />
                          ) : (
                            <div className="h-8 w-8 rounded-full bg-brand-100 text-brand-700 text-xs font-semibold flex items-center justify-center">
                              {s.firstName[0]}{s.lastName[0]}
                            </div>
                          )}
                          <div>
                            <div className="text-sm font-medium">{fullName(s)}</div>
                            <div className="text-[10px] text-slate-500 font-mono">{s.employeeId}</div>
                          </div>
                        </div>
                      </td>
                      <td className="text-xs text-slate-600">
                        <div>{dept}</div>
                        <div className="text-slate-400">{des}</div>
                      </td>
                      <td>
                        {status ? (
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${STATUS_OPTIONS.find((x) => x.value === status)?.color}`}>
                            {STATUS_OPTIONS.find((x) => x.value === status)?.short}
                            <span className="ml-1 capitalize">{status.replace('_', ' ')}</span>
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">Unmarked</span>
                        )}
                      </td>
                      <td>
                        <div className="text-xs">
                          <div className="font-mono">{pct}%</div>
                          <div className="text-slate-400 text-[10px]">
                            P {summary.present} · A {summary.absent} · L {summary.late} · LV {summary.leave} · HD {summary.halfDay}
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1">
                          {STATUS_OPTIONS.map((s2) => {
                            const isActive = status === s2.value
                            return (
                              <button
                                key={s2.value}
                                className={
                                  'btn-sm border ' +
                                  (isActive
                                    ? 'bg-brand-600 text-white border-brand-600'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50')
                                }
                                onClick={() => setStatus(s.id, s2.value)}
                                title={`Mark ${s2.label}`}
                              >
                                {s2.short}
                              </button>
                            )
                          })}
                        </div>
                      </td>
                    </tr>
                  )
                })}
            </tbody>
          </table>
          {filteredStaff.length === 0 && (
            <div className="text-center py-6 text-sm text-slate-500">No staff match the current filters.</div>
          )}
        </div>
      </div>

      <div className="mt-3 text-xs text-slate-500">
        Showing attendance for <b>{formatDate(date, db.settings.dateFormat)}</b>. Per-person history is computed from the last 30 days.
        Re-opening the same date after marking automatically loads the saved status.
      </div>

      <ConfirmDialog
        open={clearOpen}
        onClose={() => setClearOpen(false)}
        onConfirm={clearDay}
        title="Clear staff attendance?"
        message={`All staff attendance records for ${formatDate(date, db.settings.dateFormat)} will be removed.`}
        danger
        confirmText="Clear"
      />
    </Layout>
  )
}
