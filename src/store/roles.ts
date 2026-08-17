/**
 * Role-based access helpers for the Navy Children School ERP.
 *
 * Roles:
 *  - super_admin   : full access, including settings + user management
 *  - school_admin  : day-to-day admin (everything except destructive system ops)
 *  - teacher       : academics only — restricted to their assigned classes/subjects
 *  - accountant    : fee modules + reports + refunds
 *  - reception     : students + enquiries + collect fee (no academic record edit)
 *
 * Each page declares the roles allowed to access it via `pageAccess(path)`.
 * The Sidebar uses this same table to hide menu items the current user can't use.
 */
import { UserRole } from '@/types'

export type PageKey =
  // People
  | 'students' | 'student_form' | 'student_profile'
  | 'staff' | 'staff_form' | 'staff_profile'
  // Masters
  | 'classes' | 'sessions' | 'departments' | 'designations' | 'rooms'
  // Academics
  | 'subjects' | 'timetable' | 'syllabus' | 'homework' | 'attendance' | 'examinations' | 'marks' | 'report_cards'
  // HR
  | 'staff_attendance' | 'leaves'
  // Finance
  | 'fees_collect' | 'fees_ledger' | 'fees_reports' | 'fees_heads' | 'fees_structures' | 'fees_assignments' | 'fees_generate' | 'fees_online' | 'fees_refunds' | 'enquiries'
  // System
  | 'settings' | 'audit' | 'dashboard'

const ALL: UserRole[] = ['super_admin', 'school_admin', 'teacher', 'accountant', 'reception']
const ADMIN: UserRole[] = ['super_admin', 'school_admin']
const ADMIN_TEACH: UserRole[] = ['super_admin', 'school_admin', 'teacher']
const ADMIN_ACC: UserRole[] = ['super_admin', 'school_admin', 'accountant']
const ADMIN_RECEP: UserRole[] = ['super_admin', 'school_admin', 'reception']
const TEACH_ACC: UserRole[] = ['super_admin', 'school_admin', 'teacher', 'accountant']

export const PAGE_ACCESS: Record<PageKey, UserRole[]> = {
  // People
  students: ALL,
  student_form: ALL,
  student_profile: ALL,
  staff: ADMIN,
  staff_form: ADMIN,
  staff_profile: ADMIN,
  // Masters
  classes: ADMIN,
  sessions: ADMIN,
  departments: ADMIN,
  designations: ADMIN,
  rooms: ADMIN,
  // Academics
  subjects: ADMIN_TEACH,
  timetable: ADMIN_TEACH,
  syllabus: ADMIN_TEACH,
  homework: ADMIN_TEACH,
  attendance: ADMIN_TEACH,
  examinations: ADMIN_TEACH,
  marks: ADMIN_TEACH,
  report_cards: ADMIN_TEACH,
  // HR
  staff_attendance: ADMIN,
  leaves: ALL,
  // Finance
  fees_collect: TEACH_ACC,
  fees_ledger: TEACH_ACC,
  fees_reports: ADMIN_ACC,
  fees_heads: ADMIN,
  fees_structures: ADMIN,
  fees_assignments: ADMIN_ACC,
  fees_generate: ADMIN_ACC,
  fees_online: ALL,
  fees_refunds: ADMIN_ACC,
  enquiries: ADMIN_RECEP,
  // System
  settings: ADMIN,
  audit: ADMIN,
  dashboard: ALL,
}

export function canAccess(role: UserRole | undefined, page: PageKey): boolean {
  if (!role) return false
  return PAGE_ACCESS[page].includes(role)
}

export const ALL_PAGES: { key: PageKey; path: string; label: string; group: string; iconKey: string }[] = [
  // Path map kept in sync with App.tsx
  { key: 'dashboard', path: '/', label: 'Dashboard', group: 'Main', iconKey: 'Dashboard' },
  { key: 'students', path: '/students', label: 'Students', group: 'People', iconKey: 'Students' },
  { key: 'student_form', path: '/admission', label: 'New Admission', group: 'People', iconKey: 'Plus' },
  { key: 'staff', path: '/staff', label: 'Staff', group: 'People', iconKey: 'Staff' },
  { key: 'staff_form', path: '/staff/new', label: 'New Staff', group: 'People', iconKey: 'Plus' },
  { key: 'classes', path: '/classes', label: 'Classes & Sections', group: 'Masters', iconKey: 'Class' },
  { key: 'departments', path: '/departments', label: 'Departments', group: 'Masters', iconKey: 'Book' },
  { key: 'designations', path: '/designations', label: 'Designations', group: 'Masters', iconKey: 'Book' },
  { key: 'sessions', path: '/sessions', label: 'Academic Sessions', group: 'Masters', iconKey: 'Session' },
  { key: 'rooms', path: '/academics/rooms', label: 'Rooms', group: 'Masters', iconKey: 'Class' },
  { key: 'fees_collect', path: '/fees/collect', label: 'Collect Fee', group: 'Finance', iconKey: 'Plus' },
  { key: 'fees_ledger', path: '/fees/ledger', label: 'Fee Ledger', group: 'Finance', iconKey: 'Book' },
  { key: 'fees_reports', path: '/fees/reports', label: 'Fee Reports', group: 'Finance', iconKey: 'Export' },
  { key: 'fees_heads', path: '/fees/heads', label: 'Fee Heads', group: 'Finance', iconKey: 'Book' },
  { key: 'fees_structures', path: '/fees/structures', label: 'Fee Structures', group: 'Finance', iconKey: 'Book' },
  { key: 'fees_assignments', path: '/fees/assignments', label: 'Assignments', group: 'Finance', iconKey: 'Class' },
  { key: 'fees_generate', path: '/fees/generate', label: 'Generate Ledger', group: 'Finance', iconKey: 'Refresh' },
  { key: 'fees_online', path: '/fees/online', label: 'Online Payment', group: 'Finance', iconKey: 'Session' },
  { key: 'fees_refunds', path: '/fees/refunds', label: 'Refunds', group: 'Finance', iconKey: 'Export' },
  { key: 'enquiries', path: '/enquiries', label: 'Enquiry', group: 'Finance', iconKey: 'User' },
  { key: 'subjects', path: '/academics/subjects', label: 'Subjects', group: 'Academics', iconKey: 'Book' },
  { key: 'timetable', path: '/academics/timetable', label: 'Timetable', group: 'Academics', iconKey: 'Calendar' },
  { key: 'syllabus', path: '/academics/syllabus', label: 'Syllabus', group: 'Academics', iconKey: 'Book' },
  { key: 'homework', path: '/academics/homework', label: 'Homework', group: 'Academics', iconKey: 'Edit' },
  { key: 'attendance', path: '/academics/attendance', label: 'Attendance', group: 'Academics', iconKey: 'Check' },
  { key: 'staff_attendance', path: '/academics/staff-attendance', label: 'Staff Attendance', group: 'Academics', iconKey: 'Check' },
  { key: 'examinations', path: '/academics/examinations', label: 'Examinations', group: 'Academics', iconKey: 'Audit' },
  { key: 'marks', path: '/academics/marks', label: 'Marks Entry', group: 'Academics', iconKey: 'Edit' },
  { key: 'report_cards', path: '/academics/report-cards', label: 'Report Cards', group: 'Academics', iconKey: 'Export' },
  { key: 'leaves', path: '/leaves', label: 'Leaves', group: 'HR', iconKey: 'Session' },
  { key: 'settings', path: '/settings', label: 'School Settings', group: 'System', iconKey: 'Settings' },
  { key: 'audit', path: '/audit', label: 'Audit Log', group: 'System', iconKey: 'Audit' },
]

/** Return true if the given user can edit records in this module.
 *  Reception can read & collect, but not edit academic/HR records. */
export function canEdit(role: UserRole | undefined, area: 'academics' | 'finance' | 'hr' | 'masters' | 'people'): boolean {
  if (!role) return false
  if (role === 'super_admin' || role === 'school_admin') return true
  if (role === 'teacher') return area === 'academics'
  if (role === 'accountant') return area === 'finance' || area === 'people' // collect fees for any student
  if (role === 'reception') return area === 'people' || area === 'finance' // add student / enquiry / collect
  return false
}

/** Return the staff member who is the currently-logged-in user, if any.
 *  Matches `User.id` against `Staff` (since Staff.id === User.id convention). */
export function currentStaff(db: { staff: { id: string; status: string }[] }, userId: string | undefined) {
  if (!userId) return null
  return db.staff.find((s) => s.id === userId) ?? null
}
