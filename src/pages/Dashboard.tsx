import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { useDB, useActiveSession, useAuth } from '@/store/useDB'
import { fullName, formatDate } from '@/utils/format'
import type { DayOfWeek } from '@/types'

export default function DashboardPage() {
  const db = useDB()
  const navigate = useNavigate()
  const active = useActiveSession()
  const { user } = useAuth()

  const sessionStudents = useMemo(
    () => (active ? db.students.filter((s) => s.sessionId === active.id) : []),
    [db.students, active],
  )
  const activeStudents = useMemo(() => sessionStudents.filter((s) => s.status === 'active'), [sessionStudents])

  const sessionClasses = useMemo(
    () => (active ? db.classes.filter((c) => c.sessionId === active.id) : []),
    [db.classes, active],
  )
  const sessionSections = useMemo(
    () => (active ? db.sections.filter((s) => s.sessionId === active.id) : []),
    [db.sections, active],
  )

  // Class distribution
  const distribution = useMemo(() => {
    const map = new Map<string, number>()
    activeStudents.forEach((s) => {
      const c = db.classes.find((cc) => cc.id === s.classId)
      const key = c?.name ?? 'Unknown'
      map.set(key, (map.get(key) ?? 0) + 1)
    })
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
  }, [activeStudents, db.classes])

  const totalCapacity = sessionClasses.reduce((sum, c) => sum + c.capacity, 0)
  const occupancy = totalCapacity ? Math.round((activeStudents.length / totalCapacity) * 100) : 0

  const recentStudents = useMemo(
    () =>
      [...sessionStudents]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 6),
    [sessionStudents],
  )
  const recentAudit = useMemo(() => db.audit.slice(0, 8), [db.audit])

  const genderBreakdown = useMemo(() => {
    const m = activeStudents.filter((s) => s.gender === 'male').length
    const f = activeStudents.filter((s) => s.gender === 'female').length
    const o = activeStudents.filter((s) => s.gender === 'other').length
    return { m, f, o, total: activeStudents.length || 1 }
  }, [activeStudents])

  const activeStaff = useMemo(() => db.staff.filter((s) => s.status === 'active'), [db.staff])
  const teachingStaff = useMemo(
    () => activeStaff.filter((s) => db.designations.find((d) => d.id === s.designationId)?.category === 'teaching'),
    [activeStaff, db.designations],
  )

  // Finance metrics
  const todayStr = new Date().toISOString().slice(0, 10)
  const monthStart = todayStr.slice(0, 7) + '-01'
  const sessionPayments = useMemo(
    () => (active ? db.feePayments.filter((p) => p.sessionId === active.id && p.status === 'success') : []),
    [db.feePayments, active],
  )
  const todayCollection = sessionPayments.filter((p) => p.paidOn === todayStr).reduce((s, p) => s + p.amount, 0)
  const monthCollection = sessionPayments.filter((p) => p.paidOn >= monthStart).reduce((s, p) => s + p.amount, 0)
  const totalDue = useMemo(() => {
    if (!active) return 0
    return db.feeLedger
      .filter((l) => l.sessionId === active.id)
      .reduce((s, l) => {
        const net = l.amount - l.discount - l.concession + l.fine
        return s + Math.max(0, net - l.paid)
      }, 0)
  }, [db.feeLedger, active])
  const totalCollected = sessionPayments.reduce((s, p) => s + p.amount, 0)
  const onlineCount = sessionPayments.filter((p) => p.gateway).length

  const sessionLedger = active ? db.feeLedger.filter((l) => l.sessionId === active.id) : []
  const pendingStudentsCount = useMemo(() => {
    const set = new Set<string>()
    sessionLedger.forEach((l) => {
      if (l.status === 'due' || l.status === 'partial' || l.status === 'overdue') {
        const net = l.amount - l.discount - l.concession + l.fine
        if (net - l.paid > 0) set.add(l.studentId)
      }
    })
    return set.size
  }, [sessionLedger])

  // Academics metrics
  const sessionSubjects = useMemo(
    () => (active ? db.subjects.filter((s) => s.sessionId === active.id) : []),
    [db.subjects, active],
  )
  const sessionClassSubjects = useMemo(
    () => (active ? db.classSubjects.filter((c) => c.sessionId === active.id) : []),
    [db.classSubjects, active],
  )
  const sessionExams = useMemo(
    () => (active ? db.examinations.filter((e) => e.sessionId === active.id) : []),
    [db.examinations, active],
  )
  const sessionTimetable = useMemo(
    () => (active ? db.timetable.filter((t) => t.sessionId === active.id) : []),
    [db.timetable, active],
  )
  const sessionRooms = useMemo(
    () => (active ? db.rooms.filter((r) => r.sessionId === active.id) : []),
    [db.rooms, active],
  )
  const sessionPeriods = useMemo(
    () => (active ? db.periods.filter((p) => p.sessionId === active.id && p.isActive) : []),
    [db.periods, active],
  )
  const sessionHomework = useMemo(
    () => (active ? db.homework.filter((h) => h.sessionId === active.id) : []),
    [db.homework, active],
  )
  const todaysAttendancePct = useMemo(() => {
    const today = todayStr
    const recs = db.attendance.filter((a) => a.date === today && a.sessionId === active?.id)
    if (recs.length === 0) return 0
    const present = recs.filter((a) => a.status === 'present' || a.status === 'half_day').length
    return Math.round((present / recs.length) * 100)
  }, [db.attendance, active, todayStr])
  const todayMarked = useMemo(
    () => (active ? db.attendance.filter((a) => a.date === todayStr && a.sessionId === active.id).length : 0),
    [db.attendance, active, todayStr],
  )
  const upcomingExams = useMemo(
    () => sessionExams.filter((e) => e.endDate >= todayStr && !e.published).length,
    [sessionExams, todayStr],
  )
  const publishedResults = useMemo(
    () => sessionExams.filter((e) => e.published).length,
    [sessionExams],
  )
  const totalLeavesPending = useMemo(
    () => db.leaves?.filter((l) => l.status === 'pending').length ?? 0,
    [db.leaves],
  )
  const sessionWorkingDaysCount = (a: typeof active) => {
    if (!a) return 0
    const set = new Set<DayOfWeek>()
    db.workingDays.filter((w) => w.sessionId === a.id && w.isWorking).forEach((w) => set.add(w.day))
    return set.size
  }

  return (
    <Layout title="Dashboard" subtitle={`Welcome, ${user?.name ?? ''} — ${active?.name ?? 'No active session'}`}>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <StatCard
          label="Today's Collection"
          value={`₹ ${todayCollection.toLocaleString('en-IN')}`}
          sub={`${sessionPayments.filter((p) => p.paidOn === todayStr).length} receipts`}
          icon={<Icon.Plus />}
          onClick={() => navigate('/fees/collect')}
          color="bg-emerald-50 text-emerald-700"
        />
        <StatCard
          label="This Month"
          value={`₹ ${monthCollection.toLocaleString('en-IN')}`}
          sub={`of ₹ ${totalCollected.toLocaleString('en-IN')} all-time`}
          icon={<Icon.Session />}
          onClick={() => navigate('/fees/reports')}
          color="bg-brand-50 text-brand-700"
        />
        <StatCard
          label="Total Outstanding"
          value={`₹ ${totalDue.toLocaleString('en-IN')}`}
          sub={`${pendingStudentsCount} student(s)`}
          icon={<Icon.Book />}
          onClick={() => navigate('/fees/ledger')}
          color="bg-rose-50 text-rose-700"
        />
        <StatCard
          label="Online Payments"
          value={onlineCount.toString()}
          sub={`via simulated gateway`}
          icon={<Icon.Session />}
          onClick={() => navigate('/fees/online')}
          color="bg-violet-50 text-violet-700"
        />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <StatCard
          label="Total Students"
          value={activeStudents.length}
          sub={`of ${sessionStudents.length} in session`}
          icon={<Icon.Students />}
          onClick={() => navigate('/students')}
          color="bg-brand-50 text-brand-700"
        />
        <StatCard
          label="Total Staff"
          value={activeStaff.length}
          sub={`${teachingStaff.length} teaching`}
          icon={<Icon.Staff />}
          onClick={() => navigate('/staff')}
          color="bg-emerald-50 text-emerald-700"
        />
        <StatCard
          label="Classes"
          value={sessionClasses.length}
          sub={`${sessionSections.length} sections`}
          icon={<Icon.Class />}
          onClick={() => navigate('/classes')}
          color="bg-violet-50 text-violet-700"
        />
        <StatCard
          label="Capacity"
          value={`${occupancy}%`}
          sub={`${activeStudents.length} of ${totalCapacity} seats`}
          icon={<Icon.School />}
          onClick={() => navigate('/classes')}
          color="bg-rose-50 text-rose-700"
        />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <StatCard
          label="Subjects"
          value={sessionSubjects.length}
          sub={`${sessionClassSubjects.length} class-mappings · ${sessionPeriods.length} periods`}
          icon={<Icon.Book />}
          onClick={() => navigate('/academics/subjects')}
          color="bg-brand-50 text-brand-700"
        />
        <StatCard
          label="Timetable"
          value={sessionTimetable.length}
          sub={`${sessionRooms.length} rooms · ${sessionWorkingDaysCount(active)} working days`}
          icon={<Icon.Calendar />}
          onClick={() => navigate('/academics/timetable')}
          color="bg-amber-50 text-amber-700"
        />
        <StatCard
          label="Today's Attendance"
          value={todaysAttendancePct + '%'}
          sub={`${todayMarked} record(s) marked`}
          icon={<Icon.Check />}
          onClick={() => navigate('/academics/attendance')}
          color="bg-emerald-50 text-emerald-700"
        />
        <StatCard
          label="Exams"
          value={sessionExams.length}
          sub={`${upcomingExams} upcoming · ${publishedResults} published`}
          icon={<Icon.Audit />}
          onClick={() => navigate('/academics/examinations')}
          color="bg-sky-50 text-sky-700"
        />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <StatCard
          label="Homework / Classwork"
          value={sessionHomework.length}
          sub={`this session`}
          icon={<Icon.Edit />}
          onClick={() => navigate('/academics/homework')}
          color="bg-violet-50 text-violet-700"
        />
        <StatCard
          label="Pending Leaves"
          value={totalLeavesPending}
          sub={totalLeavesPending > 0 ? 'awaiting review' : 'all clear'}
          icon={<Icon.Session />}
          onClick={() => navigate('/leaves')}
          color={totalLeavesPending > 0 ? 'bg-rose-50 text-rose-700' : 'bg-slate-50 text-slate-700'}
        />
        <StatCard
          label="Refunds"
          value={db.refunds?.length ?? 0}
          sub={`${db.refunds?.filter((r) => r.status === 'pending' || r.status === 'approved').length ?? 0} pending/approved`}
          icon={<Icon.Export />}
          onClick={() => navigate('/fees/refunds')}
          color="bg-amber-50 text-amber-700"
        />
        <StatCard
          label="Online Payments"
          value={onlineCount.toString()}
          sub={`via simulated gateway`}
          icon={<Icon.Session />}
          onClick={() => navigate('/fees/online')}
          color="bg-violet-50 text-violet-700"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-4">
          <div className="card card-pad">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-700">Class distribution</h3>
                <p className="text-xs text-slate-500">Active students by class in {active?.name ?? '—'}</p>
              </div>
              <button className="btn-secondary btn-sm" onClick={() => navigate('/students')}>
                View all
              </button>
            </div>
            {distribution.length === 0 ? (
              <p className="text-sm text-slate-500">No active students in this session yet.</p>
            ) : (
              <ul className="space-y-2">
                {distribution.map(([cls, n]) => {
                  const clsObj = sessionClasses.find((c) => c.name === cls)
                  const cap = clsObj?.capacity ?? n
                  const pct = cap ? Math.min(100, (n / cap) * 100) : 0
                  return (
                    <li key={cls}>
                      <div className="flex items-center justify-between text-sm">
                        <div className="font-medium text-slate-800">{cls}</div>
                        <div className="text-slate-500">
                          {n} / {cap}
                        </div>
                      </div>
                      <div className="h-2 mt-1 rounded bg-slate-100 overflow-hidden">
                        <div
                          className={n > cap ? 'h-full bg-rose-500' : 'h-full bg-brand-500'}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <div className="card card-pad">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-700">Recent admissions</h3>
              <button className="btn-secondary btn-sm" onClick={() => navigate('/students')}>
                Open students
              </button>
            </div>
            {recentStudents.length === 0 ? (
              <p className="text-sm text-slate-500">No students yet. Start by admitting one.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {recentStudents.map((s) => {
                  const cls = sessionClasses.find((c) => c.id === s.classId)
                  const sec = sessionSections.find((x) => x.id === s.sectionId)
                  return (
                    <li
                      key={s.id}
                      className="py-2 flex items-center justify-between cursor-pointer hover:bg-slate-50 -mx-2 px-2 rounded"
                      onClick={() => navigate(`/students/${s.id}`)}
                    >
                      <div className="flex items-center gap-3">
                        {s.photo ? (
                          <img src={s.photo} className="h-8 w-8 rounded-full object-cover" />
                        ) : (
                          <div className="h-8 w-8 rounded-full bg-brand-100 text-brand-700 text-xs font-semibold flex items-center justify-center">
                            {s.firstName[0]}
                            {s.lastName[0]}
                          </div>
                        )}
                        <div>
                          <div className="text-sm font-medium text-slate-800">{fullName(s)}</div>
                          <div className="text-xs text-slate-500">
                            {s.admissionNo} · {cls?.name ?? '—'} / {sec?.name ?? '—'}
                          </div>
                        </div>
                      </div>
                      <div className="text-xs text-slate-500">{formatDate(s.createdAt, db.settings.dateFormat)}</div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div className="card card-pad">
            <h3 className="text-sm font-semibold text-slate-700 mb-3">Gender split</h3>
            <ul className="space-y-2 text-sm">
              <BreakdownBar label="Male" value={genderBreakdown.m} total={genderBreakdown.total} color="bg-brand-500" />
              <BreakdownBar label="Female" value={genderBreakdown.f} total={genderBreakdown.total} color="bg-pink-500" />
              <BreakdownBar label="Other" value={genderBreakdown.o} total={genderBreakdown.total} color="bg-slate-400" />
            </ul>
            <p className="text-xs text-slate-500 mt-3">
              Total active: {activeStudents.length}
            </p>
          </div>

          <div className="card card-pad">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-700">Recent activity</h3>
              <button className="btn-secondary btn-sm" onClick={() => navigate('/audit')}>
                View all
              </button>
            </div>
            {recentAudit.length === 0 ? (
              <p className="text-sm text-slate-500">No activity yet.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {recentAudit.map((a) => (
                  <li key={a.id} className="border-l-2 border-brand-300 pl-2">
                    <div className="text-xs text-slate-500">
                      {a.userName} · {new Date(a.at).toLocaleString()}
                    </div>
                    <div className="text-sm text-slate-800">{a.description}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card card-pad">
            <h3 className="text-sm font-semibold text-slate-700 mb-2">Quick actions</h3>
            <div className="grid grid-cols-2 gap-2">
              <button className="btn-primary" onClick={() => navigate('/admission')}>
                <Icon.Plus /> New Admission
              </button>
              <button className="btn-secondary" onClick={() => navigate('/staff/new')}>
                <Icon.Plus /> New Staff
              </button>
              <button className="btn-secondary" onClick={() => navigate('/classes')}>
                <Icon.Class /> Classes
              </button>
              <button className="btn-secondary" onClick={() => navigate('/staff')}>
                <Icon.Staff /> Staff
              </button>
              <button className="btn-secondary" onClick={() => navigate('/departments')}>
                <Icon.Book /> Departments
              </button>
              <button className="btn-secondary" onClick={() => navigate('/settings')}>
                <Icon.Settings /> Settings
              </button>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  )
}

function StatCard({
  label,
  value,
  sub,
  icon,
  onClick,
  color,
}: {
  label: string
  value: string | number
  sub: string
  icon: React.ReactNode
  onClick?: () => void
  color: string
}) {
  return (
    <button
      onClick={onClick}
      className="stat-card text-left hover:shadow-card transition focus:outline-none focus:ring-2 focus:ring-brand-500"
    >
      <div>
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value}</div>
        <div className="stat-sub">{sub}</div>
      </div>
      <div className={`h-10 w-10 rounded ${color} flex items-center justify-center`}>{icon}</div>
    </button>
  )
}

function BreakdownBar({ label, value, total, color }: { label: string; value: number; total: number; color: string }) {
  const pct = total ? Math.round((value / total) * 100) : 0
  return (
    <li>
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>{label}</span>
        <span className="font-semibold text-slate-700">{value} · {pct}%</span>
      </div>
      <div className="h-2 mt-1 rounded bg-slate-100 overflow-hidden">
        <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </li>
  )
}
