import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { Modal, ConfirmDialog } from '@/components/Modal'
import { DataTable } from '@/components/DataTable'
import { useDB, useActiveSession, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { Field, FormSection, TextInput, Checkbox } from '@/components/Field'
import type { SchoolClass, Section, DB } from '@/types'
import { uid, nowISO } from '@/utils/id'
import { store } from '@/store/db'

type Tab = 'classes' | 'sections'

interface ClassForm {
  id?: string
  name: string
  level: string
  capacity: number
  active: boolean
  remarks: string
  classTeacherId: string
}

interface SectionForm {
  id?: string
  classId: string
  name: string
  capacity: number
  active: boolean
  remarks: string
  classTeacherId: string
  roomId: string
}

const emptyClass: ClassForm = { name: '', level: '', capacity: 30, active: true, remarks: '', classTeacherId: '' }
const emptySection = (firstClassId: string): SectionForm => ({
  classId: firstClassId,
  name: '',
  capacity: 30,
  active: true,
  remarks: '',
  classTeacherId: '',
  roomId: '',
})

export default function ClassesPage() {
  const db = useDB()
  const active = useActiveSession()
  const navigate = useNavigate()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()

  const [tab, setTab] = useState<Tab>('classes')
  const [classForm, setClassForm] = useState<ClassForm>(emptyClass)
  const [classOpen, setClassOpen] = useState(false)
  const [classErr, setClassErr] = useState<Record<string, string>>({})
  const [classDel, setClassDel] = useState<SchoolClass | null>(null)

  const [secForm, setSecForm] = useState<SectionForm>(emptySection(db.classes[0]?.id ?? ''))
  const [secOpen, setSecOpen] = useState(false)
  const [secErr, setSecErr] = useState<Record<string, string>>({})
  const [secDel, setSecDel] = useState<Section | null>(null)

  // Filters
  const [search, setSearch] = useState('')
  const [levelFilter, setLevelFilter] = useState('')
  const [activeOnly, setActiveOnly] = useState(false)

  // =================== Class ===================

  function openNewClass() {
    setClassForm(emptyClass)
    setClassErr({})
    setClassOpen(true)
  }

  function openEditClass(c: SchoolClass) {
    setClassForm({
      id: c.id,
      name: c.name,
      level: c.level ?? '',
      capacity: c.capacity,
      active: c.active,
      remarks: c.remarks ?? '',
      classTeacherId: c.classTeacherId ?? '',
    })
    setClassErr({})
    setClassOpen(true)
  }

  function validateClass(): boolean {
    const e: Record<string, string> = {}
    if (!classForm.name.trim()) e.name = 'Required'
    if (!active) e._global = 'No active session selected'
    if (
      active &&
      db.classes.some(
        (c) =>
          c.sessionId === active.id &&
          c.name.trim().toLowerCase() === classForm.name.trim().toLowerCase() &&
          c.id !== classForm.id,
      )
    ) {
      e.name = 'A class with this name exists in the active session'
    }
    if (classForm.capacity < 0) e.capacity = 'Must be ≥ 0'
    setClassErr(e)
    return Object.keys(e).length === 0
  }

  function saveClass() {
    if (!active || !validateClass()) return
    const isEdit = !!classForm.id
    const cleanForm = { ...classForm, classTeacherId: classForm.classTeacherId || undefined }
    if (isEdit) {
      store.setState((s: DB) => ({
        ...s,
        classes: s.classes.map((c) =>
          c.id === classForm.id ? { ...c, ...cleanForm, updatedAt: nowISO() } : c,
        ),
      }))
      audit.log(
        {
          action: 'update',
          entity: 'class',
          entityId: classForm.id,
          entityLabel: `${classForm.name} (${active.name})`,
          description: `Updated class "${classForm.name}"`,
        },
        user,
      )
      toast.push('Class updated', 'success')
    } else {
      const maxOrder = Math.max(0, ...db.classes.filter((c) => c.sessionId === active.id).map((c) => c.order))
      const id = uid('cls')
      store.setState((s: DB) => ({
        ...s,
        classes: [
          ...s.classes,
          {
            id,
            sessionId: active.id,
            order: maxOrder + 1,
            ...cleanForm,
            createdAt: nowISO(),
            updatedAt: nowISO(),
          },
        ],
      }))
      audit.log(
        {
          action: 'create',
          entity: 'class',
          entityId: id,
          entityLabel: classForm.name,
          description: `Created class "${classForm.name}" in ${active.name}`,
        },
        user,
      )
      toast.push('Class created', 'success')
    }
    setClassOpen(false)
  }

  function deleteClass() {
    if (!classDel) return
    const usedBy = {
      sections: db.sections.filter((s) => s.classId === classDel.id).length,
      students: db.students.filter((s) => s.classId === classDel.id).length,
      classSubjects: db.classSubjects.filter((x) => x.classId === classDel.id).length,
      timetable: db.timetable.filter((t) => t.classId === classDel.id).length,
      syllabus: db.syllabus.filter((x) => x.classId === classDel.id).length,
      homework: db.homework.filter((h) => h.classId === classDel.id).length,
      attendance: db.attendance.filter((a) => a.classId === classDel.id).length,
      examSubjectConfigs: db.examSubjectConfigs.filter((c) => c.classId === classDel.id).length,
      marks: db.marks.filter((m) => m.classId === classDel.id).length,
      feeStructures: db.feeStructures.filter((fs) => fs.targetClassIds.includes(classDel.id)).length,
      feeAssignments: db.feeAssignments.filter((a) => a.classId === classDel.id).length,
    }
    const blocking = Object.entries(usedBy)
      .filter(([, n]) => n > 0)
      .map(([k, n]) => `${n} ${k.replace(/([A-Z])/g, ' $1').toLowerCase()}`)
    if (blocking.length > 0) {
      toast.push(
        `Cannot delete — class is referenced by: ${blocking.join(', ')}. Remove them first or deactivate instead.`,
        'error',
      )
      return
    }
    store.setState((s: DB) => ({ ...s, classes: s.classes.filter((c) => c.id !== classDel.id) }))
    audit.log(
      {
        action: 'delete',
        entity: 'class',
        entityId: classDel.id,
        entityLabel: classDel.name,
        description: `Deleted class "${classDel.name}"`,
      },
      user,
    )
    toast.push('Class deleted', 'success')
  }

  function toggleClassActive(c: SchoolClass) {
    store.setState((s: DB) => ({
      ...s,
      classes: s.classes.map((x) => (x.id === c.id ? { ...x, active: !x.active, updatedAt: nowISO() } : x)),
    }))
    audit.log(
      {
        action: 'update',
        entity: 'class',
        entityId: c.id,
        entityLabel: c.name,
        description: `${c.active ? 'Deactivated' : 'Activated'} class "${c.name}"`,
      },
      user,
    )
  }

  // =================== Section ===================

  function openNewSection() {
    setSecForm(emptySection(db.classes[0]?.id ?? ''))
    setSecErr({})
    setSecOpen(true)
  }

  function openEditSection(sec: Section) {
    setSecForm({
      id: sec.id,
      classId: sec.classId,
      name: sec.name,
      capacity: sec.capacity,
      active: sec.active,
      remarks: sec.remarks ?? '',
      classTeacherId: sec.classTeacherId ?? '',
      roomId: sec.roomId ?? '',
    })
    setSecErr({})
    setSecOpen(true)
  }

  function validateSection(): boolean {
    const e: Record<string, string> = {}
    if (!secForm.classId) e.classId = 'Choose a class'
    if (!secForm.name.trim()) e.name = 'Required'
    if (
      db.sections.some(
        (s) =>
          s.classId === secForm.classId &&
          s.name.trim().toLowerCase() === secForm.name.trim().toLowerCase() &&
          s.id !== secForm.id,
      )
    ) {
      e.name = 'A section with this name exists in the chosen class'
    }
    if (secForm.capacity < 0) e.capacity = 'Must be ≥ 0'
    setSecErr(e)
    return Object.keys(e).length === 0
  }

  function saveSection() {
    if (!active || !validateSection()) return
    const isEdit = !!secForm.id
    const cleanForm = {
      ...secForm,
      classTeacherId: secForm.classTeacherId || undefined,
      roomId: secForm.roomId || undefined,
    }
    if (isEdit) {
      store.setState((s: DB) => ({
        ...s,
        sections: s.sections.map((sec) =>
          sec.id === secForm.id ? { ...sec, ...cleanForm, updatedAt: nowISO() } : sec,
        ),
      }))
      audit.log(
        {
          action: 'update',
          entity: 'section',
          entityId: secForm.id,
          entityLabel: secForm.name,
          description: `Updated section "${secForm.name}"`,
        },
        user,
      )
      toast.push('Section updated', 'success')
    } else {
      const id = uid('sec')
      store.setState((s: DB) => ({
        ...s,
        sections: [
          ...s.sections,
          {
            id,
            sessionId: active.id,
            ...cleanForm,
            createdAt: nowISO(),
            updatedAt: nowISO(),
          },
        ],
      }))
      audit.log(
        {
          action: 'create',
          entity: 'section',
          entityId: id,
          entityLabel: secForm.name,
          description: `Created section "${secForm.name}"`,
        },
        user,
      )
      toast.push('Section created', 'success')
    }
    setSecOpen(false)
  }

  function deleteSection() {
    if (!secDel) return
    const studentsUsing = db.students.filter((s) => s.sectionId === secDel.id).length
    const timetableUsing = db.timetable.filter((t) => t.sectionId === secDel.id).length
    const homeworkUsing = db.homework.filter((h) => h.sectionId === secDel.id).length
    const attendanceUsing = db.attendance.filter((a) => a.sectionId === secDel.id).length
    const feeAssignmentsUsing = db.feeAssignments.filter((a) => a.sectionId === secDel.id).length
    const blocking: string[] = []
    if (studentsUsing) blocking.push(`${studentsUsing} student(s)`)
    if (timetableUsing) blocking.push(`${timetableUsing} timetable slot(s)`)
    if (homeworkUsing) blocking.push(`${homeworkUsing} homework/classwork item(s)`)
    if (attendanceUsing) blocking.push(`${attendanceUsing} attendance record(s)`)
    if (feeAssignmentsUsing) blocking.push(`${feeAssignmentsUsing} fee assignment(s)`)
    if (blocking.length > 0) {
      toast.push(
        `Cannot delete — section is referenced by ${blocking.join(', ')}. Clear them first or deactivate instead.`,
        'error',
      )
      return
    }
    store.setState((s: DB) => ({ ...s, sections: s.sections.filter((x) => x.id !== secDel.id) }))
    audit.log(
      {
        action: 'delete',
        entity: 'section',
        entityId: secDel.id,
        entityLabel: secDel.name,
        description: `Deleted section "${secDel.name}"`,
      },
      user,
    )
    toast.push('Section deleted', 'success')
  }

  function toggleSectionActive(sec: Section) {
    store.setState((s: DB) => ({
      ...s,
      sections: s.sections.map((x) => (x.id === sec.id ? { ...x, active: !x.active, updatedAt: nowISO() } : x)),
    }))
    audit.log(
      {
        action: 'update',
        entity: 'section',
        entityId: sec.id,
        entityLabel: sec.name,
        description: `${sec.active ? 'Deactivated' : 'Activated'} section "${sec.name}"`,
      },
      user,
    )
  }

  // =================== Filtered lists ===================

  const sessionClasses = useMemo(() => {
    if (!active) return []
    return db.classes
      .filter((c) => c.sessionId === active.id)
      .filter((c) => (activeOnly ? c.active : true))
      .filter((c) => (levelFilter ? c.level === levelFilter : true))
      .filter((c) => (search ? c.name.toLowerCase().includes(search.toLowerCase()) : true))
      .sort((a, b) => a.order - b.order)
  }, [db.classes, active, activeOnly, levelFilter, search])

  const sessionSections = useMemo(() => {
    if (!active) return []
    return db.sections
      .filter((s) => s.sessionId === active.id)
      .filter((s) => (activeOnly ? s.active : true))
      .filter((s) => (search ? s.name.toLowerCase().includes(search.toLowerCase()) : true))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [db.sections, active, activeOnly, search])

  const levels = useMemo(() => {
    if (!active) return []
    return Array.from(new Set(db.classes.filter((c) => c.sessionId === active.id).map((c) => c.level).filter(Boolean)))
  }, [db.classes, active])

  function sectionsFor(classId: string): Section[] {
    return db.sections.filter((s) => s.classId === classId && s.sessionId === active?.id)
  }

  function studentsIn(classId: string, sectionId?: string): number {
    return db.students.filter(
      (s) =>
        s.classId === classId &&
        (sectionId ? s.sectionId === sectionId : true) &&
        s.status === 'active' &&
        s.sessionId === active?.id,
    ).length
  }

  // All active classrooms/rooms (filtered to the active session) for
  // the Section form's Classroom dropdown.
  const sessionRooms = useMemo(() => {
    if (!active) return []
    return db.rooms
      .filter((r) => r.sessionId === active.id && r.active)
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [db.rooms, active])

  return (
    <Layout
      title="Classes & Sections"
      subtitle={`Manage the class structure for the active session: ${active?.name ?? '—'}`}
      actions={
        <div className="flex gap-2">
          {tab === 'classes' ? (
            <button className="btn-primary" onClick={openNewClass}>
              <Icon.Plus /> New Class
            </button>
          ) : (
            <button className="btn-primary" onClick={openNewSection} disabled={!db.classes.length}>
              <Icon.Plus /> New Section
            </button>
          )}
        </div>
      }
    >
      <div className="card mb-4">
        <div className="px-4 pt-3 flex items-center gap-2 border-b border-slate-200">
          <button
            onClick={() => setTab('classes')}
            className={
              'px-3 py-2 text-sm font-medium border-b-2 ' +
              (tab === 'classes'
                ? 'border-brand-600 text-brand-700'
                : 'border-transparent text-slate-500 hover:text-slate-700')
            }
          >
            <Icon.Class /> Classes
          </button>
          <button
            onClick={() => setTab('sections')}
            className={
              'px-3 py-2 text-sm font-medium border-b-2 ' +
              (tab === 'sections'
                ? 'border-brand-600 text-brand-700'
                : 'border-transparent text-slate-500 hover:text-slate-700')
            }
          >
            <Icon.Section /> Sections
          </button>
        </div>
        <div className="p-4 flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[200px]">
            <label className="label">Search</label>
            <div className="relative">
              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400">
                <Icon.Search />
              </span>
              <input
                className="input pl-8"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tab === 'classes' ? 'Class name…' : 'Section name…'}
              />
            </div>
          </div>
          {tab === 'classes' && (
            <div>
              <label className="label">Level</label>
              <select className="input" value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)}>
                <option value="">All</option>
                {levels.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </div>
          )}
          <Checkbox label="Active only" checked={activeOnly} onChange={setActiveOnly} />
        </div>
      </div>

      {tab === 'classes' ? (
        <div className="card card-pad">
          <DataTable
            rows={sessionClasses}
            columns={[
              {
                key: 'order',
                header: 'Order',
                width: '70px',
                render: (c) => <span className="text-slate-500">{c.order}</span>,
              },
              {
                key: 'name',
                header: 'Class',
                render: (c) => (
                  <div>
                    <div className="font-medium text-slate-900">{c.name}</div>
                    {c.level && <div className="text-xs text-slate-500">{c.level}</div>}
                  </div>
                ),
              },
              {
                key: 'sections',
                header: 'Sections',
                render: (c) => {
                  const list = sectionsFor(c.id)
                  if (!list.length) return <span className="text-slate-400">—</span>
                  return (
                    <div className="flex flex-wrap gap-1">
                      {list.map((s) => (
                        <span key={s.id} className={s.active ? 'badge-blue' : 'badge-slate'}>
                          {s.name}
                        </span>
                      ))}
                    </div>
                  )
                },
              },
              {
                key: 'teacher',
                header: 'Class Teacher',
                render: (c) => {
                  if (!c.classTeacherId) return <span className="text-slate-400">—</span>
                  const t = db.staff.find((s) => s.id === c.classTeacherId)
                  if (!t) return <span className="text-slate-400">—</span>
                  return (
                    <button
                      className="text-left hover:underline"
                      onClick={() => navigate(`/staff/${t.id}`)}
                    >
                      <div className="text-sm font-medium text-slate-800">{t.firstName} {t.lastName}</div>
                      <div className="text-[10px] text-slate-500 font-mono">{t.employeeId}</div>
                    </button>
                  )
                },
              },
              {
                key: 'capacity',
                header: 'Capacity',
                render: (c) => {
                  const filled = studentsIn(c.id)
                  return (
                    <div>
                      <div className="font-medium">
                        {filled} / {c.capacity}
                      </div>
                      <div className="h-1.5 w-24 rounded bg-slate-100 overflow-hidden">
                        <div
                          className={filled > c.capacity ? 'h-full bg-rose-500' : 'h-full bg-brand-500'}
                          style={{ width: `${Math.min(100, c.capacity ? (filled / c.capacity) * 100 : 0)}%` }}
                        />
                      </div>
                    </div>
                  )
                },
              },
              {
                key: 'state',
                header: 'State',
                render: (c) =>
                  c.active ? <span className="badge-green">Active</span> : <span className="badge-amber">Inactive</span>,
              },
              {
                key: 'actions',
                header: 'Actions',
                width: '260px',
                render: (c) => (
                  <div className="flex flex-wrap gap-1">
                    <button className="btn-secondary btn-sm" onClick={() => toggleClassActive(c)}>
                      {c.active ? 'Deactivate' : 'Activate'}
                    </button>
                    <button className="btn-secondary btn-sm" onClick={() => openEditClass(c)}>
                      <Icon.Edit /> Edit
                    </button>
                    <button className="btn-danger btn-sm" onClick={() => setClassDel(c)}>
                      <Icon.Trash />
                    </button>
                  </div>
                ),
              },
            ]}
            empty={
              <div>
                <p className="text-sm text-slate-500">No classes yet in this session.</p>
                <button className="btn-primary mt-3" onClick={openNewClass}>
                  <Icon.Plus /> Add first class
                </button>
              </div>
            }
          />
        </div>
      ) : (
        <div className="card card-pad">
          <DataTable
            rows={sessionSections}
            columns={[
              {
                key: 'name',
                header: 'Section',
                render: (sec) => (
                  <div>
                    <div className="font-medium">{sec.name}</div>
                    <div className="text-xs text-slate-500">
                      Class: {db.classes.find((c) => c.id === sec.classId)?.name ?? '—'}
                    </div>
                  </div>
                ),
              },
              {
                key: 'room',
                header: 'Classroom',
                width: '180px',
                render: (sec) => {
                  if (!sec.roomId) {
                    return <span className="text-xs text-slate-400">— No classroom —</span>
                  }
                  const room = db.rooms.find((r) => r.id === sec.roomId)
                  if (!room) {
                    return <span className="text-xs text-amber-700">Room missing</span>
                  }
                  return (
                    <div>
                      <div className="text-sm font-medium">📍 {room.name}</div>
                      <div className="text-[10px] text-slate-500">
                        {room.code ? `${room.code} · ` : ''}
                        {room.type} · cap {room.capacity}
                      </div>
                    </div>
                  )
                },
              },
              {
                key: 'teacher',
                header: 'Class Teacher',
                render: (sec) => {
                  if (!sec.classTeacherId) return <span className="text-slate-400">—</span>
                  const t = db.staff.find((s) => s.id === sec.classTeacherId)
                  if (!t) return <span className="text-slate-400">—</span>
                  return (
                    <button className="text-left hover:underline" onClick={() => navigate(`/staff/${t.id}`)}>
                      <div className="text-sm font-medium text-slate-800">{t.firstName} {t.lastName}</div>
                      <div className="text-[10px] text-slate-500 font-mono">{t.employeeId}</div>
                    </button>
                  )
                },
              },
              {
                key: 'capacity',
                header: 'Capacity',
                render: (sec) => {
                  const filled = studentsIn(sec.classId, sec.id)
                  return (
                    <div>
                      <div className="font-medium">
                        {filled} / {sec.capacity}
                      </div>
                      <div className="h-1.5 w-24 rounded bg-slate-100 overflow-hidden">
                        <div
                          className={filled > sec.capacity ? 'h-full bg-rose-500' : 'h-full bg-brand-500'}
                          style={{ width: `${Math.min(100, sec.capacity ? (filled / sec.capacity) * 100 : 0)}%` }}
                        />
                      </div>
                    </div>
                  )
                },
              },
              {
                key: 'state',
                header: 'State',
                render: (sec) =>
                  sec.active ? <span className="badge-green">Active</span> : <span className="badge-amber">Inactive</span>,
              },
              {
                key: 'actions',
                header: 'Actions',
                width: '260px',
                render: (sec) => (
                  <div className="flex flex-wrap gap-1">
                    <button className="btn-secondary btn-sm" onClick={() => toggleSectionActive(sec)}>
                      {sec.active ? 'Deactivate' : 'Activate'}
                    </button>
                    <button className="btn-secondary btn-sm" onClick={() => openEditSection(sec)}>
                      <Icon.Edit /> Edit
                    </button>
                    <button className="btn-danger btn-sm" onClick={() => setSecDel(sec)}>
                      <Icon.Trash />
                    </button>
                  </div>
                ),
              },
            ]}
            empty={
              <div>
                <p className="text-sm text-slate-500">No sections yet. Create at least one class first.</p>
              </div>
            }
          />
        </div>
      )}

      {/* Class form */}
      <Modal
        open={classOpen}
        onClose={() => setClassOpen(false)}
        title={classForm.id ? 'Edit Class' : 'New Class'}
        size="md"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setClassOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={saveClass}>{classForm.id ? 'Update' : 'Create'}</button>
          </>
        }
      >
        {classErr._global && (
          <div className="rounded border border-amber-200 bg-amber-50 text-amber-800 px-3 py-2 text-sm mb-3">
            {classErr._global}
          </div>
        )}
        <FormSection title="Class details">
          <Field label="Class name" required error={classErr.name} htmlFor="clsname">
            <TextInput
              id="clsname"
              value={classForm.name}
              onChange={(e) => setClassForm({ ...classForm, name: e.target.value })}
              placeholder="e.g. 1, LKG, 11-Science"
            />
          </Field>
          <Field label="Level" hint="Pre-Primary / Middle / Senior …" htmlFor="lv">
            <TextInput
              id="lv"
              value={classForm.level}
              onChange={(e) => setClassForm({ ...classForm, level: e.target.value })}
              placeholder="Optional"
            />
          </Field>
          <Field label="Capacity" required error={classErr.capacity} htmlFor="cap">
            <TextInput
              id="cap"
              type="number"
              min={0}
              value={classForm.capacity}
              onChange={(e) => setClassForm({ ...classForm, capacity: Number(e.target.value) })}
            />
          </Field>
          <Field label="Active" htmlFor="ac">
            <Checkbox label="Class is active" checked={classForm.active} onChange={(v) => setClassForm({ ...classForm, active: v })} />
          </Field>
          <Field label="Class teacher" htmlFor="ct">
            <select
              id="ct"
              className="input"
              value={classForm.classTeacherId}
              onChange={(e) => setClassForm({ ...classForm, classTeacherId: e.target.value })}
            >
              <option value="">— None —</option>
              {db.staff
                .filter((s) => s.status === 'active')
                .sort((a, b) => a.firstName.localeCompare(b.firstName))
                .map((s) => {
                  const dept = db.departments.find((d) => d.id === s.departmentId)
                  return (
                    <option key={s.id} value={s.id}>
                      {s.employeeId} — {s.firstName} {s.lastName} {dept ? `(${dept.name})` : ''}
                    </option>
                  )
                })}
            </select>
          </Field>
          <div className="md:col-span-2">
            <Field label="Remarks">
              <textarea
                className="input min-h-[60px]"
                value={classForm.remarks}
                onChange={(e) => setClassForm({ ...classForm, remarks: e.target.value })}
              />
            </Field>
          </div>
        </FormSection>
      </Modal>

      {/* Section form */}
      <Modal
        open={secOpen}
        onClose={() => setSecOpen(false)}
        title={secForm.id ? 'Edit Section' : 'New Section'}
        size="md"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setSecOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={saveSection}>{secForm.id ? 'Update' : 'Create'}</button>
          </>
        }
      >
        <FormSection title="Section details">
          <Field label="Class" required error={secErr.classId} htmlFor="cls">
            <select
              id="cls"
              className="input"
              value={secForm.classId}
              onChange={(e) => setSecForm({ ...secForm, classId: e.target.value })}
            >
              <option value="">Select class</option>
              {sessionClasses.map((c) => (
                <option key={c.id} value={c.id}>{c.name} {c.level ? `(${c.level})` : ''}</option>
              ))}
            </select>
          </Field>
          <Field label="Section name" required error={secErr.name} htmlFor="sname">
            <TextInput
              id="sname"
              value={secForm.name}
              onChange={(e) => setSecForm({ ...secForm, name: e.target.value })}
              placeholder="A, B, Rose, Lotus…"
            />
          </Field>
          <Field label="Capacity" required error={secErr.capacity} htmlFor="scap">
            <TextInput
              id="scap"
              type="number"
              min={0}
              value={secForm.capacity}
              onChange={(e) => setSecForm({ ...secForm, capacity: Number(e.target.value) })}
            />
          </Field>
          <Field label="Active" htmlFor="sact">
            <Checkbox label="Section is active" checked={secForm.active} onChange={(v) => setSecForm({ ...secForm, active: v })} />
          </Field>
          <Field label="Class teacher" htmlFor="sct">
            <select
              id="sct"
              className="input"
              value={secForm.classTeacherId}
              onChange={(e) => setSecForm({ ...secForm, classTeacherId: e.target.value })}
            >
              <option value="">— None —</option>
              {db.staff
                .filter((s) => s.status === 'active')
                .sort((a, b) => a.firstName.localeCompare(b.firstName))
                .map((s) => {
                  const dept = db.departments.find((d) => d.id === s.departmentId)
                  return (
                    <option key={s.id} value={s.id}>
                      {s.employeeId} — {s.firstName} {s.lastName} {dept ? `(${dept.name})` : ''}
                    </option>
                  )
                })}
            </select>
          </Field>
          <Field label="Classroom" hint="Default room from the Room module" htmlFor="srm">
            <select
              id="srm"
              className="input"
              value={secForm.roomId}
              onChange={(e) => setSecForm({ ...secForm, roomId: e.target.value })}
              disabled={sessionRooms.length === 0}
            >
              <option value="">— No classroom —</option>
              {sessionRooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} {r.code ? `(${r.code})` : ''} — {r.type} · cap {r.capacity}
                </option>
              ))}
            </select>
          </Field>
          <div className="md:col-span-2">
            <Field label="Remarks">
              <textarea
                className="input min-h-[60px]"
                value={secForm.remarks}
                onChange={(e) => setSecForm({ ...secForm, remarks: e.target.value })}
              />
            </Field>
          </div>
        </FormSection>
      </Modal>

      <ConfirmDialog
        open={!!classDel}
        onClose={() => setClassDel(null)}
        onConfirm={deleteClass}
        title="Delete class?"
        message={`"${classDel?.name}" will be removed. Only allowed when no sections or students reference it.`}
        confirmText="Delete"
        danger
      />
      <ConfirmDialog
        open={!!secDel}
        onClose={() => setSecDel(null)}
        onConfirm={deleteSection}
        title="Delete section?"
        message={`"${secDel?.name}" will be removed. Only allowed when no students are assigned to it.`}
        confirmText="Delete"
        danger
      />
    </Layout>
  )
}
