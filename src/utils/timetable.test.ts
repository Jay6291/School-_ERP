// Smoke test for timetable conflict detection.
// Run with: npx tsx src/utils/timetable.test.ts

import { detectConflicts, firstConflict } from './timetable'
import type { DB, TimetableEntry } from '@/types'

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

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
