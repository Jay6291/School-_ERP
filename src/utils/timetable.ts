// Timetable conflict detection + helpers
//
// All timetable math lives here so the same logic is used
// when saving from the UI, when bulk-copying, when resolving
// substitute teachers, and (in future) from any backend validator.

import type { DayOfWeek, DB, TimetableEntry, TimetableSubstitute } from '@/types'

export type ConflictKind = 'teacher' | 'class' | 'room'

export interface Conflict {
  kind: ConflictKind
  day: DayOfWeek
  periodId: string
  message: string
  conflictEntry: TimetableEntry
  className?: string
  sectionName?: string
  teacherId?: string
  roomId?: string
}

export interface ConflictCheckArgs {
  sessionId: string
  teacherId?: string
  classId: string
  sectionId: string
  day: DayOfWeek
  periodId: string
  roomId?: string
  /** The entry being created/edited; pass its id to ignore it in conflict scans */
  ignoreEntryId?: string
}

export function detectConflicts(db: DB, args: ConflictCheckArgs): Conflict[] {
  const conflicts: Conflict[] = []
  const sessionEntries = db.timetable.filter(
    (e) => e.sessionId === args.sessionId && e.id !== args.ignoreEntryId,
  )
  const findClass = (cid: string) => db.classes.find((c) => c.id === cid)
  const findSection = (sid: string) => db.sections.find((s) => s.id === sid)

  // 1. Class / section conflict — same class+section+day+period
  const classConflict = sessionEntries.find(
    (e) =>
      e.classId === args.classId &&
      e.sectionId === args.sectionId &&
      e.day === args.day &&
      e.periodId === args.periodId,
  )
  if (classConflict) {
    conflicts.push({
      kind: 'class',
      day: args.day,
      periodId: args.periodId,
      message: 'This class and section already has a timetable entry for this period.',
      conflictEntry: classConflict,
      className: findClass(classConflict.classId)?.name,
      sectionName: findSection(classConflict.sectionId)?.name,
    })
  }

  // 2. Teacher conflict — same teacher + same day+period
  if (args.teacherId) {
    const teacherConflict = sessionEntries.find(
      (e) => e.teacherId === args.teacherId && e.day === args.day && e.periodId === args.periodId,
    )
    if (teacherConflict) {
      conflicts.push({
        kind: 'teacher',
        day: args.day,
        periodId: args.periodId,
        message: `Teacher is already assigned to another class (${findClass(teacherConflict.classId)?.name ?? '—'} / ${findSection(teacherConflict.sectionId)?.name ?? '—'}) during this period.`,
        conflictEntry: teacherConflict,
        className: findClass(teacherConflict.classId)?.name,
        sectionName: findSection(teacherConflict.sectionId)?.name,
        teacherId: args.teacherId,
      })
    }
  }

  // 3. Room conflict — same room + same day+period
  if (args.roomId) {
    const roomConflict = sessionEntries.find(
      (e) => e.roomId === args.roomId && e.day === args.day && e.periodId === args.periodId,
    )
    if (roomConflict) {
      conflicts.push({
        kind: 'room',
        day: args.day,
        periodId: args.periodId,
        message: `Room is already booked for ${findClass(roomConflict.classId)?.name ?? '—'} / ${findSection(roomConflict.sectionId)?.name ?? '—'} during this period.`,
        conflictEntry: roomConflict,
        className: findClass(roomConflict.classId)?.name,
        sectionName: findSection(roomConflict.sectionId)?.name,
        roomId: args.roomId,
      })
    }
  }

  return conflicts
}

/** Returns the first blocking conflict, or null if no conflicts. */
export function firstConflict(db: DB, args: ConflictCheckArgs): Conflict | null {
  return detectConflicts(db, args)[0] ?? null
}

// =====================================================
// Substitute teacher resolution
// =====================================================

/** Convert a JS Date to a yyyy-mm-dd string. */
export function toYMD(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Get the DayOfWeek for a given yyyy-mm-dd date. */
export function dayOfWeekFromYMD(ymd: string): DayOfWeek {
  const d = new Date(ymd + 'T00:00:00')
  const idx = d.getDay() // 0=Sun
  return (['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][idx] as DayOfWeek)
}

/** Map a DayOfWeek to a yyyy-mm-dd date inside the given week (Sunday-start). */
export function ymdForDayOfWeek(weekStartYmd: string, day: DayOfWeek): string {
  const map: Record<DayOfWeek, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 }
  const d = new Date(weekStartYmd + 'T00:00:00')
  d.setDate(d.getDate() + map[day])
  return toYMD(d)
}

/**
 * All substitute overrides that are active on `date` for the active session.
 */
export function activeSubstitutesForDate(db: DB, sessionId: string, date: string): TimetableSubstitute[] {
  return (db.timetableSubstitutes ?? []).filter(
    (s) => s.sessionId === sessionId && s.date === date,
  )
}

/**
 * If a substitute override exists for (timetableEntryId, date), return it.
 * Otherwise return null.
 */
export function findSubstituteForEntry(
  db: DB,
  timetableEntryId: string,
  date: string,
): TimetableSubstitute | null {
  return (
    (db.timetableSubstitutes ?? []).find(
      (s) => s.timetableEntryId === timetableEntryId && s.date === date,
    ) ?? null
  )
}

/**
 * All substitute overrides for a given staff (as substitute) in a session,
 * optionally filtered by date range.
 */
export function substitutesForStaff(
  db: DB,
  sessionId: string,
  staffId: string,
  opts?: { from?: string; to?: string },
): TimetableSubstitute[] {
  return (db.timetableSubstitutes ?? []).filter((s) => {
    if (s.sessionId !== sessionId) return false
    if (s.substituteTeacherId !== staffId) return false
    if (opts?.from && s.date < opts.from) return false
    if (opts?.to && s.date > opts.to) return false
    return true
  })
}

/**
 * Resolve the *effective* teacher for a given timetable entry on a given date.
 * If a substitute is configured for that date, returns the substitute teacher.
 * Otherwise returns the original TimetableEntry.teacherId.
 *
 * Returns an object with both `teacherId` (effective) and a flag indicating
 * whether it is a substitute, plus the override itself when applicable.
 */
export interface ResolvedTeacher {
  teacherId: string | undefined
  isSubstitute: boolean
  substitute?: TimetableSubstitute
}

export function resolveTeacherForDate(
  db: DB,
  entry: TimetableEntry,
  date: string,
): ResolvedTeacher {
  const sub = findSubstituteForEntry(db, entry.id, date)
  if (sub) {
    return { teacherId: sub.substituteTeacherId, isSubstitute: true, substitute: sub }
  }
  return { teacherId: entry.teacherId, isSubstitute: false }
}

/**
 * Check whether assigning `substituteTeacherId` to `entry` on `date` would
 * cause a conflict. The substitute teacher should not already be:
 *   (a) teaching some other regular class in the same day+period, OR
 *   (b) assigned as substitute to another class in the same day+period.
 *
 * Returns null if OK, or a human-readable error message.
 */
export function checkSubstituteConflict(
  db: DB,
  args: {
    sessionId: string
    timetableEntryId: string
    date: string
    substituteTeacherId: string
  },
): string | null {
  const day = dayOfWeekFromYMD(args.date)
  // (a) Check regular timetable
  const regularHit = db.timetable.find(
    (e) =>
      e.sessionId === args.sessionId &&
      e.id !== args.timetableEntryId &&
      e.teacherId === args.substituteTeacherId &&
      e.day === day &&
      // match the period of the entry being substituted
      e.periodId === db.timetable.find((x) => x.id === args.timetableEntryId)?.periodId,
  )
  if (regularHit) {
    const cls = db.classes.find((c) => c.id === regularHit.classId)?.name
    const sec = db.sections.find((s) => s.id === regularHit.sectionId)?.name
    return `Substitute teacher already has a regular class (${cls ?? '—'} / ${sec ?? '—'}) in this period.`
  }
  // (b) Check other substitute overrides on the same date + same day-of-week period
  const otherSub = (db.timetableSubstitutes ?? []).find(
    (s) =>
      s.sessionId === args.sessionId &&
      s.id !== args.timetableEntryId &&
      s.date === args.date &&
      s.substituteTeacherId === args.substituteTeacherId &&
      s.timetableEntryId !== args.timetableEntryId,
  )
  if (otherSub) {
    return 'Substitute teacher is already assigned to another class on this date.'
  }
  return null
}

