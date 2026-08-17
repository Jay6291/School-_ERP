// =====================================================
// Fee math + session/month helpers
//
// All monetary values are whole numbers (₹, integer).
// Use these helpers anywhere you need net payable / due
// so the math stays consistent across pages.
//
// DATA CONVENTION
// ---------------
// `FeeLedgerEntry.amount` is the GROSS assigned fee
// (the original fee the student was supposed to pay).
// `entry.discount` is the discount applied to that entry.
// `entry.fine`      is the late fine.
// `entry.concession`is the concession (often 0).
// `entry.paid`      is the sum of payments allocated to it.
//
// Net Payable per entry = amount - discount - concession + fine
// Due per entry         = max(0, Net Payable - paid)
//
// This convention is consistent across Assign Fee, Collect Fee,
// Online Payment, Generate Ledger, Reports, and Student Profile.
// =====================================================

import type {
  AcademicSession,
  DB,
  FeeLedgerEntry,
  FeeLedgerStatus,
  FeePayment,
} from '@/types'

const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export const MONTH_LABELS_LONG = MONTHS_LONG
export const MONTH_LABELS_SHORT = MONTHS_SHORT

/** Parse "2026-04" → { year: 2026, month: 4 } */
export function parseBillingMonth(billingMonth: string): { year: number; month: number } {
  const [y, m] = billingMonth.split('-').map(Number)
  return { year: y, month: m }
}

/** Format { year: 2026, month: 4 } → "2026-04" */
export function formatBillingMonth(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`
}

/** Friendly label e.g. "April 2026" */
export function billingMonthLabel(billingMonth: string): string {
  const { year, month } = parseBillingMonth(billingMonth)
  return `${MONTHS_LONG[month - 1]} ${year}`
}

/**
 * For an Indian-style academic session (April → March) generate the
 * list of billing months in chronological order:
 *   2026-2027 → ["2026-04", "2026-05", ..., "2027-03"]
 *
 * The starting month is read from settings.sessionStartMonth (default 4).
 */
export function monthLabelsForSession(session: AcademicSession, startMonth = 4): string[] {
  const start = new Date(session.startDate)
  const end = new Date(session.endDate)
  if (isNaN(start.getTime()) || isNaN(end.getTime())) return []

  const months: string[] = []
  const firstMonth = clamp(startMonth, 1, 12)
  const startYear = start.getFullYear()

  for (let i = 0; i < 12; i++) {
    const month = ((firstMonth - 1 + i) % 12) + 1
    const year = startYear + Math.floor((firstMonth - 1 + i) / 12)
    const label = formatBillingMonth(year, month)
    const [y, m] = label.split('-').map(Number)
    if (y > end.getFullYear() || (y === end.getFullYear() && m > end.getMonth() + 1)) break
    months.push(label)
  }
  return months
}

/** "2026-04" or null when out of range */
export function currentBillingMonthForSession(session: AcademicSession, startMonth = 4): string {
  const now = new Date()
  const monthLabels = monthLabelsForSession(session, startMonth)
  if (monthLabels.length === 0) return ''
  const todayLabel = formatBillingMonth(now.getFullYear(), now.getMonth() + 1)
  if (monthLabels.includes(todayLabel)) return todayLabel
  for (let i = monthLabels.length - 1; i >= 0; i--) {
    if (monthLabels[i] <= todayLabel) return monthLabels[i]
  }
  return monthLabels[0]
}

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n))
}

/** Force a numeric value to a non-negative integer (₹). */
export function toINR(n: number | string | null | undefined): number {
  const v = typeof n === 'string' ? Number(n) : n ?? 0
  if (isNaN(v) || !isFinite(v)) return 0
  return Math.max(0, Math.round(v))
}

/**
 * Final net payable: gross amount + fine - discount - concession.
 * All inputs and outputs are whole integers.
 *
 * Convention: `amount` is the GROSS assigned fee.
 */
export function netPayable(
  amount: number,
  discount = 0,
  concession = 0,
  fine = 0,
): number {
  return toINR(amount) + toINR(fine) - toINR(discount) - toINR(concession)
}

/** Outstanding due after partial payments, never negative. */
export function dueAmount(
  amount: number,
  discount = 0,
  concession = 0,
  fine = 0,
  paid = 0,
): number {
  const net = netPayable(amount, discount, concession, fine)
  return Math.max(0, net - toINR(paid))
}

/** Compute the live FeeLedgerStatus from current numbers. */
export function deriveLedgerStatus(
  amount: number,
  discount: number,
  concession: number,
  fine: number,
  paid: number,
): FeeLedgerStatus {
  const net = netPayable(amount, discount, concession, fine)
  const p = toINR(paid)
  if (p === 0) return 'due'
  if (p < net) return 'partial'
  if (p === net) return 'paid'
  return 'overpaid'
}

/** True when the ledger entry has zero paid amount (safe to delete). */
export function isLedgerDeletable(entry: FeeLedgerEntry, payments: FeePayment[]): boolean {
  if (toINR(entry.paid) > 0) return false
  return !payments.some(
    (p) =>
      p.status === 'success' &&
      p.allocations.some((a) => a.ledgerEntryId === entry.id && a.amount > 0),
  )
}

/** True when the ledger entry has zero paid amount (safe to edit amount/discount/fine). */
export function isLedgerEditable(entry: FeeLedgerEntry): boolean {
  return toINR(entry.paid) === 0
}

/** True when a fee head is already assigned to this student for the given month. */
export function isDuplicateAssignment(
  db: DB,
  studentId: string,
  sessionId: string,
  feeHeadId: string,
  billingMonth: string,
  ignoreLedgerId?: string,
): boolean {
  return db.feeLedger.some(
    (l) =>
      l.studentId === studentId &&
      l.sessionId === sessionId &&
      l.feeHeadId === feeHeadId &&
      l.billingMonth === billingMonth &&
      l.id !== ignoreLedgerId,
  )
}

/** Sum of all payments applied to a specific ledger entry. */
export function paidForLedger(
  ledgerId: string,
  payments: FeePayment[],
): number {
  return payments.reduce((sum, p) => {
    if (p.status !== 'success') return sum
    return (
      sum +
      p.allocations
        .filter((a) => a.ledgerEntryId === ledgerId)
        .reduce((s, a) => s + toINR(a.amount), 0)
    )
  }, 0)
}

// =====================================================
// Collect-time distribution
// =====================================================

/**
 * Distribute a `total` integer proportionally across `items` using
 * `weightOf(item)` as the weight. The sum of the returned values is
 * always exactly `total`. The last item gets the rounding remainder
 * so the math is exact.
 *
 * If `items` is empty, returns an empty array.
 * If `total <= 0`, returns an array of zeros.
 */
export function distributeProportionally<T>(
  items: T[],
  total: number,
  weightOf: (item: T) => number,
): number[] {
  if (items.length === 0) return []
  const T = toINR(total)
  if (T === 0) return items.map(() => 0)

  const weights = items.map(weightOf)
  const weightSum = weights.reduce((s, w) => s + toINR(w), 0)
  if (weightSum <= 0) {
    // Fall back to equal split
    const equal = Math.floor(T / items.length)
    return items.map((_, i) => (i === items.length - 1 ? T - equal * (items.length - 1) : equal))
  }

  const out: number[] = []
  let allocated = 0
  for (let i = 0; i < items.length - 1; i++) {
    const share = Math.floor((toINR(weights[i]) * T) / weightSum)
    out.push(share)
    allocated += share
  }
  // Last entry gets the exact remainder so the sum equals T
  out.push(T - allocated)
  return out
}

/**
 * Calculate the collect-time payment summary for a batch of entries.
 *
 *   Total Due     = sum of (entry.amount - entry.discount - entry.concession
 *                              + entry.fine - entry.paid) for the batch
 *   Net Payable   = max(0, Total Due - collectDiscount + collectFine)
 *   Remaining     = max(0, Net Payable - amountReceived)
 *
 * Returns all values as whole integers.
 */
export interface CollectSummary {
  totalDue: number
  collectDiscount: number
  collectFine: number
  netPayable: number
  amountReceived: number
  remaining: number
}

export function computeCollectSummary(
  entries: FeeLedgerEntry[],
  collectDiscount: number,
  collectFine: number,
  amountReceived: number,
): CollectSummary {
  const totalDue = entries.reduce(
    (s, l) => s + dueAmount(l.amount, l.discount, l.concession, l.fine, l.paid),
    0,
  )
  const disc = Math.min(toINR(collectDiscount), totalDue) // clamp: never exceed total due
  const fine = toINR(collectFine)
  const netPayable = Math.max(0, totalDue - disc + fine)
  const received = Math.min(toINR(amountReceived), netPayable) // clamp for summary display
  const remaining = Math.max(0, netPayable - received)
  return {
    totalDue: toINR(totalDue),
    collectDiscount: disc,
    collectFine: fine,
    netPayable,
    amountReceived: received,
    remaining,
  }
}

/**
 * Validate a collect-time payment request.
 * Returns the first error message, or null if valid.
 */
export function validateCollectRequest(
  entries: FeeLedgerEntry[],
  collectDiscount: number,
  collectFine: number,
  amountReceived: number,
): string | null {
  if (entries.length === 0) return 'Select at least one due to pay'
  const totalDue = entries.reduce(
    (s, l) => s + dueAmount(l.amount, l.discount, l.concession, l.fine, l.paid),
    0,
  )
  if (totalDue <= 0) return 'No outstanding balance on the selected entries'
  const disc = toINR(collectDiscount)
  if (disc < 0) return 'Discount cannot be negative'
  if (disc > totalDue)
    return 'Discount cannot be greater than the applicable fee amount'
  const fine = toINR(collectFine)
  if (fine < 0) return 'Fine cannot be negative'
  const netPayable = Math.max(0, totalDue - disc + fine)
  const received = toINR(amountReceived)
  if (received <= 0) return 'Amount Received must be greater than 0'
  if (received > netPayable)
    return 'Amount Received cannot be greater than Net Payable'
  return null
}

/**
 * Apply a collect-time payment to a batch of ledger entries.
 *
 *   1. The collect-time discount is distributed across the selected
 *      entries proportional to their remaining due (before distribution).
 *      Each entry's `discount` field is incremented by its share.
 *   2. The collect-time fine is distributed the same way.
 *   3. The received amount is then allocated across entries up to
 *      each entry's new net payable, in the order they appear in
 *      `entries`.
 *
 * Returns the updated entries and the allocation list suitable for a
 * FeePayment. The caller is responsible for persisting the changes.
 */
export function applyCollectPayment(
  entries: FeeLedgerEntry[],
  collectDiscount: number,
  collectFine: number,
  amountReceived: number,
): {
  updated: FeeLedgerEntry[]
  allocations: { ledgerEntryId: string; amount: number }[]
  totalAllocated: number
} {
  if (entries.length === 0) {
    return { updated: [], allocations: [], totalAllocated: 0 }
  }
  const disc = toINR(collectDiscount)
  const fine = toINR(collectFine)
  const received = toINR(amountReceived)

  // Snapshot remaining dues BEFORE distribution (used as weights)
  const weightsBefore = entries.map((l) => dueAmount(l.amount, l.discount, l.concession, l.fine, l.paid))

  // Distribute discount and fine proportionally to remaining due
  const discShares = distributeProportionally(entries, disc, (e) => {
    const idx = entries.indexOf(e)
    return weightsBefore[idx] ?? 0
  })
  const fineShares = distributeProportionally(entries, fine, (e) => {
    const idx = entries.indexOf(e)
    return weightsBefore[idx] ?? 0
  })

  // Apply shares and compute new nets
  const updated: FeeLedgerEntry[] = entries.map((l, i) => {
    const newDiscount = toINR(l.discount) + toINR(discShares[i])
    const newFine = toINR(l.fine) + toINR(fineShares[i])
    return {
      ...l,
      discount: newDiscount,
      fine: newFine,
    }
  })

  // Allocate received amount across entries up to new net
  const allocations: { ledgerEntryId: string; amount: number }[] = []
  let remaining = received
  let totalAllocated = 0
  for (let i = 0; i < updated.length && remaining > 0; i++) {
    const e = updated[i]
    const net = netPayable(e.amount, e.discount, e.concession, e.fine)
    const left = Math.max(0, net - toINR(e.paid))
    const alloc = Math.min(left, remaining)
    if (alloc > 0) {
      allocations.push({ ledgerEntryId: e.id, amount: alloc })
      totalAllocated += alloc
      remaining -= alloc
    }
  }

  // Bump paid + status on each updated entry that received an allocation
  const allocById = new Map(allocations.map((a) => [a.ledgerEntryId, a.amount]))
  const finalUpdated: FeeLedgerEntry[] = updated.map((e) => {
    const alloc = allocById.get(e.id)
    if (!alloc) return e
    const newPaid = toINR(e.paid) + toINR(alloc)
    const net = netPayable(e.amount, e.discount, e.concession, e.fine)
    let status: FeeLedgerStatus
    if (newPaid === 0) status = 'due'
    else if (newPaid < net) status = 'partial'
    else if (newPaid === net) status = 'paid'
    else status = 'overpaid'
    return {
      ...e,
      paid: newPaid,
      status,
      paidOn:
        status === 'paid' || status === 'overpaid'
          ? new Date().toISOString().slice(0, 10)
          : e.paidOn,
      updatedAt: new Date().toISOString(),
    }
  })

  return { updated: finalUpdated, allocations, totalAllocated }
}

