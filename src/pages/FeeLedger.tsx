import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { DataTable } from '@/components/DataTable'
import { useDB, useActiveSession, useAuth } from '@/store/useDB'
import { fullName, formatDate, downloadCsv } from '@/utils/format'
import { printElement } from '@/utils/print'

type View = 'student' | 'class' | 'all'

export default function FeeLedgerPage() {
  const db = useDB()
  const active = useActiveSession()
  const { user: _user } = useAuth()
  void _user
  const [params] = useSearchParams()
  const [view, setView] = useState<View>('student')
  const [studentId, setStudentId] = useState<string | null>(params.get('student'))
  const [classId, setClassId] = useState('')
  const [status, setStatus] = useState<string>('')
  const [month, setMonth] = useState('')
  const [search, setSearch] = useState('')

  const sessionStudents = useMemo(
    () => (active ? db.students.filter((s) => s.sessionId === active.id) : []),
    [db.students, active],
  )
  const sessionClasses = useMemo(
    () => (active ? db.classes.filter((c) => c.sessionId === active.id).sort((a, b) => a.order - b.order) : []),
    [db.classes, active],
  )

  const rows = useMemo(() => {
    if (!active) return []
    let list = db.feeLedger.filter((l) => l.sessionId === active.id)
    if (view === 'student' && studentId) {
      list = list.filter((l) => l.studentId === studentId)
    } else if (view === 'class' && classId) {
      const studentIds = sessionStudents.filter((s) => s.classId === classId).map((s) => s.id)
      list = list.filter((l) => studentIds.includes(l.studentId))
    }
    if (status) list = list.filter((l) => l.status === status)
    if (month) list = list.filter((l) => l.billingMonth === month)
    if (search) {
      const q = search.toLowerCase()
      list = list.filter((l) => {
        const stu = db.students.find((s) => s.id === l.studentId)
        if (!stu) return false
        return (
          l.description.toLowerCase().includes(q) ||
          stu.firstName.toLowerCase().includes(q) ||
          stu.lastName.toLowerCase().includes(q) ||
          stu.admissionNo.toLowerCase().includes(q)
        )
      })
    }
    return list.sort((a, b) => b.dueDate.localeCompare(a.dueDate))
  }, [db.feeLedger, db.students, active, view, studentId, classId, status, month, search, sessionStudents])

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, l) => {
        const net = l.amount - l.discount - l.concession + l.fine
        acc.amount += l.amount
        acc.discount += l.discount
        acc.fine += l.fine
        acc.paid += l.paid
        acc.outstanding += Math.max(0, net - l.paid)
        return acc
      },
      { amount: 0, discount: 0, fine: 0, paid: 0, outstanding: 0 },
    )
  }, [rows])

  function exportCsv() {
    const out: (string | number)[][] = [
      ['Student', 'Adm No', 'Class', 'Description', 'Month', 'Due Date', 'Amount', 'Discount', 'Fine', 'Paid', 'Status'],
      ...rows.map((l) => {
        const stu = db.students.find((s) => s.id === l.studentId)
        const cls = stu ? db.classes.find((c) => c.id === stu.classId) : null
        return [
          stu ? fullName(stu) : '—',
          stu?.admissionNo ?? '—',
          cls?.name ?? '—',
          l.description,
          l.billingMonth,
          l.dueDate,
          l.amount,
          l.discount,
          l.fine,
          l.paid,
          l.status,
        ]
      }),
    ]
    downloadCsv(`fee-ledger-${new Date().toISOString().slice(0, 10)}.csv`, out)
  }

  const months = useMemo(() => {
    const set = new Set<string>()
    if (active) db.feeLedger.filter((l) => l.sessionId === active.id).forEach((l) => set.add(l.billingMonth))
    return Array.from(set).sort().reverse()
  }, [db.feeLedger, active])

  const student = studentId ? db.students.find((s) => s.id === studentId) : null

  return (
    <Layout
      title="Fee Ledger"
      subtitle="All fee dues and payments — filter by student, class or all."
      actions={
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={() => printElement('ledger-printable', 'Fee Ledger')}>
            <Icon.Print /> Print
          </button>
          <button className="btn-secondary" onClick={exportCsv} disabled={!rows.length}>
            <Icon.Export /> Export CSV
          </button>
        </div>
      }
    >
      <div className="card mb-4 card-pad">
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <div>
            <label className="label">View</label>
            <select className="input" value={view} onChange={(e) => setView(e.target.value as View)}>
              <option value="student">By student</option>
              <option value="class">By class</option>
              <option value="all">All entries</option>
            </select>
          </div>
          {view === 'student' && (
            <div className="md:col-span-2">
              <label className="label">Student</label>
              <select className="input" value={studentId ?? ''} onChange={(e) => setStudentId(e.target.value || null)}>
                <option value="">Select student</option>
                {sessionStudents.map((s) => (
                  <option key={s.id} value={s.id}>{s.admissionNo} — {fullName(s)}</option>
                ))}
              </select>
            </div>
          )}
          {view === 'class' && (
            <div>
              <label className="label">Class</label>
              <select className="input" value={classId} onChange={(e) => setClassId(e.target.value)}>
                <option value="">Select class</option>
                {sessionClasses.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="label">Status</label>
            <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All</option>
              <option value="due">Due</option>
              <option value="partial">Partial</option>
              <option value="paid">Paid</option>
              <option value="overpaid">Overpaid</option>
              <option value="waived">Waived</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
          <div>
            <label className="label">Month</label>
            <select className="input" value={month} onChange={(e) => setMonth(e.target.value)}>
              <option value="">All</option>
              {months.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="label">Search</label>
            <div className="relative">
              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400"><Icon.Search /></span>
              <input className="input pl-8" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Description, name, adm no…" />
            </div>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
          <Tile label="Entries" value={rows.length} />
          <Tile label="Total amount" value={`₹ ${totals.amount.toLocaleString('en-IN')}`} />
          <Tile label="Discount" value={`₹ ${totals.discount.toLocaleString('en-IN')}`} accent="text-emerald-700" />
          <Tile label="Paid" value={`₹ ${totals.paid.toLocaleString('en-IN')}`} accent="text-brand-700" />
          <Tile label="Outstanding" value={`₹ ${totals.outstanding.toLocaleString('en-IN')}`} accent={totals.outstanding > 0 ? 'text-rose-700' : 'text-emerald-700'} />
        </div>
      </div>

      {student && view === 'student' && (
        <div className="card card-pad mb-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <div className="text-lg font-semibold">{fullName(student)}</div>
              <div className="text-xs text-slate-500">{student.admissionNo} · {db.classes.find((c) => c.id === student.classId)?.name ?? '—'}</div>
            </div>
            <div className="flex gap-2">
              <a className="btn-secondary btn-sm" href={`/students/${student.id}`}><Icon.Eye /> Profile</a>
              <a className="btn-primary btn-sm" href={`/fees/collect?student=${student.id}`}><Icon.Plus /> Collect Fee</a>
            </div>
          </div>
        </div>
      )}

      <div className="card card-pad">
        <DataTable
          rows={rows}
          columns={[
            {
              key: 'stu', header: 'Student', render: (l) => {
                const s = db.students.find((x) => x.id === l.studentId)
                return s ? (
                  <a className="hover:underline" href={`/students/${s.id}`}>
                    <div className="font-medium">{fullName(s)}</div>
                    <div className="text-xs text-slate-500">{s.admissionNo}</div>
                  </a>
                ) : '—'
              }
            },
            { key: 'desc', header: 'Description', render: (l) => <div className="text-sm">{l.description}</div> },
            { key: 'month', header: 'Month', width: '100px', render: (l) => <span className="text-xs font-mono">{l.billingMonth}</span> },
            { key: 'due', header: 'Due Date', width: '120px', render: (l) => <span className="text-xs">{formatDate(l.dueDate, db.settings.dateFormat)}</span> },
            { key: 'amt', header: 'Amount', render: (l) => <span className="font-mono">₹ {l.amount.toLocaleString('en-IN')}</span> },
            { key: 'disc', header: 'Discount', render: (l) => l.discount ? <span className="font-mono text-emerald-700">−₹ {l.discount.toLocaleString('en-IN')}</span> : '—' },
            { key: 'fine', header: 'Fine', render: (l) => l.fine ? <span className="font-mono text-rose-700">+₹ {l.fine.toLocaleString('en-IN')}</span> : '—' },
            { key: 'paid', header: 'Paid', render: (l) => <span className="font-mono">₹ {l.paid.toLocaleString('en-IN')}</span> },
            { key: 'status', header: 'Status', width: '110px', render: (l) => {
              const cls = l.status === 'paid' ? 'badge-green' :
                l.status === 'partial' ? 'badge-amber' :
                l.status === 'overdue' ? 'badge-red' :
                l.status === 'overpaid' ? 'badge-blue' :
                l.status === 'waived' ? 'badge-slate' :
                'badge-slate'
              return <span className={cls}>{l.status}</span>
            } },
          ]}
          empty={
            <div className="text-center py-6">
              <p className="text-sm text-slate-500 mb-3">No ledger entries match your filters.</p>
              <p className="text-xs text-slate-400">Try changing filters, or go to <a className="text-brand-600 hover:underline" href="/fees/generate">Generate Ledger</a> to create monthly dues.</p>
            </div>
          }
        />
      </div>

      <div className="hidden print:block" id="ledger-printable">
        <h1 style={{ fontSize: 20, fontWeight: 700 }}>{db.settings.name} — Fee Ledger</h1>
        <p style={{ fontSize: 12 }}>Generated: {new Date().toLocaleString()}</p>
        {student && <p style={{ fontSize: 12 }}>Student: {fullName(student)} ({student.admissionNo})</p>}
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 12 }}>
          <thead>
            <tr style={{ background: '#f1f5f9' }}>
              <th style={td}>Student</th>
              <th style={td}>Description</th>
              <th style={td}>Month</th>
              <th style={td}>Amount</th>
              <th style={td}>Paid</th>
              <th style={td}>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((l) => {
              const s = db.students.find((x) => x.id === l.studentId)
              return (
                <tr key={l.id}>
                  <td style={td}>{s ? `${fullName(s)} (${s.admissionNo})` : '—'}</td>
                  <td style={td}>{l.description}</td>
                  <td style={td}>{l.billingMonth}</td>
                  <td style={td}>₹ {l.amount.toLocaleString('en-IN')}</td>
                  <td style={td}>₹ {l.paid.toLocaleString('en-IN')}</td>
                  <td style={td}>{l.status}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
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

const td: React.CSSProperties = { border: '1px solid #cbd5e1', padding: '4px 6px', fontSize: 12, textAlign: 'left' }
