import { useMemo, useState } from 'react'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { Modal } from '@/components/Modal'
import { useDB, useActiveSession, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { Field, Select } from '@/components/Field'
import { uid, nowISO } from '@/utils/id'
import { store } from '@/store/db'
import { printElement } from '@/utils/print'
import { firstConflict } from '@/utils/timetable'
import type {
  Period,
  PeriodType,
  DayOfWeek,
  TimetableEntry,
  Room,
  WorkingDayConfig,
  DB,
} from '@/types'

const DAY_LABELS: { value: DayOfWeek; label: string; short: string }[] = [
  { value: 'mon', label: 'Monday', short: 'Mon' },
  { value: 'tue', label: 'Tuesday', short: 'Tue' },
  { value: 'wed', label: 'Wednesday', short: 'Wed' },
  { value: 'thu', label: 'Thursday', short: 'Thu' },
  { value: 'fri', label: 'Friday', short: 'Fri' },
  { value: 'sat', label: 'Saturday', short: 'Sat' },
  { value: 'sun', label: 'Sunday', short: 'Sun' },
]

const PERIOD_TYPES: { value: PeriodType; label: string; color: string; bg: string }[] = [
  { value: 'teaching', label: 'Teaching', color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200' },
  { value: 'break', label: 'Break', color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200' },
  { value: 'lunch', label: 'Lunch', color: 'text-orange-700', bg: 'bg-orange-50 border-orange-200' },
  { value: 'activity', label: 'Activity', color: 'text-violet-700', bg: 'bg-violet-50 border-violet-200' },
]

const DEFAULT_DAYS: DayOfWeek[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat']

export default function TimetablePage() {
  const db = useDB()
  const active = useActiveSession()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()
  const [view, setView] = useState<'class' | 'teacher' | 'rooms'>('class')
  const [classId, setClassId] = useState('')
  const [sectionId, setSectionId] = useState('')
  const [teacherId, setTeacherId] = useState('')
  const [search, setSearch] = useState('')
  const [periodsOpen, setPeriodsOpen] = useState(false)
  const [workingDaysOpen, setWorkingDaysOpen] = useState(false)
  const [entryModal, setEntryModal] = useState<{ day: DayOfWeek; periodId: string; existing: TimetableEntry | null } | null>(null)
  const [copyOpen, setCopyOpen] = useState(false)
  const [dashboardOpen, setDashboardOpen] = useState(true)

  // Auto-pick
  useMemo(() => {
    if (active && !classId && db.classes.find((c) => c.sessionId === active.id)) {
      setClassId(db.classes.find((c) => c.sessionId === active.id)!.id)
    }
  }, [active, classId, db.classes])
  useMemo(() => {
    if (classId && !sectionId) {
      const sec = db.sections.find((s) => s.classId === classId)
      if (sec) setSectionId(sec.id)
    }
  }, [classId, sectionId, db.sections])

  const sessionClasses = useMemo(
    () => (active ? db.classes.filter((c) => c.sessionId === active.id).sort((a, b) => a.order - b.order) : []),
    [db.classes, active],
  )
  const classSections = useMemo(
    () => (classId ? db.sections.filter((s) => s.classId === classId) : []),
    [db.sections, classId],
  )
  const teachingStaff = useMemo(
    () => db.staff.filter((s) => s.status === 'active'),
    [db.staff],
  )
  const sessionPeriods = useMemo(
    () => (active ? db.periods.filter((p) => p.sessionId === active.id && p.isActive).sort((a, b) => a.displayOrder - b.displayOrder) : []),
    [db.periods, active],
  )
  const sessionWorkingDays = useMemo(() => {
    if (!active) return [] as WorkingDayConfig[]
    const map = new Map<DayOfWeek, boolean>()
    DAY_LABELS.forEach((d) => map.set(d.value, true))
    db.workingDays
      .filter((w) => w.sessionId === active.id)
      .forEach((w) => map.set(w.day, w.isWorking))
    return DAY_LABELS.map((d) => ({ day: d.value, isWorking: map.get(d.value) ?? true }))
  }, [db.workingDays, active])
  const workingDaySet = useMemo(
    () => new Set(sessionWorkingDays.filter((w) => w.isWorking).map((w) => w.day)),
    [sessionWorkingDays],
  )
  const visibleDays = useMemo(
    () => DAY_LABELS.filter((d) => workingDaySet.has(d.value)),
    [workingDaySet],
  )

  const subjects = useMemo(
    () => (active ? db.subjects.filter((s) => s.sessionId === active.id && s.active) : []),
    [db.subjects, active],
  )

  const classSubjects = useMemo(
    () => (active && classId ? db.classSubjects.filter((cs) => cs.sessionId === active.id && cs.classId === classId) : []),
    [db.classSubjects, active, classId],
  )

  // Fallback: if no classSubjects are mapped for this class, surface all active
  // session subjects so the dropdown is never empty. The first time a teacher
  // picks one, we'll auto-create the ClassSubject mapping on save.
  const availableSubjects = useMemo(() => {
    if (classSubjects.length > 0) {
      return classSubjects
        .map((cs) => ({ cs, subject: subjects.find((s) => s.id === cs.subjectId) }))
        .filter((x) => x.subject)
    }
    // No mapping yet — fall back to all active session subjects
    return subjects.map((s) => ({ cs: null as any, subject: s }))
  }, [classSubjects, subjects])

  const rooms = useMemo(
    () => (active ? db.rooms.filter((r) => r.sessionId === active.id && r.active) : []),
    [db.rooms, active],
  )

  const entries = useMemo(() => {
    if (!active) return [] as TimetableEntry[]
    if (view === 'class' && classId && sectionId) {
      return db.timetable.filter(
        (e) => e.sessionId === active.id && e.classId === classId && e.sectionId === sectionId,
      )
    }
    if (view === 'teacher' && teacherId) {
      return db.timetable.filter((e) => e.sessionId === active.id && e.teacherId === teacherId)
    }
    if (view === 'rooms' && classId && sectionId) {
      // rooms view is shown in a list below
      return db.timetable.filter(
        (e) => e.sessionId === active.id && e.classId === classId && e.sectionId === sectionId && e.roomId,
      )
    }
    return [] as TimetableEntry[]
  }, [db.timetable, active, view, classId, sectionId, teacherId])

  // Build grid: day × period → entry
  const grid = useMemo(() => {
    const map = new Map<string, TimetableEntry>()
    entries.forEach((e) => map.set(`${e.day}__${e.periodId}`, e))
    return map
  }, [entries])

  // Conflict validators — use the shared `firstConflict` utility
  function checkConflict(args: {
    teacherId?: string
    classId: string
    sectionId: string
    day: DayOfWeek
    periodId: string
    roomId?: string
    ignoreEntryId?: string
  }) {
    if (!active) return null
    return firstConflict(db, {
      sessionId: active.id,
      teacherId: args.teacherId,
      classId: args.classId,
      sectionId: args.sectionId,
      day: args.day,
      periodId: args.periodId,
      roomId: args.roomId,
      ignoreEntryId: args.ignoreEntryId,
    })
  }

  function openNewEntry(day: DayOfWeek, periodId: string) {
    if (view !== 'class' || !classId || !sectionId) return
    setEntryModal({ day, periodId, existing: null })
  }
  function openEditEntry(entry: TimetableEntry) {
    setEntryModal({ day: entry.day, periodId: entry.periodId, existing: entry })
  }

  function saveEntry(payload: {
    subjectId?: string
    teacherId?: string
    roomId?: string
    notes?: string
  }) {
    if (!entryModal || !active || !classId || !sectionId) return
    // Auto-map a subject to this class if it's not mapped yet — so the
    // dropdown stays useful and the timetable entry can be saved.
    if (payload.subjectId) {
      const hasMapping = db.classSubjects.some(
        (cs) => cs.classId === classId && cs.subjectId === payload.subjectId && cs.sessionId === active.id,
      )
      if (!hasMapping) {
        const subject = db.subjects.find((s) => s.id === payload.subjectId)
        store.setState((s: DB) => ({
          ...s,
          classSubjects: [
            ...s.classSubjects,
            {
              id: uid('cs'),
              sessionId: active.id,
              classId,
              subjectId: payload.subjectId!,
              teacherId: payload.teacherId,
              periodsPerWeek: 5,
              active: true,
              createdAt: nowISO(),
              updatedAt: nowISO(),
            },
          ],
        }))
        audit.log(
          { action: 'create', entity: 'class_subject', entityId: payload.subjectId, entityLabel: subject?.name, description: `Auto-mapped ${subject?.name ?? 'subject'} to class` },
          user,
        )
      }
    }
    const { day, periodId, existing } = entryModal
    // Run all conflict checks via the shared utility
    const conflict = checkConflict({
      teacherId: payload.teacherId,
      classId,
      sectionId,
      day,
      periodId,
      roomId: payload.roomId,
      ignoreEntryId: existing?.id,
    })
    if (conflict) {
      toast.push(conflict.message, 'error')
      return
    }
    if (existing) {
      store.setState((s: DB) => ({
        ...s,
        timetable: s.timetable.map((e) =>
          e.id === existing.id
            ? { ...e, subjectId: payload.subjectId, teacherId: payload.teacherId, roomId: payload.roomId, notes: payload.notes, updatedAt: nowISO() }
            : e,
        ),
      }))
      audit.log(
        { action: 'update', entity: 'timetable', entityId: existing.id, entityLabel: `${day}-${periodId}`, description: `Edited timetable slot` },
        user,
      )
      toast.push('Entry updated', 'success')
    } else {
      const id = uid('tt')
      store.setState((s: DB) => ({
        ...s,
        timetable: [
          ...s.timetable,
          {
            id,
            sessionId: active.id,
            classId,
            sectionId,
            day,
            periodId,
            subjectId: payload.subjectId,
            teacherId: payload.teacherId,
            roomId: payload.roomId,
            notes: payload.notes,
            createdAt: nowISO(),
            updatedAt: nowISO(),
          },
        ],
      }))
      audit.log(
        { action: 'create', entity: 'timetable', entityId: id, entityLabel: `${day}-${periodId}`, description: `Added timetable slot` },
        user,
      )
      toast.push('Entry added', 'success')
    }
    setEntryModal(null)
  }

  function deleteEntry(entry: TimetableEntry) {
    if (!confirm('Are you sure you want to delete this timetable entry?')) return
    store.setState((s: DB) => ({ ...s, timetable: s.timetable.filter((e) => e.id !== entry.id) }))
    audit.log(
      { action: 'delete', entity: 'timetable', entityId: entry.id, entityLabel: `${entry.day}-${entry.periodId}`, description: `Deleted timetable entry` },
      user,
    )
    toast.push('Entry deleted', 'success')
  }

  function clearClassTimetable() {
    if (!active || !classId || !sectionId) return
    if (!confirm(`Remove ALL timetable entries for ${db.classes.find((c) => c.id === classId)?.name} / ${db.sections.find((s) => s.id === sectionId)?.name}?`)) return
    store.setState((s: DB) => ({
      ...s,
      timetable: s.timetable.filter(
        (e) => !(e.sessionId === active.id && e.classId === classId && e.sectionId === sectionId),
      ),
    }))
    audit.log(
      { action: 'delete', entity: 'timetable', entityLabel: 'class-clear', description: `Cleared timetable for class/section` },
      user,
    )
    toast.push('Timetable cleared', 'success')
  }

  // Auto-generate: distribute class subjects across teaching periods & working days
  function autoGenerate() {
    if (!active || !classId || !sectionId) {
      toast.push('Pick a class and section first', 'error')
      return
    }
    if (classSubjects.length === 0) {
      toast.push('No subjects mapped to this class. Map subjects first.', 'error')
      return
    }
    const teachingPeriods = sessionPeriods.filter((p) => p.type === 'teaching')
    const days = visibleDays.map((d) => d.value)
    if (teachingPeriods.length === 0 || days.length === 0) {
      toast.push('No teaching periods or working days configured.', 'error')
      return
    }
    const newEntries: TimetableEntry[] = []
    let idx = 0
    days.forEach((day) => {
      teachingPeriods.forEach((p) => {
        // Skip slots that already have an entry
        const exists = db.timetable.some(
          (e) => e.sessionId === active.id && e.classId === classId && e.sectionId === sectionId && e.day === day && e.periodId === p.id,
        )
        if (exists) return
        const cycle = classSubjects[idx % classSubjects.length]
        const teacherId = cycle.teacherId
        // Pick a default room based on subject code; fall back to the
        // section's default classroom (Section.roomId) if it doesn't
        // conflict with another booking in the same period.
        let roomId: string | undefined
        if (cycle.subjectId) {
          const subject = subjects.find((s) => s.id === cycle.subjectId)
          if (subject?.code === 'CS') roomId = rooms.find((r) => r.code === 'LAB-CS')?.id
          else if (subject?.code === 'SCI') roomId = rooms.find((r) => r.code === 'LAB-SCI')?.id
          else if (subject?.code === 'PE') roomId = rooms.find((r) => r.code === 'SPORT')?.id
          else if (subject?.code === 'ART') roomId = rooms.find((r) => r.code === 'AUD')?.id
          else {
            // pick a non-conflicting classroom
            const used = new Set(
              db.timetable
                .filter((e) => e.sessionId === active.id && e.day === day && e.periodId === p.id)
                .map((e) => e.roomId)
                .filter(Boolean) as string[],
            )
            // Prefer this section's default classroom if it isn't already booked
            const sectionDefault = sec?.roomId
            if (sectionDefault && !used.has(sectionDefault)) {
              roomId = sectionDefault
            } else {
              roomId = rooms.find((r) => r.type === 'classroom' && !used.has(r.id))?.id
            }
          }
        }
        // Skip if teacher has a conflict
        if (teacherId) {
          const conflict = db.timetable.some(
            (e) => e.sessionId === active.id && e.teacherId === teacherId && e.day === day && e.periodId === p.id,
          )
          if (conflict) return
        }
        newEntries.push({
          id: uid('tt'),
          sessionId: active.id,
          classId,
          sectionId,
          day,
          periodId: p.id,
          subjectId: cycle.subjectId,
          teacherId,
          roomId,
          createdAt: nowISO(),
          updatedAt: nowISO(),
        })
        idx++
      })
    })
    if (newEntries.length === 0) {
      toast.push('Timetable already exists for this class/section.', 'info')
      return
    }
    store.setState((s: DB) => ({ ...s, timetable: [...s.timetable, ...newEntries] }))
    audit.log(
      { action: 'create', entity: 'timetable', entityLabel: 'bulk', description: `Auto-generated ${newEntries.length} timetable slots` },
      user,
    )
    toast.push(`Generated ${newEntries.length} slots`, 'success')
  }

  // ---- Dashboard summary ----
  const todayName = (() => {
    const dayIdx = new Date().getDay() // 0=Sun, 1=Mon, ... 6=Sat
    return ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][dayIdx] as DayOfWeek
  })()
  const todayEntries = useMemo(() => {
    if (!active) return [] as TimetableEntry[]
    if (view === 'class' && classId && sectionId) {
      return db.timetable
        .filter((e) => e.sessionId === active.id && e.classId === classId && e.sectionId === sectionId && e.day === todayName)
        .sort((a, b) => {
          const pa = sessionPeriods.find((p) => p.id === a.periodId)?.displayOrder ?? 99
          const pb = sessionPeriods.find((p) => p.id === b.periodId)?.displayOrder ?? 99
          return pa - pb
        })
    }
    if (view === 'teacher' && teacherId) {
      return db.timetable
        .filter((e) => e.sessionId === active.id && e.teacherId === teacherId && e.day === todayName)
        .sort((a, b) => {
          const pa = sessionPeriods.find((p) => p.id === a.periodId)?.displayOrder ?? 99
          const pb = sessionPeriods.find((p) => p.id === b.periodId)?.displayOrder ?? 99
          return pa - pb
        })
    }
    return [] as TimetableEntry[]
  }, [db.timetable, active, view, classId, sectionId, teacherId, todayName, sessionPeriods])

  const totalCounts = useMemo(() => {
    if (!active) return { classes: 0, sections: 0, teachers: 0, subjects: 0, periods: 0, entries: 0 }
    return {
      classes: db.classes.filter((c) => c.sessionId === active.id).length,
      sections: db.sections.filter((s) => s.sessionId === active.id).length,
      teachers: db.staff.filter((s) => s.status === 'active').length,
      subjects: db.subjects.filter((s) => s.sessionId === active.id).length,
      periods: sessionPeriods.length,
      entries: db.timetable.filter((e) => e.sessionId === active.id).length,
    }
  }, [db, active, sessionPeriods])

  const cls = classId ? db.classes.find((c) => c.id === classId) : null
  const sec = sectionId ? db.sections.find((s) => s.id === sectionId) : null
  const teacher = teacherId ? db.staff.find((t) => t.id === teacherId) : null

  return (
    <Layout
      title="Timetable"
      subtitle="Dynamic school timetable — periods, working days, rooms, all configurable per session."
      actions={
        <div className="flex gap-2 flex-wrap">
          <button className="btn-secondary" onClick={() => setWorkingDaysOpen(true)} disabled={!active}>
            <Icon.Calendar /> Working Days
          </button>
          <button className="btn-secondary" onClick={() => setPeriodsOpen(true)} disabled={!active}>
            <Icon.Settings /> Periods
          </button>
          <button className="btn-secondary" onClick={() => setCopyOpen(true)} disabled={!active || !classId || !sectionId}>
            <Icon.Import /> Copy
          </button>
          {view === 'class' && (
            <button className="btn-secondary" onClick={autoGenerate} disabled={!active || !classId || !sectionId}>
              <Icon.Refresh /> Auto-generate
            </button>
          )}
          {view === 'class' && (
            <button className="btn-danger" onClick={clearClassTimetable} disabled={!active || !classId || !sectionId}>
              <Icon.Trash /> Clear
            </button>
          )}
          <button className="btn-primary" onClick={() => printElement('timetable-print', 'Timetable')} disabled={!active}>
            <Icon.Print /> Print
          </button>
        </div>
      }
    >
      {/* Dashboard summary */}
      {dashboardOpen && (
        <div className="card mb-4 card-pad">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-semibold text-slate-700">Timetable Summary</h3>
            <button className="btn-ghost btn-sm" onClick={() => setDashboardOpen(false)}>
              <Icon.X />
            </button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
            <Tile label="Classes" value={totalCounts.classes} />
            <Tile label="Sections" value={totalCounts.sections} />
            <Tile label="Teachers" value={totalCounts.teachers} />
            <Tile label="Subjects" value={totalCounts.subjects} />
            <Tile label="Active Periods" value={totalCounts.periods} />
            <Tile label="Total Entries" value={totalCounts.entries} />
          </div>
          <div className="mt-3">
            <h4 className="text-xs font-semibold uppercase text-slate-500 mb-1">
              Today's Schedule ({DAY_LABELS.find((d) => d.value === todayName)?.label})
            </h4>
            {todayEntries.length === 0 ? (
              <p className="text-sm text-slate-500">No classes today for the current selection.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                {todayEntries.map((e) => {
                  const p = sessionPeriods.find((pp) => pp.id === e.periodId)
                  const subj = subjects.find((s) => s.id === e.subjectId)
                  const tch = teachingStaff.find((t) => t.id === e.teacherId)
                  const clsL = db.classes.find((c) => c.id === e.classId)
                  const secL = db.sections.find((s) => s.id === e.sectionId)
                  const room = rooms.find((r) => r.id === e.roomId)
                  if (p?.type !== 'teaching') return null
                  return (
                    <div key={e.id} className="rounded border border-slate-200 p-2 bg-white">
                      <div className="font-mono text-[10px] text-slate-500">{p.startTime}–{p.endTime} · {p.name}</div>
                      <div className="font-semibold text-slate-800">{subj?.name ?? '—'}</div>
                      <div className="text-slate-600">
                        {view === 'teacher' ? (
                          <span>{clsL?.name ?? '—'}/{secL?.name ?? '—'}</span>
                        ) : (
                          <span>{tch ? `${tch.firstName} ${tch.lastName}` : '—'}</span>
                        )}
                      </div>
                      {room && <div className="text-slate-500">📍 {room.name}</div>}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}
      {!dashboardOpen && (
        <button className="btn-ghost btn-sm mb-3" onClick={() => setDashboardOpen(true)}>
          <Icon.Calendar /> Show summary
        </button>
      )}

      {/* Filters */}
      <div className="card mb-4 card-pad">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          <div>
            <label className="label">View</label>
            <Select value={view} onChange={(e) => setView(e.target.value as any)}>
              <option value="class">By class / section</option>
              <option value="teacher">By teacher</option>
              <option value="rooms">Class with rooms</option>
            </Select>
          </div>
          {(view === 'class' || view === 'rooms') && (
            <>
              <div>
                <label className="label">Class</label>
                <Select value={classId} onChange={(e) => { setClassId(e.target.value); setSectionId('') }}>
                  <option value="">Select class</option>
                  {sessionClasses.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="label">Section</label>
                <Select value={sectionId} onChange={(e) => setSectionId(e.target.value)} disabled={!classId}>
                  <option value="">Select section</option>
                  {classSections.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </Select>
              </div>
            </>
          )}
          {view === 'teacher' && (
            <div className="md:col-span-3">
              <label className="label">Teacher</label>
              <Select value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
                <option value="">Select teacher</option>
                {teachingStaff.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.firstName} {t.lastName} ({t.employeeId})
                  </option>
                ))}
              </Select>
            </div>
          )}
          <div>
            <label className="label">Search</label>
            <div className="relative">
              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400"><Icon.Search /></span>
              <input className="input pl-8" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Subject / teacher / room" />
            </div>
          </div>
        </div>
        {(view === 'class' || view === 'rooms') && cls && sec && (
          <div className="mt-2 text-sm text-slate-600">
            Showing timetable for <span className="font-medium">{cls.name} / Section {sec.name}</span>
          </div>
        )}
        {view === 'teacher' && teacher && (
          <div className="mt-2 text-sm text-slate-600">
            Showing timetable for <span className="font-medium">{teacher.firstName} {teacher.lastName}</span>
          </div>
        )}
      </div>

      {/* Periods missing warning */}
      {sessionPeriods.length === 0 && (
        <div className="card card-pad mb-4 text-amber-700 border border-amber-200 bg-amber-50">
          ⚠ No active periods configured. Click <strong>Periods</strong> above to set up the school day.
        </div>
      )}

      {sessionPeriods.length === 0 ? null : view === 'class' && (!classId || !sectionId) ? (
        <div className="card card-pad text-center text-slate-500">Pick a class and section to see the timetable.</div>
      ) : view === 'teacher' && !teacherId ? (
        <div className="card card-pad text-center text-slate-500">Pick a teacher to see their schedule.</div>
      ) : view === 'rooms' && (!classId || !sectionId) ? (
        <div className="card card-pad text-center text-slate-500">Pick a class and section.</div>
      ) : (
        <div className="card card-pad overflow-x-auto">
          <table className="table timetable-grid">
            <thead>
              <tr>
                <th className="bg-slate-50 sticky left-0 z-10">Time / Day</th>
                {sessionPeriods.map((p) => (
                  <th key={p.id} className={'text-xs ' + (p.type === 'teaching' ? '' : 'bg-amber-50')}>
                    <div className="font-semibold">{p.name}</div>
                    <div className="text-[10px] text-slate-400 font-normal">{p.startTime}–{p.endTime}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleDays.map((d) => (
                <tr key={d.value}>
                  <td className="font-medium text-sm bg-slate-50 sticky left-0 z-10">
                    {d.label}
                    {!DEFAULT_DAYS.includes(d.value) && <div className="text-[10px] text-amber-600">(extra)</div>}
                  </td>
                  {sessionPeriods.map((p) => {
                    if (p.type !== 'teaching') {
                      return (
                        <td key={p.id} className="bg-amber-50 text-center text-xs text-amber-700 font-medium">
                          {p.name.toUpperCase()}
                        </td>
                      )
                    }
                    const cell = grid.get(`${d.value}__${p.id}`)
                    const subj = cell?.subjectId ? subjects.find((s) => s.id === cell.subjectId) : null
                    const tch = cell?.teacherId ? teachingStaff.find((t) => t.id === cell.teacherId) : null
                    const room = cell?.roomId ? rooms.find((r) => r.id === cell.roomId) : null
                    const matchesSearch = !search || (subj && subj.name.toLowerCase().includes(search.toLowerCase())) || (tch && (tch.firstName + ' ' + tch.lastName).toLowerCase().includes(search.toLowerCase())) || (room && room.name.toLowerCase().includes(search.toLowerCase()))
                    return (
                      <td key={p.id} className="align-top p-1">
                        {cell ? (
                          <div
                            className={
                              'rounded border p-1.5 group ' +
                              (matchesSearch ? 'ring-2 ring-brand-300 ' : '') +
                              'border-slate-200 bg-white'
                            }
                          >
                            <div className="font-semibold text-xs text-slate-800 truncate">
                              {subj?.name ?? '—'}
                            </div>
                            <div className="text-[10px] text-slate-600 truncate">
                              {tch ? `${tch.firstName} ${tch.lastName}` : '— no teacher —'}
                            </div>
                            {room && (
                              <div className="text-[10px] text-violet-600 truncate">📍 {room.name}</div>
                            )}
                            {view === 'class' && (
                              <div className="mt-1 flex gap-0.5 opacity-0 group-hover:opacity-100 transition">
                                <button
                                  className="btn-ghost btn-sm text-xs px-1 py-0.5"
                                  onClick={() => openEditEntry(cell)}
                                  title="Edit"
                                >
                                  <Icon.Edit />
                                </button>
                                <button
                                  className="btn-ghost btn-sm text-rose-600 text-xs px-1 py-0.5"
                                  onClick={() => deleteEntry(cell)}
                                  title="Delete"
                                >
                                  <Icon.Trash />
                                </button>
                              </div>
                            )}
                          </div>
                        ) : view === 'class' ? (
                          <button
                            onClick={() => openNewEntry(d.value, p.id)}
                            className="w-full h-full min-h-[60px] rounded border border-dashed border-slate-200 text-slate-400 hover:border-brand-300 hover:text-brand-600 hover:bg-brand-50/30 text-xs"
                          >
                            + Add
                          </button>
                        ) : (
                          <div className="w-full min-h-[60px] rounded border border-dashed border-slate-100 text-slate-300 text-xs flex items-center justify-center">
                            Not Assigned
                          </div>
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Teacher list under grid in teacher view */}
      {view === 'teacher' && teacherId && todayEntries.length > 0 && (
        <div className="card mt-4 card-pad">
          <h3 className="text-sm font-semibold text-slate-700 mb-2">Today's classes for {teacher?.firstName} {teacher?.lastName}</h3>
          <ul className="text-sm space-y-1">
            {todayEntries.map((e) => {
              const p = sessionPeriods.find((pp) => pp.id === e.periodId)
              const c = db.classes.find((cc) => cc.id === e.classId)
              const s = db.sections.find((ss) => ss.id === e.sectionId)
              const subj = subjects.find((sub) => sub.id === e.subjectId)
              const room = rooms.find((r) => r.id === e.roomId)
              return (
                <li key={e.id} className="flex items-center gap-2 text-sm">
                  <span className="font-mono text-xs text-slate-500">{p?.startTime}–{p?.endTime}</span>
                  <span className="font-semibold">{subj?.name ?? '—'}</span>
                  <span className="text-slate-500">·</span>
                  <span>{c?.name}/{s?.name}</span>
                  {room && <span className="text-violet-600">📍 {room.name}</span>}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {/* Periods modal */}
      {periodsOpen && (
        <PeriodsModal periods={sessionPeriods} onClose={() => setPeriodsOpen(false)} />
      )}

      {/* Working days modal */}
      {workingDaysOpen && (
        <WorkingDaysModal workingDays={sessionWorkingDays} onClose={() => setWorkingDaysOpen(false)} />
      )}

      {/* Entry edit modal */}
      {entryModal && (
        <EntryEditModal
          day={entryModal.day}
          periodId={entryModal.periodId}
          existing={entryModal.existing}
          classSubjects={classSubjects}
          availableSubjects={availableSubjects}
          teachingStaff={teachingStaff}
          rooms={rooms}
          defaultRoomId={sec?.roomId}
          onClose={() => setEntryModal(null)}
          onSave={saveEntry}
        />
      )}

      {/* Copy modal */}
      {copyOpen && (
        <CopyTimetableModal
          sourceClassId={classId}
          sourceSectionId={sectionId}
          sessionClasses={sessionClasses}
          allSections={db.sections}
          onClose={() => setCopyOpen(false)}
        />
      )}

      {/* Print view */}
      <div className="hidden print:block" id="timetable-print">
        {active && (cls || teacher) && (
          <PrintTimetable
            schoolName={db.settings.name}
            sessionName={active.name}
            cls={cls}
            sec={sec}
            teacher={teacher}
            days={visibleDays}
            periods={sessionPeriods}
            entries={entries}
            subjects={subjects}
            teachingStaff={teachingStaff}
            rooms={rooms}
            view={view}
          />
        )}
      </div>
    </Layout>
  )
}

// ----- Reusable tile -----
function Tile({ label, value, accent }: { label: string; value: any; accent?: string }) {
  return (
    <div className="rounded border border-slate-200 bg-white p-2 px-3">
      <div className="text-[10px] uppercase text-slate-500">{label}</div>
      <div className={'font-semibold ' + (accent ?? 'text-slate-800')}>{value}</div>
    </div>
  )
}

// ----- Periods modal -----
function PeriodsModal({ periods, onClose }: { periods: Period[]; onClose: () => void }) {
  const db = useDB()
  const active = useActiveSession()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()

  function addPeriod() {
    if (!active) return
    const last = periods[periods.length - 1]
    const lastEnd = last ? last.endTime : '08:00'
    const [h, m] = lastEnd.split(':').map(Number)
    const endTotal = h * 60 + m + 40
    const startTime = lastEnd
    const endH = Math.floor(endTotal / 60) % 24
    const endM = endTotal % 60
    const endTime = `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`
    const nextOrder = (periods.length === 0 ? 1 : Math.max(...periods.map((p) => p.order)) + 1)
    const nextDisplay = (periods.length === 0 ? 1 : Math.max(...periods.map((p) => p.displayOrder)) + 1)
    const id = uid('per')
    store.setState((s: DB) => ({
      ...s,
      periods: [...s.periods, {
        id, sessionId: active.id, name: `Period ${nextOrder}`,
        order: nextOrder, startTime, endTime,
        type: 'teaching', displayOrder: nextDisplay, isActive: true,
      }],
    }))
    audit.log({ action: 'create', entity: 'period', entityId: id, entityLabel: `Period ${nextOrder}`, description: `Added period` }, user)
  }

  function update(id: string, patch: Partial<Period>) {
    store.setState((s: DB) => ({
      ...s,
      periods: s.periods.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }))
  }

  function remove(id: string) {
    const inUse = db.timetable.some((t) => t.periodId === id)
    if (inUse) {
      toast.push('Cannot delete — period is used in the timetable. Remove timetable entries first.', 'error')
      return
    }
    store.setState((s: DB) => ({ ...s, periods: s.periods.filter((p) => p.id !== id) }))
    audit.log({ action: 'delete', entity: 'period', entityId: id, entityLabel: 'period', description: `Removed period` }, user)
  }

  function move(id: string, direction: -1 | 1) {
    const sorted = [...periods].sort((a, b) => a.displayOrder - b.displayOrder)
    const idx = sorted.findIndex((p) => p.id === id)
    const target = idx + direction
    if (target < 0 || target >= sorted.length) return
    const a = sorted[idx]
    const b = sorted[target]
    const aOrder = a.displayOrder
    update(a.id, { displayOrder: b.displayOrder })
    update(b.id, { displayOrder: aOrder })
  }

  return (
    <Modal
      open={true}
      onClose={onClose}
      title="Time Periods Configuration"
      description="Define the school day. Add/edit/reorder periods; mark breaks, lunch or activity blocks."
      size="full"
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>Close</button>
          <button className="btn-primary" onClick={addPeriod}><Icon.Plus /> Add Period</button>
        </>
      }
    >
      <table className="table">
        <thead>
          <tr>
            <th>Order</th>
            <th>Name</th>
            <th>Start</th>
            <th>End</th>
            <th>Type</th>
            <th>Active</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {periods.map((p) => (
            <tr key={p.id}>
              <td>
                <div className="flex flex-col gap-0.5">
                  <button className="btn-ghost btn-sm px-1 py-0 text-xs" onClick={() => move(p.id, -1)} title="Move up">▲</button>
                  <button className="btn-ghost btn-sm px-1 py-0 text-xs" onClick={() => move(p.id, 1)} title="Move down">▼</button>
                </div>
              </td>
              <td>
                <input
                  type="text"
                  className="input input-sm"
                  value={p.name}
                  onChange={(e) => update(p.id, { name: e.target.value })}
                />
              </td>
              <td>
                <input
                  type="time"
                  className="input input-sm w-24"
                  value={p.startTime}
                  onChange={(e) => update(p.id, { startTime: e.target.value })}
                />
              </td>
              <td>
                <input
                  type="time"
                  className="input input-sm w-24"
                  value={p.endTime}
                  onChange={(e) => update(p.id, { endTime: e.target.value })}
                />
              </td>
              <td>
                <select
                  className="input input-sm"
                  value={p.type}
                  onChange={(e) => update(p.id, { type: e.target.value as PeriodType })}
                >
                  {PERIOD_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </td>
              <td>
                <input
                  type="checkbox"
                  checked={p.isActive}
                  onChange={(e) => update(p.id, { isActive: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-brand-600"
                />
              </td>
              <td>
                <button className="btn-ghost btn-sm text-rose-600" onClick={() => remove(p.id)}>
                  <Icon.Trash />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Modal>
  )
}

// ----- Working Days modal -----
function WorkingDaysModal({
  workingDays,
  onClose,
}: {
  workingDays: { day: DayOfWeek; isWorking: boolean }[]
  onClose: () => void
}) {
  const db = useDB()
  const active = useActiveSession()
  const audit = useAudit()
  const { user } = useAuth()

  function toggleDay(day: DayOfWeek, isWorking: boolean) {
    if (!active) return
    const existing = db.workingDays.find((w) => w.sessionId === active.id && w.day === day)
    if (existing) {
      store.setState((s: DB) => ({
        ...s,
        workingDays: s.workingDays.map((w) =>
          w.id === existing.id ? { ...w, isWorking } : w,
        ),
      }))
    } else {
      const id = uid('wd')
      store.setState((s: DB) => ({
        ...s,
        workingDays: [...s.workingDays, { id, sessionId: active.id, day, isWorking }],
      }))
    }
    audit.log(
      { action: 'update', entity: 'working_day', entityLabel: day, description: `Set ${day} as ${isWorking ? 'working' : 'non-working'}` },
      user,
    )
  }

  return (
    <Modal
      open={true}
      onClose={onClose}
      title="Working Days Configuration"
      description="Set which days the school operates. Inactive days will be hidden from the timetable grid."
      size="md"
      footer={<button className="btn-secondary" onClick={onClose}>Close</button>}
    >
      <div className="space-y-2">
        {workingDays.map((w) => (
          <div key={w.day} className="flex items-center justify-between rounded border border-slate-200 p-2 px-3">
            <div>
              <div className="font-medium">{DAY_LABELS.find((d) => d.value === w.day)?.label}</div>
              <div className="text-xs text-slate-500">{w.isWorking ? 'Working day' : 'Non-working day'}</div>
            </div>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={w.isWorking}
                onChange={(e) => toggleDay(w.day, e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-brand-600"
              />
              <span className="text-sm">{w.isWorking ? 'Active' : 'Inactive'}</span>
            </label>
          </div>
        ))}
      </div>
    </Modal>
  )
}

// ----- Entry edit modal -----
function EntryEditModal({
  day,
  periodId,
  existing,
  classSubjects,
  availableSubjects,
  teachingStaff,
  rooms,
  defaultRoomId,
  onClose,
  onSave,
}: {
  day: DayOfWeek
  periodId: string
  existing: TimetableEntry | null
  classSubjects: any[]
  availableSubjects: { cs: any; subject: any }[]
  teachingStaff: any[]
  rooms: Room[]
  defaultRoomId?: string
  onClose: () => void
  onSave: (payload: { subjectId?: string; teacherId?: string; roomId?: string; notes?: string }) => void
}) {
  const [subjectId, setSubjectId] = useState(existing?.subjectId ?? '')
  const [teacherId, setTeacherId] = useState(existing?.teacherId ?? '')
  const [roomId, setRoomId] = useState(existing?.roomId ?? defaultRoomId ?? '')
  const [notes, setNotes] = useState(existing?.notes ?? '')

  const period = useMemo(
    () => null,
    [periodId],
  )
  void period

  // Pre-fill teacher from class subject mapping
  useMemo(() => {
    if (!existing && subjectId) {
      const cs = classSubjects.find((c) => c.subjectId === subjectId)
      if (cs?.teacherId) setTeacherId(cs.teacherId)
    }
  }, [subjectId])

  return (
    <Modal
      open={true}
      onClose={onClose}
      title={existing ? 'Edit Timetable Entry' : 'Add Timetable Entry'}
      description={`${DAY_LABELS.find((d) => d.value === day)?.label} · Period ${periodId}`}
      size="md"
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={() => onSave({ subjectId: subjectId || undefined, teacherId: teacherId || undefined, roomId: roomId || undefined, notes: notes || undefined })}>
            <Icon.Check /> {existing ? 'Update' : 'Save'}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Subject" htmlFor="e-sub">
          <select id="e-sub" className="input" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
            <option value="">— Select subject —</option>
            {availableSubjects.map(({ cs, subject }) => {
              const s = subject
              if (!s) return null
              return (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code}){!cs ? ' · not yet mapped' : ''}
                </option>
              )
            })}
          </select>
        </Field>
        <Field label="Teacher" htmlFor="e-tch">
          <select id="e-tch" className="input" value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
            <option value="">— Unassigned —</option>
            {teachingStaff.map((t) => (
              <option key={t.id} value={t.id}>
                {t.firstName} {t.lastName} ({t.employeeId})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Room / Classroom" htmlFor="e-rm">
          <select id="e-rm" className="input" value={roomId} onChange={(e) => setRoomId(e.target.value)}>
            <option value="">— Unassigned —</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} {r.code ? `(${r.code})` : ''} — {r.type}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Notes" htmlFor="e-nt">
          <textarea id="e-nt" className="input min-h-[50px]" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" />
        </Field>
      </div>
    </Modal>
  )
}

// ----- Copy timetable modal -----
function CopyTimetableModal({
  sourceClassId,
  sourceSectionId,
  sessionClasses,
  allSections,
  onClose,
}: {
  sourceClassId: string
  sourceSectionId: string
  sessionClasses: any[]
  allSections: any[]
  onClose: () => void
}) {
  const db = useDB()
  const active = useActiveSession()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()
  const [targetClassId, setTargetClassId] = useState(sourceClassId)
  const [targetSectionId, setTargetSectionId] = useState('')
  const [busy, setBusy] = useState(false)

  const targetSections = useMemo(
    () => allSections.filter((s) => s.classId === targetClassId),
    [allSections, targetClassId],
  )

  const sourceEntries = useMemo(
    () => (active ? db.timetable.filter((e) => e.sessionId === active.id && e.classId === sourceClassId && e.sectionId === sourceSectionId) : []),
    [db.timetable, active, sourceClassId, sourceSectionId],
  )

  function run() {
    if (!active || !targetClassId || !targetSectionId) {
      toast.push('Pick a target class & section', 'error')
      return
    }
    if (targetClassId === sourceClassId && targetSectionId === sourceSectionId) {
      toast.push('Target must be different from source', 'error')
      return
    }
    setBusy(true)
    let copied = 0
    let skippedTeacher = 0
    let skippedRoom = 0
    let skippedClass = 0
    const newEntries: TimetableEntry[] = []
    sourceEntries.forEach((src) => {
      const conflict = firstConflict(db, {
        sessionId: active.id,
        classId: targetClassId,
        sectionId: targetSectionId,
        day: src.day,
        periodId: src.periodId,
        teacherId: src.teacherId,
        roomId: src.roomId,
      })
      if (conflict) {
        if (conflict.kind === 'class') skippedClass++
        else if (conflict.kind === 'teacher') skippedTeacher++
        else if (conflict.kind === 'room') skippedRoom++
        return
      }
      newEntries.push({
        id: uid('tt'),
        sessionId: active.id,
        classId: targetClassId,
        sectionId: targetSectionId,
        day: src.day,
        periodId: src.periodId,
        subjectId: src.subjectId,
        teacherId: src.teacherId,
        roomId: src.roomId,
        notes: src.notes,
        createdAt: nowISO(),
        updatedAt: nowISO(),
      })
      copied++
    })
    if (newEntries.length > 0) {
      store.setState((s: DB) => ({ ...s, timetable: [...s.timetable, ...newEntries] }))
    }
    audit.log(
      {
        action: 'create', entity: 'timetable', entityLabel: 'copy',
        description: `Copied timetable: ${copied} slots added, ${skippedTeacher + skippedRoom + skippedClass} skipped (conflicts)`,
      },
      user,
    )
    toast.push(
      `Copied ${copied} slot(s)` + (skippedTeacher + skippedRoom + skippedClass > 0
        ? `, skipped ${skippedTeacher} teacher / ${skippedRoom} room / ${skippedClass} class conflicts`
        : ''),
      'success',
    )
    setBusy(false)
    onClose()
  }

  const sourceCls = sessionClasses.find((c) => c.id === sourceClassId)
  const sourceSec = allSections.find((s) => s.id === sourceSectionId)
  const targetCls = sessionClasses.find((c) => c.id === targetClassId)

  return (
    <Modal
      open={true}
      onClose={onClose}
      title="Copy Timetable"
      description="Duplicate the entire weekly schedule from one class/section to another. Conflicts are auto-skipped."
      size="md"
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={run} disabled={busy || !targetClassId || !targetSectionId}>
            <Icon.Check /> Copy {sourceEntries.length} slot(s)
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="rounded border border-slate-200 bg-slate-50 p-3 text-sm">
          <div className="text-[10px] uppercase text-slate-500">Source</div>
          <div className="font-medium">{sourceCls?.name} / {sourceSec?.name}</div>
          <div className="text-xs text-slate-500">{sourceEntries.length} entries</div>
        </div>
        <Field label="Target class" htmlFor="ct-c">
          <select id="ct-c" className="input" value={targetClassId} onChange={(e) => { setTargetClassId(e.target.value); setTargetSectionId('') }}>
            <option value="">Select class</option>
            {sessionClasses.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Target section" htmlFor="ct-s">
          <select id="ct-s" className="input" value={targetSectionId} onChange={(e) => setTargetSectionId(e.target.value)} disabled={!targetClassId}>
            <option value="">Select section</option>
            {targetSections.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </Field>
        {targetCls && (
          <div className="rounded border border-slate-200 bg-slate-50 p-3 text-sm">
            <div className="text-[10px] uppercase text-slate-500">Target</div>
            <div className="font-medium">{targetCls.name}</div>
            <div className="text-xs text-slate-500">Conflicts (teacher / room / class) will be auto-skipped.</div>
          </div>
        )}
      </div>
    </Modal>
  )
}

// ----- Print view -----
function PrintTimetable({
  schoolName,
  sessionName,
  cls,
  sec,
  teacher,
  days,
  periods,
  entries,
  subjects,
  teachingStaff,
  rooms,
  view,
}: {
  schoolName: string
  sessionName: string
  cls: any
  sec: any
  teacher: any
  days: { value: DayOfWeek; label: string; short: string }[]
  periods: Period[]
  entries: TimetableEntry[]
  subjects: any[]
  teachingStaff: any[]
  rooms: Room[]
  view: 'class' | 'teacher' | 'rooms'
}) {
  const grid = new Map<string, TimetableEntry>()
  entries.forEach((e) => grid.set(`${e.day}__${e.periodId}`, e))
  return (
    <div style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div style={{ textAlign: 'center', marginBottom: 12 }}>
        <h1 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>{schoolName}</h1>
        <p style={{ fontSize: 11, color: '#64748b', margin: 0 }}>Timetable · {sessionName}</p>
        <h2 style={{ fontSize: 14, fontWeight: 600, margin: '8px 0 0' }}>
          {view === 'teacher'
            ? `Teacher: ${teacher?.firstName ?? ''} ${teacher?.lastName ?? ''}`
            : `${cls?.name ?? ''} / Section ${sec?.name ?? ''}`}
        </h2>
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
        <thead>
          <tr>
            <th style={th}>Time / Day</th>
            {periods.map((p) => (
              <th key={p.id} style={th}>
                <div>{p.name}</div>
                <div style={{ color: '#94a3b8', fontWeight: 400 }}>{p.startTime}–{p.endTime}</div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.value}>
              <td style={th}>{d.label}</td>
              {periods.map((p) => {
                if (p.type !== 'teaching') {
                  return <td key={p.id} style={{ ...td, background: '#fef3c7', textAlign: 'center', fontWeight: 600 }}>{p.name.toUpperCase()}</td>
                }
                const cell = grid.get(`${d.value}__${p.id}`)
                const subj = cell?.subjectId ? subjects.find((s) => s.id === cell.subjectId) : null
                const tch = cell?.teacherId ? teachingStaff.find((t) => t.id === cell.teacherId) : null
                const room = cell?.roomId ? rooms.find((r) => r.id === cell.roomId) : null
                return (
                  <td key={p.id} style={td}>
                    {subj ? (
                      <>
                        <div style={{ fontWeight: 600 }}>{subj.name}</div>
                        {tch && <div>{tch.firstName} {tch.lastName}</div>}
                        {room && <div style={{ color: '#6d28d9' }}>📍 {room.name}</div>}
                      </>
                    ) : <span style={{ color: '#cbd5e1' }}>—</span>}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p style={{ fontSize: 9, color: '#94a3b8', textAlign: 'center', marginTop: 12 }}>
        Generated on {new Date().toLocaleString()} · Navy Children School ERP
      </p>
    </div>
  )
}

const th: React.CSSProperties = { border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'left', fontWeight: 600, background: '#f1f5f9' }
const td: React.CSSProperties = { border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'left', verticalAlign: 'top' }
