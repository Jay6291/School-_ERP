import { useMemo, useState } from 'react'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { Modal, ConfirmDialog } from '@/components/Modal'
import { DataTable } from '@/components/DataTable'
import { useDB, useActiveSession, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { Field, FormSection, TextInput, Select, Checkbox } from '@/components/Field'
import { uid, nowISO } from '@/utils/id'
import { store } from '@/store/db'
import type { Subject, SubjectType, DB } from '@/types'

const SUBJECT_TYPES: { value: SubjectType; label: string }[] = [
  { value: 'core', label: 'Core' },
  { value: 'language', label: 'Language' },
  { value: 'elective', label: 'Elective' },
  { value: 'co_curricular', label: 'Co-curricular' },
  { value: 'value_ed', label: 'Value Education' },
]

interface SubjectForm {
  id?: string
  code: string
  name: string
  type: SubjectType
  description: string
  countable: boolean
  maxMarks: number
  passMarks: number
  active: boolean
}

const empty: SubjectForm = {
  code: '',
  name: '',
  type: 'core',
  description: '',
  countable: true,
  maxMarks: 100,
  passMarks: 35,
  active: true,
}

export default function SubjectsPage() {
  const db = useDB()
  const active = useActiveSession()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()
  const [form, setForm] = useState<SubjectForm>(empty)
  const [open, setOpen] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [del, setDel] = useState<Subject | null>(null)
  const [search, setSearch] = useState('')
  const [cat, setCat] = useState<SubjectType | ''>('')
  const [classMapOpen, setClassMapOpen] = useState<Subject | null>(null)

  const sessionSubjects = useMemo(
    () =>
      active
        ? db.subjects
            .filter((s) => s.sessionId === active.id)
            .filter((s) => (cat ? s.type === cat : true))
            .filter((s) =>
              search
                ? s.name.toLowerCase().includes(search.toLowerCase()) ||
                  s.code.toLowerCase().includes(search.toLowerCase())
                : true,
            )
            .sort((a, b) => a.name.localeCompare(b.name))
        : [],
    [db.subjects, active, cat, search],
  )

  function openCreate() {
    if (!active) {
      toast.push('No active session', 'error')
      return
    }
    setForm(empty)
    setErrors({})
    setOpen(true)
  }

  function openEdit(s: Subject) {
    setForm({
      id: s.id,
      code: s.code,
      name: s.name,
      type: s.type,
      description: s.description ?? '',
      countable: s.countable,
      maxMarks: s.maxMarks,
      passMarks: s.passMarks,
      active: s.active,
    })
    setErrors({})
    setOpen(true)
  }

  function validate(): boolean {
    const e: Record<string, string> = {}
    if (!form.name.trim()) e.name = 'Required'
    if (!form.code.trim()) e.code = 'Required'
    if (
      db.subjects.some(
        (s) =>
          s.code.toLowerCase() === form.code.trim().toLowerCase() &&
          s.sessionId === active?.id &&
          s.id !== form.id,
      )
    )
      e.code = 'Code already exists in this session'
    if (form.maxMarks <= 0) e.maxMarks = 'Must be > 0'
    if (form.passMarks < 0) e.passMarks = 'Must be ≥ 0'
    if (form.passMarks > form.maxMarks) e.passMarks = 'Cannot exceed max marks'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  function save() {
    if (!active || !validate()) return
    if (form.id) {
      store.setState((s: DB) => ({
        ...s,
        subjects: s.subjects.map((x) =>
          x.id === form.id ? { ...x, ...form, updatedAt: nowISO() } : x,
        ),
      }))
      audit.log(
        { action: 'update', entity: 'subject', entityId: form.id, entityLabel: form.name, description: `Updated subject "${form.name}"` },
        user,
      )
      toast.push('Subject updated', 'success')
    } else {
      const id = uid('sub')
      store.setState((s: DB) => ({
        ...s,
        subjects: [...s.subjects, { id, sessionId: active.id, ...form, createdAt: nowISO(), updatedAt: nowISO() }],
      }))
      audit.log(
        { action: 'create', entity: 'subject', entityId: id, entityLabel: form.name, description: `Created subject "${form.name}"` },
        user,
      )
      toast.push('Subject created', 'success')
    }
    setOpen(false)
  }

  function handleDelete() {
    if (!del) return
    // Block deletion if the subject is referenced anywhere downstream,
    // so that timetable / homework / marks records don't end up with a
    // dangling `subjectId`. We only check the active session to keep
    // this fast; cross-session references are also prevented by design
    // (subjects are session-scoped).
    const inClass = db.classSubjects.filter((cs) => cs.subjectId === del.id).length
    const inTimetable = db.timetable.filter((t) => t.subjectId === del.id).length
    const inHomework = db.homework.filter((h) => h.subjectId === del.id).length
    const inExamCfg = db.examSubjectConfigs.filter((c) => c.subjectId === del.id).length
    const inMarks = db.marks.filter((m) => m.subjectId === del.id).length
    const inSyllabus = db.syllabus.filter((s) => s.subjectId === del.id).length
    const refs: { label: string; count: number }[] = [
      { label: 'class mapping', count: inClass },
      { label: 'timetable slot', count: inTimetable },
      { label: 'homework/classwork', count: inHomework },
      { label: 'syllabus chapter', count: inSyllabus },
      { label: 'exam subject config', count: inExamCfg },
      { label: 'marks record', count: inMarks },
    ]
    const blocking = refs.filter((r) => r.count > 0)
    if (blocking.length > 0) {
      const list = blocking.map((r) => `${r.count} ${r.label}`).join(', ')
      toast.push(
        `Cannot delete "${del.name}" — still referenced by ${list}. Remove those records first or deactivate the subject.`,
        'error',
      )
      return
    }
    store.setState((s: DB) => ({ ...s, subjects: s.subjects.filter((x) => x.id !== del.id) }))
    audit.log(
      { action: 'delete', entity: 'subject', entityId: del.id, entityLabel: del.name, description: `Deleted subject "${del.name}"` },
      user,
    )
    toast.push('Subject deleted', 'success')
  }

  return (
    <Layout
      title="Subjects"
      subtitle="Master list of subjects. Assign them to classes with optional teachers."
      actions={
        <button className="btn-primary" onClick={openCreate} disabled={!active}>
          <Icon.Plus /> New Subject
        </button>
      }
    >
      <div className="card mb-4 card-pad">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[200px]">
            <label className="label">Search</label>
            <div className="relative">
              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400"><Icon.Search /></span>
              <input className="input pl-8" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or code…" />
            </div>
          </div>
          <div>
            <label className="label">Type</label>
            <select className="input" value={cat} onChange={(e) => setCat(e.target.value as any)}>
              <option value="">All</option>
              {SUBJECT_TYPES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="card card-pad">
        <DataTable
          rows={sessionSubjects}
          columns={[
            { key: 'name', header: 'Subject', render: (s) => (
              <div>
                <div className="font-medium">{s.name}</div>
                <div className="text-xs text-slate-500 font-mono">{s.code}</div>
              </div>
            ) },
            { key: 'type', header: 'Type', width: '120px', render: (s) => (
              <span className="badge-blue capitalize">{s.type.replace('_', ' ')}</span>
            ) },
            { key: 'max', header: 'Max Marks', width: '100px', render: (s) => <span className="font-mono">{s.maxMarks}</span> },
            { key: 'pass', header: 'Pass Marks', width: '100px', render: (s) => <span className="font-mono">{s.passMarks}</span> },
            { key: 'count', header: 'Countable', width: '110px', render: (s) => s.countable ? <span className="badge-green">Yes</span> : <span className="badge-slate">No</span> },
            { key: 'classes', header: 'Classes', width: '90px', render: (s) => (
              <span className="font-mono">{db.classSubjects.filter((cs) => cs.subjectId === s.id).length}</span>
            ) },
            { key: 'state', header: 'State', width: '110px', render: (s) => s.active ? <span className="badge-green">Active</span> : <span className="badge-amber">Inactive</span> },
            { key: 'actions', header: 'Actions', width: '200px', render: (s) => (
              <div className="flex flex-wrap gap-1">
                <button className="btn-secondary btn-sm" onClick={() => setClassMapOpen(s)} title="Manage class mapping">
                  <Icon.Class /> Map
                </button>
                <button className="btn-secondary btn-sm" onClick={() => openEdit(s)}><Icon.Edit /></button>
                <button className="btn-danger btn-sm" onClick={() => setDel(s)}><Icon.Trash /></button>
              </div>
            ) },
          ]}
          empty={
            <div className="text-center py-6">
              <p className="text-sm text-slate-500 mb-3">No subjects in this session yet.</p>
              <button className="btn-primary" onClick={openCreate}><Icon.Plus /> Add first subject</button>
            </div>
          }
        />
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={form.id ? 'Edit Subject' : 'New Subject'}
        size="md"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={save}>{form.id ? 'Update' : 'Create'}</button>
          </>
        }
      >
        <FormSection title="Subject details">
          <Field label="Name" required error={errors.name} htmlFor="sn">
            <TextInput id="sn" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Mathematics" />
          </Field>
          <Field label="Code" required error={errors.code} htmlFor="sc">
            <TextInput id="sc" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="MATH" />
          </Field>
          <Field label="Type" htmlFor="st">
            <Select id="st" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as SubjectType })}>
              {SUBJECT_TYPES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </Select>
          </Field>
          <Field label="Marks counted" htmlFor="ct">
            <Checkbox label="Subject contributes to total marks" checked={form.countable} onChange={(v) => setForm({ ...form, countable: v })} />
          </Field>
          <Field label="Max marks" required error={errors.maxMarks} htmlFor="mm">
            <TextInput id="mm" type="number" min={1} value={form.maxMarks} onChange={(e) => setForm({ ...form, maxMarks: Number(e.target.value) })} />
          </Field>
          <Field label="Pass marks" error={errors.passMarks} htmlFor="pm">
            <TextInput id="pm" type="number" min={0} value={form.passMarks} onChange={(e) => setForm({ ...form, passMarks: Number(e.target.value) })} />
          </Field>
          <Field label="Active" htmlFor="ac">
            <Checkbox label="Subject is active" checked={form.active} onChange={(v) => setForm({ ...form, active: v })} />
          </Field>
          <div className="md:col-span-2">
            <Field label="Description">
              <textarea className="input min-h-[60px]" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
          </div>
        </FormSection>
      </Modal>

      <ConfirmDialog
        open={!!del}
        onClose={() => setDel(null)}
        onConfirm={handleDelete}
        title="Delete subject?"
        message={`"${del?.name}" will be removed. Allowed only when no class mapping, timetable slot, homework, exam config, marks record or syllabus chapter references it.`}
        danger
        confirmText="Delete"
      />

      {classMapOpen && (
        <ClassSubjectMapModal
          subject={classMapOpen}
          onClose={() => setClassMapOpen(null)}
        />
      )}
    </Layout>
  )
}

function ClassSubjectMapModal({ subject, onClose }: { subject: Subject; onClose: () => void }) {
  const db = useDB()
  const active = useActiveSession()
  const audit = useAudit()
  const { user } = useAuth()

  const sessionClasses = useMemo(
    () =>
      active
        ? db.classes.filter((c) => c.sessionId === active.id).sort((a, b) => a.order - b.order)
        : [],
    [db.classes, active],
  )

  const teachingStaff = useMemo(
    () => db.staff.filter((s) => s.status === 'active'),
    [db.staff],
  )

  const currentMap = useMemo(
    () => db.classSubjects.filter((cs) => cs.subjectId === subject.id),
    [db.classSubjects, subject.id],
  )
  const mappedClassIds = new Set(currentMap.map((cs) => cs.classId))

  function toggleClass(classId: string) {
    if (!active) return
    if (mappedClassIds.has(classId)) {
      const cs = currentMap.find((c) => c.classId === classId)
      if (cs) {
        store.setState((s: DB) => ({ ...s, classSubjects: s.classSubjects.filter((x) => x.id !== cs.id) }))
        audit.log(
          { action: 'delete', entity: 'class_subject', entityId: cs.id, entityLabel: subject.name, description: `Unmapped ${subject.name} from class` },
          user,
        )
      }
    } else {
      const id = uid('cs')
      store.setState((s: DB) => ({
        ...s,
        classSubjects: [
          ...s.classSubjects,
          {
            id,
            sessionId: active.id,
            classId,
            subjectId: subject.id,
            periodsPerWeek: 5,
            active: true,
            createdAt: nowISO(),
            updatedAt: nowISO(),
          },
        ],
      }))
      const cls = sessionClasses.find((c) => c.id === classId)
      audit.log(
        { action: 'create', entity: 'class_subject', entityId: id, entityLabel: subject.name, description: `Mapped ${subject.name} to class ${cls?.name ?? ''}` },
        user,
      )
    }
  }

  function setTeacher(classId: string, teacherId: string) {
    const cs = currentMap.find((c) => c.classId === classId)
    if (!cs) return
    store.setState((s: DB) => ({
      ...s,
      classSubjects: s.classSubjects.map((x) =>
        x.id === cs.id ? { ...x, teacherId: teacherId || undefined, updatedAt: nowISO() } : x,
      ),
    }))
    audit.log(
      { action: 'update', entity: 'class_subject', entityId: cs.id, entityLabel: subject.name, description: `Assigned teacher for ${subject.name}` },
      user,
    )
  }

  function setPeriods(classId: string, periods: number) {
    const cs = currentMap.find((c) => c.classId === classId)
    if (!cs) return
    store.setState((s: DB) => ({
      ...s,
      classSubjects: s.classSubjects.map((x) =>
        x.id === cs.id ? { ...x, periodsPerWeek: Math.max(0, Math.min(20, Math.round(periods))), updatedAt: nowISO() } : x,
      ),
    }))
  }

  return (
    <Modal
      open={true}
      onClose={onClose}
      title={`Map "${subject.name}" to classes`}
      description="Toggle a class to add/remove the subject. Set the teacher and periods/week after mapping."
      size="full"
      footer={<button className="btn-secondary" onClick={onClose}>Close</button>}
    >
      <div className="overflow-x-auto rounded border border-slate-200">
        <table className="table">
          <thead>
            <tr>
              <th>Class</th>
              <th>Mapped</th>
              <th>Teacher</th>
              <th>Periods/week</th>
            </tr>
          </thead>
          <tbody>
            {sessionClasses.map((c) => {
              const cs = currentMap.find((x) => x.classId === c.id)
              return (
                <tr key={c.id}>
                  <td className="text-sm font-medium">{c.name} {c.level && <span className="text-xs text-slate-500">({c.level})</span>}</td>
                  <td>
                    <input
                      type="checkbox"
                      checked={!!cs}
                      onChange={() => toggleClass(c.id)}
                      className="h-4 w-4 rounded border-slate-300 text-brand-600"
                    />
                  </td>
                  <td>
                    {cs ? (
                      <select
                        className="input input-sm"
                        value={cs.teacherId ?? ''}
                        onChange={(e) => setTeacher(c.id, e.target.value)}
                      >
                        <option value="">— Unassigned —</option>
                        {teachingStaff.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.firstName} {t.lastName}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-slate-400 text-xs">—</span>
                    )}
                  </td>
                  <td>
                    {cs ? (
                      <input
                        type="number"
                        min={0}
                        max={20}
                        value={cs.periodsPerWeek}
                        onChange={(e) => setPeriods(c.id, Number(e.target.value))}
                        className="input input-sm w-20"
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
      <p className="mt-2 text-[11px] text-slate-500">
        Note: changes save immediately. Use the Timetable page to assign this subject to specific periods.
      </p>
    </Modal>
  )
}
