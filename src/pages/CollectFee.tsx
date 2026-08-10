import { useMemo, useState, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { Modal } from '@/components/Modal'
import { useDB, useActiveSession, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { Field } from '@/components/Field'
import { uid, nowISO } from '@/utils/id'
import { store } from '@/store/db'
import { fullName, formatDate } from '@/utils/format'
import { printElement } from '@/utils/print'
import type { Student, FeeLedgerEntry, FeePayment, DB } from '@/types'

interface SelectedLine {
  ledgerId: string
  amount: number
}

export default function CollectFeePage() {
  const db = useDB()
  const active = useActiveSession()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(params.get('student'))
  const [payOpen, setPayOpen] = useState(false)
  const [selected, setSelected] = useState<Record<string, SelectedLine>>({})
  const [mode, setMode] = useState<'cash' | 'card' | 'upi' | 'netbanking' | 'cheque' | 'dd' | 'bank_transfer'>('cash')
  const [txnId, setTxnId] = useState('')
  const [reference, setReference] = useState('')
  const [remark, setRemark] = useState('')
  const [receipt, setReceipt] = useState<FeePayment | null>(null)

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
  const studentLedger = useMemo(() => {
    if (!student || !active) return []
    return db.feeLedger
      .filter((l) => l.studentId === student.id && l.sessionId === active.id)
      .filter((l) => l.status === 'due' || l.status === 'partial' || l.status === 'overdue' || l.status === 'overpaid')
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
  }, [db.feeLedger, student, active])

  const totalOutstanding = useMemo(() => {
    return studentLedger.reduce((s, l) => {
      const net = l.amount - l.discount - l.concession + l.fine
      return s + Math.max(0, net - l.paid)
    }, 0)
  }, [studentLedger])

  const totalSelected = useMemo(() => {
    return Object.values(selected).reduce((s, l) => s + l.amount, 0)
  }, [selected])

  function startPay() {
    if (Object.keys(selected).length === 0) {
      toast.push('Select at least one due to pay', 'error')
      return
    }
    setPayOpen(true)
  }

  function collectPayment() {
    if (!student || !active) return
    if (totalSelected <= 0) {
      toast.push('Amount must be > 0', 'error')
      return
    }
    const counter = db.feeReceiptCounter + 1
    const receiptNo = `${db.settings.feeReceiptPrefix}-${String(counter).padStart(5, '0')}`
    const paymentId = uid('fp')
    const allocations = Object.values(selected).map((s) => ({ ledgerEntryId: s.ledgerId, amount: s.amount }))

    const payment: FeePayment = {
      id: paymentId,
      receiptNo,
      sessionId: active.id,
      studentId: student.id,
      amount: totalSelected,
      mode,
      status: 'success',
      transactionId: txnId.trim() || undefined,
      reference: reference.trim() || undefined,
      paidOn: new Date().toISOString().slice(0, 10),
      collectorId: user?.id,
      collectorName: user?.name,
      remark: remark.trim() || undefined,
      allocations,
      gateway: mode === 'upi' || mode === 'netbanking' ? 'simulated' : undefined,
      createdAt: nowISO(),
      updatedAt: nowISO(),
    }

    // Update ledger
    const updatedLedger = db.feeLedger.map((l) => {
      const alloc = allocations.find((a) => a.ledgerEntryId === l.id)
      if (!alloc) return l
      const newPaid = l.paid + alloc.amount
      const net = l.amount - l.discount - l.concession + l.fine
      const status = newPaid >= net ? (newPaid > net ? 'overpaid' : 'paid') : 'partial'
      return {
        ...l,
        paid: newPaid,
        status: status as FeeLedgerEntry['status'],
        paidOn: status === 'paid' || status === 'overpaid' ? new Date().toISOString().slice(0, 10) : l.paidOn,
        updatedAt: nowISO(),
      }
    })

    store.setState((s: DB) => ({
      ...s,
      feePayments: [...s.feePayments, payment],
      feeLedger: updatedLedger,
      feeReceiptCounter: counter,
    }))

    audit.log(
      {
        action: 'create',
        entity: 'fee_payment',
        entityId: payment.id,
        entityLabel: receiptNo,
        description: `Collected ₹ ${totalSelected.toLocaleString('en-IN')} from ${fullName(student)} — ${receiptNo}`,
      },
      user,
    )

    toast.push(`Payment collected — ${receiptNo}`, 'success')
    setReceipt(payment)
    setPayOpen(false)
    setSelected({})
    setTxnId('')
    setReference('')
    setRemark('')
  }

  function toggleLine(l: FeeLedgerEntry) {
    const net = l.amount - l.discount - l.concession + l.fine
    const remaining = Math.max(0, net - l.paid)
    if (selected[l.id]) {
      const copy = { ...selected }
      delete copy[l.id]
      setSelected(copy)
    } else {
      setSelected({ ...selected, [l.id]: { ledgerId: l.id, amount: remaining } })
    }
  }

  function setLineAmount(l: FeeLedgerEntry, amount: number) {
    const net = l.amount - l.discount - l.concession + l.fine
    const remaining = Math.max(0, net - l.paid)
    const clamped = Math.max(0, Math.min(remaining, amount))
    if (clamped === 0) {
      const copy = { ...selected }
      delete copy[l.id]
      setSelected(copy)
    } else {
      setSelected({ ...selected, [l.id]: { ledgerId: l.id, amount: clamped } })
    }
  }

  function selectAllDue() {
    const next: Record<string, SelectedLine> = {}
    studentLedger.forEach((l) => {
      const net = l.amount - l.discount - l.concession + l.fine
      const remaining = Math.max(0, net - l.paid)
      if (remaining > 0) next[l.id] = { ledgerId: l.id, amount: remaining }
    })
    setSelected(next)
  }

  function clearSelection() {
    setSelected({})
  }

  const cls = student ? db.classes.find((c) => c.id === student.classId) : null
  const sec = student ? db.sections.find((s) => s.id === student.sectionId) : null

  return (
    <Layout
      title="Collect Fee"
      subtitle="Search a student, select dues, accept payment, generate receipt."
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
                      setSelected({})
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
                          <th>Amount</th>
                          <th>Discount</th>
                          <th>Fine</th>
                          <th>Paid</th>
                          <th>Status</th>
                          <th>Collect</th>
                        </tr>
                      </thead>
                      <tbody>
                        {studentLedger.map((l) => {
                          const net = l.amount - l.discount - l.concession + l.fine
                          const remaining = Math.max(0, net - l.paid)
                          const isSelected = !!selected[l.id]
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
                                <div className="text-[10px] text-slate-500 font-mono">Due: {l.dueDate}</div>
                              </td>
                              <td className="text-xs text-slate-500">{formatDate(l.dueDate, db.settings.dateFormat)}</td>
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
                                {isSelected ? (
                                  <input
                                    type="number"
                                    min={0}
                                    max={remaining}
                                    value={selected[l.id]?.amount ?? 0}
                                    onChange={(e) => setLineAmount(l, Number(e.target.value))}
                                    className="input input-sm w-28 font-mono"
                                  />
                                ) : (
                                  <span className="text-slate-400 text-xs">—</span>
                                )}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="card card-pad flex items-center justify-between flex-wrap gap-3">
                <div>
                  <div className="text-xs text-slate-500">Selected amount</div>
                  <div className="text-2xl font-semibold text-slate-900">₹ {totalSelected.toLocaleString('en-IN')}</div>
                </div>
                <div className="flex gap-2">
                  <button className="btn-secondary" onClick={() => navigateTo('/fees/ledger', { student: student.id })}>
                    <Icon.Book /> Full Ledger
                  </button>
                  <button className="btn-primary" onClick={startPay} disabled={totalSelected === 0}>
                    <Icon.Plus /> Collect ₹ {totalSelected.toLocaleString('en-IN')}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Pay modal */}
      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="Collect Payment"
        description={`Student: ${student ? fullName(student) : ''} · Amount: ₹ ${totalSelected.toLocaleString('en-IN')}`}
        size="md"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setPayOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={collectPayment}>
              <Icon.Check /> Confirm & Generate Receipt
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Payment mode" htmlFor="mode">
            <select id="mode" className="input" value={mode} onChange={(e) => setMode(e.target.value as any)}>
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
            <textarea id="rem" className="input min-h-[60px]" value={remark} onChange={(e) => setRemark(e.target.value)} />
          </Field>
          <div className="rounded border border-slate-200 bg-slate-50 p-3 text-sm">
            <div className="flex justify-between"><span className="text-slate-500">Receipt no.</span><span className="font-mono font-semibold">{db.settings.feeReceiptPrefix}-{String(db.feeReceiptCounter + 1).padStart(5, '0')}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Paid on</span><span>{formatDate(new Date().toISOString().slice(0, 10), db.settings.dateFormat)}</span></div>
            <div className="flex justify-between font-semibold"><span>Amount</span><span>₹ {totalSelected.toLocaleString('en-IN')}</span></div>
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
            <button className="btn-primary" onClick={() => receipt && printElement('receipt-' + receipt.id, `Receipt ${receipt.receiptNo}`)}>
              <Icon.Print /> Print
            </button>
          </>
        }
      >
        {receipt && <ReceiptView receipt={receipt} db={db} student={student!} />}
      </Modal>

      {receipt && (
        <div className="hidden print:block" id={'receipt-' + receipt.id}>
          <ReceiptView receipt={receipt} db={db} student={student!} />
        </div>
      )}
    </Layout>
  )
}

function navigateTo(path: string, params?: Record<string, string>) {
  if (params) {
    const qs = new URLSearchParams(params).toString()
    window.location.href = `${path}?${qs}`
  } else {
    window.location.href = path
  }
}

function ReceiptView({ receipt, db, student }: { receipt: FeePayment; db: DB; student: Student }) {
  const stu = student
  const cls = db.classes.find((c) => c.id === stu.classId)
  const sec = db.sections.find((s) => s.id === stu.sectionId)
  return (
    <div>
      <div className="text-center mb-3">
        <h2 className="text-lg font-bold">{db.settings.name}</h2>
        <p className="text-xs text-slate-500">{db.settings.address.line1}, {db.settings.address.city}</p>
        <h3 className="mt-2 text-sm font-semibold">FEE RECEIPT</h3>
      </div>
      <table className="table">
        <tbody>
          <Row k="Receipt No" v={receipt.receiptNo} />
          <Row k="Date" v={formatDate(receipt.paidOn, db.settings.dateFormat)} />
          <Row k="Student" v={fullName(stu)} />
          <Row k="Adm. No" v={stu.admissionNo} />
          <Row k="Class / Section" v={`${cls?.name ?? '—'} / ${sec?.name ?? '—'}`} />
          <Row k="Parent" v={`${stu.primaryGuardian.name} (${stu.primaryGuardian.phone})`} />
          <Row k="Mode" v={receipt.mode.toUpperCase()} />
          {receipt.transactionId && <Row k="Txn ID" v={receipt.transactionId} />}
          <Row k="Collector" v={receipt.collectorName ?? '—'} />
        </tbody>
      </table>
      <h4 className="mt-3 mb-1 text-xs font-semibold uppercase">Allocation</h4>
      <table className="table">
        <thead>
          <tr><th>Description</th><th>Amount</th></tr>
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
      <p className="text-[10px] text-slate-400 mt-3 text-center">This is a computer-generated receipt.</p>
    </div>
  )
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <tr>
      <td className="text-xs text-slate-500" style={{ width: '40%' }}>{k}</td>
      <td className="text-sm font-medium">{v}</td>
    </tr>
  )
}
