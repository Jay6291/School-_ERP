import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { DataTable } from '@/components/DataTable'
import { useDB, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { ConfirmDialog } from '@/components/Modal'
import { Checkbox } from '@/components/Field'
import { fullName, formatDate, downloadCsv, calcAge } from '@/utils/format'
import { printElement } from '@/utils/print'
import type { Staff, StaffStatus, DB } from '@/types'
import { store } from '@/store/db'
import { nowISO } from '@/utils/id'

export default function StaffPage() {
  const db = useDB()
  const navigate = useNavigate()
  const toast = useToast()
  const audit = useAudit()
  const { user } = useAuth()

  const [search, setSearch] = useState('')
  const [dept, setDept] = useState('')
  const [des, setDes] = useState('')
  const [status, setStatus] = useState<StaffStatus | ''>('')
  const [gender, setGender] = useState('')
  const [activeOnly, setActiveOnly] = useState(false)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [del, setDel] = useState<Staff | null>(null)

  const filtered = useMemo(() => {
    return db.staff
      .filter((s) => (activeOnly ? s.status === 'active' : true))
      .filter((s) => (dept ? s.departmentId === dept : true))
      .filter((s) => (des ? s.designationId === des : true))
      .filter((s) => (status ? s.status === status : true))
      .filter((s) => (gender ? s.gender === gender : true))
      .filter((s) => {
        if (!search.trim()) return true
        const q = search.trim().toLowerCase()
        return (
          s.firstName.toLowerCase().includes(q) ||
          s.lastName.toLowerCase().includes(q) ||
          (s.middleName ?? '').toLowerCase().includes(q) ||
          s.employeeId.toLowerCase().includes(q) ||
          (s.email ?? '').toLowerCase().includes(q) ||
          s.phone.includes(q)
        )
      })
      .sort((a, b) => {
        const da = db.departments.find((d) => d.id === a.departmentId)?.name ?? '~'
        const db_ = db.departments.find((d) => d.id === b.departmentId)?.name ?? '~'
        if (da !== db_) return da.localeCompare(db_)
        return a.firstName.localeCompare(b.firstName) || a.lastName.localeCompare(b.lastName)
      })
  }, [db, activeOnly, dept, des, status, gender, search])

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const pageRows = filtered.slice((page - 1) * pageSize, page * pageSize)

  function deptName(id: string) {
    return db.departments.find((d) => d.id === id)?.name ?? '—'
  }
  function desName(id: string) {
    return db.designations.find((d) => d.id === id)?.title ?? '—'
  }

  function exportCsv() {
    const rows: (string | number)[][] = [
      ['Employee ID', 'Name', 'Gender', 'DOB', 'Department', 'Designation', 'Phone', 'Email', 'DOJ', 'Status'],
      ...filtered.map((s) => [
        s.employeeId,
        fullName(s),
        s.gender,
        s.dob,
        deptName(s.departmentId),
        desName(s.designationId),
        s.phone,
        s.email ?? '',
        s.dateOfJoining,
        s.status,
      ]),
    ]
    downloadCsv(`staff-${new Date().toISOString().slice(0, 10)}.csv`, rows)
    toast.push(`Exported ${filtered.length} staff`, 'success')
  }

  function handleDelete() {
    if (!del) return
    const before = del
    store.setState((s: DB) => ({ ...s, staff: s.staff.filter((x) => x.id !== del.id) }))
    audit.log(
      {
        action: 'delete',
        entity: 'staff',
        entityId: del.id,
        entityLabel: del.employeeId,
        description: `Permanently deleted staff ${del.employeeId} (${fullName(del)})`,
        before,
      },
      user,
    )
    toast.push(`Deleted ${del.employeeId}`, 'success')
  }

  function handleArchive(s: Staff) {
    store.setState((state: DB) => ({
      ...state,
      staff: state.staff.map((x) =>
        x.id === s.id ? { ...x, status: 'archived', updatedAt: nowISO(), updatedBy: user?.id } : x,
      ),
    }))
    audit.log(
      { action: 'archive', entity: 'staff', entityId: s.id, entityLabel: s.employeeId, description: `Archived staff ${s.employeeId}` },
      user,
    )
    toast.push(`${s.employeeId} archived`, 'success')
  }

  function handleRestore(s: Staff) {
    store.setState((state: DB) => ({
      ...state,
      staff: state.staff.map((x) =>
        x.id === s.id ? { ...x, status: 'active', updatedAt: nowISO(), updatedBy: user?.id } : x,
      ),
    }))
    audit.log(
      { action: 'restore', entity: 'staff', entityId: s.id, entityLabel: s.employeeId, description: `Restored staff ${s.employeeId}` },
      user,
    )
    toast.push(`${s.employeeId} restored`, 'success')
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

  return (
    <Layout
      title="Staff"
      subtitle="All employees of the school — teaching, admin and support."
      actions={
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={() => printElement('staff-printable', 'Staff List')}>
            <Icon.Print /> Print
          </button>
          <button className="btn-secondary" onClick={exportCsv} disabled={!filtered.length}>
            <Icon.Export /> Export CSV
          </button>
          <button className="btn-primary" onClick={() => navigate('/staff/new')}>
            <Icon.Plus /> New Staff
          </button>
        </div>
      }
    >
      <div className="card mb-4 card-pad">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="lg:col-span-2">
            <label className="label">Search</label>
            <div className="relative">
              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400">
                <Icon.Search />
              </span>
              <input
                className="input pl-8"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1) }}
                placeholder="Name, employee ID, phone, email…"
              />
            </div>
          </div>
          <div>
            <label className="label">Department</label>
            <select className="input" value={dept} onChange={(e) => { setDept(e.target.value); setPage(1) }}>
              <option value="">All</option>
              {db.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Designation</label>
            <select className="input" value={des} onChange={(e) => { setDes(e.target.value); setPage(1) }}>
              <option value="">All</option>
              {db.designations.sort((a, b) => a.level - b.level).map((d) => (
                <option key={d.id} value={d.id}>{d.title}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Status</label>
            <select className="input" value={status} onChange={(e) => { setStatus(e.target.value as any); setPage(1) }}>
              <option value="">All</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="on_leave">On Leave</option>
              <option value="terminated">Terminated</option>
              <option value="retired">Retired</option>
              <option value="archived">Archived</option>
            </select>
          </div>
          <div>
            <label className="label">Gender</label>
            <select className="input" value={gender} onChange={(e) => { setGender(e.target.value); setPage(1) }}>
              <option value="">All</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div className="flex items-end">
            <Checkbox label="Active only" checked={activeOnly} onChange={(v) => { setActiveOnly(v); setPage(1) }} />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <div>
            Showing <span className="font-semibold text-slate-700">{filtered.length === 0 ? 0 : (page - 1) * pageSize + 1}</span>–
            <span className="font-semibold text-slate-700">{Math.min(page * pageSize, filtered.length)}</span> of{' '}
            <span className="font-semibold text-slate-700">{filtered.length}</span>
          </div>
          <div className="flex items-center gap-2">
            <span>Page size</span>
            <select className="input input-sm w-20" value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1) }}>
              {[10, 20, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
            <button className="btn-secondary btn-sm" onClick={() => setPage(Math.max(1, page - 1))} disabled={page === 1}>
              <Icon.ChevronLeft /> Prev
            </button>
            <span className="px-2">Page {page} / {totalPages}</span>
            <button className="btn-secondary btn-sm" onClick={() => setPage(Math.min(totalPages, page + 1))} disabled={page === totalPages}>
              Next <Icon.ChevronRight />
            </button>
          </div>
        </div>
      </div>

      <div className="card card-pad">
        <DataTable
          rows={pageRows}
          onRowClick={(s) => navigate(`/staff/${s.id}`)}
          columns={[
            {
              key: 'eid',
              header: 'Employee ID',
              width: '130px',
              render: (s) => <span className="font-mono text-slate-700">{s.employeeId}</span>,
            },
            {
              key: 'name',
              header: 'Name',
              render: (s) => (
                <div className="flex items-center gap-2">
                  {s.photo ? (
                    <img src={s.photo} className="h-8 w-8 rounded-full object-cover" />
                  ) : (
                    <div className="h-8 w-8 rounded-full bg-slate-200 text-slate-600 flex items-center justify-center text-xs font-semibold">
                      {s.firstName[0]}{s.lastName[0]}
                    </div>
                  )}
                  <div>
                    <div className="font-medium">{fullName(s)}</div>
                    <div className="text-xs text-slate-500">{capitalize(s.gender)} · {calcAge(s.dob)}</div>
                  </div>
                </div>
              ),
            },
            {
              key: 'dept',
              header: 'Department',
              render: (s) => <span>{deptName(s.departmentId)}</span>,
            },
            {
              key: 'des',
              header: 'Designation',
              render: (s) => <span>{desName(s.designationId)}</span>,
            },
            {
              key: 'doj',
              header: 'Date of Joining',
              render: (s) => <span className="text-sm">{formatDate(s.dateOfJoining, db.settings.dateFormat)}</span>,
            },
            {
              key: 'contact',
              header: 'Contact',
              render: (s) => (
                <div>
                  <div className="text-sm">{s.phone}</div>
                  <div className="text-xs text-slate-500">{s.email ?? '—'}</div>
                </div>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              render: (s) => statusBadge(s.status),
            },
            {
              key: 'actions',
              header: '',
              width: '150px',
              render: (s) => (
                <div className="flex flex-wrap gap-1" onClick={(e) => e.stopPropagation()}>
                  <button className="btn-secondary btn-sm" onClick={() => navigate(`/staff/${s.id}`)}><Icon.Eye /></button>
                  <button className="btn-secondary btn-sm" onClick={() => navigate(`/staff/${s.id}/edit`)}><Icon.Edit /></button>
                  {s.status === 'archived' ? (
                    <button className="btn-secondary btn-sm" onClick={() => handleRestore(s)} title="Restore"><Icon.Refresh /></button>
                  ) : (
                    <button className="btn-secondary btn-sm" onClick={() => handleArchive(s)} title="Archive">Archive</button>
                  )}
                  <button className="btn-danger btn-sm" onClick={() => setDel(s)} title="Delete"><Icon.Trash /></button>
                </div>
              ),
            },
          ]}
          empty={
            <div className="text-center py-6">
              <p className="text-sm text-slate-500 mb-3">No staff match your filters.</p>
              <button className="btn-primary" onClick={() => navigate('/staff/new')}><Icon.Plus /> Onboard first staff</button>
            </div>
          }
        />
      </div>

      <div className="hidden print:block" id="staff-printable">
        <h1 style={{ fontSize: 20, fontWeight: 700 }}>{db.settings.name} — Staff List</h1>
        <p style={{ fontSize: 12 }}>Generated: {new Date().toLocaleString()}</p>
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 12 }}>
          <thead>
            <tr style={{ background: '#f1f5f9' }}>
              <th style={td}>Emp ID</th>
              <th style={td}>Name</th>
              <th style={td}>Department</th>
              <th style={td}>Designation</th>
              <th style={td}>Phone</th>
              <th style={td}>DOJ</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((s) => (
              <tr key={s.id}>
                <td style={td}>{s.employeeId}</td>
                <td style={td}>{fullName(s)}</td>
                <td style={td}>{deptName(s.departmentId)}</td>
                <td style={td}>{desName(s.designationId)}</td>
                <td style={td}>{s.phone}</td>
                <td style={td}>{formatDate(s.dateOfJoining, db.settings.dateFormat)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={!!del}
        onClose={() => setDel(null)}
        onConfirm={handleDelete}
        title="Delete staff permanently?"
        message={`${del?.employeeId} (${del ? fullName(del) : ''}) will be removed. Prefer Archive to keep history.`}
        confirmText="Delete"
        danger
      />
    </Layout>
  )
}

function capitalize(s: string) {
  return s ? s[0].toUpperCase() + s.slice(1) : '—'
}

const td: React.CSSProperties = { border: '1px solid #cbd5e1', padding: '4px 6px', fontSize: 12, textAlign: 'left' }
