import { useMemo, useState } from 'react'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { Modal, ConfirmDialog } from '@/components/Modal'
import { DataTable } from '@/components/DataTable'
import { useDB, useActiveSession, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { Field, FormSection, Checkbox } from '@/components/Field'
import { AssignFeeModal } from '@/components/AssignFeeModal'
import { uid, nowISO } from '@/utils/id'
import { store } from '@/store/db'
import type { FeeAssignment, FeeAssignmentScope, DB } from '@/types'

interface Form {
  id?: string
  scope: FeeAssignmentScope
  classId: string
  sectionId: string
  studentId: string
  structureId: string
  effectiveFromMonth: number
  notes: string
  active: boolean
}

const empty = (): Form => ({
  scope: 'class',
  classId: '',
  sectionId: '',
  studentId: '',
  structureId: '',
  effectiveFromMonth: 4,
  notes: '',
  active: true,
})

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export default function FeeAssignmentsPage() {
  const db = useDB()
  const active = useActiveSession()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()
  const [form, setForm] = useState<Form>(empty())
  const [open, setOpen] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [del, setDel] = useState<FeeAssignment | null>(null)
  const [filterScope, setFilterScope] = useState<FeeAssignmentScope | ''>('')
  const [quickAssignStudent, setQuickAssignStudent] = useState<string | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)

  const sessionClasses = useMemo(
    () => (active ? db.classes.filter((c) => c.sessionId === active.id).sort((a, b) => a.order - b.order) : []),
    [db.classes, active],
  )
  const sessionSections = useMemo(
    () => (active && form.classId ? db.sections.filter((s) => s.classId === form.classId) : []),
    [db.sections, form.classId, active],
  )
  const activeStudents = useMemo(
    () => (active ? db.students.filter((s) => s.sessionId === active.id && s.status === 'active') : []),
    [db.students, active],
  )
  const activeStructures = useMemo(
    () => (active ? db.feeStructures.filter((s) => s.sessionId === active.id && s.active) : []),
    [db.feeStructures, active],
  )

  const assignments = useMemo(() => {
    if (!active) return []
    return db.feeAssignments
      .filter((a) => a.sessionId === active.id)
      .filter((a) => (filterScope ? a.scope === filterScope : true))
      .sort((a, b) => a.scope.localeCompare(b.scope))
  }, [db.feeAssignments, active, filterScope])

  function openCreate() {
    if (!active) {
      toast.push('No active session.', 'error')
      return
    }
    setForm(empty())
    setErrors({})
    setOpen(true)
  }

  function openEdit(a: FeeAssignment) {
    setForm({
      id: a.id,
      scope: a.scope,
      classId: a.classId ?? '',
      sectionId: a.sectionId ?? '',
      studentId: a.studentId ?? '',
      structureId: a.structureId,
      effectiveFromMonth: a.effectiveFromMonth,
      notes: a.notes ?? '',
      active: a.active,
    })
    setErrors({})
    setOpen(true)
  }

  function validate(): boolean {
    const e: Record<string, string> = {}
    if (!form.structureId) e.structureId = 'Select a structure'
    if (form.scope === 'class' && !form.classId) e.classId = 'Required'
    if (form.scope === 'section' && (!form.classId || !form.sectionId)) e.classId = 'Required'
    if (form.scope === 'student' && !form.studentId) e.studentId = 'Required'
    if (form.effectiveFromMonth < 1 || form.effectiveFromMonth > 12) e.effectiveFromMonth = '1-12'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  function save() {
    if (!active || !validate()) return
    const data: any = {
      sessionId: active.id,
      scope: form.scope,
      structureId: form.structureId,
      effectiveFromMonth: form.effectiveFromMonth,
      notes: form.notes.trim() || undefined,
      active: form.active,
    }
    if (form.scope === 'class') {
      data.classId = form.classId
      data.sectionId = undefined
      data.studentId = undefined
    } else if (form.scope === 'section') {
      data.classId = form.classId
      data.sectionId = form.sectionId
      data.studentId = undefined
    } else {
      data.classId = undefined
      data.sectionId = undefined
      data.studentId = form.studentId
    }

    if (form.id) {
      store.setState((s: DB) => ({
        ...s,
        feeAssignments: s.feeAssignments.map((a) => (a.id === form.id ? { ...a, ...data, updatedAt: nowISO() } : a)),
      }))
      audit.log(
        { action: 'update', entity: 'fee_assignment', entityId: form.id, entityLabel: describeAssignment(data, db), description: `Updated fee assignment` },
        user,
      )
      toast.push('Assignment updated', 'success')
    } else {
      const id = uid('fa')
      store.setState((s: DB) => ({
        ...s,
        feeAssignments: [...s.feeAssignments, { id, ...data, createdAt: nowISO(), updatedAt: nowISO() }],
      }))
      audit.log(
        { action: 'create', entity: 'fee_assignment', entityId: id, entityLabel: describeAssignment(data, db), description: `Created fee assignment` },
        user,
      )
      toast.push('Assignment created', 'success')
    }
    setOpen(false)
  }

  function handleDelete() {
    if (!del) return
    store.setState((s: DB) => ({ ...s, feeAssignments: s.feeAssignments.filter((a) => a.id !== del.id) }))
    audit.log(
      { action: 'delete', entity: 'fee_assignment', entityId: del.id, entityLabel: describeAssignment(del, db), description: `Deleted fee assignment` },
      user,
    )
    toast.push('Assignment removed', 'success')
  }

  return (
    <Layout
      title="Fee Assignments"
      subtitle="Link a fee structure to a class, section or individual student for the active session."
      actions={
        <div className="flex gap-2 flex-wrap">
          <button
            className="btn-secondary"
            onClick={() => {
              if (activeStudents.length === 0) {
                toast.push('No active students in this session.', 'error')
                return
              }
              setPickerOpen(true)
            }}
            disabled={!active || activeStudents.length === 0}
            title="Assign a single fee head directly to one student (creates a ledger entry immediately)"
          >
            <Icon.Plus /> Quick Assign
          </button>
          <button className="btn-primary" onClick={openCreate} disabled={!active}>
            <Icon.Plus /> New Assignment
          </button>
        </div>
      }
    >
      <div className="card mb-4 card-pad">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="label">Filter by scope</label>
            <select className="input" value={filterScope} onChange={(e) => setFilterScope(e.target.value as any)}>
              <option value="">All</option>
              <option value="class">Class</option>
              <option value="section">Section</option>
              <option value="student">Student</option>
            </select>
          </div>
          <div className="text-xs text-slate-500">
            {assignments.length} assignment(s) in {active?.name ?? '—'}
          </div>
        </div>
      </div>

      <div className="card card-pad">
        <DataTable
          rows={assignments}
          columns={[
            { key: 'scope', header: 'Scope', width: '100px', render: (a) => <span className="badge-blue capitalize">{a.scope}</span> },
            { key: 'target', header: 'Target', render: (a) => {
              if (a.scope === 'class') {
                const c = db.classes.find((x) => x.id === a.classId)
                return <div className="text-sm">All students of <span className="font-medium">{c?.name ?? '—'}</span></div>
              } else if (a.scope === 'section') {
                const c = db.classes.find((x) => x.id === a.classId)
                const s = db.sections.find((x) => x.id === a.sectionId)
                return <div className="text-sm">{c?.name ?? '—'} / <span className="font-medium">{s?.name ?? '—'}</span></div>
              } else {
                const stu = db.students.find((x) => x.id === a.studentId)
                return <div className="text-sm"><span className="font-medium">{stu ? fullName(stu) : '—'}</span> <span className="text-xs text-slate-500">({stu?.admissionNo})</span></div>
              }
            } },
            { key: 'structure', header: 'Structure', render: (a) => {
              const s = db.feeStructures.find((x) => x.id === a.structureId)
              return <span>{s?.name ?? '—'}</span>
            } },
            { key: 'eff', header: 'Effective From', width: '140px', render: (a) => MONTHS[a.effectiveFromMonth - 1] },
            { key: 'state', header: 'State', width: '110px', render: (a) => a.active ? <span className="badge-green">Active</span> : <span className="badge-amber">Inactive</span> },
            { key: 'actions', header: 'Actions', width: '150px', render: (a) => (
              <div className="flex flex-wrap gap-1">
                <button className="btn-secondary btn-sm" onClick={() => openEdit(a)}><Icon.Edit /></button>
                <button className="btn-danger btn-sm" onClick={() => setDel(a)}><Icon.Trash /></button>
              </div>
            ) },
          ]}
          empty={
            <div className="text-center py-6">
              <p className="text-sm text-slate-500 mb-3">No fee assignments yet.</p>
              <button className="btn-primary" onClick={openCreate}><Icon.Plus /> Add first assignment</button>
            </div>
          }
        />
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={form.id ? 'Edit Fee Assignment' : 'New Fee Assignment'}
        size="md"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={save}>{form.id ? 'Update' : 'Create'}</button>
          </>
        }
      >
        <FormSection title="Assignment details">
          <Field label="Scope" htmlFor="scope">
            <select id="scope" className="input" value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value as FeeAssignmentScope })}>
              <option value="class">Entire class</option>
              <option value="section">Specific section</option>
              <option value="student">Individual student</option>
            </select>
          </Field>
          <Field label="Fee structure" required error={errors.structureId} htmlFor="str">
            <select id="str" className="input" value={form.structureId} onChange={(e) => setForm({ ...form, structureId: e.target.value })}>
              <option value="">Select structure</option>
              {activeStructures.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </Field>
          {form.scope === 'class' && (
            <Field label="Class" required error={errors.classId} htmlFor="cl">
              <select id="cl" className="input" value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })}>
                <option value="">Select class</option>
                {sessionClasses.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} {c.level ? `(${c.level})` : ''}</option>
                ))}
              </select>
            </Field>
          )}
          {form.scope === 'section' && (
            <>
              <Field label="Class" required error={errors.classId} htmlFor="cl2">
                <select id="cl2" className="input" value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value, sectionId: '' })}>
                  <option value="">Select class</option>
                  {sessionClasses.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="Section" htmlFor="sec2">
                <select id="sec2" className="input" value={form.sectionId} onChange={(e) => setForm({ ...form, sectionId: e.target.value })} disabled={!form.classId}>
                  <option value="">Select section</option>
                  {sessionSections.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </Field>
            </>
          )}
          {form.scope === 'student' && (
            <Field label="Student" required error={errors.studentId} htmlFor="stu">
              <select id="stu" className="input" value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })}>
                <option value="">Select student</option>
                {activeStudents.map((s) => (
                  <option key={s.id} value={s.id}>{s.admissionNo} — {fullName(s)}</option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Effective from month" error={errors.effectiveFromMonth} htmlFor="emm">
            <select id="emm" className="input" value={form.effectiveFromMonth} onChange={(e) => setForm({ ...form, effectiveFromMonth: Number(e.target.value) })}>
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>{m}</option>
              ))}
            </select>
          </Field>
          <Field label="Active" htmlFor="aa">
            <Checkbox label="Assignment is active" checked={form.active} onChange={(v) => setForm({ ...form, active: v })} />
          </Field>
          <div className="md:col-span-2">
            <Field label="Notes">
              <textarea className="input min-h-[60px]" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </Field>
          </div>
        </FormSection>
      </Modal>

      <ConfirmDialog
        open={!!del}
        onClose={() => setDel(null)}
        onConfirm={handleDelete}
        title="Remove assignment?"
        message="The fee structure will no longer apply to this class/section/student. Existing ledger entries are not affected."
        danger
        confirmText="Remove"
      />

      {/* Quick assign: pick student first, then open AssignFeeModal */}
      <Modal
        open={pickerOpen}
        onClose={() => {
          setPickerOpen(false)
          setQuickAssignStudent(null)
        }}
        title="Quick Assign — pick a student"
        description="Pick a student to assign a fee head directly. The next dialog will let you pick the session, month and fee heads."
        size="md"
        footer={
          <>
            <button
              className="btn-secondary"
              onClick={() => {
                setPickerOpen(false)
                setQuickAssignStudent(null)
              }}
            >
              Cancel
            </button>
            <button
              className="btn-primary"
              onClick={() => {
                if (!quickAssignStudent) {
                  toast.push('Please select a student first.', 'error')
                  return
                }
                setPickerOpen(false)
              }}
              disabled={!quickAssignStudent}
            >
              Continue
            </button>
          </>
        }
      >
        <Field label="Student" htmlFor="qa-stu">
          <select
            id="qa-stu"
            className="input"
            value={quickAssignStudent ?? ''}
            onChange={(e) => setQuickAssignStudent(e.target.value || null)}
          >
            <option value="">Select a student…</option>
            {activeStudents.map((s) => (
              <option key={s.id} value={s.id}>
                {s.admissionNo} — {fullName(s)}
              </option>
            ))}
          </select>
        </Field>
      </Modal>

      {quickAssignStudent && (
        <AssignFeeModal
          open={!!quickAssignStudent}
          onClose={() => {
            setQuickAssignStudent(null)
          }}
          studentId={quickAssignStudent}
        />
      )}
    </Layout>
  )
}

function fullName(s: any) {
  return [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ').trim()
}

function describeAssignment(a: any, db: DB): string {
  if (a.scope === 'class') return `Class ${db.classes.find((c) => c.id === a.classId)?.name ?? '—'}`
  if (a.scope === 'section') {
    const c = db.classes.find((x) => x.id === a.classId)
    const s = db.sections.find((x) => x.id === a.sectionId)
    return `Section ${c?.name ?? '—'}/${s?.name ?? '—'}`
  }
  const stu = db.students.find((x) => x.id === a.studentId)
  return stu ? `Student ${stu.admissionNo}` : 'Student'
}
