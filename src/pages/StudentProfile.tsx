import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Layout } from '@/components/Layout'
import { Breadcrumb } from '@/components/Breadcrumb'
import { Icon } from '@/components/Icons'
import { useDB, useAuth, useAudit, useActiveSession } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { ConfirmDialog } from '@/components/Modal'
import { AssignFeeModal } from '@/components/AssignFeeModal'
import { fullName, formatDate, calcAge, fileSize } from '@/utils/format'
import { printElement } from '@/utils/print'
import { nowISO } from '@/utils/id'
import {
  toINR,
  netPayable,
  dueAmount,
  billingMonthLabel,
  isLedgerDeletable,
  isLedgerEditable,
  paidForLedger,
} from '@/utils/fee'
import type { Student, StudentStatus, DB, FeeLedgerEntry } from '@/types'
import { store } from '@/store/db'
import { toYMD, resolveTeacherForDate } from '@/utils/timetable'

type Tab = 'overview' | 'family' | 'fees' | 'academics' | 'timetable' | 'documents' | 'history' | 'audit'

export default function StudentProfilePage() {
  const { id } = useParams<{ id: string }>()
  const db = useDB()
  const navigate = useNavigate()
  const toast = useToast()
  const audit = useAudit()
  const { user } = useAuth()
  const [tab, setTab] = useState<Tab>('overview')
  const [del, setDel] = useState(false)
  const [archive, setArchive] = useState<StudentStatus | null>(null)
  const [transferOpen, setTransferOpen] = useState(false)
  const [transferTo, setTransferTo] = useState<{ classId: string; sectionId: string; sessionId: string }>({
    classId: '',
    sectionId: '',
    sessionId: '',
  })
  const [assignOpen, setAssignOpen] = useState(false)
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null)
  const [delEntry, setDelEntry] = useState<FeeLedgerEntry | null>(null)

  const student = useMemo(() => db.students.find((s) => s.id === id) ?? null, [db.students, id])
  if (!student) {
    return (
      <Layout title="Student not found">
        <div className="card card-pad text-center text-slate-500">
          <p>No student with id "{id}".</p>
          <button className="btn-primary mt-3" onClick={() => navigate('/students')}>
            <Icon.ChevronLeft /> Back to students
          </button>
        </div>
      </Layout>
    )
  }

  const cls = db.classes.find((c) => c.id === student.classId)
  const sec = db.sections.find((s) => s.id === student.sectionId)
  const session = db.sessions.find((s) => s.id === student.sessionId)

  const transferSections = db.sections.filter((s) => s.classId === transferTo.classId)

  const studentAudit = db.audit
    .filter((a) => a.entity === 'student' && a.entityId === student.id)
    .slice(0, 30)

  // Derived stats
  const daysEnrolled = useMemo(() => {
    const start = new Date(student.admissionDate).getTime()
    if (isNaN(start)) return 0
    return Math.max(0, Math.floor((Date.now() - start) / (1000 * 60 * 60 * 24)))
  }, [student.admissionDate])

  const docCount = student.documents.length
  const updateCount = studentAudit.filter((a) => a.action === 'update').length

  function handleStatus(next: StudentStatus) {
    const before = student!.status
    store.setState((s: DB) => ({
      ...s,
      students: s.students.map((x) =>
        x.id === student!.id ? { ...x, status: next, updatedAt: nowISO(), updatedBy: user?.id } : x,
      ),
    }))
    audit.log(
      {
        action: next === 'archived' ? 'archive' : next === 'active' ? 'restore' : 'update',
        entity: 'student',
        entityId: student!.id,
        entityLabel: student!.admissionNo,
        description: `Status changed: ${before} → ${next}`,
      },
      user,
    )
    toast.push('Status updated', 'success')
  }

  function handleDelete() {
    const before = student!
    // Count related records to surface in the confirmation
    const related = {
      ledger: db.feeLedger.filter((l) => l.studentId === student!.id).length,
      payments: db.feePayments.filter((p) => p.studentId === student!.id).length,
      discounts: db.feeDiscounts.filter((d) => d.studentId === student!.id).length,
      assignments: db.feeAssignments.filter((a) => a.studentId === student!.id).length,
      attendance: db.attendance.filter((a) => a.studentId === student!.id).length,
      marks: db.marks.filter((m) => m.studentId === student!.id).length,
    }
    if (related.payments > 0) {
      toast.push(
        `Cannot delete — ${related.payments} payment(s) recorded for this student. Refund / archive instead (or use a Transfer Certificate flow).`,
        'error',
      )
      return
    }
    const hasLedger = related.ledger > 0
    const hasMarks = related.marks > 0
    const hasAttendance = related.attendance > 0
    if (!confirm(
      `Permanently delete ${student!.admissionNo}? Related records will also be removed: ` +
        `${related.ledger} ledger entries, ${related.assignments} fee assignments, ` +
        `${related.discounts} discount(s), ${related.attendance} attendance, ${related.marks} mark(s). ` +
        `This cannot be undone.`,
    )) return
    store.setState((s: DB) => ({
      ...s,
      students: s.students.filter((x) => x.id !== student!.id),
      feeLedger: hasLedger ? s.feeLedger.filter((l) => l.studentId !== student!.id) : s.feeLedger,
      feeAssignments: related.assignments > 0 ? s.feeAssignments.filter((a) => a.studentId !== student!.id) : s.feeAssignments,
      feeDiscounts: related.discounts > 0 ? s.feeDiscounts.filter((d) => d.studentId !== student!.id) : s.feeDiscounts,
      attendance: hasAttendance ? s.attendance.filter((a) => a.studentId !== student!.id) : s.attendance,
      marks: hasMarks ? s.marks.filter((m) => m.studentId !== student!.id) : s.marks,
    }))
    audit.log(
      {
        action: 'delete',
        entity: 'student',
        entityId: student!.id,
        entityLabel: student!.admissionNo,
        description: `Permanently deleted student ${student!.admissionNo} (cascaded: ${related.ledger} ledger, ${related.assignments} assignments, ${related.discounts} discounts, ${related.attendance} attendance, ${related.marks} marks)`,
        before,
      },
      user,
    )
    toast.push('Student deleted', 'success')
    navigate('/students')
  }

  function handleTransfer() {
    if (!transferTo.classId || !transferTo.sectionId) {
      toast.push('Choose class & section', 'error')
      return
    }
    const before = student!
    store.setState((s: DB) => ({
      ...s,
      students: s.students.map((x) =>
        x.id === student!.id
          ? {
              ...x,
              classId: transferTo.classId,
              sectionId: transferTo.sectionId,
              sessionId: transferTo.sessionId || x.sessionId,
              updatedAt: nowISO(),
              updatedBy: user?.id,
            }
          : x,
      ),
    }))
    audit.log(
      {
        action: 'transfer',
        entity: 'student',
        entityId: student!.id,
        entityLabel: student!.admissionNo,
        description: `Transferred to ${db.classes.find((c) => c.id === transferTo.classId)?.name} / ${db.sections.find((s) => s.id === transferTo.sectionId)?.name}`,
        before,
        after: { classId: transferTo.classId, sectionId: transferTo.sectionId, sessionId: transferTo.sessionId },
      },
      user,
    )
    toast.push('Transfer done', 'success')
    setTransferOpen(false)
  }

  return (
    <Layout title="" subtitle="">
      <div className="mb-3">
        <Breadcrumb items={[{ label: 'Students', to: '/students' }, { label: fullName(student) }]} />
      </div>

      {/* Profile banner */}
      <div className="card mb-4">
        <div className="p-4 flex flex-col md:flex-row md:items-center gap-4">
          {student.photo ? (
            <img
              src={student.photo}
              className="h-20 w-20 rounded-lg object-cover border-2 border-brand-100"
            />
          ) : (
            <div className="h-20 w-20 rounded-lg bg-brand-100 text-brand-700 flex items-center justify-center text-2xl font-semibold border-2 border-brand-200">
              {student.firstName[0]}
              {student.lastName[0]}
            </div>
          )}
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold text-slate-900 truncate">
                {fullName(student)}
              </h2>
              {statusBadge(student.status)}
              {student.bloodGroup && <span className="badge-slate">🩸 {student.bloodGroup}</span>}
            </div>
            <div className="text-sm text-slate-500 mt-1 flex flex-wrap gap-x-3 gap-y-1">
              <span>
                <span className="font-mono">{student.admissionNo}</span>
              </span>
              <span>·</span>
              <span>
                {cls?.name ?? '—'} / Section {sec?.name ?? '—'}
              </span>
              {student.rollNo != null && (
                <>
                  <span>·</span>
                  <span>Roll {student.rollNo}</span>
                </>
              )}
              <span>·</span>
              <span>
                {calcAge(student.dob)} · {capitalize(student.gender)}
              </span>
              <span>·</span>
              <span>{session?.name ?? '—'}</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              className="btn-primary btn-sm"
              onClick={() => setAssignOpen(true)}
              title="Assign a fee head to this student for the active session"
            >
              <Icon.Plus /> Assign Fee
            </button>
            <button className="btn-secondary btn-sm" onClick={() => navigate(`/fees/collect?student=${student.id}`)}>
              <Icon.Check /> Collect Fee
            </button>
            <button className="btn-secondary btn-sm" onClick={() => printElement('student-printable', `Student ${student.admissionNo}`)}>
              <Icon.Print /> Print
            </button>
            <button className="btn-secondary btn-sm" onClick={() => navigate(`/students/${student.id}/edit`)}>
              <Icon.Edit /> Edit
            </button>
            <button className="btn-secondary btn-sm" onClick={() => setTransferOpen(true)}>
              <Icon.Refresh /> Transfer
            </button>
            {student.status === 'active' ? (
              <button className="btn-secondary btn-sm" onClick={() => setArchive('archived')}>
                Archive
              </button>
            ) : student.status === 'archived' ? (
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

      {/* Stat cards row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <StatPill
          label="Outstanding Fees"
          value={(() => {
            const due = db.feeLedger.filter((l) => l.studentId === student.id && (l.status === 'due' || l.status === 'partial' || l.status === 'overdue'))
            const total = due.reduce((s, l) => {
              const net = l.amount - l.discount - l.concession + l.fine
              return s + Math.max(0, net - l.paid)
            }, 0)
            return `₹ ${total.toLocaleString('en-IN')}`
          })()}
          sub="Across all months"
          accent="bg-rose-50 text-rose-700"
          icon={<Icon.Book />}
        />
        <StatPill
          label="Documents"
          value={docCount.toString()}
          sub={docCount === 0 ? 'No uploads' : 'On file'}
          accent="bg-brand-50 text-brand-700"
          icon={<Icon.Upload />}
        />
        <StatPill
          label="Days Enrolled"
          value={daysEnrolled.toString()}
          sub={`Since ${formatDate(student.admissionDate, db.settings.dateFormat)}`}
          accent="bg-emerald-50 text-emerald-700"
          icon={<Icon.Calendar />}
        />
        <StatPill
          label="Profile Edits"
          value={updateCount.toString()}
          sub="Total updates"
          accent="bg-amber-50 text-amber-700"
          icon={<Icon.Edit />}
        />
        <StatPill
          label="Class Capacity"
          value={`${studentsInSection(db, student.classId, student.sectionId)}/${sec?.capacity ?? '—'}`}
          sub="Section occupancy"
          accent="bg-violet-50 text-violet-700"
          icon={<Icon.Class />}
        />
        <StatPill
          label="Attendance (30d)"
          value={(() => {
            const start = new Date()
            start.setDate(start.getDate() - 30)
            const startISO = start.toISOString().slice(0, 10)
            const att = db.attendance.filter((a) => a.studentId === student.id && a.date >= startISO)
            if (att.length === 0) return '—'
            const pres = att.filter((a) => a.status === 'present').length +
                         att.filter((a) => a.status === 'half_day').length * 0.5
            return `${Math.round((pres / att.length) * 100)}%`
          })()}
          sub={(() => {
            const start = new Date()
            start.setDate(start.getDate() - 30)
            const startISO = start.toISOString().slice(0, 10)
            const att = db.attendance.filter((a) => a.studentId === student.id && a.date >= startISO).length
            return `${att} day(s) recorded`
          })()}
          accent="bg-sky-50 text-sky-700"
          icon={<Icon.Check />}
        />
      </div>

      {/* Two-column: Student Profile + Father / Guardian */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
        <InfoCard title="STUDENT PROFILE" icon={<Icon.User />}>
          <div className="grid grid-cols-2 gap-3">
            <KV label="First Name" value={student.firstName} />
            <KV label="Last Name" value={student.lastName} />
            <KV label="Date of Birth" value={`${formatDate(student.dob, db.settings.dateFormat)} (${calcAge(student.dob)})`} />
            <KV label="Gender" value={capitalize(student.gender)} />
            <KV label="Blood Group" value={student.bloodGroup ?? '—'} />
            <KV label="Nationality" value={student.nationality ?? '—'} />
            <KV label="Religion" value={student.religion ?? '—'} />
            <KV label="Category" value={student.category ?? '—'} />
            <KV label="Email" value={student.email ?? '—'} />
            <KV label="Phone" value={student.phone ?? '—'} />
            <KV label="Aadhaar" value={student.aadhaar ?? '—'} />
            <KV label="Previous School" value={student.previousSchool ?? '—'} />
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Address
            </div>
            <div className="text-sm text-slate-700">
              {student.address.line1}
              {student.address.line2 ? <>, {student.address.line2}</> : null}
              <br />
              {student.address.city}, {student.address.state} — {student.address.pincode}
              <br />
              {student.address.country ?? 'India'}
            </div>
          </div>
        </InfoCard>

        <InfoCard title="FATHER / GUARDIAN" icon={<Icon.User />}>
          <div className="space-y-3">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                Primary Guardian
              </div>
              <div className="grid grid-cols-2 gap-3">
                <KV label="Relation" value={capitalize(student.primaryGuardian.relation)} />
                <KV label="Name" value={student.primaryGuardian.name} />
                <KV label="Phone No" value={student.primaryGuardian.phone} />
                <KV label="Email" value={student.primaryGuardian.email ?? '—'} />
                <KV label="Occupation" value={student.primaryGuardian.occupation ?? '—'} />
                <KV
                  label="Annual Income"
                  value={
                    student.primaryGuardian.annualIncome
                      ? `₹ ${student.primaryGuardian.annualIncome.toLocaleString('en-IN')}`
                      : '—'
                  }
                />
              </div>
            </div>

            {student.secondaryGuardian && (
              <div className="pt-3 border-t border-slate-100">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Secondary Guardian
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <KV label="Relation" value={capitalize(student.secondaryGuardian.relation)} />
                  <KV label="Name" value={student.secondaryGuardian.name} />
                  <KV label="Phone No" value={student.secondaryGuardian.phone} />
                  <KV label="Email" value={student.secondaryGuardian.email ?? '—'} />
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-slate-100">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                Emergency Contact
              </div>
              <div className="grid grid-cols-2 gap-3">
                <KV label="Name" value={student.emergencyContactName ?? '—'} />
                <KV label="Phone" value={student.emergencyContactPhone ?? '—'} />
              </div>
            </div>
          </div>
        </InfoCard>
      </div>

      {/* Tabs section */}
      <div className="card mb-4">
        <div className="border-b border-slate-200 px-2 flex flex-wrap">
          {(['overview', 'family', 'fees', 'academics', 'timetable', 'documents', 'history', 'audit'] as Tab[]).map((t) => (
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
              {t === 'documents' && docCount > 0 && (
                <span className="ml-1 badge-blue">{docCount}</span>
              )}
            </button>
          ))}
        </div>
        <div className="p-4">
          {tab === 'overview' && <OverviewTab student={student} remarks={student.remarks ?? ''} />}
          {tab === 'family' && <FamilyTab student={student} />}
          {tab === 'fees' && (
            <FeesTab
              student={student}
              onAssign={() => {
                setEditingEntryId(null)
                setAssignOpen(true)
              }}
              onEditEntry={(entryId) => {
                setEditingEntryId(entryId)
                setAssignOpen(true)
              }}
              onDeleteEntry={(entry) => setDelEntry(entry)}
            />
          )}
          {tab === 'academics' && <AcademicsTab student={student} />}
          {tab === 'timetable' && <StudentTimetableTab student={student} />}
          {tab === 'documents' && <DocumentsTab student={student} />}
          {tab === 'history' && <HistoryTab student={student} />}
          {tab === 'audit' && <AuditTab entries={studentAudit} />}
        </div>
      </div>

      {/* Recent activity table */}
      <div className="card">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-700">Recent Activity</h3>
            <p className="text-xs text-slate-500">Latest events on this student record.</p>
          </div>
          <button className="btn-secondary btn-sm" onClick={() => setTab('audit')}>
            View all
          </button>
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
              {studentAudit.length === 0 ? (
                <tr>
                  <td colSpan={4} className="text-center text-slate-500 py-4">
                    No activity yet.
                  </td>
                </tr>
              ) : (
                studentAudit.slice(0, 6).map((e) => (
                  <tr key={e.id}>
                    <td className="text-xs text-slate-500 whitespace-nowrap">
                      {new Date(e.at).toLocaleString()}
                    </td>
                    <td className="text-sm">{e.userName}</td>
                    <td>
                      <span className={actionBadge(e.action)}>{e.action}</span>
                    </td>
                    <td className="text-sm text-slate-700">{e.description}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Hidden printable */}
      <div className="hidden print:block" id="student-printable">
        <PrintableProfile
          student={student}
          clsName={cls?.name ?? '—'}
          secName={sec?.name ?? '—'}
          sessionName={session?.name ?? '—'}
          settings={db.settings}
        />
      </div>

      <ConfirmDialog
        open={del}
        onClose={() => setDel(false)}
        onConfirm={handleDelete}
        title="Delete student?"
        message="This permanently removes the student record. Use Archive to keep history."
        danger
        confirmText="Delete"
      />
      <ConfirmDialog
        open={archive === 'archived'}
        onClose={() => setArchive(null)}
        onConfirm={() => {
          handleStatus('archived')
          setArchive(null)
        }}
        title="Archive student?"
        message="The student will be hidden from active lists but the record is preserved."
        confirmText="Archive"
      />

      {/* Transfer dialog */}
      {transferOpen && (
        <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 print:hidden">
          <div className="w-full max-w-md my-8 rounded-lg bg-white shadow-card border border-slate-200">
            <div className="px-5 py-4 border-b border-slate-100">
              <h2 className="text-base font-semibold">Transfer / Promote student</h2>
              <p className="text-sm text-slate-500">Move student to another class/section. The audit log will record the change.</p>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="label">Session</label>
                <select
                  className="input"
                  value={transferTo.sessionId || student.sessionId}
                  onChange={(e) =>
                    setTransferTo({ ...transferTo, sessionId: e.target.value, classId: '', sectionId: '' })
                  }
                >
                  {db.sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Class</label>
                <select
                  className="input"
                  value={transferTo.classId}
                  onChange={(e) => setTransferTo({ ...transferTo, classId: e.target.value, sectionId: '' })}
                >
                  <option value="">Select class</option>
                  {db.classes
                    .filter((c) => c.sessionId === (transferTo.sessionId || student.sessionId))
                    .sort((a, b) => a.order - b.order)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="label">Section</label>
                <select
                  className="input"
                  value={transferTo.sectionId}
                  onChange={(e) => setTransferTo({ ...transferTo, sectionId: e.target.value })}
                  disabled={!transferTo.classId}
                >
                  <option value="">Select section</option>
                  {transferSections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-100 flex justify-end gap-2 bg-slate-50/60">
              <button className="btn-secondary" onClick={() => setTransferOpen(false)}>
                Cancel
              </button>
              <button className="btn-primary" onClick={handleTransfer}>
                Transfer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Assign / Edit fee modal */}
      <AssignFeeModal
        open={assignOpen}
        onClose={() => {
          setAssignOpen(false)
          setEditingEntryId(null)
        }}
        studentId={student.id}
        editingEntryId={editingEntryId ?? undefined}
      />

      {/* Delete ledger entry confirmation */}
      <ConfirmDialog
        open={!!delEntry}
        onClose={() => setDelEntry(null)}
        onConfirm={() => {
          if (delEntry) handleDeleteEntry(delEntry)
          setDelEntry(null)
        }}
        title="Delete assigned fee?"
        message={
          delEntry
            ? `Remove "${delEntry.description}"? This is only allowed when no payment has been collected against it.`
            : ''
        }
        danger
        confirmText="Delete"
      />
    </Layout>
  )

  function handleDeleteEntry(entry: FeeLedgerEntry) {
    if (!student) return
    if (!isLedgerDeletable(entry, db.feePayments)) {
      toast.push('Cannot delete — payments exist on this entry. Refund or waive instead.', 'error')
      return
    }
    const before = entry
    store.setState((s: DB) => ({ ...s, feeLedger: s.feeLedger.filter((l) => l.id !== entry.id) }))
    audit.log(
      {
        action: 'delete',
        entity: 'fee_ledger',
        entityId: entry.id,
        entityLabel: entry.description,
        description: `Deleted ledger entry "${entry.description}" for ${fullName(student)}`,
        before,
      },
      user,
    )
    toast.push('Assigned fee removed', 'success')
  }
}

function StatPill({
  label,
  value,
  sub,
  accent,
  icon,
}: {
  label: string
  value: string
  sub: string
  accent: string
  icon: React.ReactNode
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-soft flex items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</div>
        <div className="mt-1 text-xl font-semibold text-slate-900">{value}</div>
        <div className="text-xs text-slate-500 mt-0.5 truncate">{sub}</div>
      </div>
      <div className={`h-9 w-9 rounded ${accent} flex items-center justify-center shrink-0`}>
        {icon}
      </div>
    </div>
  )
}

function InfoCard({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="card">
      <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2">
        <div className="h-7 w-7 rounded bg-brand-50 text-brand-700 flex items-center justify-center">
          {icon}
        </div>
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

function statusBadge(s: StudentStatus) {
  switch (s) {
    case 'active':
      return <span className="badge-green">Active</span>
    case 'inactive':
      return <span className="badge-amber">Inactive</span>
    case 'archived':
      return <span className="badge-slate">Archived</span>
    case 'transferred':
      return <span className="badge-blue">Transferred</span>
    case 'alumni':
      return <span className="badge-blue">Alumni</span>
  }
}

function actionBadge(a: string) {
  const map: Record<string, string> = {
    create: 'badge-blue',
    update: 'badge-amber',
    delete: 'badge-red',
    archive: 'badge-slate',
    restore: 'badge-green',
    transfer: 'badge-blue',
  }
  return map[a] ?? 'badge-slate'
}

function capitalize(s: string) {
  return s ? s[0].toUpperCase() + s.slice(1) : '—'
}

function labelOf(t: Tab) {
  return {
    overview: 'Overview',
    family: 'Family',
    fees: 'Fees',
    academics: 'Academics',
    timetable: 'Timetable',
    documents: 'Documents',
    history: 'Profile History',
    audit: 'Audit Log',
  }[t]
}

function studentsInSection(db: DB, classId: string, sectionId: string): number {
  return db.students.filter(
    (s) => s.classId === classId && s.sectionId === sectionId && s.status === 'active',
  ).length
}

function OverviewTab({ remarks }: { student: Student; remarks: string }) {
  return (
    <div className="space-y-3 text-sm">
      {remarks && (
        <div>
          <div className="text-xs font-semibold uppercase text-slate-500 mb-1">Remarks</div>
          <div className="rounded border border-slate-200 p-3 text-slate-700 whitespace-pre-wrap bg-slate-50/50">
            {remarks}
          </div>
        </div>
      )}
      <div className="rounded border border-dashed border-slate-200 p-3 text-xs text-slate-500 bg-slate-50/60">
        <Icon.School /> Future modules — Fee ledger, attendance, examination marks, certificates, library, helpdesk tickets and transfer history will appear here automatically as the related modules ship.
      </div>
    </div>
  )
}

function FamilyTab(_props: { student: Student }) {
  return (
    <div className="text-sm text-slate-600">
      See the <strong>FATHER / GUARDIAN</strong> panel above for the complete contact directory.
      Secondary guardian and emergency contact are also listed there.
    </div>
  )
}

function AcademicsTab({ student }: { student: Student }) {
  const db = useDB()

  // Attendance (last 60 days)
  const start = new Date()
  start.setDate(start.getDate() - 60)
  const startISO = start.toISOString().slice(0, 10)
  const myAtt = db.attendance
    .filter((a) => a.studentId === student.id && a.date >= startISO)
    .sort((a, b) => b.date.localeCompare(a.date))
  const present = myAtt.filter((a) => a.status === 'present').length
  const absent = myAtt.filter((a) => a.status === 'absent').length
  const late = myAtt.filter((a) => a.status === 'late').length
  const leave = myAtt.filter((a) => a.status === 'leave').length
  const half = myAtt.filter((a) => a.status === 'half_day').length
  const attPct = myAtt.length === 0 ? 0 : Math.round(((present + half * 0.5) / myAtt.length) * 100)

  // Marks: group by exam
  const myMarks = db.marks.filter((m) => m.studentId === student.id)
  const byExam = new Map<string, { exam: any; rows: any[] }>()
  myMarks.forEach((m) => {
    const exam = db.examinations.find((e) => e.id === m.examId)
    if (!exam) return
    if (!byExam.has(exam.id)) byExam.set(exam.id, { exam, rows: [] })
    const cfg = db.examSubjectConfigs.find((c) => c.id === m.examSubjectConfigId)
    const subject = db.subjects.find((s) => s.id === m.subjectId)
    byExam.get(exam.id)!.rows.push({ m, cfg, subject })
  })

  // Homework for this class
  const myHomework = db.homework
    .filter((h) => h.classId === student.classId && (!h.sectionId || h.sectionId === student.sectionId))
    .sort((a, b) => b.assignedDate.localeCompare(a.assignedDate))
    .slice(0, 10)

  return (
    <div className="space-y-4">
      {/* Attendance summary */}
      <div>
        <h4 className="text-xs font-semibold uppercase text-slate-500 mb-2">Attendance (last 60 days)</h4>
        <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
          <Tile label="Days recorded" value={myAtt.length} />
          <Tile label="Present" value={present} accent="text-emerald-700" />
          <Tile label="Absent" value={absent} accent="text-rose-700" />
          <Tile label="Late" value={late} accent="text-amber-700" />
          <Tile label="Leave" value={leave} accent="text-violet-700" />
          <Tile label="Attendance %" value={`${attPct}%`} accent={attPct >= 90 ? 'text-emerald-700' : attPct >= 75 ? 'text-amber-700' : 'text-rose-700'} />
        </div>
        {myAtt.length > 0 && (
          <div className="mt-2 text-xs text-slate-500">
            Last 10 days:
            <span className="ml-1 font-mono">
              {myAtt.slice(0, 10).map((a) => {
                const tag = a.status === 'present' ? 'P' : a.status === 'absent' ? 'A' : a.status === 'late' ? 'L' : a.status === 'leave' ? 'LV' : 'HD'
                return <span key={a.id} className={'ml-1 ' + (a.status === 'present' ? 'text-emerald-700' : a.status === 'absent' ? 'text-rose-700' : a.status === 'late' ? 'text-amber-700' : 'text-violet-700')}>{tag}</span>
              })}
            </span>
          </div>
        )}
      </div>

      {/* Marks per exam */}
      <div>
        <h4 className="text-xs font-semibold uppercase text-slate-500 mb-2">Exam Marks</h4>
        {byExam.size === 0 ? (
          <p className="text-sm text-slate-500">No marks recorded yet. <a className="text-brand-600 hover:underline" href="/academics/marks">Enter marks</a>.</p>
        ) : (
          <div className="space-y-3">
            {Array.from(byExam.values()).map(({ exam, rows }) => {
              const countable = rows.filter((r) => r.subject?.countable)
              const total = countable.reduce((s, r) => s + (r.cfg?.maxMarks ?? 0), 0)
              const obtained = countable.filter((r) => !r.m.absent).reduce((s, r) => s + r.m.marksObtained, 0)
              const pct = total === 0 ? 0 : Math.round((obtained / total) * 100)
              return (
                <div key={exam.id} className="rounded border border-slate-200">
                  <div className="px-3 py-2 bg-slate-50/60 border-b border-slate-200 flex items-center justify-between flex-wrap gap-2">
                    <div className="font-medium text-sm">{exam.name}</div>
                    <div className="text-xs font-mono">
                      <span className="text-slate-500">Total:</span> {obtained}/{total} ({pct}%)
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Subject</th>
                          <th>Max</th>
                          <th>Obtained</th>
                          <th>%</th>
                          <th>Grade</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r) => {
                          const pct = r.cfg && !r.m.absent ? Math.round((r.m.marksObtained / r.cfg.maxMarks) * 100) : 0
                          const grade = r.m.absent ? 'AB' : pct >= 90 ? 'A+' : pct >= 80 ? 'A' : pct >= 70 ? 'B+' : pct >= 60 ? 'B' : pct >= 50 ? 'C' : pct >= (r.cfg?.passMarks ?? 35) ? 'D' : 'F'
                          const passed = !r.m.absent && r.cfg && r.m.marksObtained >= r.cfg.passMarks
                          return (
                            <tr key={r.m.id}>
                              <td className="text-sm">{r.subject?.name ?? '—'}</td>
                              <td className="font-mono">{r.cfg?.maxMarks ?? '—'}</td>
                              <td className="font-mono">{r.m.absent ? 'AB' : r.m.marksObtained}</td>
                              <td className="font-mono">{r.m.absent ? '—' : `${pct}%`}</td>
                              <td>
                                <span className={
                                  'badge ' +
                                  (grade === 'A+' || grade === 'A' ? 'badge-green' :
                                    grade === 'B+' || grade === 'B' ? 'badge-blue' :
                                    grade === 'C' || grade === 'D' ? 'badge-amber' :
                                    'badge-red')
                                }>{grade}</span>
                              </td>
                              <td>
                                {r.m.absent ? <span className="badge-slate">Absent</span> :
                                  passed ? <span className="badge-green">Pass</span> :
                                  <span className="badge-red">Fail</span>}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Homework for this class */}
      <div>
        <h4 className="text-xs font-semibold uppercase text-slate-500 mb-2">Recent homework (class)</h4>
        {myHomework.length === 0 ? (
          <p className="text-sm text-slate-500">No assignments.</p>
        ) : (
          <div className="overflow-x-auto rounded border border-slate-200">
            <table className="table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Title</th>
                  <th>Subject</th>
                  <th>Assigned</th>
                  <th>Due</th>
                </tr>
              </thead>
              <tbody>
                {myHomework.map((h) => {
                  const subject = db.subjects.find((s) => s.id === h.subjectId)
                  const overdue = h.dueDate < new Date().toISOString().slice(0, 10)
                  return (
                    <tr key={h.id}>
                      <td><span className="badge-blue capitalize">{h.type}</span></td>
                      <td className="text-sm">{h.title}</td>
                      <td className="text-sm">{subject?.name ?? '—'}</td>
                      <td className="text-xs font-mono">{formatDate(h.assignedDate, db.settings.dateFormat)}</td>
                      <td className={'text-xs font-mono ' + (overdue ? 'text-rose-700 font-semibold' : 'text-slate-600')}>{formatDate(h.dueDate, db.settings.dateFormat)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="text-xs text-slate-500 text-center">
        Need a printable report card? <a className="text-brand-600 hover:underline" href="/academics/report-cards">Go to Report Cards</a>.
      </div>
    </div>
  )
}

function FeesTab({
  student,
  onAssign,
  onEditEntry,
  onDeleteEntry,
}: {
  student: Student
  onAssign: () => void
  onEditEntry: (entryId: string) => void
  onDeleteEntry: (entry: FeeLedgerEntry) => void
}) {
  const db = useDB()
  const navigate = useNavigate()
  const ledger = useMemo(() => {
    return db.feeLedger
      .filter((l) => l.studentId === student.id)
      .sort((a, b) => b.dueDate.localeCompare(a.dueDate))
  }, [db.feeLedger, student.id])

  const payments = useMemo(() => {
    return db.feePayments
      .filter((p) => p.studentId === student.id)
      .sort((a, b) => b.paidOn.localeCompare(a.paidOn))
  }, [db.feePayments, student.id])

  // Group by session for summary
  const bySession = useMemo(() => {
    const map = new Map<
      string,
      {
        sessionId: string
        sessionName: string
        entries: FeeLedgerEntry[]
        assigned: number
        discount: number
        fine: number
        paid: number
        due: number
      }
    >()
    ledger.forEach((l) => {
      const session = db.sessions.find((s) => s.id === l.sessionId)
      const key = l.sessionId
      if (!map.has(key)) {
        map.set(key, {
          sessionId: l.sessionId,
          sessionName: session?.name ?? '—',
          entries: [],
          assigned: 0,
          discount: 0,
          fine: 0,
          paid: 0,
          due: 0,
        })
      }
      const bucket = map.get(key)!
      bucket.entries.push(l)
      // `entry.amount` is the GROSS assigned fee (v4+ convention).
      // Net = amount - discount - concession + fine (computed at read time).
      bucket.assigned += toINR(l.amount)
      bucket.discount += toINR(l.discount)
      bucket.fine += toINR(l.fine)
      bucket.paid += paidForLedger(l.id, payments)
      bucket.due += dueAmount(l.amount, l.discount, l.concession, l.fine, l.paid)
    })
    return Array.from(map.values()).sort((a, b) =>
      b.sessionName.localeCompare(a.sessionName),
    )
  }, [ledger, payments, db.sessions])

  const totals = useMemo(() => {
    return ledger.reduce(
      (acc, l) => {
        // `entry.amount` is the GROSS assigned fee (v4+ convention).
        acc.assigned += toINR(l.amount)
        acc.discount += toINR(l.discount)
        acc.fine += toINR(l.fine)
        acc.paid += paidForLedger(l.id, payments)
        acc.due += dueAmount(l.amount, l.discount, l.concession, l.fine, l.paid)
        return acc
      },
      { assigned: 0, discount: 0, fine: 0, paid: 0, due: 0 },
    )
  }, [ledger, payments])

  return (
    <div className="space-y-4">
      {/* Summary tiles */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Tile label="Total assigned" value={`₹ ${totals.assigned.toLocaleString('en-IN')}`} />
        <Tile label="Discount" value={totals.discount > 0 ? `−₹ ${totals.discount.toLocaleString('en-IN')}` : '—'} accent="text-emerald-700" />
        <Tile label="Fine" value={totals.fine > 0 ? `+₹ ${totals.fine.toLocaleString('en-IN')}` : '—'} accent="text-rose-700" />
        <Tile label="Paid" value={`₹ ${totals.paid.toLocaleString('en-IN')}`} accent="text-brand-700" />
        <Tile label="Outstanding" value={`₹ ${totals.due.toLocaleString('en-IN')}`} accent={totals.due > 0 ? 'text-rose-700' : 'text-emerald-700'} />
      </div>

      <div className="flex flex-wrap gap-2">
        <button className="btn-primary btn-sm" onClick={onAssign}>
          <Icon.Plus /> Assign Fee
        </button>
        <button className="btn-secondary btn-sm" onClick={() => navigate(`/fees/collect?student=${student.id}`)}>
          <Icon.Check /> Collect Fee
        </button>
        <button className="btn-secondary btn-sm" onClick={() => navigate(`/fees/ledger?student=${student.id}`)}>
          <Icon.Book /> Full Ledger
        </button>
        <button className="btn-secondary btn-sm" onClick={() => navigate(`/fees/online`)}>
          <Icon.Session /> Online Pay
        </button>
      </div>

      {/* Per-session assigned fee heads */}
      <div>
        <h4 className="text-xs font-semibold uppercase text-slate-500 mb-2">Assigned fees (per session)</h4>
        {bySession.length === 0 ? (
          <div className="rounded border border-dashed border-slate-200 p-4 text-sm text-slate-500 bg-slate-50/60">
            No fees assigned yet.{' '}
            <button className="text-brand-600 hover:underline" onClick={onAssign}>
              Assign one now
            </button>
            .
          </div>
        ) : (
          <div className="space-y-3">
            {bySession.map((b) => {
              const session = db.sessions.find((s) => s.id === b.sessionId)
              return (
                <div key={b.sessionId} className="rounded border border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-50/60 border-b border-slate-200">
                    <div className="font-medium text-slate-800 flex items-center gap-2">
                      <Icon.Session /> {b.sessionName}
                      {session?.active && <span className="badge-blue">Active</span>}
                    </div>
                    <div className="flex flex-wrap gap-3 text-xs text-slate-600 font-mono">
                      <span>Assigned: <span className="text-slate-800">₹ {b.assigned.toLocaleString('en-IN')}</span></span>
                      {b.discount > 0 && <span className="text-emerald-700">−₹ {b.discount.toLocaleString('en-IN')}</span>}
                      {b.fine > 0 && <span className="text-rose-700">+₹ {b.fine.toLocaleString('en-IN')}</span>}
                      <span>Paid: <span className="text-brand-700">₹ {b.paid.toLocaleString('en-IN')}</span></span>
                      <span>Due: <span className={b.due > 0 ? 'text-rose-700 font-semibold' : 'text-emerald-700'}>{b.due > 0 ? `₹ ${b.due.toLocaleString('en-IN')}` : 'Cleared'}</span></span>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Month</th>
                          <th>Fee head</th>
                          <th>Assigned</th>
                          <th>Disc.</th>
                          <th>Fine</th>
                          <th>Net</th>
                          <th>Paid</th>
                          <th>Due</th>
                          <th>Status</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {b.entries.map((l) => {
                          const head = db.feeHeads.find((h) => h.id === l.feeHeadId)
                          const net = netPayable(l.amount, l.discount, l.concession, l.fine)
                          const paid = paidForLedger(l.id, payments)
                          const due = dueAmount(l.amount, l.discount, l.concession, l.fine, paid)
                          const canEdit = isLedgerEditable(l)
                          const canDelete = isLedgerDeletable(l, payments)
                          return (
                            <tr key={l.id}>
                              <td className="text-xs font-mono">{billingMonthLabel(l.billingMonth)}</td>
                              <td className="text-sm">
                                <div className="font-medium">{head?.name ?? '—'}</div>
                                <div className="text-[10px] text-slate-500">{head?.code} · {head?.category}</div>
                              </td>
                              <td className="font-mono">₹ {l.amount.toLocaleString('en-IN')}</td>
                              <td className="font-mono text-emerald-700">{l.discount ? `−₹ ${l.discount.toLocaleString('en-IN')}` : '—'}</td>
                              <td className="font-mono text-rose-700">{l.fine ? `+₹ ${l.fine.toLocaleString('en-IN')}` : '—'}</td>
                              <td className="font-mono">₹ {net.toLocaleString('en-IN')}</td>
                              <td className="font-mono text-brand-700">₹ {paid.toLocaleString('en-IN')}</td>
                              <td className={'font-mono ' + (due > 0 ? 'text-rose-700' : 'text-emerald-700')}>
                                ₹ {due.toLocaleString('en-IN')}
                              </td>
                              <td>
                                <span className={
                                  l.status === 'paid' ? 'badge-green' :
                                  l.status === 'partial' ? 'badge-amber' :
                                  l.status === 'overpaid' ? 'badge-blue' :
                                  l.status === 'overdue' ? 'badge-red' :
                                  'badge-slate'
                                }>{l.status}</span>
                              </td>
                              <td>
                                <div className="flex gap-1">
                                  <button
                                    className="btn-ghost btn-sm"
                                    disabled={!canEdit}
                                    title={canEdit ? 'Edit assignment' : 'Cannot edit — payment received'}
                                    onClick={() => onEditEntry(l.id)}
                                  >
                                    <Icon.Edit />
                                  </button>
                                  <button
                                    className="btn-ghost btn-sm text-rose-600"
                                    disabled={!canDelete}
                                    title={canDelete ? 'Delete assignment' : 'Cannot delete — payment received'}
                                    onClick={() => onDeleteEntry(l)}
                                  >
                                    <Icon.Trash />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Recent payments */}
      <div>
        <h4 className="text-xs font-semibold uppercase text-slate-500 mb-1">Recent payments / receipts</h4>
        {payments.length === 0 ? (
          <p className="text-sm text-slate-500">No payments yet.</p>
        ) : (
          <div className="overflow-x-auto rounded border border-slate-200">
            <table className="table">
              <thead>
                <tr>
                  <th>Receipt</th>
                  <th>Date</th>
                  <th>Amount</th>
                  <th>Mode</th>
                  <th>Gateway</th>
                  <th>Allocations</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {payments.slice(0, 8).map((p) => (
                  <tr key={p.id}>
                    <td className="font-mono text-xs">{p.receiptNo}</td>
                    <td className="text-xs">{formatDate(p.paidOn, db.settings.dateFormat)}</td>
                    <td className="font-mono">₹ {p.amount.toLocaleString('en-IN')}</td>
                    <td><span className="badge-blue uppercase">{p.mode}</span></td>
                    <td className="text-xs">{p.gateway ?? '—'}</td>
                    <td className="text-xs">{p.allocations.length} item(s)</td>
                    <td><span className={
                      p.status === 'success' ? 'badge-green' :
                      p.status === 'pending' ? 'badge-amber' :
                      p.status === 'failed' ? 'badge-red' :
                      'badge-slate'
                    }>{p.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* All ledger entries (full) */}
      <div>
        <h4 className="text-xs font-semibold uppercase text-slate-500 mb-1">All ledger entries ({ledger.length})</h4>
        {ledger.length === 0 ? (
          <p className="text-sm text-slate-500">No ledger entries yet.</p>
        ) : (
          <div className="overflow-x-auto rounded border border-slate-200">
            <table className="table">
              <thead>
                <tr>
                  <th>Description</th>
                  <th>Due</th>
                  <th>Amount</th>
                  <th>Disc.</th>
                  <th>Fine</th>
                  <th>Paid</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {ledger.map((l) => {
                  const canEdit = isLedgerEditable(l)
                  const canDelete = isLedgerDeletable(l, payments)
                  return (
                    <tr key={l.id}>
                      <td className="text-sm">{l.description}</td>
                      <td className="text-xs">{formatDate(l.dueDate, db.settings.dateFormat)}</td>
                      <td className="font-mono">₹ {l.amount.toLocaleString('en-IN')}</td>
                      <td className="font-mono text-emerald-700">{l.discount ? `−₹ ${l.discount.toLocaleString('en-IN')}` : '—'}</td>
                      <td className="font-mono text-rose-700">{l.fine ? `+₹ ${l.fine.toLocaleString('en-IN')}` : '—'}</td>
                      <td className="font-mono">₹ {l.paid.toLocaleString('en-IN')}</td>
                      <td>
                        <span className={
                          l.status === 'paid' ? 'badge-green' :
                          l.status === 'partial' ? 'badge-amber' :
                          l.status === 'overpaid' ? 'badge-blue' :
                          l.status === 'overdue' ? 'badge-red' :
                          'badge-slate'
                        }>{l.status}</span>
                      </td>
                      <td>
                        <div className="flex gap-1">
                          <button
                            className="btn-ghost btn-sm"
                            disabled={!canEdit}
                            title={canEdit ? 'Edit' : 'Cannot edit — payment received'}
                            onClick={() => onEditEntry(l.id)}
                          >
                            <Icon.Edit />
                          </button>
                          <button
                            className="btn-ghost btn-sm text-rose-600"
                            disabled={!canDelete}
                            title={canDelete ? 'Delete' : 'Cannot delete — payment received'}
                            onClick={() => onDeleteEntry(l)}
                          >
                            <Icon.Trash />
                          </button>
                        </div>
                      </td>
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

function DocumentsTab({ student }: { student: Student }) {
  if (student.documents.length === 0) {
    return (
      <p className="text-sm text-slate-500">
        No documents uploaded. Use the <strong>Edit</strong> button to add Birth Certificate, Aadhaar, TC, photo etc.
      </p>
    )
  }
  return (
    <ul className="grid grid-cols-1 md:grid-cols-2 gap-2">
      {student.documents.map((d) => (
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
            <div className="text-[10px] text-slate-400">
              {fileSize(d.size)} · uploaded {new Date(d.uploadedAt).toLocaleDateString()}
            </div>
          </div>
          <a className="btn-ghost btn-sm" href={d.dataUrl} download={d.name}>
            <Icon.Export />
          </a>
        </li>
      ))}
    </ul>
  )
}

function HistoryTab({ student }: { student: Student }) {
  return (
    <div className="text-sm text-slate-600 grid grid-cols-1 md:grid-cols-2 gap-3">
      <KV label="Created at" value={new Date(student.createdAt).toLocaleString()} />
      <KV label="Created by" value={student.createdBy ?? '—'} />
      <KV label="Last updated" value={new Date(student.updatedAt).toLocaleString()} />
      <KV label="Updated by" value={student.updatedBy ?? '—'} />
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

function StudentTimetableTab({ student }: { student: Student }) {
  const db = useDB()
  // Auto-load this student's class/section timetable for the active session
  const active = useActiveSession()
  const periods = useMemo(
    () => (active ? db.periods.filter((p) => p.sessionId === active.id && p.isActive).sort((a, b) => a.displayOrder - b.displayOrder) : []),
    [db.periods, active],
  )
  const workingDaySet = useMemo(() => {
    if (!active) return new Set<string>()
    const map = new Map<string, boolean>()
    db.workingDays.filter((w) => w.sessionId === active.id).forEach((w) => map.set(w.day, w.isWorking))
    // default all true
    ;['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].forEach((d) => {
      if (!map.has(d)) map.set(d, d !== 'sun')
    })
    return new Set(Array.from(map.entries()).filter(([_, v]) => v).map(([k]) => k))
  }, [db.workingDays, active])
  const days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
  const subjects = useMemo(() => (active ? db.subjects.filter((s) => s.sessionId === active.id) : []), [db.subjects, active])
  const teachingStaff = useMemo(() => db.staff.filter((s) => s.status === 'active'), [db.staff])
  const rooms = useMemo(() => (active ? db.rooms.filter((r) => r.sessionId === active.id) : []), [db.rooms, active])
  const cls = db.classes.find((c) => c.id === student.classId)
  const sec = db.sections.find((s) => s.id === student.sectionId)
  const entries = useMemo(
    () =>
      active
        ? db.timetable.filter(
            (e) => e.sessionId === active.id && e.classId === student.classId && e.sectionId === student.sectionId,
          )
        : [],
    [db.timetable, active, student.classId, student.sectionId],
  )
  const grid = new Map<string, any>()
  entries.forEach((e) => grid.set(`${e.day}__${e.periodId}`, e))
  const dayLabels: Record<string, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' }
  const visibleDays = days.filter((d) => workingDaySet.has(d))
  const todayYmd = useMemo(() => toYMD(new Date()), [])
  const todayDayIdx = new Date().getDay() // 0=Sun
  const todayDay = (['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][todayDayIdx]) as
    | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'

  // Today's classes for this student, with the *effective* teacher resolved
  // (i.e. substitute applied if one is set for today).
  const todayClasses = useMemo(() => {
    if (!active) return []
    return entries
      .filter((e) => e.day === todayDay)
      .map((e) => {
        const resolved = resolveTeacherForDate(db, e, todayYmd)
        return { entry: e, resolved }
      })
      .sort((a, b) => {
        const pa = periods.find((p) => p.id === a.entry.periodId)?.displayOrder ?? 99
        const pb = periods.find((p) => p.id === b.entry.periodId)?.displayOrder ?? 99
        return pa - pb
      })
  }, [entries, todayDay, todayYmd, db, active, periods])

  return (
    <div className="space-y-3">
      <div className="rounded border border-slate-200 bg-slate-50/60 p-3 text-sm">
        <div className="text-[10px] uppercase text-slate-500">Auto-loaded for</div>
        <div className="font-medium">{cls?.name ?? '—'} / Section {sec?.name ?? '—'}</div>
        <div className="text-xs text-slate-500">{active?.name ?? '—'}</div>
      </div>

      {/* Today's classes (effective teacher w/ substitute resolution) */}
      <div className="rounded border border-slate-200 p-3 bg-white">
        <h3 className="text-sm font-semibold text-slate-700 mb-2">
          Today · {dayLabels[todayDay]} · {todayYmd}
        </h3>
        {todayClasses.length === 0 ? (
          <p className="text-sm text-slate-500">No classes scheduled for today.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
            {todayClasses.map(({ entry: e, resolved }) => {
              const p = periods.find((pp) => pp.id === e.periodId)
              const subj = subjects.find((s) => s.id === e.subjectId)
              const tch = resolved.teacherId ? teachingStaff.find((t) => t.id === resolved.teacherId) : null
              const origTch = e.teacherId ? teachingStaff.find((t) => t.id === e.teacherId) : null
              const room = rooms.find((r) => r.id === e.roomId)
              if (p?.type !== 'teaching') return null
              return (
                <div
                  key={e.id}
                  className={
                    'rounded border p-2 ' +
                    (resolved.isSubstitute
                      ? 'border-amber-300 bg-amber-50'
                      : 'border-slate-200 bg-white')
                  }
                >
                  <div className="font-mono text-[10px] text-slate-500">
                    {p.startTime}–{p.endTime} · {p.name}
                  </div>
                  <div className="font-semibold text-slate-800">{subj?.name ?? '—'}</div>
                  <div className="text-slate-600">
                    {tch ? `${tch.firstName} ${tch.lastName}` : '— no teacher —'}
                  </div>
                  {resolved.isSubstitute && (
                    <div className="text-amber-700 mt-0.5">
                      ⤳ Substitute (orig: {origTch ? `${origTch.firstName} ${origTch.lastName}` : '—'})
                    </div>
                  )}
                  {room && <div className="text-violet-600">📍 {room.name}</div>}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {entries.length === 0 ? (
        <p className="text-sm text-slate-500">
          No timetable configured for this class/section yet.{' '}
          <a className="text-brand-600 hover:underline" href="/academics/timetable">
            Configure now
          </a>
          .
        </p>
      ) : (
        <div className="overflow-x-auto rounded border border-slate-200">
          <table className="table">
            <thead>
              <tr>
                <th className="bg-slate-50">Day</th>
                {periods.map((p) => (
                  <th key={p.id} className={p.type === 'teaching' ? '' : 'bg-amber-50'}>
                    <div className="text-xs">
                      <div className="font-semibold">{p.name}</div>
                      <div className="text-slate-400 font-normal">{p.startTime}–{p.endTime}</div>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleDays.map((d) => (
                <tr key={d}>
                  <td className="font-medium text-sm bg-slate-50">{dayLabels[d]}</td>
                  {periods.map((p) => {
                    if (p.type !== 'teaching') {
                      return <td key={p.id} className="bg-amber-50 text-center text-xs text-amber-700 font-medium">{p.name.toUpperCase()}</td>
                    }
                    const cell = grid.get(`${d}__${p.id}`)
                    const subj = cell?.subjectId ? subjects.find((s) => s.id === cell.subjectId) : null
                    const tch = cell?.teacherId ? teachingStaff.find((t) => t.id === cell.teacherId) : null
                    const room = cell?.roomId ? rooms.find((r) => r.id === cell.roomId) : null
                    return (
                      <td key={p.id} className="align-top">
                        {cell ? (
                          <div className="text-xs">
                            <div className="font-semibold">{subj?.name ?? '—'}</div>
                            {tch && <div className="text-slate-600">{tch.firstName} {tch.lastName}</div>}
                            {room && <div className="text-violet-600">📍 {room.name}</div>}
                          </div>
                        ) : <span className="text-slate-300 text-xs">—</span>}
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
  )
}

function PrintableProfile({ student, clsName, secName, sessionName, settings }: any) {
  return (
    <div>
      <h1 style={{ fontSize: 22, fontWeight: 700 }}>{settings.name}</h1>
      <p style={{ fontSize: 12 }}>
        {settings.address.line1}, {settings.address.city}, {settings.address.state} — {settings.address.pincode}
      </p>
      <h2 style={{ fontSize: 18, fontWeight: 600, marginTop: 12 }}>Student Profile</h2>
      <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 8 }}>
        <tbody>
          <RowPrint k="Admission No" v={student.admissionNo} />
          <RowPrint k="Name" v={fullName(student)} />
          <RowPrint k="Class / Section" v={`${clsName} / ${secName}`} />
          <RowPrint k="Roll" v={student.rollNo?.toString() ?? '—'} />
          <RowPrint k="DOB" v={formatDate(student.dob, settings.dateFormat)} />
          <RowPrint k="Gender" v={capitalize(student.gender)} />
          <RowPrint k="Blood group" v={student.bloodGroup ?? '—'} />
          <RowPrint k="Session" v={sessionName} />
          <RowPrint k="Admission date" v={formatDate(student.admissionDate, settings.dateFormat)} />
          <RowPrint k="Father / Guardian" v={student.primaryGuardian.name} />
          <RowPrint k="Guardian phone" v={student.primaryGuardian.phone} />
          <RowPrint
            k="Address"
            v={`${student.address.line1}, ${student.address.city}, ${student.address.state} - ${student.address.pincode}`}
          />
        </tbody>
      </table>
    </div>
  )
}

function RowPrint({ k, v }: { k: string; v: string }) {
  return (
    <tr>
      <td style={{ border: '1px solid #cbd5e1', padding: '6px 8px', fontSize: 12, fontWeight: 600, width: '35%' }}>
        {k}
      </td>
      <td style={{ border: '1px solid #cbd5e1', padding: '6px 8px', fontSize: 12 }}>{v}</td>
    </tr>
  )
}
