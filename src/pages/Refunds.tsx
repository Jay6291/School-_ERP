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
import { fullName, formatDate, downloadCsv } from '@/utils/format'
import { toINR, dueAmount } from '@/utils/fee'
import { printElement } from '@/utils/print'
import type {
  FeeRefund,
  FeeRefundMethod,
  FeeRefundStatus,
  FeePayment,
  Student,
  DB,
} from '@/types'

const STATUSES: { value: FeeRefundStatus; label: string; color: string }[] = [
  { value: 'pending', label: 'Pending', color: 'badge-amber' },
  { value: 'approved', label: 'Approved', color: 'badge-blue' },
  { value: 'processed', label: 'Processed', color: 'badge-green' },
  { value: 'rejected', label: 'Rejected', color: 'badge-red' },
]

const METHODS: { value: FeeRefundMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'dd', label: 'Demand Draft' },
]

interface Form {
  id?: string
  studentId: string
  paymentId: string
  ledgerEntryIds: string[]
  amount: number
  reason: string
  method: FeeRefundMethod
  reference: string
  notes: string
}

const empty = (): Form => ({
  studentId: '',
  paymentId: '',
  ledgerEntryIds: [],
  amount: 0,
  reason: '',
  method: 'cash',
  reference: '',
  notes: '',
})

export default function RefundsPage() {
  const db = useDB()
  const active = useActiveSession()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()
  const [form, setForm] = useState<Form>(empty())
  const [open, setOpen] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [del, setDel] = useState<FeeRefund | null>(null)
  const [review, setReview] = useState<{ refund: FeeRefund; decision: 'approved' | 'rejected' | 'processed'; txnRef: string; processedOn: string } | null>(null)
  const [printable, setPrintable] = useState<FeeRefund | null>(null)
  const [filter, setFilter] = useState<{ status: '' | FeeRefundStatus; studentId: string; search: string }>({
    status: '',
    studentId: '',
    search: '',
  })

  const refunds = (db.refunds ?? []) as FeeRefund[]

  const sessionStudents = useMemo(
    () => (active ? db.students.filter((s) => s.sessionId === active.id) : []),
    [db.students, active],
  )

  // Student info + payments + non-zero outstanding ledger for the selected student
  const student = useMemo<Student | null>(
    () => (form.studentId ? db.students.find((s) => s.id === form.studentId) ?? null : null),
    [db.students, form.studentId],
  )
  const studentPayments = useMemo(() => {
    if (!active || !form.studentId) return [] as FeePayment[]
    return db.feePayments
      .filter((p) => p.studentId === form.studentId && p.sessionId === active.id && p.status === 'success')
      .sort((a, b) => b.paidOn.localeCompare(a.paidOn))
  }, [db.feePayments, active, form.studentId])
  const studentLedger = useMemo(() => {
    if (!active || !form.studentId) return []
    return db.feeLedger
      .filter((l) => l.studentId === form.studentId && l.sessionId === active.id)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
  }, [db.feeLedger, active, form.studentId])
  const payment = useMemo(() => (form.paymentId ? db.feePayments.find((p) => p.id === form.paymentId) ?? null : null), [db.feePayments, form.paymentId])

  // Max refundable cap (paid total minus already-refunded-for-this-payment)
  const maxRefundable = useMemo(() => {
    if (payment) {
      const already = refunds
        .filter((r) => r.paymentId === payment.id && r.status !== 'rejected')
        .reduce((s, r) => s + r.amount, 0)
      return Math.max(0, payment.amount - already)
    }
    if (student && active) {
      const paid = db.feePayments
        .filter((p) => p.studentId === student.id && p.sessionId === active.id && p.status === 'success')
        .reduce((s, p) => s + p.amount, 0)
      const already = refunds
        .filter((r) => r.studentId === student.id && r.status !== 'rejected')
        .reduce((s, r) => s + r.amount, 0)
      return Math.max(0, paid - already)
    }
    return 0
  }, [payment, student, active, db.feePayments, refunds])

  const visible = useMemo(() => {
    return refunds
      .filter((r) => (active ? r.sessionId === active.id : true))
      .filter((r) => (filter.status ? r.status === filter.status : true))
      .filter((r) => (filter.studentId ? r.studentId === filter.studentId : true))
      .filter((r) => {
        if (!filter.search.trim()) return true
        const q = filter.search.toLowerCase()
        const s = db.students.find((x) => x.id === r.studentId)
        return (
          r.refundNo.toLowerCase().includes(q) ||
          r.reason.toLowerCase().includes(q) ||
          (s ? fullName(s).toLowerCase().includes(q) : false) ||
          (s?.admissionNo.toLowerCase().includes(q) ?? false) ||
          (r.reference ?? '').toLowerCase().includes(q)
        )
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }, [refunds, active, filter, db.students])

  const counts = useMemo(() => {
    const c = { pending: 0, approved: 0, processed: 0, rejected: 0, total: 0 }
    visible.forEach((r) => {
      c[r.status] += 1
      c.total += r.amount
    })
    return c
  }, [visible])

  function openCreate() {
    if (!active) {
      toast.push('No active session', 'error')
      return
    }
    if (sessionStudents.length === 0) {
      toast.push('No active students in this session', 'error')
      return
    }
    setForm({ ...empty(), studentId: sessionStudents[0].id })
    setErrors({})
    setOpen(true)
  }
  useEffect(() => {
    // Auto-pick first student once students are loaded
    if (!form.studentId && sessionStudents[0]) {
      setForm((f) => ({ ...f, studentId: sessionStudents[0].id }))
    }
  }, [form.studentId, sessionStudents])

  function openEdit(r: FeeRefund) {
    setForm({
      id: r.id,
      studentId: r.studentId,
      paymentId: r.paymentId ?? '',
      ledgerEntryIds: [...r.ledgerEntryIds],
      amount: r.amount,
      reason: r.reason,
      method: r.method,
      reference: r.reference ?? '',
      notes: r.notes ?? '',
    })
    setErrors({})
    setOpen(true)
  }

  function validate(): boolean {
    const e: Record<string, string> = {}
    if (!form.studentId) e.studentId = 'Required'
    if (form.amount <= 0) e.amount = 'Must be > 0'
    if (form.amount > maxRefundable) e.amount = `Exceeds refundable (${toINR(maxRefundable).toLocaleString('en-IN')})`
    if (!form.reason.trim()) e.reason = 'Required'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  function save() {
    if (!active || !student || !validate()) return
    if (form.id) {
      const existing = refunds.find((r) => r.id === form.id)
      // Only allowed while pending; once approved/processed the record is locked.
      if (existing && existing.status !== 'pending') {
        toast.push('Cannot edit a non-pending refund.', 'error')
        return
      }
      store.setState((s: DB) => ({
        ...s,
        refunds: s.refunds!.map((r) =>
          r.id === form.id
            ? {
                ...r,
                paymentId: form.paymentId || undefined,
                ledgerEntryIds: form.ledgerEntryIds,
                amount: toINR(form.amount),
                reason: form.reason.trim(),
                method: form.method,
                reference: form.reference.trim() || undefined,
                notes: form.notes.trim() || undefined,
                updatedAt: nowISO(),
              }
            : r,
        ),
      }))
      audit.log(
        {
          action: 'update',
          entity: 'refund',
          entityId: form.id,
          entityLabel: existing?.refundNo,
          description: `Updated refund request ₹ ${toINR(form.amount).toLocaleString('en-IN')} for ${fullName(student)}`,
          before: existing,
        },
        user,
      )
      toast.push('Refund updated', 'success')
    } else {
      const counter = (db.refunds?.length ?? 0) + 1
      const refundNo = `RFN-${String(counter).padStart(5, '0')}`
      const id = uid('rfn')
      const newRefund: FeeRefund = {
        id,
        refundNo,
        sessionId: active.id,
        studentId: student.id,
        paymentId: form.paymentId || undefined,
        ledgerEntryIds: form.ledgerEntryIds,
        amount: toINR(form.amount),
        reason: form.reason.trim(),
        method: form.method,
        status: 'pending',
        reference: form.reference.trim() || undefined,
        notes: form.notes.trim() || undefined,
        createdAt: nowISO(),
        updatedAt: nowISO(),
        createdBy: user?.id,
      }
      store.setState((s: DB) => ({ ...s, refunds: [newRefund, ...(s.refunds ?? [])] }))
      audit.log(
        {
          action: 'create',
          entity: 'refund',
          entityId: id,
          entityLabel: refundNo,
          description: `Requested refund ₹ ${newRefund.amount.toLocaleString('en-IN')} for ${fullName(student)} — ${refundNo}`,
        },
        user,
      )
      toast.push(`Refund ${refundNo} filed`, 'success')
    }
    setOpen(false)
  }

  function handleDelete() {
    if (!del) return
    if (del.status === 'processed') {
      toast.push('Cannot delete a processed refund — it has been disbursed.', 'error')
      return
    }
    store.setState((s: DB) => ({ ...s, refunds: (s.refunds ?? []).filter((r) => r.id !== del.id) }))
    audit.log(
      {
        action: 'delete',
        entity: 'refund',
        entityId: del.id,
        entityLabel: del.refundNo,
        description: `Deleted refund ${del.refundNo} (₹ ${del.amount.toLocaleString('en-IN')})`,
        before: del,
      },
      user,
    )
    toast.push('Refund deleted', 'success')
  }

  function reviewRefund() {
    if (!review) return
    const { refund, decision, txnRef, processedOn } = review
    if (decision === 'processed' && !processedOn) {
      toast.push('Pick a processed date', 'error')
      return
    }
    if ((decision === 'approved' || decision === 'processed') && refund.status === 'rejected') {
      toast.push('Cannot approve/reprocess a rejected refund. File a new one.', 'error')
      return
    }
    if (decision === 'processed' && refund.status === 'pending') {
      toast.push('Approve the refund first before processing it.', 'error')
      return
    }
    const updates: Partial<FeeRefund> = {
      status: decision,
      updatedAt: nowISO(),
    }
    if (decision === 'approved' || decision === 'processed') {
      updates.approvedBy = user?.id
      updates.approvedByName = user?.name
      updates.approvedAt = nowISO()
      if (txnRef.trim()) updates.reference = txnRef.trim()
    }
    if (decision === 'processed') {
      updates.processedOn = processedOn
    }
    store.setState((s: DB) => ({
      ...s,
      refunds: s.refunds!.map((r) => (r.id === refund.id ? { ...r, ...updates } : r)),
    }))
    audit.log(
      {
        action: decision === 'rejected' ? 'update' : 'update',
        entity: 'refund',
        entityId: refund.id,
        entityLabel: refund.refundNo,
        description:
          decision === 'approved'
            ? `Approved refund ${refund.refundNo} (₹ ${refund.amount.toLocaleString('en-IN')})`
            : decision === 'processed'
            ? `Processed refund ${refund.refundNo} via ${refund.method}${txnRef ? ` (ref ${txnRef})` : ''}`
            : `Rejected refund ${refund.refundNo}`,
      },
      user,
    )
    toast.push(`Refund ${decision}`, 'success')
    setReview(null)
  }

  function exportCsv() {
    const rows: (string | number)[][] = [
      ['Refund No', 'Created', 'Status', 'Student', 'Adm No', 'Amount', 'Method', 'Reference', 'Reason', 'Processed On'],
      ...visible.map((r) => {
        const s = db.students.find((x) => x.id === r.studentId)
        return [
          r.refundNo,
          r.createdAt.slice(0, 10),
          r.status,
          s ? fullName(s) : '—',
          s?.admissionNo ?? '—',
          r.amount,
          r.method,
          r.reference ?? '',
          r.reason,
          r.processedOn ?? '',
        ]
      }),
    ]
    downloadCsv(`refunds-${new Date().toISOString().slice(0, 10)}.csv`, rows)
    toast.push(`Exported ${visible.length} record(s)`, 'success')
  }

  return (
    <Layout
      title="Fee Refunds"
      subtitle={`Track, approve and process refunds — students · ${active?.name ?? '—'}`}
      actions={
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={exportCsv} disabled={!visible.length}>
            <Icon.Export /> Export
          </button>
          <button className="btn-primary" onClick={openCreate} disabled={!active}>
            <Icon.Plus /> New Refund
          </button>
        </div>
      }
    >
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <div className="stat-card text-left">
          <div>
            <div className="stat-label">Pending</div>
            <div className="stat-value">{counts.pending}</div>
            <div className="stat-sub">awaiting approval</div>
          </div>
          <div className="h-10 w-10 rounded bg-amber-50 text-amber-700 flex items-center justify-center"><Icon.Session /></div>
        </div>
        <div className="stat-card text-left">
          <div>
            <div className="stat-label">Approved</div>
            <div className="stat-value">{counts.approved}</div>
            <div className="stat-sub">ready to disburse</div>
          </div>
          <div className="h-10 w-10 rounded bg-sky-50 text-sky-700 flex items-center justify-center"><Icon.Check /></div>
        </div>
        <div className="stat-card text-left">
          <div>
            <div className="stat-label">Processed</div>
            <div className="stat-value">{counts.processed}</div>
            <div className="stat-sub">disbursed</div>
          </div>
          <div className="h-10 w-10 rounded bg-emerald-50 text-emerald-700 flex items-center justify-center"><Icon.Export /></div>
        </div>
        <div className="stat-card text-left">
          <div>
            <div className="stat-label">Total value</div>
            <div className="stat-value">₹ {counts.total.toLocaleString('en-IN')}</div>
            <div className="stat-sub">{counts.rejected} rejected</div>
          </div>
          <div className="h-10 w-10 rounded bg-violet-50 text-violet-700 flex items-center justify-center"><Icon.Book /></div>
        </div>
      </div>

      <div className="card mb-4 card-pad">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[200px]">
            <label className="label">Search</label>
            <input className="input" value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} placeholder="Refund no / student / reason / reference" />
          </div>
          <div>
            <label className="label">Status</label>
            <select className="input" value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value as any })}>
              <option value="">All</option>
              {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Student</label>
            <select className="input" value={filter.studentId} onChange={(e) => setFilter({ ...filter, studentId: e.target.value })}>
              <option value="">All</option>
              {sessionStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.firstName} {s.lastName} ({s.admissionNo})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="card card-pad">
        <DataTable
          rows={visible}
          columns={[
            {
              key: 'no',
              header: 'Refund No',
              render: (r) => (
                <div>
                  <div className="font-mono text-sm">{r.refundNo}</div>
                  <div className="text-xs text-slate-500">{formatDate(r.createdAt.slice(0, 10), db.settings.dateFormat)}</div>
                </div>
              ),
            },
            {
              key: 'student',
              header: 'Student',
              render: (r) => {
                const s = db.students.find((x) => x.id === r.studentId)
                if (!s) return <span className="text-slate-400">—</span>
                return (
                  <div>
                    <div className="font-medium">{fullName(s)}</div>
                    <div className="text-xs text-slate-500">{s.admissionNo}</div>
                  </div>
                )
              },
            },
            { key: 'amount', header: 'Amount', width: '120px', render: (r) => <span className="font-mono">₹ {r.amount.toLocaleString('en-IN')}</span> },
            { key: 'method', header: 'Method', width: '120px', render: (r) => <span className="capitalize">{r.method.replace('_', ' ')}</span> },
            { key: 'reason', header: 'Reason', render: (r) => <div className="text-sm text-slate-700 max-w-[260px] truncate" title={r.reason}>{r.reason}</div> },
            {
              key: 'status',
              header: 'Status',
              width: '120px',
              render: (r) => <span className={'badge ' + (STATUSES.find((s) => s.value === r.status)?.color ?? 'badge-slate')}>{STATUSES.find((s) => s.value === r.status)?.label ?? r.status}</span>,
            },
            { key: 'processed', header: 'Processed', width: '120px', render: (r) => r.processedOn ? <span className="text-sm">{formatDate(r.processedOn, db.settings.dateFormat)}</span> : <span className="text-slate-400">—</span> },
            {
              key: 'actions',
              header: 'Actions',
              width: '320px',
              render: (r) => (
                <div className="flex flex-wrap gap-1">
                  <button className="btn-secondary btn-sm" onClick={() => setPrintable(r)} title="View / Print slip">
                    <Icon.Edit /> View
                  </button>
                  {r.status === 'pending' && (
                    <>
                      <button className="btn-primary btn-sm" onClick={() => setReview({ refund: r, decision: 'approved', txnRef: r.reference ?? '', processedOn: r.processedOn ?? new Date().toISOString().slice(0, 10) })}>
                        Approve
                      </button>
                      <button className="btn-danger btn-sm" onClick={() => setReview({ refund: r, decision: 'rejected', txnRef: '', processedOn: '' })}>
                        Reject
                      </button>
                    </>
                  )}
                  {r.status === 'approved' && (
                    <button
                      className="btn-primary btn-sm"
                      onClick={() => setReview({ refund: r, decision: 'processed', txnRef: r.reference ?? '', processedOn: r.processedOn ?? new Date().toISOString().slice(0, 10) })}
                    >
                      Mark processed
                    </button>
                  )}
                  <button className="btn-secondary btn-sm" onClick={() => openEdit(r)}><Icon.Edit /></button>
                  <button className="btn-danger btn-sm" onClick={() => setDel(r)}><Icon.Trash /></button>
                </div>
              ),
            },
          ]}
          empty={
            <div className="text-center py-6">
              <p className="text-sm text-slate-500 mb-3">No refunds yet for this session.</p>
              <button className="btn-primary" onClick={openCreate}><Icon.Plus /> File the first refund</button>
            </div>
          }
        />
      </div>

      {/* Create / Edit modal */}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={form.id ? 'Edit Refund Request' : 'New Refund Request'}
        size="lg"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={save}>{form.id ? 'Update' : 'Submit'}</button>
          </>
        }
      >
        <div className="space-y-3">
          <FormSection title="Student & payment">
            <Field label="Student" required error={errors.studentId} htmlFor="rf1">
              <Select id="rf1" value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value, paymentId: '' })}>
                <option value="">Select student</option>
                {sessionStudents.map((s) => (
                  <option key={s.id} value={s.id}>{s.firstName} {s.lastName} ({s.admissionNo})</option>
                ))}
              </Select>
            </Field>
            <Field label="Linked payment (optional)" hint="Pick the original payment being refunded, or leave blank for a general refund">
              <Select id="rf2" value={form.paymentId} onChange={(e) => setForm({ ...form, paymentId: e.target.value })}>
                <option value="">— None —</option>
                {studentPayments.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.receiptNo} · {p.paidOn} · ₹ {p.amount.toLocaleString('en-IN')} ({p.mode})
                  </option>
                ))}
              </Select>
            </Field>
            <div className="md:col-span-2 text-xs text-slate-500">
              Refundable cap for this student: <b>₹ {maxRefundable.toLocaleString('en-IN')}</b>
              {payment ? ` (after deducting earlier refunds for ${payment.receiptNo})` : ' (paid total minus earlier refunds)'}
            </div>
          </FormSection>

          <FormSection title="Refund">
            <Field label="Amount (₹)" required error={errors.amount} htmlFor="rf3">
              <TextInput id="rf3" type="number" min={0} step={1} value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} />
            </Field>
            <Field label="Method" htmlFor="rf4">
              <Select id="rf4" value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value as FeeRefundMethod })}>
                {METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </Select>
            </Field>
            <Field label="Reference (optional)" hint="Cheque no / UPI txn id / DD no">
              <TextInput value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
            </Field>
            <div className="md:col-span-3">
              <Field label="Reason" required error={errors.reason}>
                <TextArea value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Why is the refund being issued?" />
              </Field>
            </div>
            <div className="md:col-span-3">
              <Field label="Notes (optional)">
                <TextArea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              </Field>
            </div>
          </FormSection>

          {student && (
            <details className="text-xs text-slate-500">
              <summary className="cursor-pointer">Show outstanding ledger for {fullName(student)}</summary>
              <ul className="mt-2 space-y-1 max-h-40 overflow-y-auto">
                {studentLedger.length === 0 ? <li>No ledger entries.</li> : studentLedger.map((l) => {
                  const due = dueAmount(l.amount, l.discount, l.concession, l.fine, l.paid)
                  return (
                    <li key={l.id} className="flex items-center justify-between gap-2 border-b border-slate-100 py-1">
                      <span className="truncate">{l.description}</span>
                      <span className="font-mono text-slate-700">₹ {due.toLocaleString('en-IN')}</span>
                    </li>
                  )
                })}
              </ul>
            </details>
          )}
        </div>
      </Modal>

      {/* Review modal */}
      <Modal
        open={!!review}
        onClose={() => setReview(null)}
        title={review?.decision === 'approved' ? 'Approve Refund' : review?.decision === 'processed' ? 'Mark as Processed' : 'Reject Refund'}
        size="md"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setReview(null)}>Cancel</button>
            <button
              className={review?.decision === 'rejected' ? 'btn-danger' : 'btn-primary'}
              onClick={reviewRefund}
            >
              {review?.decision === 'approved' ? 'Approve' : review?.decision === 'processed' ? 'Mark processed' : 'Reject'}
            </button>
          </>
        }
      >
        {review && (
          <div className="space-y-3 text-sm">
            <div>
              <span className="text-slate-500">Refund:</span>{' '}
              <span className="font-mono font-medium">{review.refund.refundNo}</span>
            </div>
            <div>
              <span className="text-slate-500">Student:</span>{' '}
              <span className="font-medium">
                {(() => {
                  const s = db.students.find((x) => x.id === review.refund.studentId)
                  return s ? fullName(s) : '—'
                })()}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Amount:</span>{' '}
              <span className="font-mono font-medium">₹ {review.refund.amount.toLocaleString('en-IN')}</span>
            </div>
            <div>
              <span className="text-slate-500">Method:</span>{' '}
              <span className="capitalize">{review.refund.method.replace('_', ' ')}</span>
            </div>
            {review.decision !== 'rejected' && (
              <Field label="Reference / Transaction id" hint="Cheque no, UPI txn id, etc.">
                <TextInput value={review.txnRef} onChange={(e) => setReview({ ...review, txnRef: e.target.value })} />
              </Field>
            )}
            {review.decision === 'processed' && (
              <Field label="Processed on" required>
                <TextInput type="date" value={review.processedOn} onChange={(e) => setReview({ ...review, processedOn: e.target.value })} />
              </Field>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!del}
        onClose={() => setDel(null)}
        onConfirm={handleDelete}
        title="Delete refund?"
        message={del ? `${del.refundNo} (₹ ${del.amount.toLocaleString('en-IN')}) will be removed. Processed refunds cannot be deleted.` : ''}
        danger
        confirmText="Delete"
      />

      <Modal
        open={!!printable}
        onClose={() => setPrintable(null)}
        title="Refund Voucher"
        size="lg"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setPrintable(null)}>Close</button>
            <button
              className="btn-primary"
              onClick={() => {
                printElement('refund-voucher-printable', 'Refund Voucher')
              }}
            >
              <Icon.Export /> Print
            </button>
          </>
        }
      >
        {printable && <RefundVoucher refund={printable} db={db} />}
      </Modal>
    </Layout>
  )
}

function RefundVoucher({ refund, db }: { refund: FeeRefund; db: DB }) {
  const s = db.students.find((x) => x.id === refund.studentId)
  return (
    <div id="refund-voucher-printable" className="bg-white p-4 text-slate-900">
      <div className="text-center border-b border-slate-300 pb-2 mb-3">
        <div className="text-lg font-bold">{db.settings.name}</div>
        <div className="text-sm text-slate-600">Refund Voucher</div>
      </div>
      <table className="w-full text-sm">
        <tbody>
          <tr><td className="text-slate-500 py-1 w-32">Voucher No</td><td className="py-1 font-mono font-medium">{refund.refundNo}</td></tr>
          <tr><td className="text-slate-500 py-1">Date</td><td className="py-1">{formatDate(refund.createdAt.slice(0, 10), db.settings.dateFormat)}</td></tr>
          <tr><td className="text-slate-500 py-1">Student</td><td className="py-1">{s ? `${fullName(s)} (${s.admissionNo})` : '—'}</td></tr>
          {s && (
            <tr>
              <td className="text-slate-500 py-1">Class</td>
              <td className="py-1">
                {db.classes.find((c) => c.id === s.classId)?.name} / {db.sections.find((x) => x.id === s.sectionId)?.name}
              </td>
            </tr>
          )}
          <tr><td className="text-slate-500 py-1">Amount</td><td className="py-1 font-mono font-bold">₹ {refund.amount.toLocaleString('en-IN')}</td></tr>
          <tr><td className="text-slate-500 py-1">Method</td><td className="py-1 capitalize">{refund.method.replace('_', ' ')}</td></tr>
          {refund.reference && <tr><td className="text-slate-500 py-1">Reference</td><td className="py-1">{refund.reference}</td></tr>}
          {refund.paymentId && (
            <tr>
              <td className="text-slate-500 py-1">Against receipt</td>
              <td className="py-1 font-mono">{db.feePayments.find((p) => p.id === refund.paymentId)?.receiptNo ?? '—'}</td>
            </tr>
          )}
          <tr><td className="text-slate-500 py-1">Status</td><td className="py-1 capitalize font-medium">{refund.status}</td></tr>
          {refund.processedOn && <tr><td className="text-slate-500 py-1">Processed on</td><td className="py-1">{formatDate(refund.processedOn, db.settings.dateFormat)}</td></tr>}
        </tbody>
      </table>
      <div className="mt-3">
        <div className="text-slate-500 text-xs mb-1">Reason</div>
        <div className="p-2 border border-slate-200 rounded text-sm">{refund.reason}</div>
      </div>
      <div className="grid grid-cols-3 gap-6 mt-6 text-sm">
        <div><div className="border-t border-slate-300 pt-1">Requested by</div></div>
        <div><div className="border-t border-slate-300 pt-1">Accountant</div></div>
        <div><div className="border-t border-slate-300 pt-1">Principal</div></div>
      </div>
    </div>
  )
}
