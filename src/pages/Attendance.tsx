import { useMemo, useState } from 'react'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { useDB, useActiveSession, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { fullName } from '@/utils/format'
import { uid, nowISO } from '@/utils/id'
import { store } from '@/store/db'
import type { AttendanceRecord, AttendanceStatus, DB } from '@/types'

const STATUS_OPTIONS: { value: AttendanceStatus; label: string; short: string; color: string }[] = [
  { value: 'present', label: 'Present', short: 'P', color: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
  { value: 'absent', label: 'Absent', short: 'A', color: 'bg-rose-100 text-rose-700 border-rose-200' },
  { value: 'late', label: 'Late', short: 'L', color: 'bg-amber-100 text-amber-700 border-amber-200' },
  { value: 'leave', label: 'Leave', short: 'LV', color: 'bg-violet-100 text-violet-700 border-violet-200' },
  { value: 'half_day', label: 'Half-day', short: 'HD', color: 'bg-sky-100 text-sky-700 border-sky-200' },
]

export default function AttendancePage() {
  const db = useDB()
  const active = useActiveSession()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()
  const [classId, setClassId] = useState('')
  const [sectionId, setSectionId] = useState('')
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [filter, setFilter] = useState<'today' | 'week' | 'month'>('today')
  /** pending edits: studentId -> { status, lateMinutes? } — not yet saved */
  const [pending, setPending] = useState<Record<string, { status: AttendanceStatus; lateMinutes?: number }>>({})
  /** wall-clock of last successful save (for "Last saved …" indicator) */
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null)

  const sessionClasses = useMemo(
    () => (active ? db.classes.filter((c) => c.sessionId === active.id).sort((a, b) => a.order - b.order) : []),
    [db.classes, active],
  )
  const classSections = useMemo(
    () => (classId ? db.sections.filter((s) => s.classId === classId) : []),
    [db.sections, classId],
  )

  // Auto-pick
  useMemo(() => {
    if (active && !classId && sessionClasses[0]) setClassId(sessionClasses[0].id)
  }, [active, classId, sessionClasses])
  useMemo(() => {
    if (classId && !sectionId && classSections[0]) setSectionId(classSections[0].id)
  }, [classId, sectionId, classSections])

  const students = useMemo(
    () =>
      active && classId && sectionId
        ? db.students.filter((s) => s.sessionId === active.id && s.classId === classId && s.sectionId === sectionId)
        : [],
    [db.students, active, classId, sectionId],
  )

  // Build attendance map for the selected date
  const attendanceForDate = useMemo(() => {
    const map = new Map<string, AttendanceRecord>()
    db.attendance
      .filter((a) => a.sessionId === active?.id && a.classId === classId && a.sectionId === sectionId && a.date === date)
      .forEach((a) => map.set(a.studentId, a))
    return map
  }, [db.attendance, active, classId, sectionId, date])

  // Stats for the selected date
  const dayStats = useMemo(() => {
    const stats = { present: 0, absent: 0, late: 0, leave: 0, half_day: 0, unmarked: 0 }
    students.forEach((s) => {
      const a = attendanceForDate.get(s.id)
      if (!a) stats.unmarked++
      else stats[a.status]++
    })
    return stats
  }, [students, attendanceForDate])

  // Per-student attendance history (within filter range)
  const studentHistory = useMemo(() => {
    const startDate = (() => {
      const d = new Date(date)
      if (filter === 'today') return date
      if (filter === 'week') {
        d.setDate(d.getDate() - 6)
        return d.toISOString().slice(0, 10)
      }
      d.setMonth(d.getMonth() - 1)
      return d.toISOString().slice(0, 10)
    })()
    return db.attendance.filter(
      (a) =>
        a.sessionId === active?.id &&
        a.classId === classId &&
        a.sectionId === sectionId &&
        a.date >= startDate &&
        a.date <= date,
    )
  }, [db.attendance, active, classId, sectionId, date, filter])

  const studentSummary = useMemo(() => {
    return students.map((s) => {
      const my = studentHistory.filter((a) => a.studentId === s.id)
      const total = my.length
      const present = my.filter((a) => a.status === 'present').length
      const absent = my.filter((a) => a.status === 'absent').length
      const late = my.filter((a) => a.status === 'late').length
      const leave = my.filter((a) => a.status === 'leave').length
      const halfDay = my.filter((a) => a.status === 'half_day').length
      const pct = total === 0 ? 0 : Math.round(((present + halfDay * 0.5) / total) * 100)
      return { student: s, total, present, absent, late, leave, halfDay, pct }
    })
  }, [students, studentHistory])

  function setStatus(studentId: string, status: AttendanceStatus) {
    if (!active || !classId || !sectionId) return
    // Buffer the change — persist on explicit "Save Attendance".
    setPending((p) => ({ ...p, [studentId]: { status, lateMinutes: status === 'late' ? (p[studentId]?.lateMinutes ?? 10) : undefined } }))
  }

  function markAll(status: AttendanceStatus) {
    students.forEach((s) => {
      setPending((p) => ({ ...p, [s.id]: { status, lateMinutes: status === 'late' ? 10 : undefined } }))
    })
  }

  function clearDay() {
    if (!confirm(`Clear all attendance for ${date}?`)) return
    store.setState((s: DB) => ({
      ...s,
      attendance: s.attendance.filter((a) => !(a.classId === classId && a.sectionId === sectionId && a.date === date)),
    }))
    setPending({})
    audit.log(
      { action: 'delete', entity: 'attendance', entityLabel: date, description: `Cleared attendance for ${date}` },
      user,
    )
    setLastSavedAt(new Date().toISOString())
    toast.push('Attendance cleared', 'success')
  }

  function saveAll() {
    if (!active || !classId || !sectionId) return
    const entries = Object.entries(pending)
    if (entries.length === 0) {
      toast.push('No changes to save', 'warning')
      return
    }
    let created = 0
    let updated = 0
    store.setState((s: DB) => {
      let next = s.attendance
      entries.forEach(([studentId, change]) => {
        const existing = next.find(
          (a) => a.sessionId === active!.id && a.classId === classId && a.sectionId === sectionId && a.date === date && a.studentId === studentId,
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
              id: uid('at'),
              sessionId: active!.id,
              classId,
              sectionId,
              date,
              studentId,
              status: change.status,
              lateMinutes: change.lateMinutes,
              markedBy: user?.id,
              createdAt: nowISO(),
              updatedAt: nowISO(),
            },
          ]
        }
      })
      return { ...s, attendance: next }
    })
    audit.log(
      {
        action: created > 0 && updated === 0 ? 'create' : updated > 0 && created === 0 ? 'update' : 'update',
        entity: 'attendance',
        entityLabel: date,
        description: `Saved attendance for ${date}: ${created} created, ${updated} updated`,
      },
      user,
    )
    setPending({})
    setLastSavedAt(new Date().toISOString())
    toast.push(`Saved — ${created} new, ${updated} updated`, 'success')
  }

  // Effective status for a student — pending change overrides saved.
  function effectiveStatus(studentId: string): AttendanceStatus | null {
    if (pending[studentId]) return pending[studentId].status
    return attendanceForDate.get(studentId)?.status ?? null
  }

  // When the user changes class/section/date, drop pending (it's scoped to that combo).
  useMemo(() => {
    setPending({})
  }, [classId, sectionId, date])

  const cls = classId ? db.classes.find((c) => c.id === classId) : null
  const sec = sectionId ? db.sections.find((s) => s.id === sectionId) : null

  return (
    <Layout
      title="Attendance"
      subtitle="Mark daily attendance per class and section. Auto-loads saved attendance — click a status to update, then press Save."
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
            <Icon.Check /> {Object.keys(pending).length > 0 ? `Save Attendance (${Object.keys(pending).length})` : 'Save Attendance'}
          </button>
        </div>
      }
    >
      <div className="card mb-4 card-pad">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          <div>
            <label className="label">Class</label>
            <select className="input" value={classId} onChange={(e) => { setClassId(e.target.value); setSectionId('') }}>
              <option value="">Select class</option>
              {sessionClasses.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Section</label>
            <select className="input" value={sectionId} onChange={(e) => setSectionId(e.target.value)} disabled={!classId}>
              <option value="">Select section</option>
              {classSections.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Date</label>
            <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <label className="label">Range</label>
            <select className="input" value={filter} onChange={(e) => setFilter(e.target.value as any)}>
              <option value="today">Today only</option>
              <option value="week">Last 7 days</option>
              <option value="month">Last 30 days</option>
            </select>
          </div>
          <div className="self-end text-sm text-slate-600">
            {cls && sec ? <span className="font-medium">{cls.name} / {sec.name}</span> : '—'}
            <div className="text-xs text-slate-500">{students.length} students</div>
          </div>
        </div>

        {students.length > 0 && (
          <div className="mt-3 grid grid-cols-2 md:grid-cols-6 gap-2 text-xs">
            <Tile label="Present" value={dayStats.present} accent="text-emerald-700" />
            <Tile label="Absent" value={dayStats.absent} accent="text-rose-700" />
            <Tile label="Late" value={dayStats.late} accent="text-amber-700" />
            <Tile label="Leave" value={dayStats.leave} accent="text-violet-700" />
            <Tile label="Half-day" value={dayStats.half_day} accent="text-sky-700" />
            <Tile label="Unmarked" value={dayStats.unmarked} accent="text-slate-500" />
          </div>
        )}

        {students.length > 0 && attendanceForDate.size > 0 && (
          <div className="mt-3 flex items-center gap-2 text-xs text-slate-600 bg-sky-50 border border-sky-200 rounded px-3 py-2">
            <Icon.Refresh />
            <span>
              <b>Editing existing attendance</b> — {attendanceForDate.size} student(s) already marked for {date}. Click any status to update, then press <b>Save Attendance</b>.
            </span>
          </div>
        )}

        {students.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn-secondary btn-sm" onClick={() => markAll('present')}>
              <Icon.Check /> Mark all present
            </button>
            <button className="btn-secondary btn-sm" onClick={() => markAll('absent')}>
              Mark all absent
            </button>
            <button className="btn-ghost btn-sm" onClick={clearDay}>
              <Icon.Trash /> Clear day
            </button>
          </div>
        )}
      </div>

      {students.length === 0 ? (
        <div className="card card-pad text-center text-slate-500">Pick a class and section to mark attendance.</div>
      ) : (
        <>
          <div className="card card-pad mb-4">
            <h3 className="text-sm font-semibold text-slate-700 mb-3">Mark attendance for {date}</h3>
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Roll</th>
                    <th>Student</th>
                    {STATUS_OPTIONS.map((s) => (
                      <th key={s.value} className="text-center">{s.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {students.map((s) => {
                    const status = effectiveStatus(s.id)
                    return (
                      <tr key={s.id} className={pending[s.id] ? 'bg-amber-50/40' : ''}>
                        <td className="font-mono text-xs">{s.rollNo ?? '—'}</td>
                        <td className="text-sm">
                          <div className="font-medium">{fullName(s)}</div>
                          <div className="text-xs text-slate-500 font-mono">{s.admissionNo}</div>
                        </td>
                        {STATUS_OPTIONS.map((opt) => (
                          <td key={opt.value} className="text-center">
                            <button
                              className={
                                'h-9 w-9 rounded border text-sm font-semibold ' +
                                (status === opt.value
                                  ? opt.color + ' ring-2 ring-offset-1 ring-brand-400'
                                  : 'border-slate-200 text-slate-500 hover:bg-slate-50')
                              }
                              onClick={() => setStatus(s.id, opt.value)}
                              title={opt.label}
                            >
                              {opt.short}
                            </button>
                          </td>
                        ))}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card card-pad">
            <h3 className="text-sm font-semibold text-slate-700 mb-3">Student-wise summary</h3>
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Roll</th>
                    <th>Student</th>
                    <th>Present</th>
                    <th>Absent</th>
                    <th>Late</th>
                    <th>Leave</th>
                    <th>Half-day</th>
                    <th>Total</th>
                    <th>Attendance %</th>
                  </tr>
                </thead>
                <tbody>
                  {studentSummary.map((row) => (
                    <tr key={row.student.id}>
                      <td className="font-mono text-xs">{row.student.rollNo ?? '—'}</td>
                      <td className="text-sm">
                        <div className="font-medium">{fullName(row.student)}</div>
                      </td>
                      <td className="text-center text-emerald-700 font-mono">{row.present}</td>
                      <td className="text-center text-rose-700 font-mono">{row.absent}</td>
                      <td className="text-center text-amber-700 font-mono">{row.late}</td>
                      <td className="text-center text-violet-700 font-mono">{row.leave}</td>
                      <td className="text-center text-sky-700 font-mono">{row.halfDay}</td>
                      <td className="text-center font-mono text-slate-700">{row.total}</td>
                      <td>
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-24 rounded bg-slate-100 overflow-hidden">
                            <div
                              className={
                                'h-full ' +
                                (row.pct >= 90 ? 'bg-emerald-500' : row.pct >= 75 ? 'bg-amber-500' : 'bg-rose-500')
                              }
                              style={{ width: `${row.pct}%` }}
                            />
                          </div>
                          <span className={'font-mono text-xs ' + (row.pct >= 90 ? 'text-emerald-700' : row.pct >= 75 ? 'text-amber-700' : 'text-rose-700')}>
                            {row.pct}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </Layout>
  )
}

function Tile({ label, value, accent }: { label: string; value: any; accent?: string }) {
  return (
    <div className="rounded border border-slate-200 bg-white p-2 px-3">
      <div className="text-[10px] uppercase text-slate-500">{label}</div>
      <div className={'font-semibold ' + (accent ?? 'text-slate-800')}>{value}</div>
    </div>
  )
}
