import { useMemo, useState } from 'react'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { Modal, ConfirmDialog } from '@/components/Modal'
import { useDB, useActiveSession, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { Field, TextInput, Select, FormSection } from '@/components/Field'
import { uid, nowISO } from '@/utils/id'
import { store } from '@/store/db'
import { fileSize } from '@/utils/format'
import type { SyllabusChapter, SyllabusTopic, DB } from '@/types'

export default function SyllabusPage() {
  const db = useDB()
  const active = useActiveSession()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()
  const [subjectId, setSubjectId] = useState('')
  const [classId, setClassId] = useState('')
  const [edit, setEdit] = useState<SyllabusChapter | null>(null)
  const [open, setOpen] = useState(false)
  const [del, setDel] = useState<SyllabusChapter | null>(null)

  const sessionSubjects = useMemo(
    () => (active ? db.subjects.filter((s) => s.sessionId === active.id && s.active) : []),
    [db.subjects, active],
  )
  const sessionClasses = useMemo(
    () => (active ? db.classes.filter((c) => c.sessionId === active.id).sort((a, b) => a.order - b.order) : []),
    [db.classes, active],
  )

  // Auto-pick first subject
  useMemo(() => {
    if (active && !subjectId && sessionSubjects[0]) setSubjectId(sessionSubjects[0].id)
  }, [active, subjectId, sessionSubjects])

  const chapters = useMemo(() => {
    if (!active) return [] as SyllabusChapter[]
    return db.syllabus
      .filter((c) => c.sessionId === active.id)
      .filter((c) => (subjectId ? c.subjectId === subjectId : true))
      .filter((c) => (classId ? c.classId === classId : true))
      .sort((a, b) => a.order - b.order)
  }, [db.syllabus, active, subjectId, classId])

  const subject = subjectId ? sessionSubjects.find((s) => s.id === subjectId) : null
  const cls = classId ? sessionClasses.find((c) => c.id === classId) : null

  const overallProgress = useMemo(() => {
    if (chapters.length === 0) return 0
    return Math.round(chapters.reduce((s, c) => s + c.progressPercent, 0) / chapters.length)
  }, [chapters])

  function openCreate() {
    if (!active || !subjectId || !classId) {
      toast.push('Pick a subject and class first', 'error')
      return
    }
    const order = chapters.length > 0 ? Math.max(...chapters.map((c) => c.order)) + 1 : 1
    setEdit({
      id: '',
      subjectId,
      classId,
      sessionId: active.id,
      order,
      title: '',
      description: '',
      topics: [],
      progressPercent: 0,
      createdAt: nowISO(),
      updatedAt: nowISO(),
    })
    setOpen(true)
  }

  function openEdit(c: SyllabusChapter) {
    setEdit({ ...c, topics: c.topics.map((t) => ({ ...t })) })
    setOpen(true)
  }

  function save() {
    if (!edit) return
    if (!edit.title.trim()) {
      toast.push('Title is required', 'error')
      return
    }
    if (edit.id) {
      store.setState((s: DB) => ({
        ...s,
        syllabus: s.syllabus.map((c) => (c.id === edit.id ? { ...edit, updatedAt: nowISO() } : c)),
      }))
      audit.log(
        { action: 'update', entity: 'syllabus', entityId: edit.id, entityLabel: edit.title, description: `Updated chapter "${edit.title}"` },
        user,
      )
      toast.push('Chapter updated', 'success')
    } else {
      const id = uid('sy')
      const newChapter: SyllabusChapter = { ...edit, id, createdAt: nowISO(), updatedAt: nowISO() }
      store.setState((s: DB) => ({ ...s, syllabus: [...s.syllabus, newChapter] }))
      audit.log(
        { action: 'create', entity: 'syllabus', entityId: id, entityLabel: edit.title, description: `Added chapter "${edit.title}"${edit.fileName ? ` with attachment "${edit.fileName}"` : ''}` },
        user,
      )
      toast.push('Chapter added', 'success')
    }
    setOpen(false)
  }

  function onFile(file: File | null) {
    if (!edit) return
    if (!file) {
      setEdit({ ...edit, fileName: undefined, fileMime: undefined, fileSize: undefined, fileDataUrl: undefined })
      return
    }
    if (file.size > 1024 * 1024 * 5) {
      toast.push('Max file size is 5 MB', 'error')
      return
    }
    const allowed = [
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/jpg',
      'image/webp',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/plain',
    ]
    if (!allowed.includes(file.type)) {
      toast.push('File type not allowed. Use PDF, image, doc, or text.', 'error')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      setEdit({
        ...edit,
        fileName: file.name,
        fileMime: file.type,
        fileSize: file.size,
        fileDataUrl: String(reader.result ?? ''),
        uploadedBy: user?.id,
        uploadedAt: nowISO(),
      })
      toast.push(`File "${file.name}" attached`, 'success')
    }
    reader.readAsDataURL(file)
  }

  function handleDelete() {
    if (!del) return
    store.setState((s: DB) => ({ ...s, syllabus: s.syllabus.filter((c) => c.id !== del.id) }))
    audit.log(
      { action: 'delete', entity: 'syllabus', entityId: del.id, entityLabel: del.title, description: `Deleted chapter "${del.title}"` },
      user,
    )
    toast.push('Chapter deleted', 'success')
  }

  function toggleTopic(chapter: SyllabusChapter, topicId: string) {
    const updated = {
      ...chapter,
      topics: chapter.topics.map((t) => (t.id === topicId ? { ...t, completed: !t.completed } : t)),
    }
    const completedCount = updated.topics.filter((t) => t.completed).length
    updated.progressPercent = updated.topics.length === 0 ? 0 : Math.round((completedCount / updated.topics.length) * 100)
    updated.updatedAt = nowISO()
    store.setState((s: DB) => ({
      ...s,
      syllabus: s.syllabus.map((c) => (c.id === chapter.id ? updated : c)),
    }))
  }

  function addTopic(chapter: SyllabusChapter, title: string) {
    if (!title.trim()) return
    const t: SyllabusTopic = { id: uid('to'), title: title.trim(), completed: false }
    const updated = { ...chapter, topics: [...chapter.topics, t], updatedAt: nowISO() }
    store.setState((s: DB) => ({
      ...s,
      syllabus: s.syllabus.map((c) => (c.id === chapter.id ? updated : c)),
    }))
  }

  function removeTopic(chapter: SyllabusChapter, topicId: string) {
    const updated = {
      ...chapter,
      topics: chapter.topics.filter((t) => t.id !== topicId),
      updatedAt: nowISO(),
    }
    const completedCount = updated.topics.filter((t) => t.completed).length
    updated.progressPercent = updated.topics.length === 0 ? 0 : Math.round((completedCount / updated.topics.length) * 100)
    store.setState((s: DB) => ({
      ...s,
      syllabus: s.syllabus.map((c) => (c.id === chapter.id ? updated : c)),
    }))
  }

  return (
    <Layout
      title="Syllabus"
      subtitle="Track chapters and topics for each subject. Mark progress as you teach."
      actions={
        <button className="btn-primary" onClick={openCreate} disabled={!subjectId || !classId}>
          <Icon.Plus /> New Chapter
        </button>
      }
    >
      <div className="card mb-4 card-pad">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="label">Subject</label>
            <Select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
              <option value="">Select subject</option>
              {sessionSubjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </div>
          <div>
            <label className="label">Class</label>
            <Select value={classId} onChange={(e) => setClassId(e.target.value)}>
              <option value="">All classes</option>
              {sessionClasses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </div>
          <div className="flex items-end">
            {subject && (
              <div className="text-sm text-slate-600">
                <div className="font-medium">{subject.name}</div>
                {cls && <div>Class: {cls.name}</div>}
                <div className="text-xs text-slate-500">Overall progress: {overallProgress}%</div>
              </div>
            )}
          </div>
        </div>
      </div>

      {!subjectId || !classId ? (
        <div className="card card-pad text-center text-slate-500">
          <p>Select a subject and class to see the syllabus.</p>
        </div>
      ) : chapters.length === 0 ? (
        <div className="card card-pad text-center text-slate-500">
          <p>No chapters yet for {subject?.name} / {cls?.name}.</p>
          <button className="btn-primary mt-3" onClick={openCreate}><Icon.Plus /> Add first chapter</button>
        </div>
      ) : (
        <div className="space-y-3">
          {chapters.map((c) => (
            <div key={c.id} className="card card-pad">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="badge-blue">Ch {c.order}</span>
                    <h3 className="text-sm font-semibold text-slate-800">{c.title}</h3>
                  </div>
                  {c.description && <p className="text-xs text-slate-500 mt-1">{c.description}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <div className="text-xs text-slate-500 font-mono">{c.progressPercent}%</div>
                  <button className="btn-secondary btn-sm" onClick={() => openEdit(c)}><Icon.Edit /></button>
                  <button className="btn-danger btn-sm" onClick={() => setDel(c)}><Icon.Trash /></button>
                </div>
              </div>
              <div className="mt-2 h-2 rounded bg-slate-100 overflow-hidden">
                <div className="h-full bg-emerald-500" style={{ width: `${c.progressPercent}%` }} />
              </div>
              <ul className="mt-3 space-y-1">
                {c.topics.map((t) => (
                  <li key={t.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={t.completed}
                      onChange={() => toggleTopic(c, t.id)}
                      className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                    />
                    <span className={t.completed ? 'line-through text-slate-400' : 'text-slate-700'}>{t.title}</span>
                    <button
                      className="ml-auto btn-ghost btn-sm text-rose-600"
                      onClick={() => removeTopic(c, t.id)}
                      title="Remove topic"
                    >
                      <Icon.X />
                    </button>
                  </li>
                ))}
              </ul>
              {c.fileName && (
                <div className="mt-2 flex items-center gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded px-2 py-1">
                  <Icon.Upload />
                  <a href={c.fileDataUrl} download={c.fileName} className="text-brand-700 hover:underline font-medium">
                    {c.fileName}
                  </a>
                  <span className="text-slate-400">· {fileSize(c.fileSize ?? 0)}</span>
                  <span className="ml-auto text-slate-400">
                    {c.uploadedAt ? `Uploaded ${new Date(c.uploadedAt).toLocaleDateString()}` : ''}
                  </span>
                </div>
              )}
              <NewTopicInline onAdd={(title) => addTopic(c, title)} />
            </div>
          ))}
        </div>
      )}

      {open && edit && (
        <ChapterEditModal
          chapter={edit}
          onChange={setEdit}
          onClose={() => setOpen(false)}
          onSave={save}
          onFile={onFile}
        />
      )}

      <ConfirmDialog
        open={!!del}
        onClose={() => setDel(null)}
        onConfirm={handleDelete}
        title="Delete chapter?"
        message="This will remove the chapter and all its topics."
        danger
        confirmText="Delete"
      />
    </Layout>
  )
}

function NewTopicInline({ onAdd }: { onAdd: (title: string) => void }) {
  const [val, setVal] = useState('')
  return (
    <div className="mt-2 flex gap-2">
      <input
        className="input input-sm flex-1"
        placeholder="Add a topic…"
        value={val}
        onChange={(e) => setVal(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && val.trim()) {
            onAdd(val)
            setVal('')
          }
        }}
      />
      <button
        className="btn-secondary btn-sm"
        onClick={() => {
          if (val.trim()) {
            onAdd(val)
            setVal('')
          }
        }}
      >
        <Icon.Plus /> Add
      </button>
    </div>
  )
}

function ChapterEditModal({
  chapter,
  onChange,
  onClose,
  onSave,
  onFile,
}: {
  chapter: SyllabusChapter
  onChange: (c: SyllabusChapter) => void
  onClose: () => void
  onSave: () => void
  onFile: (f: File | null) => void
}) {
  const [newTopic, setNewTopic] = useState('')
  return (
    <Modal
      open={true}
      onClose={onClose}
      title={chapter.id ? 'Edit Chapter' : 'New Chapter'}
      size="md"
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={onSave}>{chapter.id ? 'Update' : 'Create'}</button>
        </>
      }
    >
      <FormSection title="Chapter">
        <div className="md:col-span-2">
          <Field label="Title" required htmlFor="cht">
            <TextInput id="cht" value={chapter.title} onChange={(e) => onChange({ ...chapter, title: e.target.value })} placeholder="e.g. Algebra — Linear Equations" />
          </Field>
        </div>
        <div className="md:col-span-2">
          <Field label="Description">
            <textarea className="input min-h-[60px]" value={chapter.description ?? ''} onChange={(e) => onChange({ ...chapter, description: e.target.value })} />
          </Field>
        </div>
        <div>
          <Field label="Order" htmlFor="cho">
            <TextInput id="cho" type="number" min={1} value={chapter.order} onChange={(e) => onChange({ ...chapter, order: Number(e.target.value) })} />
          </Field>
        </div>
        <div>
          <Field label="Progress %" htmlFor="chp">
            <TextInput id="chp" type="number" min={0} max={100} value={chapter.progressPercent} onChange={(e) => onChange({ ...chapter, progressPercent: Math.max(0, Math.min(100, Number(e.target.value))) })} />
          </Field>
        </div>
        <div className="md:col-span-2">
          <Field label="Syllabus file (PDF / image / doc, max 5 MB)" hint="Optional — upload the official syllabus document for this chapter">
            <input
              type="file"
              className="input"
              accept="application/pdf,image/*,.doc,.docx,.xls,.xlsx,.txt"
              onChange={(e) => onFile(e.target.files?.[0] ?? null)}
            />
            {chapter.fileName && (
              <div className="text-xs text-slate-500 mt-1">
                <b>{chapter.fileName}</b> · {fileSize(chapter.fileSize ?? 0)}
                {chapter.uploadedAt && <> · uploaded {new Date(chapter.uploadedAt).toLocaleDateString()}</>}
              </div>
            )}
          </Field>
        </div>
      </FormSection>

      <div className="form-section mt-3">
        <div className="form-section-title">Topics</div>
        <ul className="space-y-1">
          {chapter.topics.map((t, i) => (
            <li key={t.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={t.completed}
                onChange={() => {
                  const topics = chapter.topics.map((x, j) => (j === i ? { ...x, completed: !x.completed } : x))
                  const completedCount = topics.filter((x) => x.completed).length
                  const progressPercent = topics.length === 0 ? 0 : Math.round((completedCount / topics.length) * 100)
                  onChange({ ...chapter, topics, progressPercent })
                }}
              />
              <input
                className="input input-sm flex-1"
                value={t.title}
                onChange={(e) => {
                  const topics = chapter.topics.map((x, j) => (j === i ? { ...x, title: e.target.value } : x))
                  onChange({ ...chapter, topics })
                }}
              />
              <button
                className="btn-ghost btn-sm text-rose-600"
                onClick={() => onChange({ ...chapter, topics: chapter.topics.filter((_, j) => j !== i) })}
              >
                <Icon.Trash />
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex gap-2">
          <input
            className="input input-sm flex-1"
            placeholder="Add topic…"
            value={newTopic}
            onChange={(e) => setNewTopic(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && newTopic.trim()) {
                onChange({ ...chapter, topics: [...chapter.topics, { id: uid('to'), title: newTopic.trim(), completed: false }] })
                setNewTopic('')
              }
            }}
          />
          <button
            className="btn-secondary btn-sm"
            onClick={() => {
              if (newTopic.trim()) {
                onChange({ ...chapter, topics: [...chapter.topics, { id: uid('to'), title: newTopic.trim(), completed: false }] })
                setNewTopic('')
              }
            }}
          >
            <Icon.Plus /> Add
          </button>
        </div>
      </div>
    </Modal>
  )
}
