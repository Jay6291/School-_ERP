import { useMemo, useState } from 'react'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { DataTable } from '@/components/DataTable'
import { useDB, useActiveSession } from '@/store/useDB'
import { fullName, formatDate, downloadCsv } from '@/utils/format'
import { printElement } from '@/utils/print'

type ReportKey = 'collection' | 'outstanding' | 'discounts' | 'modewise' | 'classwise'

export default function FeeReportsPage() {
  const db = useDB()
  const active = useActiveSession()
  const [report, setReport] = useState<ReportKey>('collection')
  const [from, setFrom] = useState(() => {
    const d = new Date()
    d.setDate(1)
    d.setMonth(d.getMonth() - 2)
    return d.toISOString().slice(0, 10)
  })
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10))

  const sessionPayments = useMemo(() => {
    if (!active) return []
    return db.feePayments.filter((p) => p.sessionId === active.id && p.status === 'success')
  }, [db.feePayments, active])

  const inRange = useMemo(() => {
    return sessionPayments.filter((p) => p.paidOn >= from && p.paidOn <= to)
  }, [sessionPayments, from, to])

  // ---- Collection summary ----
  const collectionRows = useMemo(() => {
    const byDay = new Map<string, { id: string; date: string; count: number; amount: number }>()
    inRange.forEach((p) => {
      const key = p.paidOn
      const cur = byDay.get(key) ?? { id: key, date: key, count: 0, amount: 0 }
      byDay.set(key, { id: key, date: key, count: cur.count + 1, amount: cur.amount + p.amount })
    })
    return Array.from(byDay.values()).sort((a, b) => b.date.localeCompare(a.date))
  }, [inRange])

  // ---- Outstanding ----
  const outstandingRows = useMemo(() => {
    if (!active) return []
    type Row = { id: string; stu: any; total: number; count: number }
    const byStudent = new Map<string, Row>()
    db.feeLedger
      .filter((l) => l.sessionId === active.id)
      .filter((l) => l.status === 'due' || l.status === 'partial' || l.status === 'overdue')
      .forEach((l) => {
        const stu = db.students.find((s) => s.id === l.studentId)
        if (!stu) return
        const net = l.amount - l.discount - l.concession + l.fine
        const remain = Math.max(0, net - l.paid)
        if (remain <= 0) return
        const existing = byStudent.get(l.studentId)
        if (existing) {
          existing.total += remain
          existing.count += 1
        } else {
          byStudent.set(l.studentId, { id: l.studentId, stu, total: remain, count: 1 })
        }
      })
    return Array.from(byStudent.values()).sort((a, b) => b.total - a.total)
  }, [db.feeLedger, db.students, active])

  // ---- Discounts ----
  const discountRows = useMemo(() => {
    if (!active) return []
    const byStudent = new Map<string, number>()
    db.feeLedger.filter((l) => l.sessionId === active.id && l.discount > 0).forEach((l) => {
      const cur = byStudent.get(l.studentId) ?? 0
      byStudent.set(l.studentId, cur + l.discount)
    })
    return Array.from(byStudent.entries())
      .map(([id, total]) => ({ id, total, stu: db.students.find((s) => s.id === id) }))
      .filter((x): x is { id: string; total: number; stu: NonNullable<typeof x.stu> } => !!x.stu)
      .sort((a, b) => b.total - a.total)
  }, [db.feeLedger, db.students, active])

  // ---- Mode wise ----
  const modeRows = useMemo(() => {
    const byMode = new Map<string, { id: string; mode: string; count: number; amount: number }>()
    inRange.forEach((p) => {
      const cur = byMode.get(p.mode) ?? { id: p.mode, mode: p.mode, count: 0, amount: 0 }
      byMode.set(p.mode, { id: p.mode, mode: p.mode, count: cur.count + 1, amount: cur.amount + p.amount })
    })
    return Array.from(byMode.values()).sort((a, b) => b.amount - a.amount)
  }, [inRange])

  // ---- Class wise ----
  const classRows = useMemo(() => {
    if (!active) return []
    const byClass = new Map<string, { id: string; cls: any; collected: number; outstanding: number }>()
    db.feeLedger.filter((l) => l.sessionId === active.id).forEach((l) => {
      const stu = db.students.find((s) => s.id === l.studentId)
      if (!stu) return
      const cls = db.classes.find((c) => c.id === stu.classId)
      if (!cls) return
      const key = cls.id
      const cur = byClass.get(key) ?? { id: key, cls, collected: 0, outstanding: 0 }
      cur.collected += l.paid
      const net = l.amount - l.discount - l.concession + l.fine
      const remain = Math.max(0, net - l.paid)
      cur.outstanding += remain
      byClass.set(key, cur)
    })
    return Array.from(byClass.values()).sort((a, b) => a.cls.order - b.cls.order)
  }, [db.feeLedger, db.classes, db.students, active])

  function exportCsv(name: string, rows: (string | number)[][]) {
    downloadCsv(`${name}-${new Date().toISOString().slice(0, 10)}.csv`, rows)
  }

  const totalCollected = inRange.reduce((s, p) => s + p.amount, 0)
  const totalOutstanding = outstandingRows.reduce((s, r) => s + r.total, 0)
  const totalDiscounts = discountRows.reduce((s, r) => s + r.total, 0)

  return (
    <Layout
      title="Fee Reports"
      subtitle="Collection, outstanding, discounts and payment-mode analysis."
      actions={
        <button className="btn-secondary" onClick={() => printElement('report-printable', 'Fee Report')}>
          <Icon.Print /> Print
        </button>
      }
    >
      <div className="card mb-4 card-pad">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className="label">Report</label>
            <select className="input" value={report} onChange={(e) => setReport(e.target.value as ReportKey)}>
              <option value="collection">Daily Collection</option>
              <option value="outstanding">Outstanding (by student)</option>
              <option value="discounts">Discounts Given</option>
              <option value="modewise">Payment Mode Breakdown</option>
              <option value="classwise">Class-wise Collection</option>
            </select>
          </div>
          <div>
            <label className="label">From</label>
            <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <label className="label">To</label>
            <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div className="flex items-end">
            <div className="text-xs text-slate-500">
              Session: <span className="font-semibold text-slate-800">{active?.name ?? '—'}</span>
            </div>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-3">
          <Tile label="In-range collection" value={`₹ ${totalCollected.toLocaleString('en-IN')}`} accent="text-emerald-700" />
          <Tile label="In-range receipts" value={inRange.length} />
          <Tile label="Total outstanding" value={`₹ ${totalOutstanding.toLocaleString('en-IN')}`} accent="text-rose-700" />
          <Tile label="Total discounts" value={`₹ ${totalDiscounts.toLocaleString('en-IN')}`} accent="text-amber-700" />
        </div>
      </div>

      <div className="card card-pad">
        {report === 'collection' && (
          <>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-700">Daily Collection ({from} → {to})</h3>
              <button className="btn-secondary btn-sm" onClick={() => exportCsv('daily-collection', [
                ['Date', 'Receipts', 'Amount'],
                ...collectionRows.map((r) => [r.date, r.count, r.amount]),
              ])}>
                <Icon.Export /> Export
              </button>
            </div>
            <DataTable
              rows={collectionRows}
              columns={[
                { key: 'date', header: 'Date', render: (r) => formatDate(r.date, db.settings.dateFormat) },
                { key: 'count', header: 'Receipts', render: (r) => r.count },
                { key: 'amount', header: 'Amount', render: (r) => <span className="font-mono">₹ {r.amount.toLocaleString('en-IN')}</span> },
              ]}
              empty={<p className="text-sm text-slate-500">No collection in this date range.</p>}
            />
          </>
        )}

        {report === 'outstanding' && (
          <>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-700">Outstanding Dues (by student)</h3>
              <button className="btn-secondary btn-sm" onClick={() => exportCsv('outstanding', [
                ['Adm No', 'Name', 'Class', 'Section', 'Dues', 'Amount'],
                ...outstandingRows.map((r) => {
                  const c = db.classes.find((x) => x.id === r.stu.classId)
                  const s = db.sections.find((x) => x.id === r.stu.sectionId)
                  return [r.stu.admissionNo, fullName(r.stu), c?.name ?? '—', s?.name ?? '—', r.count, r.total]
                }),
              ])}>
                <Icon.Export /> Export
              </button>
            </div>
            <DataTable
              rows={outstandingRows.slice(0, 50)}
              columns={[
                { key: 'adm', header: 'Adm No', render: (r) => <span className="font-mono">{r.stu.admissionNo}</span> },
                { key: 'name', header: 'Name', render: (r) => (
                  <a className="hover:underline" href={`/students/${r.stu.id}`}>
                    <div className="font-medium">{fullName(r.stu)}</div>
                    <div className="text-xs text-slate-500">{db.classes.find((c) => c.id === r.stu.classId)?.name ?? '—'}</div>
                  </a>
                ) },
                { key: 'count', header: 'Dues', width: '80px', render: (r) => r.count },
                { key: 'amount', header: 'Outstanding', render: (r) => <span className="font-mono text-rose-700">₹ {r.total.toLocaleString('en-IN')}</span> },
                { key: 'action', header: '', width: '100px', render: (r) => (
                  <a className="btn-primary btn-sm" href={`/fees/collect?student=${r.stu.id}`}>Collect</a>
                ) },
              ]}
              empty={<p className="text-sm text-slate-500">No outstanding dues. 🎉</p>}
            />
            {outstandingRows.length > 50 && (
              <p className="text-xs text-slate-500 mt-2">Showing top 50 of {outstandingRows.length}. Export to see all.</p>
            )}
          </>
        )}

        {report === 'discounts' && (
          <>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-700">Discounts Given (per student)</h3>
              <button className="btn-secondary btn-sm" onClick={() => exportCsv('discounts', [
                ['Adm No', 'Name', 'Total Discount'],
                ...discountRows.map((r) => [r.stu.admissionNo, fullName(r.stu), r.total]),
              ])}>
                <Icon.Export /> Export
              </button>
            </div>
            <DataTable
              rows={discountRows}
              columns={[
                { key: 'adm', header: 'Adm No', render: (r) => <span className="font-mono">{r.stu.admissionNo}</span> },
                { key: 'name', header: 'Name', render: (r) => <span className="font-medium">{fullName(r.stu)}</span> },
                { key: 'amount', header: 'Total Discount', render: (r) => <span className="font-mono text-emerald-700">₹ {r.total.toLocaleString('en-IN')}</span> },
              ]}
              empty={<p className="text-sm text-slate-500">No discounts applied yet.</p>}
            />
          </>
        )}

        {report === 'modewise' && (
          <>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-700">Payment Mode Breakdown</h3>
              <button className="btn-secondary btn-sm" onClick={() => exportCsv('payment-modes', [
                ['Mode', 'Receipts', 'Amount'],
                ...modeRows.map((r) => [r.mode, r.count, r.amount]),
              ])}>
                <Icon.Export /> Export
              </button>
            </div>
            <DataTable
              rows={modeRows}
              columns={[
                { key: 'mode', header: 'Mode', render: (r) => <span className="badge-blue uppercase">{r.mode.replace('_', ' ')}</span> },
                { key: 'count', header: 'Receipts', render: (r) => r.count },
                { key: 'amount', header: 'Amount', render: (r) => <span className="font-mono">₹ {r.amount.toLocaleString('en-IN')}</span> },
              ]}
              empty={<p className="text-sm text-slate-500">No payments in this date range.</p>}
            />
          </>
        )}

        {report === 'classwise' && (
          <>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-700">Class-wise Collection</h3>
              <button className="btn-secondary btn-sm" onClick={() => exportCsv('class-collection', [
                ['Class', 'Collected', 'Outstanding', 'Total'],
                ...classRows.map((r) => [r.cls.name, r.collected, r.outstanding, r.collected + r.outstanding]),
              ])}>
                <Icon.Export /> Export
              </button>
            </div>
            <DataTable
              rows={classRows}
              columns={[
                { key: 'cls', header: 'Class', render: (r) => <span className="font-medium">{r.cls.name}</span> },
                { key: 'collected', header: 'Collected', render: (r) => <span className="font-mono text-emerald-700">₹ {r.collected.toLocaleString('en-IN')}</span> },
                { key: 'outstanding', header: 'Outstanding', render: (r) => <span className="font-mono text-rose-700">₹ {r.outstanding.toLocaleString('en-IN')}</span> },
                { key: 'total', header: 'Total Billed', render: (r) => <span className="font-mono">₹ {(r.collected + r.outstanding).toLocaleString('en-IN')}</span> },
              ]}
              empty={<p className="text-sm text-slate-500">No data.</p>}
            />
          </>
        )}
      </div>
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
