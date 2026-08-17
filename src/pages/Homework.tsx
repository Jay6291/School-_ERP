import { useMemo, useState } from 'react'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { Modal, ConfirmDialog } from '@/components/Modal'
import { DataTable } from '@/components/DataTable'
import { useDB, useActiveSession, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { Field, TextInput, Select, FormSection, TextArea } from '@/components/Field'
import { uid, nowISO } from '@/utils/id'
import { store } from '@/store/db'
import { formatDate } from '@/utils/format'
import type { Homework, HomeworkType, DB } from '@/types'

const HW_TYPES: { value: HomeworkType; label: string }[] = [
  { value: 'homework', label: 'Homework' },
  { value: 'classwork', label: 'Classwork' },
  { value: 'assignment', label: 'Assignment' },
  { value: 'project', label: 'Project' },
]

interface Form {
  id?: string
  classId: string
  sectionId: string
  subjectId: string
  type: HomeworkType
  title: string
  description: string
  assignedDate: string
  dueDate: string
}

const empty: Form = {
  classId: '',
  sectionId: '',
  subjectId: '',
  type: 'homework',
  title: '',
  description: '',
  assignedDate: new Date().toISOString().slice(0, 10),
  dueDate: new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10),
}

export default function HomeworkPage() {
  const db = useDB()
  const active = useActiveSession()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()
  const [form, setForm] = useState<Form>(empty)
  const [open, setOpen] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [del, setDel] = useState<Homework | null>(null)
  const [filterClass, setFilterClass] = useState('')
  const [filterSubject, setFilterSubject] = useState('')

  const sessionClasses = useMemo(() => {
    if (!active) return []
    let list = db.classes.filter((c) => c.sessionId === active.id)
    // Teacher scope: limit to classes where they teach
    if (user?.role === 'teacher' && user.id) {
      const t = user.id
      const ids = new Set<string>()
      db.classSubjects.filter((cs) => cs.teacherId === t).forEach((cs) => ids.add(cs.classId))
      db.classes.filter((c) => c.classTeacherId === t).forEach((c) => ids.add(c.id))
      db.sections.filter((s) => s.classTeacherId === t).forEach((s) => ids.add(s.classId))
      list = list.filter((c) => ids.has(c.id))
    }
    return list.sort((a, b) => a.order - b.order)
  }, [db.classes, db.classSubjects, db.sections, active, user])
  const classSections = useMemo(
    () => (form.classId ? db.sections.filter((s) => s.classId === form.classId) : []),
    [db.sections, form.classId],
  )
  const classSubjects = useMemo(
    () => (form.classId ? db.classSubjects.filter((cs) => cs.classId === form.classId) : []),
    [db.classSubjects, form.classId],
  )
  const subjects = useMemo(
    () => (active ? db.subjects.filter((s) => s.sessionId === active.id && s.active) : []),
    [db.subjects, active],
  )

  // Fallback: if no classSubjects are mapped, show all active session subjects.
  // On save we'll auto-create the missing mapping.
  const availableSubjects = useMemo(() => {
    if (classSubjects.length > 0) {
      return classSubjects
        .map((cs) => ({ cs, subject: subjects.find((s) => s.id === cs.subjectId) }))
        .filter((x) => x.subject)
    }
    return subjects.map((s) => ({ cs: null as any, subject: s }))
  }, [classSubjects, subjects])

  const list = useMemo(() => {
    if (!active) return [] as Homework[]
    return db.homework
      .filter((h) => h.sessionId === active.id)
      .filter((h) => (filterClass ? h.classId === filterClass : true))
      .filter((h) => (filterSubject ? h.subjectId === filterSubject : true))
      .sort((a, b) => b.assignedDate.localeCompare(a.assignedDate))
  }, [db.homework, active, filterClass, filterSubject])

  function openCreate() {
    if (!active) {
      toast.push('No active session', 'error')
      return
    }
    setForm({ ...empty, assignedDate: new Date().toISOString().slice(0, 10), dueDate: new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10) })
    setErrors({})
    setOpen(true)
  }

  function openEdit(h: Homework) {
    setForm({
      id: h.id,
      classId: h.classId,
      sectionId: h.sectionId ?? '',
      subjectId: h.subjectId,
      type: h.type,
      title: h.title,
      description: h.description,
      assignedDate: h.assignedDate,
      dueDate: h.dueDate,
    })
    setErrors({})
    setOpen(true)
  }

  function validate(): boolean {
    const e: Record<string, string> = {}
    if (!form.classId) e.classId = 'Required'
    if (!form.subjectId) e.subjectId = 'Required'
    if (!form.title.trim()) e.title = 'Required'
    if (!form.description.trim()) e.description = 'Required'
    if (!form.assignedDate) e.assignedDate = 'Required'
    if (!form.dueDate) e.dueDate = 'Required'
    if (form.assignedDate && form.dueDate && form.assignedDate > form.dueDate) e.dueDate = 'Due date must be on/after assigned'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  function save() {
    if (!active || !validate()) return
    let cs = db.classSubjects.find((x) => x.classId === form.classId && x.subjectId === form.subjectId)
    // Auto-map subject to class if not already mapped (so the dropdown never
    // appears "empty" and we keep the integration tight).
    if (!cs && form.classId && form.subjectId) {
      const id = uid('cs')
      const newCs = {
        id,
        sessionId: active.id,
        classId: form.classId,
        subjectId: form.subjectId,
        teacherId: undefined,
        periodsPerWeek: 5,
        active: true,
        createdAt: nowISO(),
        updatedAt: nowISO(),
      }
      store.setState((s: DB) => ({ ...s, classSubjects: [...s.classSubjects, newCs] }))
      cs = newCs as any
      toast.push('Subject auto-mapped to class', 'success')
    }
    if (form.id) {
      store.setState((s: DB) => ({
        ...s,
        homework: s.homework.map((h) =>
          h.id === form.id
            ? {
                ...h,
                classId: form.classId,
                sectionId: form.sectionId || undefined,
                subjectId: form.subjectId,
                teacherId: cs?.teacherId,
                type: form.type,
                title: form.title.trim(),
                description: form.description.trim(),
                assignedDate: form.assignedDate,
                dueDate: form.dueDate,
                updatedAt: nowISO(),
              }
            : h,
        ),
      }))
      audit.log(
        { action: 'update', entity: 'homework', entityId: form.id, entityLabel: form.title, description: `Updated ${form.type} "${form.title}"` },
        user,
      )
      toast.push('Updated', 'success')
    } else {
      const id = uid('hw')
      store.setState((s: DB) => ({
        ...s,
        homework: [
          ...s.homework,
          {
            id,
            sessionId: active.id,
            classId: form.classId,
            sectionId: form.sectionId || undefined,
            subjectId: form.subjectId,
            teacherId: cs?.teacherId,
            type: form.type,
            title: form.title.trim(),
            description: form.description.trim(),
            assignedDate: form.assignedDate,
            dueDate: form.dueDate,
            createdAt: nowISO(),
            updatedAt: nowISO(),
          },
        ],
      }))
      audit.log(
        { action: 'create', entity: 'homework', entityId: id, entityLabel: form.title, description: `Assigned ${form.type} "${form.title}"` },
        user,
      )
      toast.push('Assigned', 'success')
    }
    setOpen(false)
  }

  function handleDelete() {
    if (!del) return
    store.setState((s: DB) => ({ ...s, homework: s.homework.filter((h) => h.id !== del.id) }))
    audit.log(
      { action: 'delete', entity: 'homework', entityId: del.id, entityLabel: del.title, description: `Deleted ${del.type} "${del.title}"` },
      user,
    )
    toast.push('Deleted', 'success')
  }

  return (
    <Layout
      title="Homework & Classwork"
      subtitle="Assign homework, classwork, assignments, and projects to classes."
      actions={
        <button className="btn-primary" onClick={openCreate} disabled={!active}>
          <Icon.Plus /> New Assignment
        </button>
      }
    >
      <div className="card mb-4 card-pad">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="label">Class</label>
            <Select value={filterClass} onChange={(e) => setFilterClass(e.target.value)}>
              <option value="">All classes</option>
              {sessionClasses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </div>
          <div>
            <label className="label">Subject</label>
            <Select value={filterSubject} onChange={(e) => setFilterSubject(e.target.value)}>
              <option value="">All subjects</option>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </div>
          <div className="text-sm text-slate-500 self-end">{list.length} assignment(s) in {active?.name ?? '—'}</div>
        </div>
      </div>

      <div className="card card-pad">
        <DataTable
          rows={list}
          columns={[
            { key: 'type', header: 'Type', width: '110px', render: (h) => (
              <span className="badge-blue capitalize">{h.type}</span>
            ) },
            { key: 'title', header: 'Title', render: (h) => (
              <div>
                <div className="font-medium">{h.title}</div>
                <div className="text-xs text-slate-500 line-clamp-1">{h.description}</div>
              </div>
            ) },
            { key: 'class', header: 'Class', width: '110px', render: (h) => {
              const c = db.classes.find((x) => x.id === h.classId)
              const s = h.sectionId ? db.sections.find((x) => x.id === h.sectionId) : null
              return <span className="text-sm">{c?.name ?? '—'}{s ? ` / ${s.name}` : ''}</span>
            } },
            { key: 'subject', header: 'Subject', width: '130px', render: (h) => {
              const s = subjects.find((x) => x.id === h.subjectId)
              return <span className="text-sm">{s?.name ?? '—'}</span>
            } },
            { key: 'assigned', header: 'Assigned', width: '110px', render: (h) => (
              <span className="text-xs font-mono">{formatDate(h.assignedDate, db.settings.dateFormat)}</span>
            ) },
            { key: 'due', header: 'Due', width: '110px', render: (h) => {
              const overdue = h.dueDate < new Date().toISOString().slice(0, 10)
              return <span className={'text-xs font-mono ' + (overdue ? 'text-rose-700 font-semibold' : 'text-slate-600')}>{formatDate(h.dueDate, db.settings.dateFormat)}</span>
            } },
            { key: 'actions', header: 'Actions', width: '120px', render: (h) => (
              <div className="flex gap-1">
                <button className="btn-secondary btn-sm" onClick={() => openEdit(h)}><Icon.Edit /></button>
                <button className="btn-danger btn-sm" onClick={() => setDel(h)}><Icon.Trash /></button>
              </div>
            ) },
          ]}
          empty={
            <div className="text-center py-6">
              <p className="text-sm text-slate-500 mb-3">No assignments yet.</p>
              <button className="btn-primary" onClick={openCreate}><Icon.Plus /> Create first assignment</button>
            </div>
          }
        />
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={form.id ? 'Edit Assignment' : 'New Assignment'}
        size="md"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={save}>{form.id ? 'Update' : 'Assign'}</button>
          </>
        }
      >
        <FormSection title="Assignment details">
          <Field label="Type" htmlFor="ht">
            <Select id="ht" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as HomeworkType })}>
              {HW_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </Select>
          </Field>
          <Field label="Class" required error={errors.classId} htmlFor="hc">
            <Select id="hc" value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value, sectionId: '', subjectId: '' })}>
              <option value="">Select class</option>
              {sessionClasses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          {form.classId && (
            <Field label="Section (optional)" htmlFor="hs">
              <Select id="hs" value={form.sectionId} onChange={(e) => setForm({ ...form, sectionId: e.target.value })}>
                <option value="">All sections</option>
                {classSections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </Field>
          )}
          <Field label="Subject" required error={errors.subjectId} htmlFor="hsub">
            <Select id="hsub" value={form.subjectId} onChange={(e) => setForm({ ...form, subjectId: e.target.value })} disabled={!form.classId}>
              <option value="">Select subject</option>
              {availableSubjects.map(({ cs, subject }) => {
                const s = subject
                if (!s) return null
                return (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code}){!cs ? ' · not yet mapped' : ''}
                  </option>
                )
              })}
            </Select>
          </Field>
          <div className="md:col-span-2">
            <Field label="Title" required error={errors.title} htmlFor="hti">
              <TextInput id="hti" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Practice Set 5" />
            </Field>
          </div>
          <div className="md:col-span-2">
            <Field label="Description" required error={errors.description}>
              <TextArea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Describe what students need to do…" />
            </Field>
          </div>
          <Field label="Assigned date" required error={errors.assignedDate} htmlFor="had">
            <TextInput id="had" type="date" value={form.assignedDate} onChange={(e) => setForm({ ...form, assignedDate: e.target.value })} />
          </Field>
          <Field label="Due date" required error={errors.dueDate} htmlFor="hdu">
            <TextInput id="hdu" type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
          </Field>
        </FormSection>
      </Modal>

      <ConfirmDialog
        open={!!del}
        onClose={() => setDel(null)}
        onConfirm={handleDelete}
        title="Delete assignment?"
        message={`"${del?.title}" will be permanently removed.`}
        danger
        confirmText="Delete"
      />
    </Layout>
  )
}
