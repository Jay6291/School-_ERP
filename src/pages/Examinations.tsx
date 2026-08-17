import { useMemo, useState } from 'react'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { Modal, ConfirmDialog } from '@/components/Modal'
import { DataTable } from '@/components/DataTable'
import { useDB, useActiveSession, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { Field, TextInput, Select, FormSection, Checkbox } from '@/components/Field'
import { uid, nowISO } from '@/utils/id'
import { store } from '@/store/db'
import { formatDate } from '@/utils/format'
import type { Examination, ExamType, DB } from '@/types'

const EXAM_TYPES: { value: ExamType; label: string }[] = [
  { value: 'unit_test', label: 'Unit Test' },
  { value: 'mid_term', label: 'Mid Term' },
  { value: 'final', label: 'Final' },
  { value: 'annual', label: 'Annual' },
  { value: 'practical', label: 'Practical' },
  { value: 'oral', label: 'Oral' },
  { value: 'mock', label: 'Mock Test' },
]

interface Form {
  id?: string
  name: string
  type: ExamType
  startDate: string
  endDate: string
  classIds: string[]
  remarks: string
  published: boolean
}

const empty: Form = {
  name: '',
  type: 'mid_term',
  startDate: new Date().toISOString().slice(0, 10),
  endDate: new Date().toISOString().slice(0, 10),
  classIds: [],
  remarks: '',
  published: false,
}

export default function ExaminationsPage() {
  const db = useDB()
  const active = useActiveSession()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()
  const [form, setForm] = useState<Form>(empty)
  const [open, setOpen] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [del, setDel] = useState<Examination | null>(null)

  const sessionClasses = useMemo(
    () => (active ? db.classes.filter((c) => c.sessionId === active.id).sort((a, b) => a.order - b.order) : []),
    [db.classes, active],
  )

  const sessionExams = useMemo(
    () => (active ? db.examinations.filter((e) => e.sessionId === active.id).sort((a, b) => b.startDate.localeCompare(a.startDate)) : []),
    [db.examinations, active],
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

  function openEdit(e: Examination) {
    setForm({
      id: e.id,
      name: e.name,
      type: e.type,
      startDate: e.startDate,
      endDate: e.endDate,
      classIds: [...e.classIds],
      remarks: e.remarks ?? '',
      published: e.published,
    })
    setErrors({})
    setOpen(true)
  }

  function validate(): boolean {
    const e: Record<string, string> = {}
    if (!form.name.trim()) e.name = 'Required'
    if (!form.startDate) e.startDate = 'Required'
    if (!form.endDate) e.endDate = 'Required'
    if (form.startDate && form.endDate && form.startDate > form.endDate) e.endDate = 'End date must be on/after start'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  function save() {
    if (!active || !validate()) return
    if (form.id) {
      store.setState((s: DB) => ({
        ...s,
        examinations: s.examinations.map((e) =>
          e.id === form.id ? { ...e, ...form, updatedAt: nowISO() } : e,
        ),
      }))
      audit.log(
        { action: 'update', entity: 'examination', entityId: form.id, entityLabel: form.name, description: `Updated exam "${form.name}"` },
        user,
      )
      toast.push('Exam updated', 'success')
    } else {
      const id = uid('exm')
      const data: Examination = {
        id,
        sessionId: active.id,
        name: form.name.trim(),
        type: form.type,
        startDate: form.startDate,
        endDate: form.endDate,
        classIds: form.classIds,
        remarks: form.remarks.trim() || undefined,
        published: form.published,
        createdAt: nowISO(),
        updatedAt: nowISO(),
      }
      store.setState((s: DB) => ({ ...s, examinations: [...s.examinations, data] }))
      audit.log(
        { action: 'create', entity: 'examination', entityId: id, entityLabel: form.name, description: `Created exam "${form.name}"` },
        user,
      )
      toast.push('Exam created', 'success')
    }
    setOpen(false)
  }

  function handleDelete() {
    if (!del) return
    const inUse = db.marks.filter((m) => m.examId === del.id).length
    if (inUse > 0) {
      toast.push(`Cannot delete — ${inUse} mark(s) recorded.`, 'error')
      return
    }
    store.setState((s: DB) => ({
      ...s,
      examinations: s.examinations.filter((e) => e.id !== del.id),
      examSubjectConfigs: db.examSubjectConfigs.filter((c) => c.examId !== del.id),
    }))
    audit.log(
      { action: 'delete', entity: 'examination', entityId: del.id, entityLabel: del.name, description: `Deleted exam "${del.name}"` },
      user,
    )
    toast.push('Exam deleted', 'success')
  }

  function togglePublish(e: Examination) {
    store.setState((s: DB) => ({
      ...s,
      examinations: s.examinations.map((x) =>
        x.id === e.id ? { ...x, published: !x.published, updatedAt: nowISO() } : x,
      ),
    }))
    audit.log(
      { action: 'update', entity: 'examination', entityId: e.id, entityLabel: e.name, description: `${e.published ? 'Unpublished' : 'Published'} "${e.name}"` },
      user,
    )
  }

  function generateConfigs(e: Examination) {
    if (!active) return
    const subjects = db.subjects.filter((s) => s.sessionId === active.id && s.countable)
    const classIds = e.classIds.length === 0 ? sessionClasses.map((c) => c.id) : e.classIds
    const newConfigs = [] as any[]
    subjects.forEach((subject) => {
      classIds.forEach((cid) => {
        const exists = db.examSubjectConfigs.some(
          (c) => c.examId === e.id && c.subjectId === subject.id && c.classId === cid,
        )
        if (!exists) {
          newConfigs.push({
            id: uid('esc'),
            examId: e.id,
            subjectId: subject.id,
            classId: cid,
            maxMarks: subject.maxMarks,
            passMarks: subject.passMarks,
            examDate: e.startDate,
            startTime: '09:00',
            createdAt: nowISO(),
            updatedAt: nowISO(),
          })
        }
      })
    })
    if (newConfigs.length === 0) {
      toast.push('All subject-class configs already exist for this exam.', 'info')
      return
    }
    store.setState((s: DB) => ({ ...s, examSubjectConfigs: [...s.examSubjectConfigs, ...newConfigs] }))
    audit.log(
      { action: 'create', entity: 'exam_subject_config', entityId: e.id, entityLabel: e.name, description: `Generated ${newConfigs.length} subject configs for "${e.name}"` },
      user,
    )
    toast.push(`Generated ${newConfigs.length} subject configs`, 'success')
  }

  function toggleClass(cid: string) {
    setForm((p) => ({
      ...p,
      classIds: p.classIds.includes(cid) ? p.classIds.filter((x) => x !== cid) : [...p.classIds, cid],
    }))
  }

  return (
    <Layout
      title="Examinations"
      subtitle="Define exams (Mid-term, Final, etc.) and configure per-subject marks per class."
      actions={
        <button className="btn-primary" onClick={openCreate} disabled={!active}>
          <Icon.Plus /> New Exam
        </button>
      }
    >
      <div className="card card-pad">
        <DataTable
          rows={sessionExams}
          columns={[
            { key: 'name', header: 'Exam', render: (e) => (
              <div>
                <div className="font-medium">{e.name}</div>
                <div className="text-xs text-slate-500">{e.remarks || '—'}</div>
              </div>
            ) },
            { key: 'type', header: 'Type', width: '110px', render: (e) => (
              <span className="badge-blue capitalize">{e.type.replace('_', ' ')}</span>
            ) },
            { key: 'dates', header: 'Window', width: '200px', render: (e) => (
              <span className="text-xs font-mono">
                {formatDate(e.startDate, db.settings.dateFormat)} → {formatDate(e.endDate, db.settings.dateFormat)}
              </span>
            ) },
            { key: 'classes', header: 'Classes', width: '90px', render: (e) => (
              <span className="text-xs">{e.classIds.length === 0 ? `All (${sessionClasses.length})` : e.classIds.length}</span>
            ) },
            { key: 'state', header: 'State', width: '120px', render: (e) => (
              e.published
                ? <span className="badge-green">Published</span>
                : <span className="badge-amber">Draft</span>
            ) },
            { key: 'actions', header: 'Actions', width: '300px', render: (e) => (
              <div className="flex flex-wrap gap-1">
                <a className="btn-secondary btn-sm" href={`/academics/marks?exam=${e.id}`} title="Enter marks">
                  <Icon.Edit /> Marks
                </a>
                <button className="btn-secondary btn-sm" onClick={() => generateConfigs(e)} title="Generate subject-class configs">
                  <Icon.Refresh /> Generate
                </button>
                <button className="btn-secondary btn-sm" onClick={() => togglePublish(e)}>
                  {e.published ? 'Unpublish' : 'Publish'}
                </button>
                <button className="btn-secondary btn-sm" onClick={() => openEdit(e)}><Icon.Edit /></button>
                <button className="btn-danger btn-sm" onClick={() => setDel(e)}><Icon.Trash /></button>
              </div>
            ) },
          ]}
          empty={
            <div className="text-center py-6">
              <p className="text-sm text-slate-500 mb-3">No exams yet for this session.</p>
              <button className="btn-primary" onClick={openCreate}><Icon.Plus /> Create first exam</button>
            </div>
          }
        />
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={form.id ? 'Edit Exam' : 'New Exam'}
        size="lg"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={save}>{form.id ? 'Update' : 'Create'}</button>
          </>
        }
      >
        <FormSection title="Exam details">
          <Field label="Name" required error={errors.name} htmlFor="en">
            <TextInput id="en" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Mid Term 2026" />
          </Field>
          <Field label="Type" htmlFor="et">
            <Select id="et" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as ExamType })}>
              {EXAM_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </Select>
          </Field>
          <Field label="Start date" required error={errors.startDate} htmlFor="sd">
            <TextInput id="sd" type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
          </Field>
          <Field label="End date" required error={errors.endDate} htmlFor="ed">
            <TextInput id="ed" type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
          </Field>
          <Field label="Published" htmlFor="pub">
            <Checkbox label="Mark as published (locks marks from editing)" checked={form.published} onChange={(v) => setForm({ ...form, published: v })} />
          </Field>
          <div className="md:col-span-2">
            <Field label="Remarks">
              <textarea className="input min-h-[60px]" value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} placeholder="e.g. Syllabus: Chapters 1-3" />
            </Field>
          </div>
        </FormSection>
        <div className="form-section">
          <div className="form-section-title">Applicable classes (empty = all)</div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            {sessionClasses.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.classIds.includes(c.id)}
                  onChange={() => toggleClass(c.id)}
                  className="h-4 w-4 rounded border-slate-300 text-brand-600"
                />
                {c.name}
              </label>
            ))}
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!del}
        onClose={() => setDel(null)}
        onConfirm={handleDelete}
        title="Delete exam?"
        message="This will remove the exam and all its subject configs (only when no marks recorded)."
        danger
        confirmText="Delete"
      />
    </Layout>
  )
}
