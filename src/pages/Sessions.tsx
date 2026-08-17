import { useState } from 'react'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { Modal, ConfirmDialog } from '@/components/Modal'
import { DataTable } from '@/components/DataTable'
import { useDB, useActiveSession, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { Field, TextInput } from '@/components/Field'
import type { AcademicSession, DB } from '@/types'
import { uid, nowISO } from '@/utils/id'
import { isDate } from '@/utils/validation'
import { formatDate } from '@/utils/format'
import { store } from '@/store/db'

interface FormState {
  id?: string
  name: string
  startDate: string
  endDate: string
  active: boolean
  archived: boolean
  remarks: string
}

const emptyForm: FormState = {
  name: '',
  startDate: '',
  endDate: '',
  active: false,
  archived: false,
  remarks: '',
}

export default function SessionsPage() {
  const db = useDB()
  const { switchSession } = useAuth()
  const active = useActiveSession()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()

  const [form, setForm] = useState<FormState>(emptyForm)
  const [open, setOpen] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [del, setDel] = useState<AcademicSession | null>(null)

  function openCreate() {
    setForm(emptyForm)
    setErrors({})
    setOpen(true)
  }

  function openEdit(s: AcademicSession) {
    setForm({
      id: s.id,
      name: s.name,
      startDate: s.startDate,
      endDate: s.endDate,
      active: s.active,
      archived: s.archived,
      remarks: s.remarks ?? '',
    })
    setErrors({})
    setOpen(true)
  }

  function validate(): boolean {
    const e: Record<string, string> = {}
    if (!form.name.trim()) e.name = 'Required'
    if (!form.startDate || !isDate(form.startDate)) e.startDate = 'Invalid date'
    if (!form.endDate || !isDate(form.endDate)) e.endDate = 'Invalid date'
    if (form.startDate && form.endDate && new Date(form.startDate) >= new Date(form.endDate)) {
      e.endDate = 'End date must be after start date'
    }
    if (
      db.sessions.some(
        (s) => s.name.trim().toLowerCase() === form.name.trim().toLowerCase() && s.id !== form.id,
      )
    ) {
      e.name = 'Another session with this name exists'
    }
    setErrors(e)
    return Object.keys(e).length === 0
  }

  function save() {
    if (!validate()) return
    const isEdit = !!form.id
    if (isEdit) {
      const willBeActive = form.active
      store.setState((s: DB) => ({
        ...s,
        sessions: s.sessions.map((x) =>
          x.id === form.id
            ? { ...x, ...form, updatedAt: nowISO() }
            : willBeActive
            ? { ...x, active: false, updatedAt: nowISO() }
            : x,
        ),
      }))
      audit.log(
        {
          action: 'update',
          entity: 'session',
          entityId: form.id,
          entityLabel: form.name,
          description: `Updated academic session "${form.name}"`,
        },
        user,
      )
      toast.push('Session updated', 'success')
    } else {
      const id = uid('sess')
      store.setState((s: DB) => ({
        ...s,
        sessions: [
          ...s.sessions.map((x) => (form.active ? { ...x, active: false } : x)),
          {
            id,
            ...form,
            createdAt: nowISO(),
            updatedAt: nowISO(),
          },
        ],
      }))
      audit.log(
        {
          action: 'create',
          entity: 'session',
          entityId: id,
          entityLabel: form.name,
          description: `Created academic session "${form.name}"`,
        },
        user,
      )
      toast.push('Session created', 'success')
    }
    setOpen(false)
  }

  function handleDelete() {
    if (!del) return
    const used = {
      classes: db.classes.filter((c) => c.sessionId === del.id).length,
      sections: db.sections.filter((s) => s.sessionId === del.id).length,
      students: db.students.filter((s) => s.sessionId === del.id).length,
      subjects: db.subjects.filter((x) => x.sessionId === del.id).length,
      classSubjects: db.classSubjects.filter((x) => x.sessionId === del.id).length,
      periods: db.periods.filter((x) => x.sessionId === del.id).length,
      workingDays: db.workingDays.filter((x) => x.sessionId === del.id).length,
      rooms: db.rooms.filter((x) => x.sessionId === del.id).length,
      timetable: db.timetable.filter((x) => x.sessionId === del.id).length,
      syllabus: db.syllabus.filter((x) => x.sessionId === del.id).length,
      homework: db.homework.filter((x) => x.sessionId === del.id).length,
      attendance: db.attendance.filter((x) => x.sessionId === del.id).length,
      examinations: db.examinations.filter((x) => x.sessionId === del.id).length,
      examSubjectConfigs: db.examSubjectConfigs.filter((x) =>
        db.examinations.some((e) => e.id === x.examId && e.sessionId === del.id),
      ).length,
      marks: db.marks.filter((x) => x.examId && db.examinations.some((e) => e.id === x.examId && e.sessionId === del.id)).length,
      feeStructures: db.feeStructures.filter((x) => x.sessionId === del.id).length,
      feeAssignments: db.feeAssignments.filter((x) => x.sessionId === del.id).length,
      feeLedger: db.feeLedger.filter((x) => x.sessionId === del.id).length,
      feePayments: db.feePayments.filter((x) => x.sessionId === del.id).length,
      feeDiscounts: db.feeDiscounts.filter((x) => x.sessionId === del.id).length,
      enquiries: db.enquiries.filter((x) => x.sessionId === del.id).length,
    }
    const blocking = Object.entries(used)
      .filter(([, n]) => n > 0)
      .map(([k, n]) => `${n} ${k.replace(/([A-Z])/g, ' $1').toLowerCase()}`)
    if (blocking.length > 0) {
      toast.push(
        `Cannot delete — session is used by: ${blocking.slice(0, 6).join(', ')}${blocking.length > 6 ? `, +${blocking.length - 6} more` : ''}.`,
        'error',
      )
      return
    }
    store.setState((s: DB) => ({ ...s, sessions: s.sessions.filter((x) => x.id !== del.id) }))
    audit.log(
      {
        action: 'delete',
        entity: 'session',
        entityId: del.id,
        entityLabel: del.name,
        description: `Deleted academic session "${del.name}"`,
      },
      user,
    )
    toast.push('Session deleted', 'success')
  }

  function toggleActive(s: AcademicSession) {
    store.setState((state: DB) => ({
      ...state,
      sessions: state.sessions.map((x) =>
        x.id === s.id
          ? { ...x, active: !x.active, updatedAt: nowISO() }
          : { ...x, active: false, updatedAt: nowISO() },
      ),
    }))
    audit.log(
      {
        action: 'update',
        entity: 'session',
        entityId: s.id,
        entityLabel: s.name,
        description: `Toggled active state for "${s.name}"`,
      },
      user,
    )
    toast.push('Session updated', 'success')
  }

  function toggleArchive(s: AcademicSession) {
    store.setState((state: DB) => ({
      ...state,
      sessions: state.sessions.map((x) =>
        x.id === s.id ? { ...x, archived: !x.archived, updatedAt: nowISO() } : x,
      ),
    }))
    audit.log(
      {
        action: s.archived ? 'restore' : 'archive',
        entity: 'session',
        entityId: s.id,
        entityLabel: s.name,
        description: s.archived ? `Restored "${s.name}"` : `Archived "${s.name}"`,
      },
      user,
    )
    toast.push(s.archived ? 'Restored' : 'Archived', 'success')
  }

  return (
    <Layout
      title="Academic Sessions"
      subtitle="Create and manage the academic years used across the ERP."
      actions={
        <button className="btn-primary" onClick={openCreate}>
          <Icon.Plus /> New Session
        </button>
      }
    >
      <div className="card card-pad">
        <DataTable
          rows={[...db.sessions].sort((a, b) => b.name.localeCompare(a.name))}
          columns={[
            {
              key: 'name',
              header: 'Session',
              render: (s) => (
                <div>
                  <div className="font-medium text-slate-900">{s.name}</div>
                  {s.remarks && <div className="text-xs text-slate-500">{s.remarks}</div>}
                </div>
              ),
            },
            {
              key: 'dates',
              header: 'Period',
              render: (s) => (
                <span>
                  {formatDate(s.startDate, db.settings.dateFormat)} →{' '}
                  {formatDate(s.endDate, db.settings.dateFormat)}
                </span>
              ),
            },
            {
              key: 'state',
              header: 'State',
              render: (s) => (
                <div className="flex flex-wrap gap-1">
                  {s.active && <span className="badge-blue">Active</span>}
                  {s.archived && <span className="badge-slate">Archived</span>}
                  {!s.active && !s.archived && <span className="badge-amber">Inactive</span>}
                  {active?.id === s.id && <span className="badge-green">Current view</span>}
                </div>
              ),
            },
            {
              key: 'actions',
              header: 'Actions',
              width: '360px',
              render: (s) => (
                <div className="flex flex-wrap gap-1">
                  <button className="btn-secondary btn-sm" onClick={() => switchSession(s.id)}>
                    {active?.id === s.id ? 'Viewing' : 'View'}
                  </button>
                  <button className="btn-secondary btn-sm" onClick={() => toggleActive(s)}>
                    {s.active ? 'Deactivate' : 'Activate'}
                  </button>
                  <button className="btn-secondary btn-sm" onClick={() => toggleArchive(s)}>
                    {s.archived ? 'Unarchive' : 'Archive'}
                  </button>
                  <button className="btn-secondary btn-sm" onClick={() => openEdit(s)}>
                    <Icon.Edit /> Edit
                  </button>
                  <button className="btn-danger btn-sm" onClick={() => setDel(s)}>
                    <Icon.Trash />
                  </button>
                </div>
              ),
            },
          ]}
        />
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={form.id ? 'Edit Academic Session' : 'New Academic Session'}
        size="md"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={save}>{form.id ? 'Update' : 'Create'}</button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Session name" required error={errors.name} htmlFor="name">
            <TextInput
              id="name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. 2026-2027"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start date" required error={errors.startDate} htmlFor="sd">
              <TextInput
                id="sd"
                type="date"
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
              />
            </Field>
            <Field label="End date" required error={errors.endDate} htmlFor="ed">
              <TextInput
                id="ed"
                type="date"
                value={form.endDate}
                onChange={(e) => setForm({ ...form, endDate: e.target.value })}
              />
            </Field>
          </div>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => setForm({ ...form, active: e.target.checked })}
              />
              Mark as active
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.archived}
                onChange={(e) => setForm({ ...form, archived: e.target.checked })}
              />
              Archived
            </label>
          </div>
          <Field label="Remarks">
            <textarea
              className="input min-h-[60px]"
              value={form.remarks}
              onChange={(e) => setForm({ ...form, remarks: e.target.value })}
              placeholder="Optional"
            />
          </Field>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!del}
        onClose={() => setDel(null)}
        onConfirm={handleDelete}
        title="Delete session?"
        message={`"${del?.name}" will be permanently removed. This is only allowed when no classes, sections or students reference it.`}
        confirmText="Delete"
        danger
      />
    </Layout>
  )
}
