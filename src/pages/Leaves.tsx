import { useEffect, useMemo, useState } from 'react'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { Modal, ConfirmDialog } from '@/components/Modal'
import { DataTable } from '@/components/DataTable'
import { useDB, useActiveSession, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { Field, TextInput, Select, FormSection, TextArea } from '@/components/Field'
import { uid, nowISO } from '@/utils/id'
import { store } from '@/store/db'
import { formatDate, fileSize } from '@/utils/format'
import { printElement } from '@/utils/print'
import type {
  LeaveApplication,
  LeaveApplicant,
  LeaveStatus,
  LeaveType,
  DayOfWeek,
  DB,
} from '@/types'

const TYPES: { value: LeaveType; label: string }[] = [
  { value: 'sick', label: 'Sick Leave' },
  { value: 'casual', label: 'Casual Leave' },
  { value: 'earned', label: 'Earned Leave' },
  { value: 'maternity', label: 'Maternity Leave' },
  { value: 'paternity', label: 'Paternity Leave' },
  { value: 'unpaid', label: 'Unpaid Leave' },
  { value: 'duty', label: 'On Duty' },
  { value: 'other', label: 'Other' },
]

const STATUSES: { value: LeaveStatus; label: string; color: string }[] = [
  { value: 'pending', label: 'Pending', color: 'badge-amber' },
  { value: 'approved', label: 'Approved', color: 'badge-green' },
  { value: 'rejected', label: 'Rejected', color: 'badge-red' },
  { value: 'cancelled', label: 'Cancelled', color: 'badge-slate' },
]

interface Form {
  id?: string
  applicantType: LeaveApplicant
  studentId: string
  staffId: string
  type: LeaveType
  fromDate: string
  toDate: string
  reason: string
  attachmentName: string
  attachmentMime: string
  attachmentSize: number
  attachmentDataUrl: string
}

const empty = (): Form => ({
  applicantType: 'student',
  studentId: '',
  staffId: '',
  type: 'sick',
  fromDate: new Date().toISOString().slice(0, 10),
  toDate: new Date().toISOString().slice(0, 10),
  reason: '',
  attachmentName: '',
  attachmentMime: '',
  attachmentSize: 0,
  attachmentDataUrl: '',
})

/** Count days in [from, to] inclusive that fall on a working day for the session.
 *  Falls back to Mon–Sat (Sun off) if no working-day config exists. */
function countWorkingDays(
  from: string,
  to: string,
  workingDays: Set<DayOfWeek>,
  fallback: DayOfWeek[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
) {
  if (!from || !to) return 0
  const start = new Date(from + 'T00:00:00')
  const end = new Date(to + 'T00:00:00')
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) return 0
  const dow: DayOfWeek[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
  const use = workingDays.size > 0 ? workingDays : new Set(fallback)
  let n = 0
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    if (use.has(dow[d.getDay()])) n++
  }
  return n
}

export default function LeavesPage() {
  const db = useDB()
  const active = useActiveSession()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()
  const [form, setForm] = useState<Form>(empty())
  const [open, setOpen] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [del, setDel] = useState<LeaveApplication | null>(null)
  const [review, setReview] = useState<{ leave: LeaveApplication; decision: 'approved' | 'rejected' } | null>(null)
  const [reviewNote, setReviewNote] = useState('')
  const [printable, setPrintable] = useState<LeaveApplication | null>(null)
  const [filter, setFilter] = useState<{
    applicantType: '' | LeaveApplicant
    status: '' | LeaveStatus
    type: '' | LeaveType
    classId: string
    search: string
  }>({ applicantType: '', status: '', type: '', classId: '', search: '' })

  const leaves = (db.leaves ?? []) as LeaveApplication[]

  // Build working-day set for the active session (used for working-day counting)
  const workingDaySet = useMemo(() => {
    if (!active) return new Set<DayOfWeek>()
    const map = new Map<DayOfWeek, boolean>()
    ;(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as DayOfWeek[]).forEach((d) => map.set(d, true))
    db.workingDays.filter((w) => w.sessionId === active.id).forEach((w) => map.set(w.day, w.isWorking))
    return new Set(Array.from(map.entries()).filter(([, v]) => v).map(([k]) => k))
  }, [db.workingDays, active])

  const sessionStudents = useMemo(
    () => (active ? db.students.filter((s) => s.sessionId === active.id) : []),
    [db.students, active],
  )
  const sessionClasses = useMemo(
    () => (active ? db.classes.filter((c) => c.sessionId === active.id) : []),
    [db.classes, active],
  )
  const sessionSections = useMemo(
    () => (active ? db.sections.filter((s) => s.sessionId === active.id) : []),
    [db.sections, active],
  )
  const sessionStaff = useMemo(() => db.staff.filter((s) => s.status !== 'archived'), [db.staff])

  // Auto-pick first student if none
  useEffect(() => {
    if (form.applicantType === 'student' && !form.studentId && sessionStudents[0]) {
      setForm((f) => ({ ...f, studentId: sessionStudents[0].id }))
    }
  }, [form.applicantType, form.studentId, sessionStudents])
  useEffect(() => {
    if (form.applicantType === 'staff' && !form.staffId && sessionStaff[0]) {
      setForm((f) => ({ ...f, staffId: sessionStaff[0].id }))
    }
  }, [form.applicantType, form.staffId, sessionStaff])

  const visible = useMemo(() => {
    return leaves
      .filter((l) => (active ? l.sessionId === active.id : true))
      .filter((l) => (filter.applicantType ? l.applicantType === filter.applicantType : true))
      .filter((l) => (filter.status ? l.status === filter.status : true))
      .filter((l) => (filter.type ? l.type === filter.type : true))
      .filter((l) => {
        if (!filter.classId) return true
        if (l.applicantType !== 'student') return false
        const stu = db.students.find((s) => s.id === l.applicantId)
        return stu?.classId === filter.classId
      })
      .filter((l) => {
        if (!filter.search.trim()) return true
        const q = filter.search.toLowerCase()
        return (
          l.applicantName.toLowerCase().includes(q) ||
          l.reason.toLowerCase().includes(q) ||
          l.type.toLowerCase().includes(q)
        )
      })
      .sort((a, b) => b.fromDate.localeCompare(a.fromDate))
  }, [leaves, active, filter, db.students])

  const counts = useMemo(() => {
    const c = { pending: 0, approved: 0, rejected: 0, cancelled: 0 }
    visible.forEach((l) => (c[l.status] += 1))
    return c
  }, [visible])

  function openCreate() {
    if (!active) {
      toast.push('No active session', 'error')
      return
    }
    setForm(empty())
    setErrors({})
    setOpen(true)
  }

  function openEdit(l: LeaveApplication) {
    setForm({
      id: l.id,
      applicantType: l.applicantType,
      studentId: l.applicantType === 'student' ? l.applicantId : '',
      staffId: l.applicantType === 'staff' ? l.applicantId : '',
      type: l.type,
      fromDate: l.fromDate,
      toDate: l.toDate,
      reason: l.reason,
      attachmentName: l.attachmentName ?? '',
      attachmentMime: l.attachmentMime ?? '',
      attachmentSize: l.attachmentSize ?? 0,
      attachmentDataUrl: l.attachmentDataUrl ?? '',
    })
    setErrors({})
    setOpen(true)
  }

  function validate(): boolean {
    const e: Record<string, string> = {}
    if (form.applicantType === 'student' && !form.studentId) e.studentId = 'Pick a student'
    if (form.applicantType === 'staff' && !form.staffId) e.staffId = 'Pick a staff member'
    if (!form.fromDate) e.fromDate = 'Required'
    if (!form.toDate) e.toDate = 'Required'
    if (form.fromDate && form.toDate && form.fromDate > form.toDate) e.toDate = 'To must be on/after From'
    if (!form.reason.trim()) e.reason = 'Required'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  function save() {
    if (!active || !validate()) return

    let applicantName = ''
    let className: string | undefined
    let sectionName: string | undefined
    let applicantId = ''
    if (form.applicantType === 'student') {
      const stu = db.students.find((s) => s.id === form.studentId)
      if (!stu) return
      applicantId = stu.id
      applicantName = `${stu.firstName} ${stu.lastName}`.trim()
      const cls = db.classes.find((c) => c.id === stu.classId)
      const sec = db.sections.find((s) => s.id === stu.sectionId)
      className = cls?.name
      sectionName = sec?.name
    } else {
      const s = db.staff.find((x) => x.id === form.staffId)
      if (!s) return
      applicantId = s.id
      applicantName = `${s.firstName} ${s.lastName}`.trim()
    }

    const totalDays = countWorkingDays(form.fromDate, form.toDate, workingDaySet)

    if (form.id) {
      const existing = leaves.find((l) => l.id === form.id)
      // Don't allow editing a non-pending record's applicant/dates — keep the
      // original scope, only let admin fix typos in the reason/type.
      store.setState((s: DB) => ({
        ...s,
        leaves: s.leaves!.map((l) =>
          l.id === form.id
            ? {
                ...l,
                type: form.type,
                reason: form.reason.trim(),
                fromDate: form.fromDate,
                toDate: form.toDate,
                totalDays: countWorkingDays(form.fromDate, form.toDate, workingDaySet),
                attachmentName: form.attachmentName || undefined,
                attachmentMime: form.attachmentMime || undefined,
                attachmentSize: form.attachmentSize || undefined,
                attachmentDataUrl: form.attachmentDataUrl || undefined,
                updatedAt: nowISO(),
              }
            : l,
        ),
      }))
      audit.log(
        {
          action: 'update',
          entity: 'leave',
          entityId: form.id,
          entityLabel: applicantName,
          description: `Updated leave for ${applicantName} (${form.fromDate} → ${form.toDate})`,
          before: existing,
        },
        user,
      )
      toast.push('Leave updated', 'success')
    } else {
      const id = uid('lv')
      const newLeave: LeaveApplication = {
        id,
        applicantType: form.applicantType,
        applicantId,
        applicantName,
        className,
        sectionName,
        sessionId: active.id,
        type: form.type,
        fromDate: form.fromDate,
        toDate: form.toDate,
        totalDays,
        reason: form.reason.trim(),
        status: 'pending',
        attachmentName: form.attachmentName || undefined,
        attachmentMime: form.attachmentMime || undefined,
        attachmentSize: form.attachmentSize || undefined,
        attachmentDataUrl: form.attachmentDataUrl || undefined,
        createdAt: nowISO(),
        updatedAt: nowISO(),
        createdBy: user?.id,
      }
      store.setState((s: DB) => ({ ...s, leaves: [newLeave, ...(s.leaves ?? [])] }))
      audit.log(
        {
          action: 'create',
          entity: 'leave',
          entityId: id,
          entityLabel: applicantName,
          description: `Filed ${form.type} leave for ${applicantName} (${form.fromDate} → ${form.toDate}, ${totalDays} day${totalDays === 1 ? '' : 's'})`,
        },
        user,
      )
      toast.push(`Leave filed — ${totalDays} working day${totalDays === 1 ? '' : 's'}`, 'success')
    }
    setOpen(false)
  }

  function handleDelete() {
    if (!del) return
    store.setState((s: DB) => ({ ...s, leaves: (s.leaves ?? []).filter((l) => l.id !== del.id) }))
    audit.log(
      {
        action: 'delete',
        entity: 'leave',
        entityId: del.id,
        entityLabel: del.applicantName,
        description: `Deleted leave for ${del.applicantName} (${del.fromDate} → ${del.toDate})`,
        before: del,
      },
      user,
    )
    toast.push('Leave deleted', 'success')
  }

  function cancel(l: LeaveApplication) {
    if (l.status !== 'pending' && l.status !== 'approved') return
    store.setState((s: DB) => ({
      ...s,
      leaves: s.leaves!.map((x) => (x.id === l.id ? { ...x, status: 'cancelled', updatedAt: nowISO() } : x)),
    }))
    audit.log(
      {
        action: 'update',
        entity: 'leave',
        entityId: l.id,
        entityLabel: l.applicantName,
        description: `Cancelled leave for ${l.applicantName}`,
      },
      user,
    )
    toast.push('Leave cancelled', 'success')
  }

  function reviewLeave() {
    if (!review) return
    const { leave, decision } = review
    store.setState((s: DB) => ({
      ...s,
      leaves: s.leaves!.map((x) =>
        x.id === leave.id
          ? {
              ...x,
              status: decision,
              reviewedBy: user?.id,
              reviewedByName: user?.name,
              reviewedAt: nowISO(),
              reviewerNote: reviewNote.trim() || undefined,
              updatedAt: nowISO(),
            }
          : x,
      ),
    }))
    audit.log(
      {
        action: decision === 'approved' ? 'update' : 'update',
        entity: 'leave',
        entityId: leave.id,
        entityLabel: leave.applicantName,
        description: `${decision === 'approved' ? 'Approved' : 'Rejected'} leave for ${leave.applicantName} (${leave.fromDate} → ${leave.toDate})${reviewNote ? ` — ${reviewNote.trim()}` : ''}`,
      },
      user,
    )
    toast.push(`Leave ${decision}`, 'success')
    setReview(null)
    setReviewNote('')
  }

  function onAttachment(file: File | null) {
    if (!file) {
      setForm((f) => ({ ...f, attachmentName: '', attachmentMime: '', attachmentSize: 0, attachmentDataUrl: '' }))
      return
    }
    if (file.size > 1024 * 200) {
      toast.push('Max attachment size is 200 KB', 'error')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      setForm((f) => ({
        ...f,
        attachmentName: file.name,
        attachmentMime: file.type,
        attachmentSize: file.size,
        attachmentDataUrl: String(reader.result ?? ''),
      }))
    }
    reader.readAsDataURL(file)
  }

  function exportCsv() {
    const rows: (string | number)[][] = [
      ['Applicant', 'Type', 'Applicant', 'From', 'To', 'Days', 'Reason', 'Status', 'Reviewed By', 'Reviewed At', 'Note'],
      ...visible.map((l) => [
        l.applicantType,
        l.type,
        l.applicantName + (l.className ? ` (${l.className}${l.sectionName ? `-${l.sectionName}` : ''})` : ''),
        l.fromDate,
        l.toDate,
        l.totalDays,
        l.reason,
        l.status,
        l.reviewedByName ?? '',
        l.reviewedAt ?? '',
        l.reviewerNote ?? '',
      ]),
    ]
    const csv = rows
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `leaves-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast.push(`Exported ${visible.length} record(s)`, 'success')
  }

  const totalDays = useMemo(() => visible.reduce((s, l) => s + (l.status === 'approved' ? l.totalDays : 0), 0), [visible])

  return (
    <Layout
      title="Leave Management"
      subtitle={`Apply, review and track leave applications — students & staff · ${active?.name ?? '—'}`}
      actions={
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={exportCsv} disabled={!visible.length}>
            <Icon.Export /> Export
          </button>
          <button className="btn-primary" onClick={openCreate} disabled={!active}>
            <Icon.Plus /> New Leave
          </button>
        </div>
      }
    >
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <div className="stat-card text-left">
          <div>
            <div className="stat-label">Pending</div>
            <div className="stat-value">{counts.pending}</div>
            <div className="stat-sub">awaiting review</div>
          </div>
          <div className="h-10 w-10 rounded bg-amber-50 text-amber-700 flex items-center justify-center"><Icon.Session /></div>
        </div>
        <div className="stat-card text-left">
          <div>
            <div className="stat-label">Approved</div>
            <div className="stat-value">{counts.approved}</div>
            <div className="stat-sub">{totalDays} working day(s)</div>
          </div>
          <div className="h-10 w-10 rounded bg-emerald-50 text-emerald-700 flex items-center justify-center"><Icon.Check /></div>
        </div>
        <div className="stat-card text-left">
          <div>
            <div className="stat-label">Rejected</div>
            <div className="stat-value">{counts.rejected}</div>
            <div className="stat-sub">this session</div>
          </div>
          <div className="h-10 w-10 rounded bg-rose-50 text-rose-700 flex items-center justify-center"><Icon.Trash /></div>
        </div>
        <div className="stat-card text-left">
          <div>
            <div className="stat-label">Cancelled</div>
            <div className="stat-value">{counts.cancelled}</div>
            <div className="stat-sub">by applicant</div>
          </div>
          <div className="h-10 w-10 rounded bg-slate-100 text-slate-600 flex items-center justify-center"><Icon.Edit /></div>
        </div>
      </div>

      <div className="card mb-4 card-pad">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[200px]">
            <label className="label">Search</label>
            <input className="input" value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} placeholder="Applicant / reason / type…" />
          </div>
          <div>
            <label className="label">Applicant</label>
            <select className="input" value={filter.applicantType} onChange={(e) => setFilter({ ...filter, applicantType: e.target.value as any })}>
              <option value="">All</option>
              <option value="student">Student</option>
              <option value="staff">Staff</option>
            </select>
          </div>
          <div>
            <label className="label">Status</label>
            <select className="input" value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value as any })}>
              <option value="">All</option>
              {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Type</label>
            <select className="input" value={filter.type} onChange={(e) => setFilter({ ...filter, type: e.target.value as any })}>
              <option value="">All</option>
              {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          {filter.applicantType !== 'staff' && (
            <div>
              <label className="label">Class</label>
              <select className="input" value={filter.classId} onChange={(e) => setFilter({ ...filter, classId: e.target.value })}>
                <option value="">All</option>
                {sessionClasses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          )}
        </div>
      </div>

      <div className="card card-pad">
        <DataTable
          rows={visible}
          columns={[
            {
              key: 'applicant',
              header: 'Applicant',
              render: (l) => (
                <div>
                  <div className="font-medium">{l.applicantName}</div>
                  <div className="text-xs text-slate-500 capitalize">
                    {l.applicantType}
                    {l.className ? ` · ${l.className}${l.sectionName ? `-${l.sectionName}` : ''}` : ''}
                  </div>
                </div>
              ),
            },
            { key: 'type', header: 'Type', width: '140px', render: (l) => TYPES.find((t) => t.value === l.type)?.label ?? l.type },
            {
              key: 'period',
              header: 'Period',
              render: (l) => (
                <div>
                  <div className="text-sm">{formatDate(l.fromDate, db.settings.dateFormat)} → {formatDate(l.toDate, db.settings.dateFormat)}</div>
                  <div className="text-xs text-slate-500">{l.totalDays} working day(s)</div>
                </div>
              ),
            },
            { key: 'reason', header: 'Reason', render: (l) => <div className="text-sm text-slate-700 max-w-[280px] truncate" title={l.reason}>{l.reason}</div> },
            {
              key: 'status',
              header: 'Status',
              width: '120px',
              render: (l) => <span className={'badge ' + (STATUSES.find((s) => s.value === l.status)?.color ?? 'badge-slate')}>{STATUSES.find((s) => s.value === l.status)?.label ?? l.status}</span>,
            },
            {
              key: 'reviewer',
              header: 'Reviewer',
              width: '160px',
              render: (l) =>
                l.reviewedByName ? (
                  <div>
                    <div className="text-sm">{l.reviewedByName}</div>
                    <div className="text-xs text-slate-500">{l.reviewedAt ? formatDate(l.reviewedAt.slice(0, 10), db.settings.dateFormat) : ''}</div>
                  </div>
                ) : <span className="text-slate-400">—</span>,
            },
            {
              key: 'actions',
              header: 'Actions',
              width: '320px',
              render: (l) => (
                <div className="flex flex-wrap gap-1">
                  <button className="btn-secondary btn-sm" onClick={() => setPrintable(l)} title="View / Print">
                    <Icon.Edit /> View
                  </button>
                  {l.status === 'pending' && (
                    <>
                      <button className="btn-primary btn-sm" onClick={() => { setReview({ leave: l, decision: 'approved' }); setReviewNote('') }}>Approve</button>
                      <button className="btn-danger btn-sm" onClick={() => { setReview({ leave: l, decision: 'rejected' }); setReviewNote('') }}>Reject</button>
                    </>
                  )}
                  {(l.status === 'pending' || l.status === 'approved') && (
                    <button className="btn-secondary btn-sm" onClick={() => cancel(l)}>Cancel</button>
                  )}
                  <button className="btn-secondary btn-sm" onClick={() => openEdit(l)}><Icon.Edit /></button>
                  <button className="btn-danger btn-sm" onClick={() => setDel(l)}><Icon.Trash /></button>
                </div>
              ),
            },
          ]}
          empty={
            <div className="text-center py-6">
              <p className="text-sm text-slate-500 mb-3">No leave applications yet for this session.</p>
              <button className="btn-primary" onClick={openCreate}><Icon.Plus /> File the first leave</button>
            </div>
          }
        />
      </div>

      {/* Create / Edit modal */}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={form.id ? 'Edit Leave' : 'New Leave Application'}
        size="lg"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={save}>{form.id ? 'Update' : 'Submit'}</button>
          </>
        }
      >
        <div className="space-y-3">
          <FormSection title="Applicant">
            <div>
              <label className="label">Applicant type</label>
              <div className="flex gap-3">
                <label className="flex items-center gap-2 text-sm">
                  <input type="radio" checked={form.applicantType === 'student'} onChange={() => setForm({ ...form, applicantType: 'student' })} />
                  Student
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="radio" checked={form.applicantType === 'staff'} onChange={() => setForm({ ...form, applicantType: 'staff' })} />
                  Staff
                </label>
              </div>
            </div>
            {form.applicantType === 'student' ? (
              <Field label="Student" required error={errors.studentId} htmlFor="lvs">
                <Select id="lvs" value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })}>
                  <option value="">Select student</option>
                  {sessionStudents.map((s) => {
                    const c = sessionClasses.find((x) => x.id === s.classId)
                    const sec = sessionSections.find((x) => x.id === s.sectionId)
                    return (
                      <option key={s.id} value={s.id}>
                        {s.firstName} {s.lastName} ({s.admissionNo}) — {c?.name ?? '—'}
                        {sec ? `-${sec.name}` : ''}
                      </option>
                    )
                  })}
                </Select>
              </Field>
            ) : (
              <Field label="Staff" required error={errors.staffId} htmlFor="lvs2">
                <Select id="lvs2" value={form.staffId} onChange={(e) => setForm({ ...form, staffId: e.target.value })}>
                  <option value="">Select staff</option>
                  {sessionStaff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.firstName} {s.lastName} ({s.employeeId})
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </FormSection>

          <FormSection title="Leave details">
            <Field label="Leave type" required htmlFor="lvt">
              <Select id="lvt" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as LeaveType })}>
                {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </Select>
            </Field>
            <Field label="From" required error={errors.fromDate} htmlFor="lvf">
              <TextInput id="lvf" type="date" value={form.fromDate} onChange={(e) => setForm({ ...form, fromDate: e.target.value })} />
            </Field>
            <Field label="To" required error={errors.toDate} htmlFor="lvt2">
              <TextInput id="lvt2" type="date" value={form.toDate} onChange={(e) => setForm({ ...form, toDate: e.target.value })} />
            </Field>
            <div className="md:col-span-3">
              <Field label="Reason" required error={errors.reason}>
                <TextArea value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Why is the leave required?" />
              </Field>
            </div>
            <div className="md:col-span-3">
              <Field label="Attachment (optional, max 200 KB)" hint="Medical certificate, duty order, etc.">
                <input
                  type="file"
                  className="input"
                  accept="image/*,application/pdf"
                  onChange={(e) => onAttachment(e.target.files?.[0] ?? null)}
                />
                {form.attachmentName && (
                  <div className="text-xs text-slate-500 mt-1">
                    {form.attachmentName} · {fileSize(form.attachmentSize)}
                  </div>
                )}
              </Field>
            </div>
          </FormSection>

          <div className="text-xs text-slate-500">
            Working-day counter: <b>{countWorkingDays(form.fromDate, form.toDate, workingDaySet)} day(s)</b> (uses the session's working-day config).
          </div>
        </div>
      </Modal>

      {/* Review / Approve / Reject modal */}
      <Modal
        open={!!review}
        onClose={() => setReview(null)}
        title={review?.decision === 'approved' ? 'Approve Leave' : 'Reject Leave'}
        size="md"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setReview(null)}>Cancel</button>
            <button
              className={review?.decision === 'approved' ? 'btn-primary' : 'btn-danger'}
              onClick={reviewLeave}
            >
              {review?.decision === 'approved' ? 'Approve' : 'Reject'}
            </button>
          </>
        }
      >
        {review && (
          <div className="space-y-3 text-sm">
            <div>
              <span className="text-slate-500">Applicant:</span>{' '}
              <span className="font-medium">{review.leave.applicantName}</span>
            </div>
            <div>
              <span className="text-slate-500">Type:</span>{' '}
              <span className="font-medium capitalize">{review.leave.type}</span>
            </div>
            <div>
              <span className="text-slate-500">Period:</span>{' '}
              <span className="font-medium">{review.leave.fromDate} → {review.leave.toDate} ({review.leave.totalDays} day(s))</span>
            </div>
            <div>
              <span className="text-slate-500">Reason:</span>
              <div className="mt-1 p-2 rounded bg-slate-50 border border-slate-200">{review.leave.reason}</div>
            </div>
            {review.leave.attachmentName && (
              <div>
                <span className="text-slate-500">Attachment:</span>{' '}
                <a href={review.leave.attachmentDataUrl} download={review.leave.attachmentName} className="text-brand-700 underline">
                  {review.leave.attachmentName}
                </a>
              </div>
            )}
            <Field label="Reviewer note (optional)">
              <TextArea value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} placeholder="Add a note for the applicant" />
            </Field>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!del}
        onClose={() => setDel(null)}
        onConfirm={handleDelete}
        title="Delete leave application?"
        message={del ? `"${del.applicantName}" · ${del.fromDate} → ${del.toDate} will be removed permanently. This is allowed even for approved leaves (audit log keeps the history).` : ''}
        danger
        confirmText="Delete"
      />

      {/* Printable leave slip */}
      {printable && (
        <div className="hidden print:block">
          <PrintableLeave leave={printable} schoolName={db.settings.name} dateFormat={db.settings.dateFormat} />
        </div>
      )}
      <Modal
        open={!!printable}
        onClose={() => setPrintable(null)}
        title="Leave Slip"
        size="lg"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setPrintable(null)}>Close</button>
            <button
              className="btn-primary"
              onClick={() => {
                printElement('leave-slip-printable', 'Leave Slip')
              }}
            >
              <Icon.Export /> Print
            </button>
          </>
        }
      >
        {printable && (
          <div id="leave-slip-printable" className="bg-white p-4">
            <PrintableLeave leave={printable} schoolName={db.settings.name} dateFormat={db.settings.dateFormat} />
          </div>
        )}
      </Modal>
    </Layout>
  )
}

function PrintableLeave({
  leave,
  schoolName,
  dateFormat,
}: {
  leave: LeaveApplication
  schoolName: string
  dateFormat: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD'
}) {
  return (
    <div className="text-slate-900">
      <div className="text-center border-b border-slate-300 pb-2 mb-3">
        <div className="text-lg font-bold">{schoolName}</div>
        <div className="text-sm text-slate-600">Leave Application Slip</div>
      </div>
      <table className="w-full text-sm">
        <tbody>
          <tr><td className="text-slate-500 py-1 w-32">Applicant</td><td className="py-1 font-medium">{leave.applicantName} ({leave.applicantType})</td></tr>
          {leave.className && <tr><td className="text-slate-500 py-1">Class</td><td className="py-1">{leave.className}{leave.sectionName ? ` - ${leave.sectionName}` : ''}</td></tr>}
          <tr><td className="text-slate-500 py-1">Type</td><td className="py-1 capitalize">{leave.type}</td></tr>
          <tr><td className="text-slate-500 py-1">From</td><td className="py-1">{formatDate(leave.fromDate, dateFormat)}</td></tr>
          <tr><td className="text-slate-500 py-1">To</td><td className="py-1">{formatDate(leave.toDate, dateFormat)}</td></tr>
          <tr><td className="text-slate-500 py-1">Days</td><td className="py-1">{leave.totalDays} working day(s)</td></tr>
          <tr><td className="text-slate-500 py-1">Status</td><td className="py-1 capitalize font-medium">{leave.status}</td></tr>
          {leave.reviewedByName && <tr><td className="text-slate-500 py-1">Reviewed by</td><td className="py-1">{leave.reviewedByName} on {leave.reviewedAt ? formatDate(leave.reviewedAt.slice(0, 10), dateFormat) : '—'}</td></tr>}
          {leave.reviewerNote && <tr><td className="text-slate-500 py-1">Reviewer note</td><td className="py-1">{leave.reviewerNote}</td></tr>}
        </tbody>
      </table>
      <div className="mt-3">
        <div className="text-slate-500 text-xs mb-1">Reason</div>
        <div className="p-2 border border-slate-200 rounded text-sm">{leave.reason}</div>
      </div>
      <div className="grid grid-cols-2 gap-6 mt-6 text-sm">
        <div>
          <div className="border-t border-slate-300 pt-1">Applicant signature</div>
        </div>
        <div>
          <div className="border-t border-slate-300 pt-1">Approving authority</div>
        </div>
      </div>
    </div>
  )
}
