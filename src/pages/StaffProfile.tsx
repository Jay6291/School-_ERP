import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Layout } from '@/components/Layout'
import { Breadcrumb } from '@/components/Breadcrumb'
import { Icon } from '@/components/Icons'
import { useDB, useAuth, useAudit, useActiveSession } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { ConfirmDialog } from '@/components/Modal'
import { fullName, formatDate, calcAge, fileSize } from '@/utils/format'
import { printElement } from '@/utils/print'
import { nowISO } from '@/utils/id'
import { toYMD, findSubstituteForEntry } from '@/utils/timetable'
import type { Staff, StaffStatus, DB, TimetableEntry } from '@/types'
import { store } from '@/store/db'

type Tab = 'overview' | 'employment' | 'timetable' | 'qualifications' | 'documents' | 'history' | 'audit'

export default function StaffProfilePage() {
  const { id } = useParams<{ id: string }>()
  const db = useDB()
  const navigate = useNavigate()
  const toast = useToast()
  const audit = useAudit()
  const { user } = useAuth()
  const [tab, setTab] = useState<Tab>('overview')
  const [del, setDel] = useState(false)

  const staff = useMemo(() => db.staff.find((s) => s.id === id) ?? null, [db.staff, id])
  if (!staff) {
    return (
      <Layout title="Staff not found">
        <div className="card card-pad text-center text-slate-500">
          <p>No staff with id "{id}".</p>
          <button className="btn-primary mt-3" onClick={() => navigate('/staff')}>
            <Icon.ChevronLeft /> Back to staff
          </button>
        </div>
      </Layout>
    )
  }

  const dept = db.departments.find((d) => d.id === staff.departmentId)
  const des = db.designations.find((d) => d.id === staff.designationId)
  const classTeacherOf = db.classes.filter((c) => c.classTeacherId === staff.id)
  const sectionTeacherOf = db.sections.filter((s) => s.classTeacherId === staff.id)

  const staffAudit = db.audit
    .filter((a) => a.entity === 'staff' && a.entityId === staff.id)
    .slice(0, 30)

  const yearsOfService = useMemo(() => {
    const start = new Date(staff.dateOfJoining).getTime()
    if (isNaN(start)) return 0
    const end = staff.dateOfLeaving ? new Date(staff.dateOfLeaving).getTime() : Date.now()
    return Math.max(0, Math.floor((end - start) / (1000 * 60 * 60 * 24 * 365.25)))
  }, [staff.dateOfJoining, staff.dateOfLeaving])

  const grossSalary = (staff.basicSalary ?? 0) + (staff.hra ?? 0) + (staff.otherAllowances ?? 0)
  const docCount = staff.documents.length
  const updateCount = staffAudit.filter((a) => a.action === 'update').length

  function handleStatus(next: StaffStatus) {
    const before = staff!.status
    store.setState((s: DB) => ({
      ...s,
      staff: s.staff.map((x) =>
        x.id === staff!.id ? { ...x, status: next, updatedAt: nowISO(), updatedBy: user?.id } : x,
      ),
    }))
    audit.log(
      {
        action: next === 'archived' ? 'archive' : next === 'active' ? 'restore' : 'update',
        entity: 'staff',
        entityId: staff!.id,
        entityLabel: staff!.employeeId,
        description: `Status changed: ${before} → ${next}`,
      },
      user,
    )
    toast.push('Status updated', 'success')
  }

  function handleDelete() {
    const before = staff!
    const refs = {
      classTeacher: db.classes.filter((c) => c.classTeacherId === staff!.id).length,
      sectionTeacher: db.sections.filter((s) => s.classTeacherId === staff!.id).length,
      timetable: db.timetable.filter((t) => t.teacherId === staff!.id).length,
      homework: db.homework.filter((h) => h.teacherId === staff!.id).length,
      marksEntered: db.marks.filter((m) => m.enteredBy === staff!.id).length,
      attendanceMarked: db.attendance.filter((a) => a.markedBy === staff!.id).length,
      feeCollector: db.feePayments.filter((p) => p.collectorId === staff!.id).length,
    }
    if (refs.classTeacher || refs.sectionTeacher || refs.timetable || refs.homework) {
      const parts: string[] = []
      if (refs.classTeacher) parts.push(`${refs.classTeacher} class(es) as class teacher`)
      if (refs.sectionTeacher) parts.push(`${refs.sectionTeacher} section(s) as class teacher`)
      if (refs.timetable) parts.push(`${refs.timetable} timetable slot(s)`)
      if (refs.homework) parts.push(`${refs.homework} homework/classwork item(s)`)
      toast.push(
        `Cannot delete — staff is referenced by ${parts.join(', ')}. Reassign those first or change status to "terminated"/"retired" instead.`,
        'error',
      )
      return
    }
    if (!confirm(
      `Permanently delete ${staff!.employeeId}? ` +
        `Audit-only references (${refs.marksEntered} mark(s) entered, ${refs.attendanceMarked} attendance record(s) marked, ${refs.feeCollector} payment(s) collected) ` +
        `will be preserved (entries stay, but lose the "entered by" link). This cannot be undone.`,
    )) return
    store.setState((s: DB) => ({
      ...s,
      staff: s.staff.filter((x) => x.id !== staff!.id),
    }))
    audit.log(
      {
        action: 'delete',
        entity: 'staff',
        entityId: staff!.id,
        entityLabel: staff!.employeeId,
        description: `Permanently deleted staff ${staff!.employeeId}`,
        before,
      },
      user,
    )
    toast.push('Staff deleted', 'success')
    navigate('/staff')
  }

  return (
    <Layout title="" subtitle="">
      <div className="mb-3">
        <Breadcrumb items={[{ label: 'Staff', to: '/staff' }, { label: fullName(staff) }]} />
      </div>

      {/* Banner */}
      <div className="card mb-4">
        <div className="p-4 flex flex-col md:flex-row md:items-center gap-4">
          {staff.photo ? (
            <img src={staff.photo} className="h-20 w-20 rounded-lg object-cover border-2 border-brand-100" />
          ) : (
            <div className="h-20 w-20 rounded-lg bg-brand-100 text-brand-700 flex items-center justify-center text-2xl font-semibold border-2 border-brand-200">
              {staff.firstName[0]}{staff.lastName[0]}
            </div>
          )}
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold text-slate-900 truncate">{fullName(staff)}</h2>
              {statusBadge(staff.status)}
              {staff.bloodGroup && <span className="badge-slate">🩸 {staff.bloodGroup}</span>}
              <span className="badge-blue capitalize">{staff.employmentType}</span>
            </div>
            <div className="text-sm text-slate-500 mt-1 flex flex-wrap gap-x-3 gap-y-1">
              <span className="font-mono">{staff.employeeId}</span>
              <span>·</span>
              <span>{dept?.name ?? '—'}</span>
              <span>·</span>
              <span>{des?.title ?? '—'}</span>
              <span>·</span>
              <span>{calcAge(staff.dob)} · {capitalize(staff.gender)}</span>
              <span>·</span>
              <span>Joined {formatDate(staff.dateOfJoining, db.settings.dateFormat)}</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button className="btn-secondary btn-sm" onClick={() => printElement('staff-printable', `Staff ${staff.employeeId}`)}>
              <Icon.Print /> Print
            </button>
            <button className="btn-secondary btn-sm" onClick={() => navigate(`/staff/${staff.id}/edit`)}>
              <Icon.Edit /> Edit
            </button>
            {staff.status === 'active' ? (
              <button className="btn-secondary btn-sm" onClick={() => handleStatus('archived')}>
                Archive
              </button>
            ) : staff.status === 'archived' ? (
              <button className="btn-secondary btn-sm" onClick={() => handleStatus('active')}>
                Restore
              </button>
            ) : null}
            <button className="btn-danger btn-sm" onClick={() => setDel(true)}>
              <Icon.Trash /> Delete
            </button>
          </div>
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <StatPill
          label="Years of Service"
          value={`${yearsOfService}`}
          sub={staff.dateOfLeaving ? 'Till leaving' : 'Continuing'}
          accent="bg-emerald-50 text-emerald-700"
          icon={<Icon.Calendar />}
        />
        <StatPill
          label="Documents"
          value={docCount.toString()}
          sub={docCount === 0 ? 'No uploads' : 'On file'}
          accent="bg-brand-50 text-brand-700"
          icon={<Icon.Upload />}
        />
        <StatPill
          label="Profile Edits"
          value={updateCount.toString()}
          sub="Total updates"
          accent="bg-amber-50 text-amber-700"
          icon={<Icon.Edit />}
        />
        <StatPill
          label="Class Teacher Of"
          value={`${classTeacherOf.length} classes`}
          sub={`${sectionTeacherOf.length} sections`}
          accent="bg-violet-50 text-violet-700"
          icon={<Icon.Class />}
        />
      </div>

      {/* Two-column: Profile + Employment */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
        <InfoCard title="STAFF PROFILE" icon={<Icon.User />}>
          <div className="grid grid-cols-2 gap-3">
            <KV label="First Name" value={staff.firstName} />
            <KV label="Last Name" value={staff.lastName} />
            <KV label="Date of Birth" value={`${formatDate(staff.dob, db.settings.dateFormat)} (${calcAge(staff.dob)})`} />
            <KV label="Gender" value={capitalize(staff.gender)} />
            <KV label="Blood Group" value={staff.bloodGroup ?? '—'} />
            <KV label="Nationality" value={staff.nationality ?? '—'} />
            <KV label="Religion" value={staff.religion ?? '—'} />
            <KV label="Aadhaar" value={staff.aadhaar ?? '—'} />
            <KV label="Phone" value={staff.phone} />
            <KV label="Email" value={staff.email ?? '—'} />
            <KV label="Date of Joining" value={formatDate(staff.dateOfJoining, db.settings.dateFormat)} />
            <KV label="Date of Leaving" value={staff.dateOfLeaving ? formatDate(staff.dateOfLeaving, db.settings.dateFormat) : '—'} />
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">Address</div>
            <div className="text-sm text-slate-700">
              {staff.address.line1}
              {staff.address.line2 ? <>, {staff.address.line2}</> : null}
              <br />
              {staff.address.city}, {staff.address.state} — {staff.address.pincode}
              <br />
              {staff.address.country ?? 'India'}
            </div>
          </div>
        </InfoCard>

        <InfoCard title="EMPLOYMENT" icon={<Icon.Staff />}>
          <div className="space-y-3">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">Job</div>
              <div className="grid grid-cols-2 gap-3">
                <KV label="Department" value={dept?.name ?? '—'} />
                <KV label="Designation" value={des?.title ?? '—'} />
                <KV label="Category" value={des ? capitalize(des.category) : '—'} />
                <KV label="Level / Rank" value={des ? `Level ${des.level}` : '—'} />
                <KV label="Employment Type" value={capitalize(staff.employmentType)} />
                <KV label="Status" value={capitalize(staff.status.replace('_', ' '))} />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">Salary (monthly gross)</div>
              <div className="grid grid-cols-2 gap-3">
                <KV label="Basic" value={staff.basicSalary ? `₹ ${staff.basicSalary.toLocaleString('en-IN')}` : '—'} />
                <KV label="HRA" value={staff.hra ? `₹ ${staff.hra.toLocaleString('en-IN')}` : '—'} />
                <KV label="Other" value={staff.otherAllowances ? `₹ ${staff.otherAllowances.toLocaleString('en-IN')}` : '—'} />
                <KV label="Total" value={grossSalary ? `₹ ${grossSalary.toLocaleString('en-IN')}` : '—'} />
              </div>
            </div>

            {staff.bank && (staff.bank.accountName || staff.bank.accountNumber) && (
              <div className="pt-3 border-t border-slate-100">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">Bank</div>
                <div className="grid grid-cols-2 gap-3">
                  <KV label="Account Name" value={staff.bank.accountName} />
                  <KV label="Account No." value={staff.bank.accountNumber} />
                  <KV label="Bank" value={staff.bank.bankName} />
                  <KV label="IFSC" value={staff.bank.ifsc} />
                </div>
              </div>
            )}

            {staff.emergency && (staff.emergency.name || staff.emergency.phone) && (
              <div className="pt-3 border-t border-slate-100">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">Emergency</div>
                <div className="grid grid-cols-2 gap-3">
                  <KV label="Name" value={staff.emergency.name} />
                  <KV label="Phone" value={staff.emergency.phone} />
                  <KV label="Relation" value={staff.emergency.relation} />
                </div>
              </div>
            )}
          </div>
        </InfoCard>
      </div>

      {/* Tabs */}
      <div className="card mb-4">
        <div className="border-b border-slate-200 px-2 flex flex-wrap">
          {(['overview', 'employment', 'timetable', 'qualifications', 'documents', 'history', 'audit'] as Tab[]).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={
                'px-4 py-2 text-sm font-medium border-b-2 ' +
                (tab === t
                  ? 'border-brand-600 text-brand-700'
                  : 'border-transparent text-slate-500 hover:text-slate-700')
              }
            >
              {labelOf(t)}
              {t === 'documents' && docCount > 0 && <span className="ml-1 badge-blue">{docCount}</span>}
            </button>
          ))}
        </div>
        <div className="p-4">
          {tab === 'overview' && <OverviewTab staff={staff} remarks={staff.remarks} classTeacherOf={classTeacherOf} sectionTeacherOf={sectionTeacherOf} />}
          {tab === 'employment' && <EmploymentTab staff={staff} />}
          {tab === 'timetable' && <StaffTimetableTab staff={staff} />}
          {tab === 'qualifications' && <QualificationsTab staff={staff} />}
          {tab === 'documents' && <DocumentsTab staff={staff} />}
          {tab === 'history' && <HistoryTab staff={staff} />}
          {tab === 'audit' && <AuditTab entries={staffAudit} />}
        </div>
      </div>

      {/* Recent activity */}
      <div className="card">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-700">Recent Activity</h3>
            <p className="text-xs text-slate-500">Latest events on this staff record.</p>
          </div>
          <button className="btn-secondary btn-sm" onClick={() => setTab('audit')}>View all</button>
        </div>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>When</th>
                <th>User</th>
                <th>Action</th>
                <th>Description</th>
              </tr>
            </thead>
            <tbody>
              {staffAudit.length === 0 ? (
                <tr><td colSpan={4} className="text-center text-slate-500 py-4">No activity yet.</td></tr>
              ) : (
                staffAudit.slice(0, 6).map((e) => (
                  <tr key={e.id}>
                    <td className="text-xs text-slate-500 whitespace-nowrap">{new Date(e.at).toLocaleString()}</td>
                    <td className="text-sm">{e.userName}</td>
                    <td><span className={actionBadge(e.action)}>{e.action}</span></td>
                    <td className="text-sm text-slate-700">{e.description}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Hidden printable */}
      <div className="hidden print:block" id="staff-printable">
        <PrintableStaff staff={staff} deptName={dept?.name ?? '—'} desName={des?.title ?? '—'} settings={db.settings} />
      </div>

      <ConfirmDialog
        open={del}
        onClose={() => setDel(false)}
        onConfirm={handleDelete}
        title="Delete staff?"
        message="This permanently removes the staff record. Use Archive to keep history."
        danger
        confirmText="Delete"
      />
    </Layout>
  )
}

function StatPill({ label, value, sub, accent, icon }: { label: string; value: string; sub: string; accent: string; icon: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-soft flex items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</div>
        <div className="mt-1 text-xl font-semibold text-slate-900">{value}</div>
        <div className="text-xs text-slate-500 mt-0.5 truncate">{sub}</div>
      </div>
      <div className={`h-9 w-9 rounded ${accent} flex items-center justify-center shrink-0`}>{icon}</div>
    </div>
  )
}

function InfoCard({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="card">
      <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2">
        <div className="h-7 w-7 rounded bg-brand-50 text-brand-700 flex items-center justify-center">{icon}</div>
        <h3 className="text-xs font-semibold tracking-wider uppercase text-slate-700">{title}</h3>
      </div>
      <div className="p-4">{children}</div>
    </div>
  )
}

function KV({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</div>
      <div className="text-sm font-medium text-slate-800 mt-0.5">{value || '—'}</div>
    </div>
  )
}

function statusBadge(s: StaffStatus) {
  switch (s) {
    case 'active': return <span className="badge-green">Active</span>
    case 'inactive': return <span className="badge-amber">Inactive</span>
    case 'on_leave': return <span className="badge-blue">On Leave</span>
    case 'terminated': return <span className="badge-red">Terminated</span>
    case 'retired': return <span className="badge-slate">Retired</span>
    case 'archived': return <span className="badge-slate">Archived</span>
    case 'alumni': return <span className="badge-blue">Alumni</span>
  }
}

function actionBadge(a: string) {
  const map: Record<string, string> = {
    create: 'badge-blue',
    update: 'badge-amber',
    delete: 'badge-red',
    archive: 'badge-slate',
    restore: 'badge-green',
  }
  return map[a] ?? 'badge-slate'
}

function capitalize(s: string) {
  return s ? s[0].toUpperCase() + s.slice(1) : '—'
}

function labelOf(t: Tab) {
  return {
    overview: 'Overview',
    employment: 'Employment',
    timetable: 'Timetable',
    qualifications: 'Qualifications & Experience',
    documents: 'Documents',
    history: 'Profile History',
    audit: 'Audit Log',
  }[t]
}

function OverviewTab({ remarks, classTeacherOf, sectionTeacherOf }: { staff: Staff; remarks?: string; classTeacherOf: any[]; sectionTeacherOf: any[] }) {
  return (
    <div className="space-y-3 text-sm">
      {classTeacherOf.length > 0 && (
        <div>
          <div className="text-xs font-semibold uppercase text-slate-500 mb-1">Class Teacher of</div>
          <div className="flex flex-wrap gap-2">
            {classTeacherOf.map((c) => (
              <span key={c.id} className="badge-blue">Class {c.name}</span>
            ))}
            {sectionTeacherOf.map((s) => (
              <span key={s.id} className="badge-slate">Section {s.name}</span>
            ))}
          </div>
        </div>
      )}
      {remarks && (
        <div>
          <div className="text-xs font-semibold uppercase text-slate-500 mb-1">Remarks</div>
          <div className="rounded border border-slate-200 p-3 text-slate-700 whitespace-pre-wrap bg-slate-50/50">{remarks}</div>
        </div>
      )}
      <div className="rounded border border-dashed border-slate-200 p-3 text-xs text-slate-500 bg-slate-50/60">
        <Icon.Staff /> Future modules — Staff attendance, leave, payroll, timetable assignments, lesson plans, homework, examination invigilation and HR records will appear here automatically.
      </div>
    </div>
  )
}

function EmploymentTab(_props: { staff: Staff }) {
  return (
    <div className="text-sm text-slate-600">
      See the <strong>EMPLOYMENT</strong> panel above for salary, bank and emergency contact. The Employment tab will be expanded with payroll history, leave balance and contract renewals in upcoming modules.
    </div>
  )
}

/**
 * Staff Timetable tab — shows the staff member's weekly schedule from
 * `db.timetable` (where they're the assigned teacher) AND any substitute
 * sessions they're scheduled to take. Substitute rows are highlighted so
 * the staff member can see "you normally don't teach this, but you're
 * covering for someone on this date".
 */
const DAY_LABEL: Record<string, string> = {
  mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday',
  fri: 'Friday', sat: 'Saturday', sun: 'Sunday',
}

function StaffTimetableTab({ staff }: { staff: Staff }) {
  const db = useDB()
  const active = useActiveSession()
  const periods = useMemo(
    () =>
      active
        ? db.periods
            .filter((p) => p.sessionId === active.id && p.isActive)
            .sort((a, b) => a.displayOrder - b.displayOrder)
        : [],
    [db.periods, active],
  )
  const workingDaySet = useMemo(() => {
    if (!active) return new Set<string>()
    const map = new Map<string, boolean>()
    db.workingDays
      .filter((w) => w.sessionId === active.id)
      .forEach((w) => map.set(w.day, w.isWorking))
    ;['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].forEach((d) => {
      if (!map.has(d)) map.set(d, d !== 'sun')
    })
    return new Set(Array.from(map.entries()).filter(([_, v]) => v).map(([k]) => k))
  }, [db.workingDays, active])
  const visibleDays = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].filter((d) => workingDaySet.has(d))
  const subjects = useMemo(
    () => (active ? db.subjects.filter((s) => s.sessionId === active.id) : []),
    [db.subjects, active],
  )
  const rooms = useMemo(
    () => (active ? db.rooms.filter((r) => r.sessionId === active.id) : []),
    [db.rooms, active],
  )
  /** Regular timetable slots where this staff is the assigned teacher. */
  const ownEntries = useMemo(
    () =>
      active
        ? db.timetable
            .filter((e) => e.sessionId === active.id && e.teacherId === staff.id)
            .sort((a, b) => {
              const da = visibleDays.indexOf(a.day)
              const db_ = visibleDays.indexOf(b.day)
              if (da !== db_) return da - db_
              const pa = periods.find((p) => p.id === a.periodId)?.displayOrder ?? 99
              const pb = periods.find((p) => p.id === b.periodId)?.displayOrder ?? 99
              return pa - pb
            })
        : [],
    [db.timetable, active, staff.id, visibleDays, periods],
  )
  /** Substitute slots — sessions where this staff is covering for another teacher. */
  const substituteEntries = useMemo(
    () =>
      active
        ? (db.timetableSubstitutes ?? [])
            .filter((s) => s.sessionId === active.id && s.substituteTeacherId === staff.id)
            .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
        : [],
    [db.timetableSubstitutes, active, staff.id],
  )
  const todayYmd = useMemo(() => toYMD(new Date()), [])

  // Build a per-day×period grid for the weekly view
  const grid = new Map<string, TimetableEntry>()
  ownEntries.forEach((e) => grid.set(`${e.day}__${e.periodId}`, e))

  return (
    <div className="space-y-4">
      {/* Summary tiles */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        <Tile label="Weekly periods" value={ownEntries.length} accent="text-brand-700" />
        <Tile
          label="Teaching days / week"
          value={new Set(ownEntries.map((e) => e.day)).size}
          accent="text-emerald-700"
        />
        <Tile
          label="Distinct subjects"
          value={new Set(ownEntries.map((e) => e.subjectId).filter(Boolean)).size}
          accent="text-violet-700"
        />
        <Tile
          label="Substitute sessions"
          value={substituteEntries.length}
          accent="text-amber-700"
        />
      </div>

      {/* Weekly grid */}
      <div>
        <h3 className="text-sm font-semibold text-slate-700 mb-2">Weekly schedule</h3>
        {ownEntries.length === 0 ? (
          <p className="text-sm text-slate-500">Not assigned to any class this session.</p>
        ) : (
          <div className="overflow-x-auto rounded border border-slate-200">
            <table className="table">
              <thead>
                <tr>
                  <th className="bg-slate-50">Day / Period</th>
                  {periods.map((p) => (
                    <th
                      key={p.id}
                      className={p.type === 'teaching' ? '' : 'bg-amber-50'}
                    >
                      <div className="text-xs">
                        <div className="font-semibold">{p.name}</div>
                        <div className="text-slate-400 font-normal">
                          {p.startTime}–{p.endTime}
                        </div>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleDays.map((d) => (
                  <tr key={d}>
                    <td className="font-medium text-sm bg-slate-50">{DAY_LABEL[d]}</td>
                    {periods.map((p) => {
                      if (p.type !== 'teaching') {
                        return (
                          <td
                            key={p.id}
                            className="bg-amber-50 text-center text-xs text-amber-700 font-medium"
                          >
                            {p.name.toUpperCase()}
                          </td>
                        )
                      }
                      const cell = grid.get(`${d}__${p.id}`)
                      const subj = cell?.subjectId ? subjects.find((s) => s.id === cell.subjectId) : null
                      const cls = cell ? db.classes.find((c) => c.id === cell.classId) : null
                      const sec = cell ? db.sections.find((s) => s.id === cell.sectionId) : null
                      const room = cell?.roomId ? rooms.find((r) => r.id === cell.roomId) : null
                      // Show a substitute badge if a substitute is configured for the
                      // next occurrence of this (day, period).
                      const sub = cell ? findSubstituteForEntry(db, cell.id, nextOccurrenceYmdOf(d)) : null
                      return (
                        <td key={p.id} className="align-top">
                          {cell ? (
                            <div
                              className={
                                'text-xs rounded border p-1 ' +
                                (sub
                                  ? 'border-amber-300 bg-amber-50/40'
                                  : 'border-slate-200')
                              }
                            >
                              <div className="font-semibold">{subj?.name ?? '—'}</div>
                              <div className="text-slate-600">
                                {cls?.name ?? '—'}/Section {sec?.name ?? '—'}
                              </div>
                              {room && <div className="text-violet-600">📍 {room.name}</div>}
                              {sub && (
                                <div className="text-amber-700 mt-0.5">
                                  ⤳ Sub: on {sub.date}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-300 text-xs">—</span>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Substitute assignments — sessions this staff is covering */}
      <div>
        <h3 className="text-sm font-semibold text-slate-700 mb-2">Substitute sessions</h3>
        {substituteEntries.length === 0 ? (
          <p className="text-sm text-slate-500">No substitute sessions assigned.</p>
        ) : (
          <div className="overflow-x-auto rounded border border-slate-200">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Day / Period</th>
                  <th>Class / Section</th>
                  <th>Subject</th>
                  <th>Original Teacher</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {substituteEntries.map((s) => {
                  const p = periods.find((pp) => pp.id === s.periodId)
                  const cls = db.classes.find((c) => c.id === s.classId)
                  const sec = db.sections.find((sx) => sx.id === s.sectionId)
                  const subj = subjects.find((sub) => sub.id === s.subjectId)
                  const orig = db.staff.find((t) => t.id === s.originalTeacherId)
                  return (
                    <tr
                      key={s.id}
                      className={s.date === todayYmd ? 'bg-amber-50/40' : ''}
                    >
                      <td className="font-mono text-xs whitespace-nowrap">
                        {s.date}
                        {s.date === todayYmd && (
                          <span className="ml-1 badge-amber">Today</span>
                        )}
                      </td>
                      <td className="text-sm whitespace-nowrap">
                        {DAY_LABEL[s.day] ?? s.day} · {p?.name ?? '—'}{' '}
                        <span className="text-slate-400 text-xs">
                          ({p?.startTime ?? ''}–{p?.endTime ?? ''})
                        </span>
                      </td>
                      <td className="text-sm">
                        {cls?.name ?? '—'}/Section {sec?.name ?? '—'}
                      </td>
                      <td className="text-sm">{subj?.name ?? '—'}</td>
                      <td className="text-sm text-slate-600">
                        {orig ? `${orig.firstName} ${orig.lastName}` : '—'}
                      </td>
                      <td className="text-sm">{s.reason ?? '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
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

/** Local helper: next yyyy-mm-dd for a given day of the week (from today). */
function nextOccurrenceYmdOf(day: string): string {
  const map: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 }
  const today = new Date()
  const cur = today.getDay()
  const target = map[day] ?? 0
  const diff = (target - cur + 7) % 7
  const d = new Date(today)
  d.setDate(d.getDate() + diff)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${dd}`
}

function QualificationsTab({ staff }: { staff: Staff }) {
  return (
    <div className="space-y-4 text-sm">
      <div>
        <div className="text-xs font-semibold uppercase text-slate-500 mb-2">Qualifications</div>
        {staff.qualifications.length === 0 ? (
          <p className="text-slate-500">No qualifications recorded.</p>
        ) : (
          <table className="table">
            <thead><tr><th>Degree</th><th>Institution</th><th>Year</th><th>%</th><th>Specialization</th></tr></thead>
            <tbody>
              {staff.qualifications.map((q) => (
                <tr key={q.id}>
                  <td className="font-medium">{q.degree}</td>
                  <td>{q.institution}</td>
                  <td>{q.yearOfPassing}</td>
                  <td>{q.percentage ?? '—'}</td>
                  <td>{q.specialization ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div>
        <div className="text-xs font-semibold uppercase text-slate-500 mb-2">Prior experience</div>
        {staff.experience.length === 0 ? (
          <p className="text-slate-500">No prior experience recorded.</p>
        ) : (
          <table className="table">
            <thead><tr><th>Organization</th><th>Role</th><th>From</th><th>To</th><th>Remarks</th></tr></thead>
            <tbody>
              {staff.experience.map((e) => (
                <tr key={e.id}>
                  <td className="font-medium">{e.organization}</td>
                  <td>{e.role}</td>
                  <td>{formatDate(e.from)}</td>
                  <td>{e.to ? formatDate(e.to) : 'Present'}</td>
                  <td>{e.remarks ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

function DocumentsTab({ staff }: { staff: Staff }) {
  if (staff.documents.length === 0) {
    return (
      <p className="text-sm text-slate-500">
        No documents uploaded. Use <strong>Edit</strong> to add Resume, ID proof, certificates etc.
      </p>
    )
  }
  return (
    <ul className="grid grid-cols-1 md:grid-cols-2 gap-2">
      {staff.documents.map((d) => (
        <li key={d.id} className="rounded border border-slate-200 p-2 flex items-start gap-2">
          {d.mime.startsWith('image/') ? (
            <img src={d.dataUrl} alt={d.name} className="h-14 w-14 rounded object-cover border" />
          ) : (
            <div className="h-14 w-14 rounded bg-slate-100 flex items-center justify-center text-slate-400">
              <Icon.Book />
            </div>
          )}
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium text-slate-800 truncate">{d.type}</div>
            <div className="text-xs text-slate-500 truncate">{d.name}</div>
            <div className="text-[10px] text-slate-400">{fileSize(d.size)} · {new Date(d.uploadedAt).toLocaleDateString()}</div>
          </div>
          <a className="btn-ghost btn-sm" href={d.dataUrl} download={d.name}><Icon.Export /></a>
        </li>
      ))}
    </ul>
  )
}

function HistoryTab({ staff }: { staff: Staff }) {
  return (
    <div className="text-sm text-slate-600 grid grid-cols-1 md:grid-cols-2 gap-3">
      <KV label="Created at" value={new Date(staff.createdAt).toLocaleString()} />
      <KV label="Created by" value={staff.createdBy ?? '—'} />
      <KV label="Last updated" value={new Date(staff.updatedAt).toLocaleString()} />
      <KV label="Updated by" value={staff.updatedBy ?? '—'} />
    </div>
  )
}

function AuditTab({ entries }: { entries: any[] }) {
  if (!entries.length) return <p className="text-sm text-slate-500">No history yet.</p>
  return (
    <ul className="space-y-2 text-sm">
      {entries.map((e) => (
        <li key={e.id} className="rounded border border-slate-200 p-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium text-slate-700">{e.userName}</span>
            <span>{new Date(e.at).toLocaleString()}</span>
          </div>
          <div className="text-sm text-slate-800">{e.description}</div>
        </li>
      ))}
    </ul>
  )
}

function PrintableStaff({ staff, deptName, desName, settings }: any) {
  return (
    <div>
      <h1 style={{ fontSize: 22, fontWeight: 700 }}>{settings.name}</h1>
      <p style={{ fontSize: 12 }}>{settings.address.line1}, {settings.address.city}, {settings.address.state} — {settings.address.pincode}</p>
      <h2 style={{ fontSize: 18, fontWeight: 600, marginTop: 12 }}>Staff Profile</h2>
      <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 8 }}>
        <tbody>
          <RowPrint k="Employee ID" v={staff.employeeId} />
          <RowPrint k="Name" v={fullName(staff)} />
          <RowPrint k="Department" v={deptName} />
          <RowPrint k="Designation" v={desName} />
          <RowPrint k="Phone" v={staff.phone} />
          <RowPrint k="Email" v={staff.email ?? '—'} />
          <RowPrint k="Date of Joining" v={formatDate(staff.dateOfJoining, settings.dateFormat)} />
          <RowPrint k="Date of Birth" v={formatDate(staff.dob, settings.dateFormat)} />
          <RowPrint k="Gender" v={capitalize(staff.gender)} />
          <RowPrint k="Address" v={`${staff.address.line1}, ${staff.address.city}, ${staff.address.state} - ${staff.address.pincode}`} />
        </tbody>
      </table>
    </div>
  )
}

function RowPrint({ k, v }: { k: string; v: string }) {
  return (
    <tr>
      <td style={{ border: '1px solid #cbd5e1', padding: '6px 8px', fontSize: 12, fontWeight: 600, width: '35%' }}>{k}</td>
      <td style={{ border: '1px solid #cbd5e1', padding: '6px 8px', fontSize: 12 }}>{v}</td>
    </tr>
  )
}
