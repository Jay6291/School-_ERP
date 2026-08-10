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
  if (!out.meta.version || out.meta.version < 3) out.meta = { ...out.meta, version: 3 }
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
