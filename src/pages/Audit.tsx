import { useState, useMemo } from 'react'
import { Layout } from '@/components/Layout'
import { DataTable } from '@/components/DataTable'
import { useDB } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { downloadCsv } from '@/utils/format'
import type { AuditAction } from '@/types'
import { Icon } from '@/components/Icons'

const ACTIONS: AuditAction[] = ['create', 'update', 'delete', 'archive', 'restore', 'transfer', 'login', 'logout', 'print', 'export']

const ENTITIES = [
  'student', 'staff', 'class', 'section', 'session',
  'department', 'designation',
  'subject', 'class_subject', 'timetable', 'room', 'syllabus',
  'homework', 'attendance', 'staff_attendance', 'examination', 'exam_subject_config', 'mark',
  'fee_head', 'fee_structure', 'fee_assignment', 'fee_ledger',
  'fee_payment', 'fee_discount', 'enquiry', 'lead',
  'leave', 'refund',
  'settings', 'system',
]

export default function AuditPage() {
  const db = useDB()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [action, setAction] = useState<AuditAction | ''>('')
  const [entity, setEntity] = useState('')
  const [userFilter, setUserFilter] = useState('')

  const rows = useMemo(() => {
    return db.audit
      .filter((a) => (action ? a.action === action : true))
      .filter((a) => (entity ? a.entity === entity : true))
      .filter((a) => (userFilter ? a.userId === userFilter : true))
      .filter((a) => {
        if (!search.trim()) return true
        const q = search.toLowerCase()
        return (
          a.description.toLowerCase().includes(q) ||
          (a.entityLabel ?? '').toLowerCase().includes(q) ||
          a.userName.toLowerCase().includes(q)
        )
      })
  }, [db.audit, action, entity, userFilter, search])

  function exportAudit() {
    const csv = [
      ['At', 'User', 'Action', 'Entity', 'Label', 'Description'].join(','),
      ...rows.map((r) => [
        new Date(r.at).toISOString(),
        r.userName,
        r.action,
        r.entity,
        r.entityLabel ?? '',
        `"${r.description.replace(/"/g, '""')}"`,
      ].join(',')),
    ].join('\n')
    downloadCsv(`audit-log-${new Date().toISOString().slice(0, 10)}.csv`, [csv.split('\n')[0].split(','), ...csv.split('\n').slice(1).map((l) => l.split(','))])
    toast.push(`Exported ${rows.length} entries`, 'success')
  }

  const users = useMemo(() => Array.from(new Set(db.audit.map((a) => a.userId))).map((id) => db.audit.find((a) => a.userId === id)!), [db.audit])

  return (
    <Layout
      title="Audit Log"
      subtitle="Every important action in the ERP is recorded here."
      actions={
        <button className="btn-secondary" onClick={exportAudit} disabled={!rows.length}>
          <Icon.Export /> Export
        </button>
      }
    >
      <div className="card mb-4 card-pad">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2">
            <label className="label">Search</label>
            <div className="relative">
              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400">
                <Icon.Search />
              </span>
              <input className="input pl-8" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Description, label, user…" />
            </div>
          </div>
          <div>
            <label className="label">Action</label>
            <select className="input" value={action} onChange={(e) => setAction(e.target.value as any)}>
              <option value="">All</option>
              {ACTIONS.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Entity</label>
            <select className="input" value={entity} onChange={(e) => setEntity(e.target.value)}>
              <option value="">All</option>
              {ENTITIES.map((e) => <option key={e} value={e}>{e}</option>)}
            </select>
          </div>
          <div>
            <label className="label">User</label>
            <select className="input" value={userFilter} onChange={(e) => setUserFilter(e.target.value)}>
              <option value="">All</option>
              {users.map((u) => <option key={u.userId} value={u.userId}>{u.userName}</option>)}
            </select>
          </div>
        </div>
      </div>

      <div className="card card-pad">
        <DataTable
          rows={rows}
          columns={[
            {
              key: 'at',
              header: 'When',
              width: '180px',
              render: (r) => <span className="text-xs text-slate-500">{new Date(r.at).toLocaleString()}</span>,
            },
            {
              key: 'user',
              header: 'User',
              render: (r) => <span className="font-medium">{r.userName}</span>,
            },
            {
              key: 'action',
              header: 'Action',
              width: '100px',
              render: (r) => <span className={actionBadge(r.action)}>{r.action}</span>,
            },
            {
              key: 'entity',
              header: 'Entity',
              width: '120px',
              render: (r) => (
                <span>
                  {r.entity}
                  {r.entityLabel ? <span className="text-slate-400 text-xs"> · {r.entityLabel}</span> : null}
                </span>
              ),
            },
            {
              key: 'desc',
              header: 'Description',
              render: (r) => <span className="text-slate-700">{r.description}</span>,
            },
          ]}
          empty={<p className="text-sm text-slate-500">No entries match your filters.</p>}
        />
      </div>
    </Layout>
  )
}

function actionBadge(a: string) {
  const map: Record<string, string> = {
    create: 'badge-blue',
    update: 'badge-amber',
    delete: 'badge-red',
    archive: 'badge-slate',
    restore: 'badge-green',
    transfer: 'badge-blue',
    login: 'badge-green',
    logout: 'badge-slate',
    print: 'badge-slate',
    export: 'badge-blue',
  }
  return map[a] ?? 'badge-slate'
}
