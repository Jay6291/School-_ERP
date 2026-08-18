// =====================================================
// Navy Children School ERP — Core data model
// Module 1: Sessions, Classes, Sections, Students, Audit
// =====================================================

export type ID = string

// ---------- Academic Session ----------

export interface AcademicSession {
  id: ID
  /** e.g. "2026-2027" */
  name: string
  /** ISO yyyy-mm-dd, e.g. "2026-04-01" */
  startDate: string
  /** ISO yyyy-mm-dd, e.g. "2027-03-31" */
  endDate: string
  active: boolean
  archived: boolean
  remarks?: string
  createdAt: string
  updatedAt: string
}

// ---------- Class & Section ----------

export interface SchoolClass {
  id: ID
  sessionId: ID
  /** Display order, used for sorting */
  order: number
  /** e.g. "LKG", "UKG", "1", "2", ..., "12" */
  name: string
  /** Optional label like "Pre-Primary", "Middle", "Senior" */
  level?: string
  capacity: number
  classTeacherId?: ID // staff id (future module)
  active: boolean
  remarks?: string
  createdAt: string
  updatedAt: string
}

export interface Section {
  id: ID
  sessionId: ID
  classId: ID
  /** e.g. "A", "B", "Rose", "Lotus" */
  name: string
  capacity: number
  classTeacherId?: ID
  /** Default classroom / room (from the Room module) for this section.
   *  Pre-fills the room field on timetable entries, but does NOT bypass
   *  the timetable room-conflict check — same room cannot be booked for
   *  multiple classes in the same period. */
  roomId?: ID
  active: boolean
  remarks?: string
  createdAt: string
  updatedAt: string
}

// ---------- Students ----------

export type Gender = 'male' | 'female' | 'other'
export type StudentStatus = 'active' | 'inactive' | 'archived' | 'transferred' | 'alumni'

export interface Guardian {
  relation: 'father' | 'mother' | 'guardian'
  name: string
  phone: string
  email?: string
  occupation?: string
  /** Annual income — optional, for concession logic later */
  annualIncome?: number
}

export interface Address {
  line1: string
  line2?: string
  city: string
  state: string
  pincode: string
  country?: string
}

export interface StudentDocument {
  id: ID
  /** e.g. "Birth Certificate", "Aadhaar", "Photo", "TC" */
  type: string
  /** Original file name */
  name: string
  /** mime */
  mime: string
  /** size in bytes */
  size: number
  /** base64 data URL — used as preview only */
  dataUrl: string
  uploadedAt: string
  uploadedBy?: string
}

export interface Student {
  id: ID
  /** Business identifier, auto-generated, immutable, displayed everywhere */
  admissionNo: string
  sessionId: ID
  classId: ID
  sectionId: ID
  /** Roll number within section — admin can edit */
  rollNo?: number
  firstName: string
  middleName?: string
  lastName: string
  gender: Gender
  /** ISO yyyy-mm-dd */
  dob: string
  /** Blood group, optional */
  bloodGroup?: string
  /** Nationality, religion, category */
  nationality?: string
  religion?: string
  category?: string
  /** Aadhaar (kept optional) */
  aadhaar?: string
  /** Email of student if any */
  email?: string
  phone?: string
  address: Address
  primaryGuardian: Guardian
  /** Optional secondary contact */
  secondaryGuardian?: Guardian
  /** Emergency contact name & phone (may duplicate guardians) */
  emergencyContactName?: string
  emergencyContactPhone?: string
  /** Previous school if any */
  previousSchool?: string
  /** Admission date ISO */
  admissionDate: string
  status: StudentStatus
  documents: StudentDocument[]
  remarks?: string
  /** Photo as dataURL */
  photo?: string
  createdAt: string
  updatedAt: string
  createdBy?: string
  updatedBy?: string
}

// ---------- Audit ----------

export type AuditAction =
  | 'create'
  | 'update'
  | 'delete'
  | 'archive'
  | 'restore'
  | 'transfer'
  | 'login'
  | 'logout'
  | 'print'
  | 'export'

export interface AuditLogEntry {
  id: ID
  /** sessionId of academic session at the time of action */
  sessionId?: ID
  userId: ID
  userName: string
  action: AuditAction
  /** e.g. "student", "class", "section", "session" */
  entity: string
  entityId?: ID
  /** human-readable label for the entity at the time */
  entityLabel?: string
  description: string
  /** ISO timestamp */
  at: string
  /** diff snapshot for update actions */
  before?: unknown
  after?: unknown
}

// ---------- User / Auth ----------

export type UserRole = 'super_admin' | 'school_admin' | 'teacher' | 'accountant' | 'reception'

export interface User {
  id: ID
  username: string
  name: string
  role: UserRole
  email?: string
  active: boolean
  createdAt: string
  updatedAt: string
}

// ---------- School settings ----------

export interface SchoolSettings {
  id: 'school'
  name: string
  code: string
  address: Address
  phone: string
  email: string
  website?: string
  logoDataUrl?: string
  /** Admission number prefix, e.g. "NCS" */
  admissionPrefix: string
  /** Counter padding, e.g. 4 → 0001 */
  admissionPadding: number
  /** Admission counter */
  admissionCounter: number
  /** Employee ID prefix, e.g. "NCS-EMP" */
  employeeIdPrefix: string
  /** Employee counter padding */
  employeeIdPadding: number
  /** Employee counter */
  employeeIdCounter: number
  /** Receipt number prefix, e.g. "NCS-REC" */
  feeReceiptPrefix: string
  /** Enquiry prefix, e.g. "NCS-ENQ" */
  enquiryPrefix: string
  /** Lead prefix, e.g. "NCS-LEAD" */
  leadPrefix: string
  /** Default late fine per day (₹) for overdue dues */
  lateFinePerDay: number
  /** Grace period in days before late fine applies */
  lateFineGraceDays: number
  /** Currency used in fee module later */
  currency: string
  /** Date format */
  dateFormat: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD'
  /** Session calendar start month (1-12) — default 4 (April) for India */
  sessionStartMonth: number
  updatedAt: string
  updatedBy?: string
}

// ---------- Departments & Designations ----------

export interface Department {
  id: ID
  name: string
  code: string
  description?: string
  active: boolean
  createdAt: string
  updatedAt: string
}

export type DesignationCategory = 'teaching' | 'admin' | 'support' | 'driver' | 'helper' | 'other'

export interface Designation {
  id: ID
  title: string
  /** Level for ordering, lower = higher rank */
  level: number
  category: DesignationCategory
  active: boolean
  createdAt: string
  updatedAt: string
}

// ---------- Staff ----------

export type StaffStatus = 'active' | 'inactive' | 'on_leave' | 'terminated' | 'retired' | 'archived' | 'alumni'
export type EmploymentType = 'permanent' | 'contract' | 'temporary' | 'visiting' | 'probation'

export interface Qualification {
  id: ID
  degree: string
  institution: string
  yearOfPassing: number
  percentage?: number
  specialization?: string
}

export interface PriorExperience {
  id: ID
  organization: string
  role: string
  from: string
  to?: string
  remarks?: string
}

export interface BankDetails {
  accountName: string
  accountNumber: string
  ifsc: string
  bankName: string
  branch?: string
}

export interface EmergencyContact {
  name: string
  phone: string
  relation: string
}

export interface StaffDocument {
  id: ID
  type: string
  name: string
  mime: string
  size: number
  dataUrl: string
  uploadedAt: string
  uploadedBy?: string
}

export interface Staff {
  id: ID
  /** Business identifier, auto-generated, immutable */
  employeeId: string
  firstName: string
  middleName?: string
  lastName: string
  gender: Gender
  dob: string
  bloodGroup?: string
  nationality?: string
  religion?: string
  email?: string
  phone: string
  aadhaar?: string
  address: Address

  departmentId: ID
  designationId: ID

  dateOfJoining: string
  dateOfLeaving?: string
  employmentType: EmploymentType

  /** Salary (gross monthly, used in payroll later) */
  basicSalary?: number
  hra?: number
  otherAllowances?: number

  qualifications: Qualification[]
  experience: PriorExperience[]
  bank?: BankDetails
  emergency?: EmergencyContact

  status: StaffStatus
  remarks?: string
  documents: StaffDocument[]
  photo?: string

  createdAt: string
  updatedAt: string
  createdBy?: string
  updatedBy?: string
}

// ---------- Finance ----------

export type FeeCategory =
  | 'tuition'
  | 'admission'
  | 'exam'
  | 'lab'
  | 'library'
  | 'sports'
  | 'transport'
  | 'hostel'
  | 'computer'
  | 'activity'
  | 'development'
  | 'misc'

export type FeeFrequency = 'one_time' | 'monthly' | 'quarterly' | 'half_yearly' | 'annual'
export type FeeTaxType = 'none' | 'cgst_sgst' | 'igst' | 'included'

export interface FeeHead {
  id: ID
  name: string
  code: string
  category: FeeCategory
  description?: string
  frequency: FeeFrequency
  /** Default amount used as a suggestion when building structures */
  defaultAmount: number
  taxType: FeeTaxType
  taxPercent: number
  /** Whether this head is refundable */
  refundable: boolean
  active: boolean
  createdAt: string
  updatedAt: string
}

export interface FeeStructureItem {
  feeHeadId: ID
  amount: number
  /** Optional due day of month, 1-28 */
  dueDay?: number
}

export interface FeeStructure {
  id: ID
  name: string
  description?: string
  sessionId: ID
  /** Applies to any class (or specific class via FeeAssignment) */
  targetClassIds: ID[]  // if empty, structure is meant for individual student assignment
  items: FeeStructureItem[]
  /** Optional late fine rule per structure */
  lateFinePerDay: number
  /** Grace period in days before late fine applies */
  lateFineGraceDays: number
  active: boolean
  createdAt: string
  updatedAt: string
}

export type FeeAssignmentScope = 'class' | 'section' | 'student'

export interface FeeAssignment {
  id: ID
  sessionId: ID
  scope: FeeAssignmentScope
  classId?: ID
  sectionId?: ID
  studentId?: ID
  structureId: ID
  /** Effective from this month (1-12) */
  effectiveFromMonth: number
  notes?: string
  active: boolean
  createdAt: string
  updatedAt: string
}

export type FeeLedgerStatus = 'due' | 'partial' | 'paid' | 'overpaid' | 'waived' | 'cancelled' | 'overdue'

export interface FeeLedgerEntry {
  id: ID
  sessionId: ID
  studentId: ID
  feeHeadId: ID
  structureId?: ID
  /** YYYY-MM for the billing month (e.g. "2026-04") */
  billingMonth: string
  /** Description like "Tuition - April 2026" */
  description: string
  amount: number
  discount: number
  concession: number
  fine: number
  /** amount - discount - concession + fine = net payable */
  paid: number
  status: FeeLedgerStatus
  /** ISO date by which this was due */
  dueDate: string
  paidOn?: string
  notes?: string
  createdAt: string
  updatedAt: string
}

export type PaymentMode = 'cash' | 'card' | 'upi' | 'netbanking' | 'cheque' | 'dd' | 'online' | 'bank_transfer'
export type PaymentStatus = 'success' | 'pending' | 'failed' | 'refunded'

export interface FeePaymentAllocation {
  ledgerEntryId: ID
  amount: number
}

export interface FeePayment {
  id: ID
  receiptNo: string
  sessionId: ID
  studentId: ID
  amount: number
  mode: PaymentMode
  status: PaymentStatus
  transactionId?: string
  reference?: string
  /** ISO date paid */
  paidOn: string
  collectorId?: ID
  collectorName?: string
  remark?: string
  allocations: FeePaymentAllocation[]
  /** Online gateway response if mode === 'online' */
  gateway?: 'razorpay' | 'stripe' | 'payu' | 'manual' | 'simulated'
  createdAt: string
  updatedAt: string
}

export interface FeeDiscount {
  id: ID
  studentId: ID
  sessionId: ID
  /** human reason: "Sibling", "Merit", "Staff child", "EWS" */
  reason: string
  /** Either percent or amount (percent wins if both set) */
  percent?: number
  amount?: number
  /** Optional restriction to a specific fee head */
  feeHeadId?: ID
  active: boolean
  createdAt: string
  updatedAt: string
}

// ---------- Enquiry & Leads ----------

export type EnquiryStatus = 'new' | 'in_progress' | 'follow_up' | 'converted' | 'closed' | 'lost'
export type EnquiryCategory = 'admission' | 'general' | 'complaint' | 'transfer' | 'fee' | 'other'

export interface Enquiry {
  id: ID
  enquiryNo: string
  sessionId?: ID
  date: string
  category: EnquiryCategory
  /** Contact person */
  name: string
  phone: string
  email?: string
  /** Interested class */
  interestedClassId?: ID
  /** Source like "Walk-in", "Website", "Newspaper", "Reference" */
  source?: string
  /** Reference person name (if source is reference) */
  referencePerson?: string
  remarks?: string
  followUpDate?: string
  status: EnquiryStatus
  assignedToId?: ID
  /** When converted to registration/admission */
  convertedStudentId?: ID
  createdAt: string
  updatedAt: string
}

export type LeadStatus = 'new' | 'contacted' | 'qualified' | 'lost' | 'converted'
export type LeadSource = 'website' | 'facebook' | 'instagram' | 'whatsapp' | 'google' | 'walk_in' | 'newspaper' | 'reference' | 'other'

export interface Lead {
  id: ID
  leadNo: string
  parentName: string
  parentEmail?: string
  parentPhone: string
  childName?: string
  childAgeYears?: number
  interestedClassId?: ID
  source: LeadSource
  sourceDetail?: string
  utmCampaign?: string
  assignedToId?: ID
  followUpCount: number
  nextFollowUpDate?: string
  status: LeadStatus
  notes?: string
  convertedEnquiryId?: ID
  createdAt: string
  updatedAt: string
}

// =====================================================
// Module 3: Academics
//   Subjects, Timetable, Syllabus, Homework,
//   Attendance, Examinations, Marks, Report Cards
// =====================================================

/** A subject taught at the school (e.g. Mathematics, English, Hindi) */
export type SubjectType = 'core' | 'language' | 'elective' | 'co_curricular' | 'value_ed'

export interface Subject {
  id: ID
  sessionId: ID
  code: string // e.g. "MATH", "ENG"
  name: string
  type: SubjectType
  /** Optional short description */
  description?: string
  /** Whether marks are recorded for this subject (false for activity/value-ed) */
  countable: boolean
  /** Maximum marks for the subject (used in marks entry) */
  maxMarks: number
  /** Passing marks (absolute) */
  passMarks: number
  active: boolean
  createdAt: string
  updatedAt: string
}

/** A subject assigned to a specific class with an optional teacher */
export interface ClassSubject {
  id: ID
  sessionId: ID
  classId: ID
  subjectId: ID
  /** Teacher staff id (optional) */
  teacherId?: ID
  /** Number of periods per week */
  periodsPerWeek: number
  active: boolean
  createdAt: string
  updatedAt: string
}

/** A single period slot in the school day */
export type PeriodType = 'teaching' | 'break' | 'lunch' | 'activity'

export interface Period {
  id: ID
  sessionId: ID
  /** Display name, e.g. "Period 1", "Lunch", "Snack Break" */
  name: string
  /** Period order in the day (1, 2, 3, ...) */
  order: number
  /** "09:00" (24h) */
  startTime: string
  /** "09:45" (24h) */
  endTime: string
  /** Type of slot */
  type: PeriodType
  /** Display order in the day (re-orderable) */
  displayOrder: number
  /** Whether this slot is currently active in the timetable */
  isActive: boolean
  /** Optional label override (e.g. for activity) */
  label?: string
}

/** A working-day toggle per session: which days the school runs */
export interface WorkingDayConfig {
  id: ID
  sessionId: ID
  day: DayOfWeek
  isWorking: boolean
}

export type DayOfWeek = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'

/** A physical room / lab / area in the school */
export type RoomType = 'classroom' | 'lab' | 'library' | 'sports' | 'auditorium' | 'other'

export interface Room {
  id: ID
  sessionId: ID
  code: string
  name: string
  type: RoomType
  capacity: number
  /** Building / floor / wing */
  building?: string
  active: boolean
  createdAt: string
  updatedAt: string
}

/** A single timetable entry: a subject taught in a specific period for a class/section on a specific day */
export interface TimetableEntry {
  id: ID
  sessionId: ID
  classId: ID
  sectionId: ID
  day: DayOfWeek
  periodId: ID
  subjectId?: ID
  teacherId?: ID
  roomId?: ID
  /** Free-text room fallback (legacy, for entries that pre-date the Room module) */
  room?: string
  notes?: string
  createdAt: string
  updatedAt: string
}

/**
 * A date-specific substitute-teacher override for a regular TimetableEntry.
 *
 * Recurring weekly timetable entries live in `TimetableEntry`. When the
 * assigned teacher is unavailable on a specific date, the admin records a
 * `TimetableSubstitute` here. Profiles (Student / Staff / Teacher) and the
 * daily timetable view resolve the *effective* teacher at render time:
 *   - if a substitute exists for (date, timetableEntryId), the substitute
 *     teacher is used;
 *   - otherwise the original `TimetableEntry.teacherId` is used.
 *
 * The class / section / day / period / subject are intentionally NOT
 * duplicated — they are read off the linked `timetableEntryId`. We do
 * cache them for fast list rendering and to keep the substitute table
 * self-contained for queries.
 */
export interface TimetableSubstitute {
  id: ID
  sessionId: ID
  /** The recurring timetable entry being overridden */
  timetableEntryId: ID
  /** yyyy-mm-dd — the specific date on which the substitution applies */
  date: string
  /** Cached from TimetableEntry for fast filtering & rendering */
  day: DayOfWeek
  classId: ID
  sectionId: ID
  periodId: ID
  subjectId?: ID
  /** Original teacher (cached from TimetableEntry) */
  originalTeacherId?: ID
  /** The teacher who will actually take the class on `date` */
  substituteTeacherId: ID
  /** Free-text reason: "Sick leave", "Training", "Off-duty", etc. */
  reason?: string
  remarks?: string
  createdAt: string
  updatedAt: string
  createdBy?: ID
}

// ---------- Syllabus ----------

export interface SyllabusChapter {
  id: ID
  subjectId: ID
  sessionId: ID
  /** Class this chapter is for (a chapter may be class-specific) */
  classId: ID
  /** Chapter / unit number (1, 2, 3, ...) */
  order: number
  title: string
  description?: string
  /** Topics inside the chapter */
  topics: SyllabusTopic[]
  /** 0-100, % of chapter completed */
  progressPercent: number
  /** Optional syllabus file (PDF, image, doc) — used for full syllabus upload */
  fileName?: string
  fileMime?: string
  fileSize?: number
  fileDataUrl?: string
  /** User id who uploaded the file (for audit) */
  uploadedBy?: ID
  uploadedAt?: string
  createdAt: string
  updatedAt: string
}

export interface SyllabusTopic {
  id: ID
  title: string
  completed: boolean
}

// ---------- Homework & Classwork ----------

export type HomeworkType = 'homework' | 'classwork' | 'assignment' | 'project'

export interface Homework {
  id: ID
  sessionId: ID
  classId: ID
  sectionId?: ID // optional — if set, only this section gets it
  subjectId: ID
  teacherId?: ID
  type: HomeworkType
  title: string
  description: string
  /** yyyy-mm-dd */
  assignedDate: string
  /** yyyy-mm-dd */
  dueDate: string
  /** Optional file or link */
  attachmentUrl?: string
  createdAt: string
  updatedAt: string
}

// ---------- Attendance ----------

export type AttendanceStatus = 'present' | 'absent' | 'late' | 'leave' | 'half_day'

export interface AttendanceRecord {
  id: ID
  sessionId: ID
  classId: ID
  sectionId: ID
  /** yyyy-mm-dd */
  date: string
  studentId: ID
  status: AttendanceStatus
  /** Minutes late (only when status === 'late') */
  lateMinutes?: number
  remark?: string
  markedBy?: ID // staff id
  createdAt: string
  updatedAt: string
}

// ---------- Examinations ----------

export type ExamType = 'unit_test' | 'mid_term' | 'final' | 'annual' | 'practical' | 'oral' | 'mock'

export interface Examination {
  id: ID
  sessionId: ID
  name: string // e.g. "Mid Term 2026"
  type: ExamType
  /** First day of exam window yyyy-mm-dd */
  startDate: string
  /** Last day of exam window yyyy-mm-dd */
  endDate: string
  /** Class ids this exam applies to (empty = applies to all) */
  classIds: ID[]
  /** Optional remarks (e.g. syllabus) */
  remarks?: string
  /** If true, marks are locked and cannot be edited */
  published: boolean
  createdAt: string
  updatedAt: string
}

/** Subject-level exam config (max marks per exam per subject per class) */
export interface ExamSubjectConfig {
  id: ID
  examId: ID
  subjectId: ID
  classId: ID
  /** Maximum marks for this exam for this subject in this class */
  maxMarks: number
  /** Passing marks for this exam for this subject in this class */
  passMarks: number
  /** Date the exam is held yyyy-mm-dd */
  examDate: string
  /** Optional start time "HH:MM" */
  startTime?: string
  createdAt: string
  updatedAt: string
}

export interface Mark {
  id: ID
  examId: ID
  examSubjectConfigId: ID
  studentId: ID
  subjectId: ID
  classId: ID
  /** Marks obtained (always 0..maxMarks) */
  marksObtained: number
  /** Whether student was absent (true → marksObtained ignored) */
  absent: boolean
  /** Optional remark (grace marks, etc.) */
  remark?: string
  enteredBy?: ID
  createdAt: string
  updatedAt: string
}

// ---------- Staff Attendance ----------

export interface StaffAttendanceRecord {
  id: ID
  sessionId: ID
  /** yyyy-mm-dd */
  date: string
  staffId: ID
  status: AttendanceStatus
  /** Minutes late (only when status === 'late') */
  lateMinutes?: number
  remark?: string
  markedBy?: ID // user id who marked
  createdAt: string
  updatedAt: string
}

// ---------- Database shape ----------

export interface DB {
  meta: {
    version: number
    seededAt?: string
  }
  settings: SchoolSettings
  users: User[]
  /** password stored separately, demo only */
  credentials: { userId: ID; password: string }[]
  sessions: AcademicSession[]
  classes: SchoolClass[]
  sections: Section[]
  students: Student[]
  departments: Department[]
  designations: Designation[]
  staff: Staff[]
  feeHeads: FeeHead[]
  feeStructures: FeeStructure[]
  feeAssignments: FeeAssignment[]
  feeLedger: FeeLedgerEntry[]
  feePayments: FeePayment[]
  feeDiscounts: FeeDiscount[]
  feeReceiptCounter: number
  enquiryCounter: number
  leadCounter: number
  enquiries: Enquiry[]
  leads: Lead[]
  // Academics (v5+)
  subjects: Subject[]
  classSubjects: ClassSubject[]
  periods: Period[]
  timetable: TimetableEntry[]
  syllabus: SyllabusChapter[]
  homework: Homework[]
  attendance: AttendanceRecord[]
  examinations: Examination[]
  examSubjectConfigs: ExamSubjectConfig[]
  marks: Mark[]
  // v6+ — Dynamic Timetable
  rooms: Room[]
  workingDays: WorkingDayConfig[]
  // v10+ — Substitute teacher overrides (date-specific)
  timetableSubstitutes?: TimetableSubstitute[]
  // v7+ — Leave Management & Refunds
  leaves?: LeaveApplication[]
  refunds?: FeeRefund[]
  // v8+ — Staff Attendance (separate from student attendance)
  staffAttendance?: StaffAttendanceRecord[]
  audit: AuditLogEntry[]
}

// =====================================================
// Module 4: Leave Management
// =====================================================

export type LeaveType =
  | 'sick'
  | 'casual'
  | 'earned'
  | 'maternity'
  | 'paternity'
  | 'unpaid'
  | 'duty'
  | 'other'

export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled'
export type LeaveApplicant = 'student' | 'staff'

export interface LeaveApplication {
  id: ID
  applicantType: LeaveApplicant
  /** studentId or staffId based on applicantType */
  applicantId: ID
  /** Applicant display name (cached for easy list rendering) */
  applicantName: string
  /** For students: className/sectionName cached */
  className?: string
  sectionName?: string
  sessionId: ID
  type: LeaveType
  /** yyyy-mm-dd inclusive */
  fromDate: string
  /** yyyy-mm-dd inclusive */
  toDate: string
  /** Total working days requested (computed at submit time) */
  totalDays: number
  reason: string
  status: LeaveStatus
  /** Reviewer user id (approver/rejecter) */
  reviewedBy?: ID
  reviewedByName?: string
  reviewedAt?: string
  reviewerNote?: string
  /** Optional document dataUrl (medical cert, etc.) */
  attachmentName?: string
  attachmentMime?: string
  attachmentSize?: number
  attachmentDataUrl?: string
  createdAt: string
  updatedAt: string
  createdBy?: ID
}

// =====================================================
// Module 4: Fee Refunds
// =====================================================

export type FeeRefundStatus = 'pending' | 'approved' | 'rejected' | 'processed'
export type FeeRefundMethod = 'cash' | 'upi' | 'bank_transfer' | 'cheque' | 'dd'

export interface FeeRefund {
  id: ID
  refundNo: string
  sessionId: ID
  studentId: ID
  /** Original payment being refunded (optional: can be unlinked for general refund) */
  paymentId?: ID
  /** Ledger entries this refund applies to (informational; the actual money is refunded as a lump sum) */
  ledgerEntryIds: ID[]
  amount: number
  reason: string
  method: FeeRefundMethod
  status: FeeRefundStatus
  /** When status moved to approved/processed */
  approvedBy?: ID
  approvedByName?: string
  approvedAt?: string
  /** Reference / transaction id (bank txn, cheque no, etc.) */
  reference?: string
  processedOn?: string
  notes?: string
  createdAt: string
  updatedAt: string
  createdBy?: ID
}

