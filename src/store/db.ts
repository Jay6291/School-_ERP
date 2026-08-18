import type { DB } from '@/types'
import { buildSeed } from './seed'

/**
 * Migrate older DBs forward. New fields are added as empty arrays/defaults
 * so existing user data is preserved across version bumps.
 */
function migrate(s: DB): DB {
  const out: DB = { ...s }
  if (!out.departments) out.departments = []
  if (!out.designations) out.designations = []
  if (!out.staff) out.staff = []
  if (!out.feeHeads) out.feeHeads = []
  if (!out.feeStructures) out.feeStructures = []
  if (!out.feeAssignments) out.feeAssignments = []
  if (!out.feeLedger) out.feeLedger = []
  if (!out.feePayments) out.feePayments = []
  if (!out.feeDiscounts) out.feeDiscounts = []
  if (out.feeReceiptCounter == null) out.feeReceiptCounter = 0
  if (out.enquiryCounter == null) out.enquiryCounter = 0
  if (out.leadCounter == null) out.leadCounter = 0
  if (!out.enquiries) out.enquiries = []
  if (!out.leads) out.leads = []
  if (!out.settings.employeeIdPrefix) out.settings.employeeIdPrefix = 'NCS-EMP'
  if (out.settings.employeeIdPadding == null) out.settings.employeeIdPadding = 4
  if (out.settings.employeeIdCounter == null) out.settings.employeeIdCounter = out.staff.length
  if (!out.settings.feeReceiptPrefix) out.settings.feeReceiptPrefix = 'NCS-REC'
  if (!out.settings.enquiryPrefix) out.settings.enquiryPrefix = 'NCS-ENQ'
  if (!out.settings.leadPrefix) out.settings.leadPrefix = 'NCS-LEAD'
  if (!out.settings.lateFinePerDay) out.settings.lateFinePerDay = 5
  if (out.settings.lateFineGraceDays == null) out.settings.lateFineGraceDays = 7

  // v3 → v4: Convert fee ledger to gross-amount convention.
  //   Before v4, the seed and Generate Ledger mutated `entry.amount` to
  //   be the NET amount (gross - discount) after applying a discount.
  //   From v4 onward, `entry.amount` is the GROSS assigned fee and
  //   `entry.discount` is tracked separately. Migration: restore
  //   `amount = amount + discount` for every existing ledger entry so
  //   the math (Net Payable = amount - discount + fine) holds.
  if (out.feeLedger && (!out.meta.version || out.meta.version < 4)) {
    out.feeLedger = out.feeLedger.map((l) => ({
      ...l,
      amount: (Number.isFinite(l.amount) ? l.amount : 0) +
               (Number.isFinite(l.discount) ? l.discount : 0),
    }))
  }

  // v4 → v5: Academics module — add subjects, classSubjects, periods,
  // timetable, syllabus, homework, attendance, examinations,
  // examSubjectConfigs, marks. These are new arrays (default empty).
  if (!out.subjects) out.subjects = []
  if (!out.classSubjects) out.classSubjects = []
  if (!out.periods) out.periods = []
  if (!out.timetable) out.timetable = []
  if (!out.syllabus) out.syllabus = []
  if (!out.homework) out.homework = []
  if (!out.attendance) out.attendance = []
  if (!out.examinations) out.examinations = []
  if (!out.examSubjectConfigs) out.examSubjectConfigs = []
  if (!out.marks) out.marks = []

  // v5 → v6: Dynamic Timetable — add rooms, workingDays.
  // Also upgrade existing Period records to v6 shape (add `type`,
  // `displayOrder`, `isActive`; rename `isBreak`/`label` into `type`).
  if (!out.rooms) out.rooms = []
  if (!out.workingDays) out.workingDays = []
  if (out.periods && (!out.meta.version || out.meta.version < 6)) {
    out.periods = out.periods.map((p: any, idx: number) => {
      // Map legacy isBreak=true to type='break' (or 'lunch' if name hints so)
      let type: 'teaching' | 'break' | 'lunch' | 'activity' = 'teaching'
      if (p.isBreak) {
        const lbl = String(p.label || '').toLowerCase()
        if (lbl.includes('lunch')) type = 'lunch'
        else if (lbl.includes('activity') || lbl.includes('assembly')) type = 'activity'
        else type = 'break'
      }
      return {
        id: p.id,
        sessionId: p.sessionId,
        name: p.label || (type === 'teaching' ? `Period ${p.order ?? idx + 1}` : p.label || 'Break'),
        order: p.order ?? idx + 1,
        startTime: p.startTime,
        endTime: p.endTime,
        type,
        displayOrder: p.displayOrder ?? p.order ?? idx + 1,
        isActive: p.isActive ?? true,
        label: p.label,
      }
    })
  }

  if (!out.meta.version || out.meta.version < 4) out.meta = { ...out.meta, version: 4 }
  if (!out.meta.version || out.meta.version < 5) out.meta = { ...out.meta, version: 5 }
  if (!out.meta.version || out.meta.version < 6) out.meta = { ...out.meta, version: 6 }

  // v6 → v7: Section ↔ Classroom link.
  //   Each Section now carries an optional `roomId` referencing the Room
  //   module. Existing sections default to `roomId = undefined`, which the
  //   UI shows as "— No classroom —" until assigned. The Section form gains
  //   a Classroom dropdown sourced dynamically from `db.rooms`.
  if (!out.meta.version || out.meta.version < 7) {
    out.sections = out.sections.map((s: any) => ({ ...s, roomId: s.roomId ?? undefined }))
    out.meta = { ...out.meta, version: 7 }
  }

  // v7 → v8: Leave Management & Refunds.
  //   New tables `leaves` and `refunds` (default empty).
  if (out.leaves == null) out.leaves = []
  if (out.refunds == null) out.refunds = []

  // v8 → v9: Staff Attendance (separate table from student attendance).
  if (out.staffAttendance == null) out.staffAttendance = []
  if (!out.meta.version || out.meta.version < 9) {
    out.meta = { ...out.meta, version: 9 }
  }

  // v9 → v10: Substitute Teacher support (date-specific overrides for
  // recurring TimetableEntry rows). The new table defaults to empty
  // so existing user data is preserved.
  if (out.timetableSubstitutes == null) out.timetableSubstitutes = []
  if (!out.meta.version || out.meta.version < 10) {
    out.meta = { ...out.meta, version: 10 }
  }
  return out
}

const KEY = 'ncs-erp-db-v3'
const SESSION_KEY = 'ncs-erp-active-user'
const ACTIVE_SESSION_KEY = 'ncs-erp-active-session'

type Listener = () => void

class Store {
  private state: DB
  private listeners: Set<Listener> = new Set()

  constructor() {
    this.state = this.load()
  }

  private load(): DB {
    try {
      const raw = localStorage.getItem(KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as DB
        if (parsed && parsed.meta && parsed.settings) {
          return migrate(parsed)
        }
      }
    } catch (e) {
      console.warn('DB load failed, reseeding', e)
    }
    const seed = buildSeed()
    this.persist(seed)
    return seed
  }

  private persist(state?: DB) {
    const s = state ?? this.state
    localStorage.setItem(KEY, JSON.stringify(s))
    this.listeners.forEach((l) => l())
  }

  getState = (): DB => this.state

  setState = (updater: (s: DB) => DB) => {
    this.state = updater(this.state)
    this.persist()
  }

  subscribe = (l: Listener) => {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }

  // Helpers for cross-tab updates
  reset = () => {
    const seed = buildSeed()
    this.state = seed
    this.persist(seed)
  }

  exportJson = (): string => JSON.stringify(this.state, null, 2)

  importJson = (raw: string) => {
    const next = JSON.parse(raw) as DB
    if (!next || !next.meta || !next.settings) throw new Error('Invalid DB file')
    this.state = next
    this.persist(next)
  }
}

export const store = new Store()

// Active user (login)
export function getActiveUserId(): string | null {
  return localStorage.getItem(SESSION_KEY)
}

export function setActiveUserId(userId: string | null) {
  if (userId) localStorage.setItem(SESSION_KEY, userId)
  else localStorage.removeItem(SESSION_KEY)
  window.dispatchEvent(new Event('ncs-auth'))
}

// Active academic session id
export function getActiveSessionId(): string | null {
  return localStorage.getItem(ACTIVE_SESSION_KEY)
}

export function setActiveSessionId(id: string | null) {
  if (id) localStorage.setItem(ACTIVE_SESSION_KEY, id)
  else localStorage.removeItem(ACTIVE_SESSION_KEY)
  window.dispatchEvent(new Event('ncs-session'))
}
