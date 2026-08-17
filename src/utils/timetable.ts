// Timetable conflict detection + helpers
//
// All money/timetable math lives here so the same logic is used
// when saving from the UI, when bulk-copying, and (in future)
// from any backend validator.

import type { DayOfWeek, DB, TimetableEntry } from '@/types'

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
