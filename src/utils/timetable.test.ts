// Smoke test for timetable conflict detection + substitute resolution.
// Run with: npx tsx src/utils/timetable.test.ts

import {
  detectConflicts,
  firstConflict,
  toYMD,
  dayOfWeekFromYMD,
  findSubstituteForEntry,
  resolveTeacherForDate,
  checkSubstituteConflict,
  activeSubstitutesForDate,
  substitutesForStaff,
} from './timetable'
import type { DB, TimetableEntry, TimetableSubstitute } from '@/types'

let passed = 0
let failed = 0
function expect(label: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (ok) {
    console.log(`  ✓ ${label}`)
    passed++
  } else {
    console.log(`  ✗ ${label}`)
    console.log(`      got:  ${JSON.stringify(got)}`)
    console.log(`      want: ${JSON.stringify(want)}`)
    failed++
  }
}
function header(s: string) {
  console.log('\n' + s)
}

const now = new Date().toISOString()
const T1 = 'tch_1', T2 = 'tch_2'
const C1 = 'cls_1', C2 = 'cls_2'
const S1 = 'sec_1a', S1B = 'sec_1b'
const R1 = 'room_1', R2 = 'room_2'
const P1 = 'per_1', P2 = 'per_2'
const SID = 'sess_1'

function mkEntry(over: Partial<TimetableEntry> = {}): TimetableEntry {
  return {
    id: 'tt_' + Math.random().toString(36).slice(2, 8),
    sessionId: SID,
    classId: C1,
    sectionId: S1,
    day: 'mon',
    periodId: P1,
    subjectId: 'sub_1',
    teacherId: T1,
    roomId: R1,
    createdAt: now,
    updatedAt: now,
    ...over,
  }
}

function dbOf(entries: TimetableEntry[]): DB {
  return {
    meta: { version: 6 },
    settings: {} as any,
    users: [],
    credentials: [],
    sessions: [{ id: SID, name: 'Test', startDate: '2026-04-01', endDate: '2027-03-31', active: true, archived: false, createdAt: now, updatedAt: now }] as any,
    classes: [
      { id: C1, sessionId: SID, order: 1, name: '8', capacity: 40, active: true, createdAt: now, updatedAt: now },
      { id: C2, sessionId: SID, order: 2, name: '9', capacity: 40, active: true, createdAt: now, updatedAt: now },
    ] as any,
    sections: [
      { id: S1, sessionId: SID, classId: C1, name: 'A', capacity: 40, active: true, createdAt: now, updatedAt: now },
      { id: S1B, sessionId: SID, classId: C1, name: 'B', capacity: 40, active: true, createdAt: now, updatedAt: now },
    ] as any,
    students: [],
    departments: [],
    designations: [],
    staff: [
      { id: T1, employeeId: 'E1', firstName: 'A', lastName: 'T1', gender: 'male', dob: '1990-01-01', phone: '1', address: {} as any, departmentId: 'd1', designationId: 'ds1', dateOfJoining: '2020-01-01', employmentType: 'permanent', qualifications: [], experience: [], status: 'active', documents: [], createdAt: now, updatedAt: now },
      { id: T2, employeeId: 'E2', firstName: 'B', lastName: 'T2', gender: 'male', dob: '1990-01-01', phone: '2', address: {} as any, departmentId: 'd1', designationId: 'ds1', dateOfJoining: '2020-01-01', employmentType: 'permanent', qualifications: [], experience: [], status: 'active', documents: [], createdAt: now, updatedAt: now },
    ] as any,
    feeHeads: [], feeStructures: [], feeAssignments: [], feeLedger: [], feePayments: [], feeDiscounts: [],
    feeReceiptCounter: 0, enquiryCounter: 0, leadCounter: 0, enquiries: [], leads: [],
    subjects: [], classSubjects: [], periods: [], timetable: entries, syllabus: [], homework: [],
    attendance: [], examinations: [], examSubjectConfigs: [], marks: [],
    rooms: [
      { id: R1, sessionId: SID, code: 'R101', name: 'Room 101', type: 'classroom', capacity: 40, active: true, createdAt: now, updatedAt: now },
      { id: R2, sessionId: SID, code: 'R102', name: 'Room 102', type: 'classroom', capacity: 40, active: true, createdAt: now, updatedAt: now },
    ] as any,
    workingDays: [], audit: [],
  }
}

header('No conflicts on empty timetable')
{
  const db = dbOf([])
  const c = detectConflicts(db, { sessionId: SID, classId: C1, sectionId: S1, day: 'mon', periodId: P1, teacherId: T1, roomId: R1 })
  expect('0 conflicts', c.length, 0)
}

header('Teacher conflict detected')
{
  const db = dbOf([mkEntry({ teacherId: T1, classId: C1, sectionId: S1, day: 'mon', periodId: P1 })])
  const c = detectConflicts(db, { sessionId: SID, classId: C2, sectionId: S1B, day: 'mon', periodId: P1, teacherId: T1, roomId: R2 })
  expect('teacher conflict', c.length, 1)
  expect('kind = teacher', c[0].kind, 'teacher')
}

header('Class/Section conflict detected')
{
  const db = dbOf([mkEntry({ classId: C1, sectionId: S1, day: 'mon', periodId: P1 })])
  const c = detectConflicts(db, { sessionId: SID, classId: C1, sectionId: S1, day: 'mon', periodId: P1, teacherId: T2, roomId: R2 })
  expect('class conflict', c.length, 1)
  expect('kind = class', c[0].kind, 'class')
}

header('Room conflict detected')
{
  const db = dbOf([mkEntry({ roomId: R1, classId: C1, sectionId: S1, day: 'mon', periodId: P1 })])
  const c = detectConflicts(db, { sessionId: SID, classId: C2, sectionId: S1B, day: 'mon', periodId: P1, teacherId: T2, roomId: R1 })
  expect('room conflict', c.length, 1)
  expect('kind = room', c[0].kind, 'room')
}

header('Different day / period = no conflict')
{
  const db = dbOf([mkEntry({ teacherId: T1, day: 'mon', periodId: P1 })])
  const c = detectConflicts(db, { sessionId: SID, classId: C2, sectionId: S1B, day: 'tue', periodId: P1, teacherId: T1, roomId: R1 })
  expect('0 conflicts (different day)', c.length, 0)
  const c2 = detectConflicts(db, { sessionId: SID, classId: C2, sectionId: S1B, day: 'mon', periodId: P2, teacherId: T1, roomId: R1 })
  expect('0 conflicts (different period)', c2.length, 0)
}

header('Edit-in-place: ignoreEntryId skips own entry')
{
  const e = mkEntry({ teacherId: T1, classId: C1, sectionId: S1, day: 'mon', periodId: P1 })
  const db = dbOf([e])
  const c = detectConflicts(db, { sessionId: SID, classId: C1, sectionId: S1, day: 'mon', periodId: P1, teacherId: T1, roomId: R1, ignoreEntryId: e.id })
  expect('0 conflicts (editing own entry)', c.length, 0)
}

header('Multiple conflicts at once')
{
  const db = dbOf([
    mkEntry({ id: 'a', teacherId: T1, roomId: R1, classId: C1, sectionId: S1, day: 'mon', periodId: P1 }),
    mkEntry({ id: 'b', teacherId: T1, roomId: R1, classId: C2, sectionId: S1B, day: 'tue', periodId: P2 }),
  ])
  const c = detectConflicts(db, { sessionId: SID, classId: C1, sectionId: S1, day: 'mon', periodId: P1, teacherId: T1, roomId: R1 })
  // Class conflict + teacher conflict (but not room — same room OK? No, R1 is the same so room is also a conflict)
  expect('≥2 conflicts', c.length >= 2, true)
}

header('firstConflict returns the blocking one or null')
{
  const db = dbOf([mkEntry({ teacherId: T1, classId: C1, sectionId: S1, day: 'mon', periodId: P1 })])
  const c = firstConflict(db, { sessionId: SID, classId: C2, sectionId: S1B, day: 'mon', periodId: P1, teacherId: T1 })
  expect('firstConflict non-null', c !== null, true)
  const ok = firstConflict(db, { sessionId: SID, classId: C2, sectionId: S1B, day: 'tue', periodId: P1, teacherId: T1 })
  expect('firstConflict null when clear', ok, null)
}

// =====================================================
// Substitute teacher resolution
// =====================================================

const SUB_DATE = '2026-08-20' // a Thursday
const SUB_DATE_2 = '2026-08-21' // a Friday
function mkSub(over: Partial<TimetableSubstitute> = {}): TimetableSubstitute {
  return {
    id: 'subs_' + Math.random().toString(36).slice(2, 8),
    sessionId: SID,
    timetableEntryId: 'e1',
    date: SUB_DATE,
    day: 'thu',
    classId: C1,
    sectionId: S1,
    periodId: P1,
    subjectId: 'sub_1',
    originalTeacherId: T1,
    substituteTeacherId: T2,
    reason: 'Sick leave',
    createdAt: now,
    updatedAt: now,
    ...over,
  }
}

header('toYMD formats today as yyyy-mm-dd')
{
  const d = new Date(2026, 7, 18) // 18 Aug 2026
  expect('toYMD', toYMD(d), '2026-08-18')
}

header('dayOfWeekFromYMD resolves weekday')
{
  expect('2026-08-17 is mon', dayOfWeekFromYMD('2026-08-17'), 'mon')
  expect('2026-08-20 is thu', dayOfWeekFromYMD('2026-08-20'), 'thu')
  expect('2026-08-23 is sun', dayOfWeekFromYMD('2026-08-23'), 'sun')
}

header('findSubstituteForEntry: returns the override for the date or null')
{
  const entry = mkEntry({ id: 'e1' })
  const db = dbOf([entry])
  db.timetableSubstitutes = [mkSub({ timetableEntryId: 'e1', date: SUB_DATE, substituteTeacherId: T2 })]
  expect('found', findSubstituteForEntry(db, 'e1', SUB_DATE)?.substituteTeacherId, T2)
  expect('not found (different date)', findSubstituteForEntry(db, 'e1', '2026-08-22'), null)
  expect('not found (different entry)', findSubstituteForEntry(db, 'e99', SUB_DATE), null)
}

header('resolveTeacherForDate: returns substitute when present, else original')
{
  const entry = mkEntry({ id: 'e1', teacherId: T1 })
  const db = dbOf([entry])
  // No substitute
  let r = resolveTeacherForDate(db, entry, SUB_DATE)
  expect('no sub → original', r.teacherId, T1)
  expect('no sub → not flagged', r.isSubstitute, false)
  // With substitute
  db.timetableSubstitutes = [mkSub({ timetableEntryId: 'e1', date: SUB_DATE, substituteTeacherId: T2 })]
  r = resolveTeacherForDate(db, entry, SUB_DATE)
  expect('with sub → substitute', r.teacherId, T2)
  expect('with sub → flagged', r.isSubstitute, true)
  expect('with sub → override cached', r.substitute?.substituteTeacherId, T2)
}

header('activeSubstitutesForDate: lists every override for a date')
{
  const db = dbOf([mkEntry({ id: 'e1' })])
  db.timetableSubstitutes = [
    mkSub({ timetableEntryId: 'e1', date: SUB_DATE }),
    mkSub({ id: 's2', timetableEntryId: 'e1', date: SUB_DATE_2, day: 'fri' }),
    mkSub({ id: 's3', timetableEntryId: 'e1', date: SUB_DATE }),
  ]
  const list = activeSubstitutesForDate(db, SID, SUB_DATE)
  expect('count for date', list.length, 2)
}

header('substitutesForStaff: filters by substitute teacher + date range')
{
  const db = dbOf([mkEntry({ id: 'e1' })])
  db.timetableSubstitutes = [
    mkSub({ timetableEntryId: 'e1', date: SUB_DATE, substituteTeacherId: T2 }),
    mkSub({ id: 's2', timetableEntryId: 'e1', date: SUB_DATE_2, substituteTeacherId: T2, day: 'fri' }),
    mkSub({ id: 's3', timetableEntryId: 'e1', date: SUB_DATE, substituteTeacherId: T1 }),
  ]
  expect('all for T2', substitutesForStaff(db, SID, T2).length, 2)
  expect('all for T1', substitutesForStaff(db, SID, T1).length, 1)
  expect('T2 in range', substitutesForStaff(db, SID, T2, { from: SUB_DATE, to: SUB_DATE }).length, 1)
  expect('T2 out of range', substitutesForStaff(db, SID, T2, { from: '2027-01-01' }).length, 0)
}

header('checkSubstituteConflict: rejects if sub already teaches another class in same period')
{
  const entry1 = mkEntry({ id: 'e1', teacherId: T1, day: 'thu', periodId: P1 })
  const entry2 = mkEntry({ id: 'e2', teacherId: T2, classId: C2, sectionId: S1B, day: 'thu', periodId: P1 })
  const db = dbOf([entry1, entry2])
  // Assigning T2 as substitute for entry1 on Thursday = conflict (T2 already teaches entry2)
  const conflict = checkSubstituteConflict(db, {
    sessionId: SID,
    timetableEntryId: 'e1',
    date: SUB_DATE,
    substituteTeacherId: T2,
  })
  expect('regular conflict detected', conflict !== null, true)
}

header('checkSubstituteConflict: rejects if sub already substituting another class same day')
{
  const entry1 = mkEntry({ id: 'e1', teacherId: T1, day: 'thu', periodId: P1 })
  const entry2 = mkEntry({ id: 'e2', teacherId: T1, classId: C2, sectionId: S1B, day: 'thu', periodId: P2 })
  const db = dbOf([entry1, entry2])
  db.timetableSubstitutes = [
    mkSub({ id: 's_prev', timetableEntryId: 'e2', date: SUB_DATE, day: 'thu', periodId: P2, substituteTeacherId: T2 }),
  ]
  // T2 already substituting entry2 on the same date — assigning T2 to entry1 should conflict
  const conflict = checkSubstituteConflict(db, {
    sessionId: SID,
    timetableEntryId: 'e1',
    date: SUB_DATE,
    substituteTeacherId: T2,
  })
  expect('other-sub conflict detected', conflict !== null, true)
}

header('checkSubstituteConflict: passes when sub is free')
{
  const entry1 = mkEntry({ id: 'e1', teacherId: T1, day: 'thu', periodId: P1 })
  const db = dbOf([entry1])
  const conflict = checkSubstituteConflict(db, {
    sessionId: SID,
    timetableEntryId: 'e1',
    date: SUB_DATE,
    substituteTeacherId: T2,
  })
  expect('no conflict', conflict, null)
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
