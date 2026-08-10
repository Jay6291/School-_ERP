import { useState, useMemo } from 'react'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { DataTable } from '@/components/DataTable'
import { useDB, useActiveSession, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { Field } from '@/components/Field'
import { fullName, formatDate, downloadCsv } from '@/utils/format'
import type { DB, FeePayment, FeeLedgerEntry } from '@/types'
import { uid, nowISO } from '@/utils/id'
import { store } from '@/store/db'

type GatewayStatus = 'idle' | 'processing' | 'success' | 'failed'

export default function OnlinePaymentPage() {
  const db = useDB()
  const active = useActiveSession()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()
  const [studentId, setStudentId] = useState('')
  const [amount, setAmount] = useState(0)
  const [gateway, setGateway] = useState<'razorpay' | 'stripe' | 'payu' | 'manual'>('razorpay')
  const [status, setStatus] = useState<GatewayStatus>('idle')
  const [txnRef, setTxnRef] = useState('')

  const students = useMemo(
    () => (active ? db.students.filter((s) => s.sessionId === active.id) : []),
    [db.students, active],
  )

  const student = studentId ? db.students.find((s) => s.id === studentId) : null
  const studentOutstanding = useMemo(() => {
    if (!student || !active) return { total: 0, ledger: [] as FeeLedgerEntry[] }
    const ledger = db.feeLedger
      .filter((l) => l.studentId === student.id && l.sessionId === active.id)
      .filter((l) => l.status === 'due' || l.status === 'partial' || l.status === 'overdue')
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    const total = ledger.reduce((s, l) => {
      const net = l.amount - l.discount - l.concession + l.fine
      return s + Math.max(0, net - l.paid)
    }, 0)
    return { total, ledger }
  }, [db.feeLedger, student, active])

  const onlinePayments = useMemo(() => {
    if (!active) return []
    return db.feePayments
      .filter((p) => p.sessionId === active.id)
      .filter((p) => p.mode === 'upi' || p.mode === 'netbanking' || p.gateway)
      .sort((a, b) => b.paidOn.localeCompare(a.paidOn))
  }, [db.feePayments, active])

  function startPayment() {
    if (!student) {
      toast.push('Select a student first', 'error')
      return
    }
    if (amount <= 0) {
      toast.push('Enter a valid amount', 'error')
      return
    }
    if (amount > studentOutstanding.total && studentOutstanding.total > 0) {
      if (!confirm(`Amount ₹ ${amount.toLocaleString('en-IN')} is greater than outstanding ₹ ${studentOutstanding.total.toLocaleString('en-IN')}. Proceed as overpayment?`)) return
    }
    setStatus('processing')
    setTxnRef('')
    // Simulated processing
    setTimeout(() => {
      // 90% success rate
      const success = Math.random() > 0.1
      if (success) {
        const ref = `${gateway.toUpperCase()}-${Date.now()}-${Math.floor(Math.random() * 100000)}`
        setTxnRef(ref)
        setStatus('success')
      } else {
        setStatus('failed')
      }
    }, 1500)
  }

  function commitPayment() {
    if (!student || !active || status !== 'success' || !txnRef) return
    const counter = db.feeReceiptCounter + 1
    const receiptNo = `${db.settings.feeReceiptPrefix}-${String(counter).padStart(5, '0')}`
    const paymentId = uid('fp')

    // Auto-allocate to oldest dues first
    const sortedLedger = [...studentOutstanding.ledger].sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    let remaining = amount
    const allocations: { ledgerEntryId: string; amount: number }[] = []
    for (const l of sortedLedger) {
      if (remaining <= 0) break
      const net = l.amount - l.discount - l.concession + l.fine
      const left = Math.max(0, net - l.paid)
      const alloc = Math.min(left, remaining)
      if (alloc > 0) {
        allocations.push({ ledgerEntryId: l.id, amount: alloc })
        remaining -= alloc
      }
    }
    if (remaining > 0) {
      // overpayment — allocate to the first ledger entry as overpayment
      const first = sortedLedger[0]
      if (first) allocations.push({ ledgerEntryId: first.id, amount: remaining })
    }

    const payment: FeePayment = {
      id: paymentId,
      receiptNo,
      sessionId: active.id,
      studentId: student.id,
      amount,
      mode: gateway === 'manual' ? 'bank_transfer' : gateway === 'payu' ? 'upi' : 'upi',
      status: 'success',
      transactionId: txnRef,
      paidOn: new Date().toISOString().slice(0, 10),
      collectorId: user?.id,
      collectorName: `${user?.name} (Online)`,
      remark: `Online payment via ${gateway}`,
      allocations,
      gateway,
      createdAt: nowISO(),
      updatedAt: nowISO(),
    }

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
        description: `Online payment ₹ ${amount.toLocaleString('en-IN')} from ${fullName(student)} via ${gateway} — ${receiptNo}`,
      },
      user,
    )

    toast.push(`Payment successful — ${receiptNo}`, 'success')
    setStatus('idle')
    setAmount(0)
    setStudentId('')
    setTxnRef('')
  }

  function exportCsv() {
    const rows: (string | number)[][] = [
      ['Receipt', 'Date', 'Student', 'Adm No', 'Amount', 'Mode', 'Gateway', 'Txn ID', 'Status'],
      ...onlinePayments.map((p) => {
        const s = db.students.find((x) => x.id === p.studentId)
        return [
          p.receiptNo,
          p.paidOn,
          s ? fullName(s) : '—',
          s?.admissionNo ?? '—',
          p.amount,
          p.mode,
          p.gateway ?? '—',
          p.transactionId ?? '—',
          p.status,
        ]
      }),
    ]
    downloadCsv(`online-payments-${new Date().toISOString().slice(0, 10)}.csv`, rows)
  }

  return (
    <Layout
      title="Online Payment"
      subtitle="Simulated payment gateway for parent-initiated fee payments."
      actions={
        <button className="btn-secondary" onClick={exportCsv} disabled={!onlinePayments.length}>
          <Icon.Export /> Export
        </button>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
        <div className="lg:col-span-2 card card-pad">
          <h3 className="text-sm font-semibold text-slate-700 mb-3">Initiate Payment</h3>
          <div className="space-y-3">
            <Field label="Student" htmlFor="stu">
              <select id="stu" className="input" value={studentId} onChange={(e) => setStudentId(e.target.value)}>
                <option value="">Select student</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>{s.admissionNo} — {fullName(s)}</option>
                ))}
              </select>
            </Field>
            {student && (
              <div className="rounded border border-slate-200 bg-slate-50 p-3 text-sm">
                <div className="flex justify-between"><span className="text-slate-500">Student:</span> <span className="font-medium">{fullName(student)}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Adm. No:</span> <span>{student.admissionNo}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Class:</span> <span>{db.classes.find((c) => c.id === student.classId)?.name ?? '—'}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Outstanding:</span> <span className="font-mono font-semibold text-rose-700">₹ {studentOutstanding.total.toLocaleString('en-IN')}</span></div>
              </div>
            )}
            <Field label="Amount (₹)" htmlFor="amt">
              <input
                id="amt"
                type="number"
                min={1}
                className="input"
                value={amount || ''}
                onChange={(e) => setAmount(Number(e.target.value))}
                placeholder="Enter amount"
              />
            </Field>
            <div className="grid grid-cols-3 gap-2">
              {[1000, 2500, 5000, 10000].map((q) => (
                <button
                  key={q}
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => setAmount(q)}
                >
                  ₹ {q.toLocaleString('en-IN')}
                </button>
              ))}
              {studentOutstanding.total > 0 && (
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => setAmount(studentOutstanding.total)}
                >
                  Pay all
                </button>
              )}
            </div>
            <Field label="Gateway (simulated)" htmlFor="gw">
              <select id="gw" className="input" value={gateway} onChange={(e) => setGateway(e.target.value as any)}>
                <option value="razorpay">Razorpay</option>
                <option value="stripe">Stripe</option>
                <option value="payu">PayU</option>
                <option value="manual">Manual / Bank Transfer</option>
              </select>
            </Field>

            <div className="rounded border border-slate-200 p-3 bg-white">
              {status === 'idle' && (
                <button className="btn-primary w-full justify-center" onClick={startPayment} disabled={!student || amount <= 0}>
                  <Icon.Session /> Pay ₹ {amount.toLocaleString('en-IN')} via {gateway}
                </button>
              )}
              {status === 'processing' && (
                <div className="text-center text-sm text-slate-600">
                  <div className="inline-block animate-spin mr-2">⏳</div>
                  Processing payment via {gateway}...
                </div>
              )}
              {status === 'success' && (
                <div className="space-y-2">
                  <div className="text-emerald-700 text-sm font-semibold">✅ Payment authorized</div>
                  <div className="text-xs text-slate-600">Reference: <span className="font-mono">{txnRef}</span></div>
                  <button className="btn-primary w-full justify-center" onClick={commitPayment}>
                    <Icon.Check /> Confirm & Generate Receipt
                  </button>
                </div>
              )}
              {status === 'failed' && (
                <div className="space-y-2">
                  <div className="text-rose-700 text-sm font-semibold">❌ Payment failed / declined by gateway</div>
                  <button className="btn-secondary w-full justify-center" onClick={() => setStatus('idle')}>Try again</button>
                </div>
              )}
            </div>
            <p className="text-[10px] text-slate-400 text-center">This is a simulated gateway for demo purposes. ~90% of attempts will succeed.</p>
          </div>
        </div>

        <div className="card card-pad">
          <h3 className="text-sm font-semibold text-slate-700 mb-2">How online payment works</h3>
          <ol className="text-xs text-slate-600 space-y-2 list-decimal ml-4">
            <li>Parent opens the parent portal and selects student + amount.</li>
            <li>System calls the gateway (Razorpay, Stripe, etc.) and creates an order.</li>
            <li>Parent completes payment on the gateway page.</li>
            <li>Gateway returns success with a transaction reference.</li>
            <li>Server verifies the signature and writes a FeePayment + updates Fee Ledger.</li>
            <li>Receipt is auto-generated and emailed to the parent.</li>
            <li>Student Profile, Reports and Dashboard reflect the payment in real time.</li>
          </ol>
          <div className="mt-3 rounded border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
            <strong>Note:</strong> In production, integrate with your gateway's server SDK. The transaction reference must be verified server-side before marking the payment as 'success' in the ledger.
          </div>
        </div>
      </div>

      <div className="card card-pad">
        <h3 className="text-sm font-semibold text-slate-700 mb-3">Recent Online Payments</h3>
        <DataTable
          rows={onlinePayments.slice(0, 20)}
          columns={[
            { key: 'r', header: 'Receipt', render: (p) => <span className="font-mono">{p.receiptNo}</span> },
            { key: 'd', header: 'Date', render: (p) => formatDate(p.paidOn, db.settings.dateFormat) },
            { key: 's', header: 'Student', render: (p) => {
              const s = db.students.find((x) => x.id === p.studentId)
              return s ? <a className="hover:underline" href={`/students/${s.id}`}>{fullName(s)}</a> : '—'
            } },
            { key: 'a', header: 'Amount', render: (p) => <span className="font-mono">₹ {p.amount.toLocaleString('en-IN')}</span> },
            { key: 'm', header: 'Mode', render: (p) => <span className="badge-blue uppercase">{p.mode}</span> },
            { key: 'g', header: 'Gateway', render: (p) => p.gateway ?? '—' },
            { key: 'txn', header: 'Txn ID', render: (p) => <span className="font-mono text-xs">{p.transactionId ?? '—'}</span> },
            { key: 'st', header: 'Status', render: (p) => <span className={p.status === 'success' ? 'badge-green' : 'badge-amber'}>{p.status}</span> },
          ]}
          empty={<p className="text-sm text-slate-500">No online payments yet. Try the simulator above.</p>}
        />
      </div>
    </Layout>
  )
}
