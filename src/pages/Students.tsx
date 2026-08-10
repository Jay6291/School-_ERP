import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { DataTable } from '@/components/DataTable'
import { useDB, useActiveSession, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { ConfirmDialog } from '@/components/Modal'
import { Checkbox } from '@/components/Field'
import { fullName, formatDate, downloadCsv, calcAge } from '@/utils/format'
import { printElement } from '@/utils/print'
import type { Student, StudentStatus, DB } from '@/types'
import { store } from '@/store/db'
import { nowISO } from '@/utils/id'

export default function StudentsPage() {
  const db = useDB()
  const navigate = useNavigate()
  const toast = useToast()
  const audit = useAudit()
  const { user } = useAuth()
  const active = useActiveSession()

  // Filters
  const [search, setSearch] = useState('')
  const [classId, setClassId] = useState('')
  const [sectionId, setSectionId] = useState('')
  const [status, setStatus] = useState<StudentStatus | ''>('')
  const [gender, setGender] = useState('')
  const [activeOnly, setActiveOnly] = useState(false)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [del, setDel] = useState<Student | null>(null)

  const sessionClasses = useMemo(
    () => (active ? db.classes.filter((c) => c.sessionId === active.id).sort((a, b) => a.order - b.order) : []),
    [db.classes, active],
  )
  const sessionSections = useMemo(
    () => (active && classId ? db.sections.filter((s) => s.classId === classId) : []),
    [db.sections, classId, active],
  )

  const filtered = useMemo(() => {
    if (!active) return []
    const list = db.students
      .filter((s) => s.sessionId === active.id)
      .filter((s) => (activeOnly ? s.status === 'active' : true))
      .filter((s) => (classId ? s.classId === classId : true))
      .filter((s) => (sectionId ? s.sectionId === sectionId : true))
      .filter((s) => (status ? s.status === status : true))
      .filter((s) => (gender ? s.gender === gender : true))
      .filter((s) => {
        if (!search.trim()) return true
        const q = search.trim().toLowerCase()
        return (
          s.firstName.toLowerCase().includes(q) ||
          s.lastName.toLowerCase().includes(q) ||
          (s.middleName ?? '').toLowerCase().includes(q) ||
          s.admissionNo.toLowerCase().includes(q) ||
          s.primaryGuardian.name.toLowerCase().includes(q) ||
          (s.primaryGuardian.phone ?? '').includes(q)
        )
      })

    const clsMap = new Map(db.classes.map((c) => [c.id, c]))

    const sorted = [...list].sort((a, b) => {
      const ca = clsMap.get(a.classId)?.order ?? 0
      const cb = clsMap.get(b.classId)?.order ?? 0
      if (ca !== cb) return ca - cb
      const ra = a.rollNo ?? 0
      const rb = b.rollNo ?? 0
      if (ra !== rb) return ra - rb
      return a.firstName.localeCompare(b.firstName) || a.lastName.localeCompare(b.lastName)
    })
    return sorted
  }, [db, active, activeOnly, classId, sectionId, status, gender, search])

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const pageRows = filtered.slice((page - 1) * pageSize, page * pageSize)

  function clsName(id: string) {
    return db.classes.find((c) => c.id === id)?.name ?? '—'
  }
  function secName(id: string) {
    return db.sections.find((s) => s.id === id)?.name ?? '—'
  }

  function exportCsv() {
    const rows: (string | number)[][] = [
      [
        'Admission No',
        'Name',
        'Gender',
        'DOB',
        'Age',
        'Class',
        'Section',
        'Roll No',
        'Status',
        'Father/Guardian',
        'Phone',
        'Address',
        'City',
        'State',
        'Pincode',
        'Admission Date',
      ],
      ...filtered.map((s) => [
        s.admissionNo,
        fullName(s),
        s.gender,
        s.dob,
        calcAge(s.dob),
        clsName(s.classId),
        secName(s.sectionId),
        s.rollNo ?? '',
        s.status,
        s.primaryGuardian.name,
        s.primaryGuardian.phone,
        s.address.line1,
        s.address.city,
        s.address.state,
        s.address.pincode,
        s.admissionDate,
      ]),
    ]
    downloadCsv(`students-${active?.name ?? 'all'}-${new Date().toISOString().slice(0, 10)}.csv`, rows)
    toast.push(`Exported ${filtered.length} students`, 'success')
  }

  function handleDelete() {
    if (!del) return
    const before = del
    store.setState((s: DB) => ({ ...s, students: s.students.filter((x) => x.id !== del.id) }))
    audit.log(
      {
        action: 'delete',
        entity: 'student',
        entityId: del.id,
        entityLabel: del.admissionNo,
        description: `Permanently deleted student ${del.admissionNo} (${fullName(del)})`,
        before,
      },
      user,
    )
    toast.push(`Deleted ${del.admissionNo}`, 'success')
  }

  function handleArchive(s: Student) {
    store.setState((state: DB) => ({
      ...state,
      students: state.students.map((x) =>
        x.id === s.id ? { ...x, status: 'archived', updatedAt: nowISO(), updatedBy: user?.id } : x,
      ),
    }))
    audit.log(
      {
        action: 'archive',
        entity: 'student',
        entityId: s.id,
        entityLabel: s.admissionNo,
        description: `Archived student ${s.admissionNo}`,
      },
      user,
    )
    toast.push(`${s.admissionNo} archived`, 'success')
  }

  function handleRestore(s: Student) {
    store.setState((state: DB) => ({
      ...state,
      students: state.students.map((x) =>
        x.id === s.id ? { ...x, status: 'active', updatedAt: nowISO(), updatedBy: user?.id } : x,
      ),
    }))
    audit.log(
      {
        action: 'restore',
        entity: 'student',
        entityId: s.id,
        entityLabel: s.admissionNo,
        description: `Restored student ${s.admissionNo}`,
      },
      user,
    )
    toast.push(`${s.admissionNo} restored`, 'success')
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

  return (
    <Layout
      title="Students"
      subtitle={`Manage enrolled students in ${active?.name ?? '—'}.`}
      actions={
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={() => printElement('students-printable', 'Student List')}>
            <Icon.Print /> Print
          </button>
          <button className="btn-secondary" onClick={exportCsv} disabled={!filtered.length}>
            <Icon.Export /> Export CSV
          </button>
          <button className="btn-primary" onClick={() => navigate('/admission')}>
            <Icon.Plus /> New Admission
          </button>
        </div>
      }
    >
      {/* Filters */}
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
                onChange={(e) => {
                  setSearch(e.target.value)
                  setPage(1)
                }}
                placeholder="Name, admission no, parent, phone…"
              />
            </div>
          </div>
          <div>
            <label className="label">Class</label>
            <select
              className="input"
              value={classId}
              onChange={(e) => {
                setClassId(e.target.value)
                setSectionId('')
                setPage(1)
              }}
            >
              <option value="">All</option>
              {sessionClasses.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Section</label>
            <select
              className="input"
              value={sectionId}
              onChange={(e) => {
                setSectionId(e.target.value)
                setPage(1)
              }}
              disabled={!classId}
            >
              <option value="">All</option>
              {sessionSections.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Status</label>
            <select className="input" value={status} onChange={(e) => { setStatus(e.target.value as any); setPage(1) }}>
              <option value="">All</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="archived">Archived</option>
              <option value="transferred">Transferred</option>
              <option value="alumni">Alumni</option>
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
            <span className="font-semibold text-slate-700">{filtered.length}</span> students
          </div>
          <div className="flex items-center gap-2">
            <span>Page size</span>
            <select className="input input-sm w-20" value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1) }}>
              {[10, 20, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
            <button className="btn-secondary btn-sm" onClick={() => setPage(Math.max(1, page - 1))} disabled={page === 1}>
              <Icon.ChevronLeft /> Prev
            </button>
            <span className="px-2">
              Page {page} / {totalPages}
            </span>
            <button
              className="btn-secondary btn-sm"
              onClick={() => setPage(Math.min(totalPages, page + 1))}
              disabled={page === totalPages}
            >
              Next <Icon.ChevronRight />
            </button>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="card card-pad">
        <DataTable
          rows={pageRows}
          onRowClick={(s) => navigate(`/students/${s.id}`)}
          columns={[
            {
              key: 'admission',
              header: 'Adm. No.',
              width: '110px',
              render: (s) => <span className="font-mono text-slate-700">{s.admissionNo}</span>,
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
                      {s.firstName[0]}
                      {s.lastName[0]}
                    </div>
                  )}
                  <div>
                    <div className="font-medium text-slate-900">{fullName(s)}</div>
                    <div className="text-xs text-slate-500">
                      {s.gender} · {calcAge(s.dob)}
                    </div>
                  </div>
                </div>
              ),
            },
            {
              key: 'class',
              header: 'Class / Section',
              render: (s) => (
                <div>
                  <div className="font-medium">{clsName(s.classId)}</div>
                  <div className="text-xs text-slate-500">Section {secName(s.sectionId)} {s.rollNo ? `· Roll ${s.rollNo}` : ''}</div>
                </div>
              ),
            },
            {
              key: 'parent',
              header: 'Parent',
              render: (s) => (
                <div>
                  <div className="text-sm">{s.primaryGuardian.name}</div>
                  <div className="text-xs text-slate-500">{s.primaryGuardian.phone}</div>
                </div>
              ),
            },
            {
              key: 'dob',
              header: 'DOB',
              render: (s) => <span className="text-sm">{formatDate(s.dob, db.settings.dateFormat)}</span>,
            },
            {
              key: 'status',
              header: 'Status',
              render: (s) => statusBadge(s.status),
            },
            {
              key: 'actions',
              header: '',
              width: '160px',
              render: (s) => (
                <div className="flex flex-wrap gap-1" onClick={(e) => e.stopPropagation()}>
                  <button className="btn-secondary btn-sm" onClick={() => navigate(`/students/${s.id}`)}>
                    <Icon.Eye />
                  </button>
                  <button className="btn-secondary btn-sm" onClick={() => navigate(`/students/${s.id}/edit`)}>
                    <Icon.Edit />
                  </button>
                  {s.status === 'archived' ? (
                    <button className="btn-secondary btn-sm" onClick={() => handleRestore(s)} title="Restore">
                      <Icon.Refresh />
                    </button>
                  ) : (
                    <button className="btn-secondary btn-sm" onClick={() => handleArchive(s)} title="Archive">
                      Archive
                    </button>
                  )}
                  <button className="btn-danger btn-sm" onClick={() => setDel(s)} title="Delete">
                    <Icon.Trash />
                  </button>
                </div>
              ),
            },
          ]}
          empty={
            <div className="text-center py-6">
              <p className="text-sm text-slate-500 mb-3">No students match your filters.</p>
              <button className="btn-primary" onClick={() => navigate('/admission')}>
                <Icon.Plus /> Admit a new student
              </button>
            </div>
          }
        />
      </div>

      {/* Printable (hidden) */}
      <div className="hidden print:block" id="students-printable">
        <h1 style={{ fontSize: 20, fontWeight: 700 }}>{db.settings.name} — Student List</h1>
        <p style={{ fontSize: 12 }}>Session: {active?.name ?? '—'} · Generated: {new Date().toLocaleString()}</p>
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 12 }}>
          <thead>
            <tr style={{ background: '#f1f5f9' }}>
              <th style={td}>Adm. No</th>
              <th style={td}>Name</th>
              <th style={td}>Class</th>
              <th style={td}>Section</th>
              <th style={td}>Roll</th>
              <th style={td}>Parent</th>
              <th style={td}>Phone</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((s) => (
              <tr key={s.id}>
                <td style={td}>{s.admissionNo}</td>
                <td style={td}>{fullName(s)}</td>
                <td style={td}>{clsName(s.classId)}</td>
                <td style={td}>{secName(s.sectionId)}</td>
                <td style={td}>{s.rollNo ?? ''}</td>
                <td style={td}>{s.primaryGuardian.name}</td>
                <td style={td}>{s.primaryGuardian.phone}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={!!del}
        onClose={() => setDel(null)}
        onConfirm={handleDelete}
        title="Delete student permanently?"
        message={`${del?.admissionNo} (${del ? fullName(del) : ''}) will be removed from the system. This is a hard delete — prefer Archive to retain history.`}
        confirmText="Delete"
        danger
      />
    </Layout>
  )
}

const td: React.CSSProperties = { border: '1px solid #cbd5e1', padding: '4px 6px', fontSize: 12, textAlign: 'left' }
