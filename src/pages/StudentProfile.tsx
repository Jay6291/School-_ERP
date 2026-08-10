import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Layout } from '@/components/Layout'
import { Breadcrumb } from '@/components/Breadcrumb'
import { Icon } from '@/components/Icons'
import { useDB, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { ConfirmDialog } from '@/components/Modal'
import { fullName, formatDate, calcAge, fileSize } from '@/utils/format'
import { printElement } from '@/utils/print'
import { nowISO } from '@/utils/id'
import type { Student, StudentStatus, DB } from '@/types'
import { store } from '@/store/db'

type Tab = 'overview' | 'family' | 'fees' | 'documents' | 'history' | 'audit'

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
    store.setState((s: DB) => ({ ...s, students: s.students.filter((x) => x.id !== student!.id) }))
    audit.log(
      {
        action: 'delete',
        entity: 'student',
        entityId: student!.id,
        entityLabel: student!.admissionNo,
        description: `Permanently deleted student ${student!.admissionNo}`,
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
            <button className="btn-primary btn-sm" onClick={() => navigate(`/fees/collect?student=${student.id}`)}>
              <Icon.Plus /> Collect Fee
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
          {(['overview', 'family', 'fees', 'documents', 'history', 'audit'] as Tab[]).map((t) => (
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
          {tab === 'fees' && <FeesTab student={student} />}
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
    </Layout>
  )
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

function FeesTab({ student }: { student: Student }) {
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

  const totals = useMemo(() => {
    return ledger.reduce(
      (acc, l) => {
        const net = l.amount - l.discount - l.concession + l.fine
        acc.amount += l.amount
        acc.discount += l.discount
        acc.paid += l.paid
        acc.outstanding += Math.max(0, net - l.paid)
        return acc
      },
      { amount: 0, discount: 0, paid: 0, outstanding: 0 },
    )
  }, [ledger])

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Tile label="Total billed" value={`₹ ${totals.amount.toLocaleString('en-IN')}`} />
        <Tile label="Discount" value={`₹ ${totals.discount.toLocaleString('en-IN')}`} accent="text-emerald-700" />
        <Tile label="Paid" value={`₹ ${totals.paid.toLocaleString('en-IN')}`} accent="text-brand-700" />
        <Tile label="Outstanding" value={`₹ ${totals.outstanding.toLocaleString('en-IN')}`} accent={totals.outstanding > 0 ? 'text-rose-700' : 'text-emerald-700'} />
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary btn-sm" onClick={() => navigate(`/fees/collect?student=${student.id}`)}>
          <Icon.Plus /> Collect Fee
        </button>
        <button className="btn-secondary btn-sm" onClick={() => navigate(`/fees/ledger?student=${student.id}`)}>
          <Icon.Book /> Full Ledger
        </button>
        <button className="btn-secondary btn-sm" onClick={() => navigate(`/fees/online`)}>
          <Icon.Session /> Online Pay
        </button>
      </div>
      <div>
        <h4 className="text-xs font-semibold uppercase text-slate-500 mb-1">Recent dues</h4>
        {ledger.length === 0 ? (
          <p className="text-sm text-slate-500">No ledger entries yet.</p>
        ) : (
          <table className="table">
            <thead><tr><th>Description</th><th>Due</th><th>Amount</th><th>Discount</th><th>Fine</th><th>Paid</th><th>Status</th></tr></thead>
            <tbody>
              {ledger.slice(0, 6).map((l) => (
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
                      'badge-slate'
                    }>{l.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div>
        <h4 className="text-xs font-semibold uppercase text-slate-500 mb-1">Recent payments</h4>
        {payments.length === 0 ? (
          <p className="text-sm text-slate-500">No payments yet.</p>
        ) : (
          <table className="table">
            <thead><tr><th>Receipt</th><th>Date</th><th>Amount</th><th>Mode</th><th>Gateway</th><th>Status</th></tr></thead>
            <tbody>
              {payments.slice(0, 6).map((p) => (
                <tr key={p.id}>
                  <td className="font-mono text-xs">{p.receiptNo}</td>
                  <td className="text-xs">{formatDate(p.paidOn, db.settings.dateFormat)}</td>
                  <td className="font-mono">₹ {p.amount.toLocaleString('en-IN')}</td>
                  <td><span className="badge-blue uppercase">{p.mode}</span></td>
                  <td className="text-xs">{p.gateway ?? '—'}</td>
                  <td><span className="badge-green">{p.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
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
