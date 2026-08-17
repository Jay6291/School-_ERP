import { useMemo, useState, useEffect } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { Modal } from '@/components/Modal'
import { useDB, useActiveSession, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { Field } from '@/components/Field'
import { AssignFeeModal } from '@/components/AssignFeeModal'
import { uid, nowISO } from '@/utils/id'
import { store } from '@/store/db'
import { fullName, formatDate } from '@/utils/format'
import { printElement, downloadElementAsHtml } from '@/utils/print'
import {
  toINR,
  dueAmount,
  billingMonthLabel,
  computeCollectSummary,
  validateCollectRequest,
  applyCollectPayment,
} from '@/utils/fee'
import type { Student, FeeLedgerEntry, FeePayment, DB } from '@/types'

type Mode = 'cash' | 'card' | 'upi' | 'netbanking' | 'cheque' | 'dd' | 'bank_transfer'

export default function CollectFeePage() {
  const db = useDB()
  const active = useActiveSession()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(params.get('student'))
  const [payOpen, setPayOpen] = useState(false)
  const [assignOpen, setAssignOpen] = useState(false)
  /** Set of selected ledger entry IDs (no per-row amount) */
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [mode, setMode] = useState<Mode>('cash')
  const [txnId, setTxnId] = useState('')
  const [reference, setReference] = useState('')
  const [remark, setRemark] = useState('')
  /** Collect-time discount (₹) applied to the whole selected batch */
  const [collectDiscount, setCollectDiscount] = useState(0)
  /** Collect-time fine (₹) applied to the whole selected batch */
  const [collectFine, setCollectFine] = useState(0)
  /** Amount received from the payer (₹) */
  const [amountReceived, setAmountReceived] = useState(0)
  const [receipt, setReceipt] = useState<FeePayment | null>(null)
  /** Receipt-level summary stored so the receipt modal can show it */
  const [lastSummary, setLastSummary] = useState<{
    totalDue: number
    collectDiscount: number
    collectFine: number
    netPayable: number
    amountReceived: number
    remaining: number
    selectedDescriptions: string[]
  } | null>(null)

  useEffect(() => {
    const sid = params.get('student')
    if (sid) setSelectedId(sid)
  }, [params])

  const filtered = useMemo(() => {
    if (!active) return []
    const q = search.trim().toLowerCase()
    return db.students
      .filter((s) => s.sessionId === active.id)
      .filter((s) =>
        q
          ? s.firstName.toLowerCase().includes(q) ||
            s.lastName.toLowerCase().includes(q) ||
            s.admissionNo.toLowerCase().includes(q) ||
            (s.middleName ?? '').toLowerCase().includes(q) ||
            s.primaryGuardian.phone.includes(q)
          : true,
      )
      .slice(0, 30)
      .sort((a, b) => a.firstName.localeCompare(b.firstName))
  }, [db.students, active, search])

  const student = selectedId ? db.students.find((s) => s.id === selectedId) ?? null : null

  // All non-zero-outstanding ledger entries for the student in the active session
  const studentLedger = useMemo(() => {
    if (!student || !active) return []
    return db.feeLedger
      .filter((l) => l.studentId === student.id && l.sessionId === active.id)
      .filter((l) => l.status === 'due' || l.status === 'partial' || l.status === 'overdue' || l.status === 'overpaid')
      .filter((l) => dueAmount(l.amount, l.discount, l.concession, l.fine, l.paid) > 0)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
  }, [db.feeLedger, student, active])

  const totalOutstanding = useMemo(() => {
    return studentLedger.reduce(
      (s, l) => s + dueAmount(l.amount, l.discount, l.concession, l.fine, l.paid),
      0,
    )
  }, [studentLedger])

  // Selected entries (in order) and their running summary
  const selectedEntries = useMemo(
    () => studentLedger.filter((l) => selectedIds.has(l.id)),
    [studentLedger, selectedIds],
  )

  // Live summary for the pay-modal (recomputed as inputs change)
  const liveSummary = useMemo(
    () => computeCollectSummary(selectedEntries, collectDiscount, collectFine, amountReceived),
    [selectedEntries, collectDiscount, collectFine, amountReceived],
  )

  const liveError = useMemo(
    () => validateCollectRequest(selectedEntries, collectDiscount, collectFine, amountReceived),
    [selectedEntries, collectDiscount, collectFine, amountReceived],
  )

  function startPay() {
    if (selectedIds.size === 0) {
      toast.push('Select at least one due to pay', 'error')
      return
    }
    // Reset modal inputs to a sensible default
    setCollectDiscount(0)
    setCollectFine(0)
    setAmountReceived(liveSummary.netPayable) // default to full payment
    setPayOpen(true)
  }

  function collectPayment() {
    if (!student || !active) return
    if (selectedEntries.length === 0) {
      toast.push('Select at least one due to pay', 'error')
      return
    }
    // Final validation — also enforced at the UI level, but defensive
    const err = validateCollectRequest(selectedEntries, collectDiscount, collectFine, amountReceived)
    if (err) {
      toast.push(err, 'error')
      return
    }
    const received = toINR(amountReceived)
    const disc = toINR(collectDiscount)
    const fine = toINR(collectFine)
    const totalDue = selectedEntries.reduce(
      (s, l) => s + dueAmount(l.amount, l.discount, l.concession, l.fine, l.paid),
      0,
    )
    const netPayable = Math.max(0, totalDue - disc + fine)
    const remaining = Math.max(0, netPayable - received)

    // Apply collect-time distribution (discount + fine + received amount)
    const { updated, allocations, totalAllocated } = applyCollectPayment(
      selectedEntries,
      disc,
      fine,
      received,
    )
    if (totalAllocated !== received) {
      toast.push('Could not allocate amount to selected dues', 'error')
      return
    }

    // Persist updated entries back into the ledger
    const updatedById = new Map(updated.map((u) => [u.id, u]))
    const newLedger = db.feeLedger.map((l) => updatedById.get(l.id) ?? l)

    // Build the receipt
    const counter = db.feeReceiptCounter + 1
    const receiptNo = `${db.settings.feeReceiptPrefix}-${String(counter).padStart(5, '0')}`
    const paymentId = uid('fp')
    const remarkLines: string[] = []
    if (remark.trim()) remarkLines.push(remark.trim())
    if (disc > 0) remarkLines.push(`Collect-time discount: ₹ ${disc.toLocaleString('en-IN')}`)
    if (fine > 0) remarkLines.push(`Collect-time fine: ₹ ${fine.toLocaleString('en-IN')}`)

    const payment: FeePayment = {
      id: paymentId,
      receiptNo,
      sessionId: active.id,
      studentId: student.id,
      amount: received,
      mode,
      status: 'success',
      transactionId: txnId.trim() || undefined,
      reference: reference.trim() || undefined,
      paidOn: new Date().toISOString().slice(0, 10),
      collectorId: user?.id,
      collectorName: user?.name,
      remark: remarkLines.length ? remarkLines.join(' · ') : undefined,
      allocations,
      gateway: mode === 'upi' || mode === 'netbanking' ? 'simulated' : undefined,
      createdAt: nowISO(),
      updatedAt: nowISO(),
    }

    store.setState((s: DB) => ({
      ...s,
      feePayments: [...s.feePayments, payment],
      feeLedger: newLedger,
      feeReceiptCounter: counter,
    }))

    audit.log(
      {
        action: 'create',
        entity: 'fee_payment',
        entityId: payment.id,
        entityLabel: receiptNo,
        description: `Collected ₹ ${received.toLocaleString('en-IN')} from ${fullName(student)} (Net Payable ₹ ${netPayable.toLocaleString('en-IN')}) — ${receiptNo}`,
      },
      user,
    )

    setLastSummary({
      totalDue,
      collectDiscount: disc,
      collectFine: fine,
      netPayable,
      amountReceived: received,
      remaining,
      selectedDescriptions: selectedEntries.map((e) => e.description),
    })
    toast.push(`Payment collected — ${receiptNo}`, 'success')
    setReceipt(payment)
    setPayOpen(false)
    setSelectedIds(new Set())
    setTxnId('')
    setReference('')
    setRemark('')
    setCollectDiscount(0)
    setCollectFine(0)
    setAmountReceived(0)
  }

  function toggleLine(l: FeeLedgerEntry) {
    const remaining = dueAmount(l.amount, l.discount, l.concession, l.fine, l.paid)
    if (remaining <= 0) return
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(l.id)) next.delete(l.id)
      else next.add(l.id)
      return next
    })
  }

  function selectAllDue() {
    const next = new Set<string>()
    studentLedger.forEach((l) => {
      if (dueAmount(l.amount, l.discount, l.concession, l.fine, l.paid) > 0) next.add(l.id)
    })
    setSelectedIds(next)
  }

  function clearSelection() {
    setSelectedIds(new Set())
  }

  // Reset selection when the student changes
  useEffect(() => {
    setSelectedIds(new Set())
  }, [selectedId])

  const cls = student ? db.classes.find((c) => c.id === student.classId) : null
  const sec = student ? db.sections.find((s) => s.id === student.sectionId) : null

  return (
    <Layout
      title="Collect Fee"
      subtitle="Search a student, select dues, apply discount/fine, accept payment, generate receipt."
    >
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Student picker */}
        <div className="card card-pad">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-700">Find Student</h3>
            <span className="text-xs text-slate-500">{filtered.length} results</span>
          </div>
          <div className="relative mb-3">
            <span className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400"><Icon.Search /></span>
            <input
              className="input pl-8"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name, adm no, phone…"
              autoFocus
            />
          </div>
          <ul className="max-h-[60vh] overflow-y-auto -mx-2">
            {filtered.length === 0 ? (
              <li className="px-3 py-2 text-xs text-slate-500">No students match.</li>
            ) : (
              filtered.map((s) => {
                const c = db.classes.find((x) => x.id === s.classId)
                return (
                  <li
                    key={s.id}
                    onClick={() => {
                      setSelectedId(s.id)
                      setParams({ student: s.id })
                    }}
                    className={
                      'mx-2 px-3 py-2 rounded cursor-pointer ' +
                      (selectedId === s.id ? 'bg-brand-50 ring-1 ring-brand-200' : 'hover:bg-slate-50')
                    }
                  >
                    <div className="text-sm font-medium text-slate-900">{fullName(s)}</div>
                    <div className="text-xs text-slate-500">
                      {s.admissionNo} · {c?.name ?? '—'} · {s.primaryGuardian.phone}
                    </div>
                  </li>
                )
              })
            )}
          </ul>
        </div>

        {/* Outstanding + pay */}
        <div className="lg:col-span-2 space-y-4">
          {!student ? (
            <div className="card card-pad text-center text-slate-500">
              <Icon.Students />
              <p className="mt-2 text-sm">Pick a student from the list to see outstanding dues.</p>
            </div>
          ) : (
            <>
              <div className="card card-pad">
                <div className="flex items-start justify-between flex-wrap gap-2">
                  <div>
                    <div className="text-lg font-semibold text-slate-900">{fullName(student)}</div>
                    <div className="text-xs text-slate-500">
                      {student.admissionNo} · {cls?.name ?? '—'} · Section {sec?.name ?? '—'} · {student.primaryGuardian.phone}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-slate-500">Total outstanding</div>
                    <div className={'text-2xl font-semibold ' + (totalOutstanding > 0 ? 'text-rose-700' : 'text-emerald-700')}>
                      ₹ {totalOutstanding.toLocaleString('en-IN')}
                    </div>
                  </div>
                </div>
              </div>

              <div className="card card-pad">
                <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
                  <h3 className="text-sm font-semibold text-slate-700">Outstanding Dues</h3>
                  <div className="flex gap-2">
                    <button className="btn-secondary btn-sm" onClick={selectAllDue}>Select all due</button>
                    <button className="btn-ghost btn-sm" onClick={clearSelection}>Clear</button>
                  </div>
                </div>
                {studentLedger.length === 0 ? (
                  <p className="text-sm text-slate-500">No outstanding dues. 🎉</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="table">
                      <thead>
                        <tr>
                          <th style={{ width: 30 }}></th>
                          <th>Description</th>
                          <th>Due</th>
                          <th>Assigned</th>
                          <th>Disc.</th>
                          <th>Fine</th>
                          <th>Paid</th>
                          <th>Due</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {studentLedger.map((l) => {
                          const remaining = dueAmount(l.amount, l.discount, l.concession, l.fine, l.paid)
                          const isSelected = selectedIds.has(l.id)
                          return (
                            <tr key={l.id} className={isSelected ? 'bg-brand-50/40' : ''}>
                              <td>
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => toggleLine(l)}
                                  disabled={remaining === 0}
                                  className="h-4 w-4 rounded border-slate-300 text-brand-600"
                                />
                              </td>
                              <td>
                                <div className="text-sm font-medium">{l.description}</div>
                                <div className="text-[10px] text-slate-500 font-mono">
                                  {billingMonthLabel(l.billingMonth)} · Due: {formatDate(l.dueDate, db.settings.dateFormat)}
                                </div>
                              </td>
                              <td className="text-xs text-slate-500">{formatDate(l.dueDate, db.settings.dateFormat)}</td>
                              <td className="font-mono">₹ {l.amount.toLocaleString('en-IN')}</td>
                              <td className="font-mono text-emerald-700">{l.discount ? `−₹ ${l.discount.toLocaleString('en-IN')}` : '—'}</td>
                              <td className="font-mono text-rose-700">{l.fine ? `+₹ ${l.fine.toLocaleString('en-IN')}` : '—'}</td>
                              <td className="font-mono">₹ {l.paid.toLocaleString('en-IN')}</td>
                              <td className="font-mono text-rose-700">₹ {remaining.toLocaleString('en-IN')}</td>
                              <td>
                                <span className={
                                  l.status === 'paid' ? 'badge-green' :
                                  l.status === 'partial' ? 'badge-amber' :
                                  l.status === 'overpaid' ? 'badge-blue' :
                                  l.status === 'overdue' ? 'badge-red' :
                                  'badge-slate'
                                }>{l.status}</span>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Selected batch summary */}
              <div className="card card-pad">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <Tile label="Selected dues" value={selectedEntries.length.toString()} />
                    <Tile
                      label="Total Due"
                      value={selectedEntries.length > 0 ? `₹ ${liveSummary.totalDue.toLocaleString('en-IN')}` : '—'}
                      accent="text-slate-800"
                    />
                    <Tile
                      label="Net Payable"
                      value={selectedEntries.length > 0 ? `₹ ${liveSummary.netPayable.toLocaleString('en-IN')}` : '—'}
                      accent="text-brand-700"
                    />
                    <Tile
                      label="Selected"
                      value={selectedEntries.length > 0 ? `₹ ${liveSummary.amountReceived.toLocaleString('en-IN')}` : '—'}
                      accent="text-slate-800"
                    />
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    <button
                      className="btn-secondary"
                      onClick={() => setAssignOpen(true)}
                      title="Assign a new fee head to this student"
                    >
                      <Icon.Plus /> Assign Fee
                    </button>
                    <button
                      className="btn-secondary"
                      onClick={() => navigate(`/fees/ledger?student=${student.id}`)}
                    >
                      <Icon.Book /> Full Ledger
                    </button>
                    <button
                      className="btn-primary"
                      onClick={startPay}
                      disabled={selectedIds.size === 0}
                    >
                      <Icon.Plus />
                      Collect Fee
                    </button>
                  </div>
                </div>
                {selectedEntries.length > 0 && (
                  <div className="mt-3 text-[11px] text-slate-500">
                    {selectedEntries
                      .slice(0, 6)
                      .map((e) => e.description)
                      .join(' · ')}
                    {selectedEntries.length > 6 ? ` · +${selectedEntries.length - 6} more` : ''}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Pay modal — collect-time discount / fine / amount */}
      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="Collect Payment"
        description={student ? `Student: ${fullName(student)}` : undefined}
        size="lg"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setPayOpen(false)}>Cancel</button>
            <button
              className="btn-primary"
              onClick={collectPayment}
              disabled={!!liveError || selectedEntries.length === 0}
            >
              <Icon.Check /> Confirm & Generate Receipt
            </button>
          </>
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Left: payment inputs */}
          <div className="space-y-3">
            <Field label="Payment mode" htmlFor="mode">
              <select
                id="mode"
                className="input"
                value={mode}
                onChange={(e) => setMode(e.target.value as Mode)}
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="netbanking">Net Banking</option>
                <option value="cheque">Cheque</option>
                <option value="dd">Demand Draft</option>
                <option value="bank_transfer">Bank Transfer</option>
              </select>
            </Field>
            <Field label="Transaction ID" hint="UPI ref / cheque no. etc." htmlFor="txn">
              <input id="txn" className="input" value={txnId} onChange={(e) => setTxnId(e.target.value)} />
            </Field>
            <Field label="Reference" htmlFor="ref">
              <input id="ref" className="input" value={reference} onChange={(e) => setReference(e.target.value)} />
            </Field>
            <Field label="Remark" htmlFor="rem">
              <textarea
                id="rem"
                className="input min-h-[60px]"
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
              />
            </Field>
          </div>

          {/* Right: calculation summary */}
          <div className="space-y-2">
            <div className="rounded border border-slate-200 bg-slate-50/60 p-3 space-y-2 text-sm">
              <RowSummary
                k="Total Due"
                v={liveSummary.totalDue}
                help={selectedEntries.length === 0 ? '— select dues on the left' : 'sum of selected remaining dues'}
                muted={selectedEntries.length === 0}
              />
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="label" htmlFor="disc">
                    Discount (₹)
                  </label>
                  <input
                    id="disc"
                    type="number"
                    min={0}
                    step={1}
                    className={
                      'input ' +
                      (collectDiscount > liveSummary.totalDue ? 'input-error' : '')
                    }
                    value={collectDiscount || ''}
                    onChange={(e) => setCollectDiscount(toINR(e.target.value))}
                    placeholder="0"
                  />
                </div>
                <div>
                  <label className="label" htmlFor="fine">
                    Fine (₹)
                  </label>
                  <input
                    id="fine"
                    type="number"
                    min={0}
                    step={1}
                    className="input"
                    value={collectFine || ''}
                    onChange={(e) => setCollectFine(toINR(e.target.value))}
                    placeholder="0"
                  />
                </div>
              </div>
              <RowSummary
                k="Net Payable"
                v={liveSummary.netPayable}
                help="Total Due − Discount + Fine"
                bold
                accent="text-brand-700"
              />
              <div>
                <label className="label" htmlFor="recv">
                  Amount Received (₹) <span className="text-rose-500 ml-1">*</span>
                </label>
                <input
                  id="recv"
                  type="number"
                  min={0}
                  step={1}
                  className={
                    'input font-mono ' +
                    (amountReceived > liveSummary.netPayable ? 'input-error' : '')
                  }
                  value={amountReceived || ''}
                  onChange={(e) => setAmountReceived(toINR(e.target.value))}
                  placeholder="0"
                />
                <p className="mt-1 text-[10px] text-slate-500">
                  Must be &gt; 0 and &le; Net Payable.
                </p>
              </div>
              <RowSummary
                k="Remaining Balance"
                v={liveSummary.remaining}
                help="Net Payable − Amount Received"
                bold
                accent={liveSummary.remaining > 0 ? 'text-rose-700' : 'text-emerald-700'}
              />
              {liveError && (
                <div className="rounded border border-rose-200 bg-rose-50 px-2 py-1.5 text-xs text-rose-700">
                  {liveError}
                </div>
              )}
            </div>
            <div className="rounded border border-slate-200 p-3 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Receipt no.</span>
                <span className="font-mono font-semibold">
                  {db.settings.feeReceiptPrefix}-{String(db.feeReceiptCounter + 1).padStart(5, '0')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Paid on</span>
                <span>
                  {formatDate(new Date().toISOString().slice(0, 10), db.settings.dateFormat)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </Modal>

      {/* Receipt modal */}
      <Modal
        open={!!receipt}
        onClose={() => setReceipt(null)}
        title="Payment Receipt"
        size="md"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setReceipt(null)}>Close</button>
            {receipt && (
              <button
                className="btn-secondary"
                onClick={() =>
                  downloadElementAsHtml(
                    'receipt-' + receipt.id,
                    `Receipt_${receipt.receiptNo}.html`,
                    `Receipt ${receipt.receiptNo}`,
                  )
                }
              >
                <Icon.Export /> Download
              </button>
            )}
            <button
              className="btn-primary"
              onClick={() =>
                receipt && printElement('receipt-' + receipt.id, `Receipt ${receipt.receiptNo}`)
              }
            >
              <Icon.Print /> Print
            </button>
          </>
        }
      >
        {receipt && (
          <ReceiptView
            receipt={receipt}
            db={db}
            student={student!}
            summary={lastSummary}
          />
        )}
      </Modal>

      {receipt && (
        <div className="hidden print:block" id={'receipt-' + receipt.id}>
          <ReceiptView
            receipt={receipt}
            db={db}
            student={student!}
            summary={lastSummary}
          />
        </div>
      )}

      {/* Assign fee shortcut from Collect Fee flow */}
      {student && (
        <AssignFeeModal
          open={assignOpen}
          onClose={() => setAssignOpen(false)}
          studentId={student.id}
        />
      )}
    </Layout>
  )
}

function Tile({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div>
      <div className="text-[10px] uppercase text-slate-500">{label}</div>
      <div className={'font-semibold text-base ' + (accent ?? 'text-slate-800')}>{value}</div>
    </div>
  )
}

function RowSummary({
  k,
  v,
  help,
  bold,
  accent,
  muted,
}: {
  k: string
  v: number
  help?: string
  bold?: boolean
  accent?: string
  muted?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <div className={muted ? 'text-slate-400' : 'text-slate-600'}>
        {k}
        {help && <div className="text-[10px] text-slate-400 font-normal">{help}</div>}
      </div>
      <div
        className={
          'font-mono ' +
          (bold ? 'text-base font-semibold ' : 'text-sm ') +
          (accent ?? (muted ? 'text-slate-400' : 'text-slate-800'))
        }
      >
        ₹ {v.toLocaleString('en-IN')}
      </div>
    </div>
  )
}

function ReceiptView({
  receipt,
  db,
  student,
  summary,
}: {
  receipt: FeePayment
  db: DB
  student: Student
  summary: {
    totalDue: number
    collectDiscount: number
    collectFine: number
    netPayable: number
    amountReceived: number
    remaining: number
    selectedDescriptions: string[]
  } | null
}) {
  const stu = student
  const cls = db.classes.find((c) => c.id === stu.classId)
  const sec = db.sections.find((s) => s.id === stu.sectionId)
  return (
    <div className="receipt-card" style={{ maxWidth: 800, margin: '0 auto' }}>
      <div className="text-center mb-3 pb-2 border-b border-slate-300">
        {db.settings.logoDataUrl ? (
          <img src={db.settings.logoDataUrl} alt="logo" className="h-12 mx-auto mb-1" />
        ) : null}
        <h2 className="text-lg font-bold uppercase tracking-wide">{db.settings.name}</h2>
        <p className="text-xs text-slate-500">
          {[db.settings.address.line1, db.settings.address.city, db.settings.address.state, db.settings.address.pincode]
            .filter(Boolean)
            .join(', ')}
        </p>
        <h3 className="mt-2 text-sm font-semibold uppercase">Fee Receipt</h3>
      </div>
      <table className="table">
        <tbody>
          <Row k="Receipt No" v={receipt.receiptNo} />
          <Row k="Date" v={formatDate(receipt.paidOn, db.settings.dateFormat)} />
          <Row k="Student" v={fullName(stu)} />
          <Row k="Adm. No" v={stu.admissionNo} />
          <Row k="Class / Section" v={`${cls?.name ?? '—'} / ${sec?.name ?? '—'}`} />
          <Row
            k="Parent"
            v={`${stu.primaryGuardian.name} (${stu.primaryGuardian.phone})`}
          />
          <Row k="Mode" v={receipt.mode.toUpperCase()} />
          {receipt.transactionId && <Row k="Txn ID" v={receipt.transactionId} />}
          <Row k="Collector" v={receipt.collectorName ?? '—'} />
        </tbody>
      </table>

      {summary && (
        <>
          <h4 className="mt-3 mb-1 text-xs font-semibold uppercase">Payment summary</h4>
          <table className="table">
            <tbody>
              <Row k="Total Due" v={`₹ ${summary.totalDue.toLocaleString('en-IN')}`} />
              {summary.collectDiscount > 0 && (
                <Row
                  k="Discount"
                  v={`−₹ ${summary.collectDiscount.toLocaleString('en-IN')}`}
                />
              )}
              {summary.collectFine > 0 && (
                <Row k="Fine" v={`+₹ ${summary.collectFine.toLocaleString('en-IN')}`} />
              )}
              <Row k="Net Payable" v={`₹ ${summary.netPayable.toLocaleString('en-IN')}`} bold />
              <Row
                k="Amount Received"
                v={`₹ ${summary.amountReceived.toLocaleString('en-IN')}`}
                bold
              />
              <Row
                k="Remaining Balance"
                v={`₹ ${summary.remaining.toLocaleString('en-IN')}`}
                bold
              />
              <Row
                k="Status"
                v={summary.remaining === 0 ? 'PAID' : 'PARTIAL'}
              />
            </tbody>
          </table>
        </>
      )}

      <h4 className="mt-3 mb-1 text-xs font-semibold uppercase">Allocation</h4>
      <table className="table">
        <thead>
          <tr>
            <th>Description</th>
            <th>Amount</th>
          </tr>
        </thead>
        <tbody>
          {receipt.allocations.map((a) => {
            const led = db.feeLedger.find((l) => l.id === a.ledgerEntryId)
            return (
              <tr key={a.ledgerEntryId}>
                <td>{led?.description ?? '—'}</td>
                <td className="font-mono">₹ {a.amount.toLocaleString('en-IN')}</td>
              </tr>
            )
          })}
          <tr className="bg-slate-50 font-semibold">
            <td>Total</td>
            <td className="font-mono">₹ {receipt.amount.toLocaleString('en-IN')}</td>
          </tr>
        </tbody>
      </table>
      <p className="text-[10px] text-slate-400 mt-3 text-center">
        This is a computer-generated receipt.
      </p>
      <div className="rc-signatures">
        <div>
          <div className="rc-sig-line">Collected By</div>
        </div>
        <div>
          <div className="rc-sig-line">Accountant</div>
        </div>
        <div>
          <div className="rc-sig-line">Principal</div>
        </div>
      </div>
    </div>
  )
}

function Row({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <tr>
      <td className="text-xs text-slate-500" style={{ width: '40%' }}>
        {k}
      </td>
      <td className={'text-sm ' + (bold ? 'font-semibold' : 'font-medium')}>{v}</td>
    </tr>
  )
}
