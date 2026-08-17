// Quick smoke test for the fee calculation logic.
// Run with: npx tsx src/utils/fee.test.ts (or compile & run)
//
// Verifies the user's required test case:
//   Total Due = ₹100
//   Discount = ₹50
//   Fine = ₹0
//   Net Payable = ₹50
//   Amount Received = ₹50
//   Balance = ₹0
//   Status = Paid

import {
  toINR,
  netPayable,
  dueAmount,
  computeCollectSummary,
  validateCollectRequest,
  applyCollectPayment,
  distributeProportionally,
  deriveLedgerStatus,
} from './fee'
import type { FeeLedgerEntry } from '@/types'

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

header('Basic money helpers')
expect('toINR rounds & clamps to integer', toINR(99.6), 100)
expect('toINR of "" is 0', toINR(''), 0)
expect('toINR of negative is 0', toINR(-50), 0)

header('netPayable formula (gross convention)')
expect('100 - 0 + 0 = 100', netPayable(100, 0, 0, 0), 100)
expect('100 - 50 + 0 = 50', netPayable(100, 50, 0, 0), 50)
expect('100 - 50 + 10 = 60', netPayable(100, 50, 0, 10), 60)
expect('25000 - 2000 + 0 = 23000', netPayable(25000, 2000, 0, 0), 23000)
expect('25000 - 2000 + 500 = 23500', netPayable(25000, 2000, 0, 500), 23500)

header('dueAmount never negative')
expect('100 - 50 + 0 = 50 due, paid 0 → due 50', dueAmount(100, 50, 0, 0, 0), 50)
expect('100 - 50 + 0 = 50 due, paid 50 → due 0', dueAmount(100, 50, 0, 0, 50), 0)
expect('100 - 50 + 0 = 50 due, paid 20 → due 30', dueAmount(100, 50, 0, 0, 20), 30)
expect('100 - 50 + 0 = 50 due, paid 60 → due 0 (clamp)', dueAmount(100, 50, 0, 0, 60), 0)

header('User test case: ₹100 - ₹50 + ₹0, pay ₹50 → Paid')
const collectDiscount = 50
const collectFine = 0
const amountReceived = 50
const entries: FeeLedgerEntry[] = [
  {
    id: 'fl_1',
    sessionId: 'sess_1',
    studentId: 'stu_1',
    feeHeadId: 'fh_1',
    billingMonth: '2026-04',
    description: 'Tuition — April 2026',
    amount: 100,
    discount: 0,
    concession: 0,
    fine: 0,
    paid: 0,
    status: 'due',
    dueDate: '2026-04-10',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
]
const summary = computeCollectSummary(entries, collectDiscount, collectFine, amountReceived)
expect('Total Due', summary.totalDue, 100)
expect('Net Payable (100 - 50 + 0)', summary.netPayable, 50)
expect('Amount Received', summary.amountReceived, 50)
expect('Remaining Balance', summary.remaining, 0)

const err = validateCollectRequest(entries, collectDiscount, collectFine, amountReceived)
expect('Validation passes', err, null)

const { updated, allocations, totalAllocated } = applyCollectPayment(
  entries,
  collectDiscount,
  collectFine,
  amountReceived,
)
expect('Allocated amount equals received', totalAllocated, 50)
expect('One allocation', allocations.length, 1)
expect('Allocation amount', allocations[0].amount, 50)
expect('Entry discount is now 50 (after distribution)', updated[0].discount, 50)
expect('Entry paid is now 50', updated[0].paid, 50)
expect('Entry status is paid', updated[0].status, 'paid')

header('Case 2: Amount Received > Net Payable should be rejected')
const err2 = validateCollectRequest(entries, 50, 0, 51)
expect('Validation rejects excess', err2, 'Amount Received cannot be greater than Net Payable')

header('Case 3: Discount > Total Due should be rejected')
const err3 = validateCollectRequest(entries, 150, 0, 50)
expect('Validation rejects excess discount', err3, 'Discount cannot be greater than the applicable fee amount')

header('Case 4: Partial payment')
const err4 = validateCollectRequest(entries, 50, 0, 20)
expect('Validation passes for partial', err4, null)
const r4 = applyCollectPayment(entries, 50, 0, 20)
expect('Partial: entry discount', r4.updated[0].discount, 50)
expect('Partial: entry paid', r4.updated[0].paid, 20)
expect('Partial: entry status', r4.updated[0].status, 'partial')

header('Multi-fee-head discount distribution (proportional)')
const multi: FeeLedgerEntry[] = [
  { ...entries[0], id: 'a', amount: 10000, description: 'Tuition' }, // 40%
  { ...entries[0], id: 'b', amount: 5000, description: 'Transport' }, // 20%
  { ...entries[0], id: 'c', amount: 5000, description: 'Exam' }, // 20%
  { ...entries[0], id: 'd', amount: 5000, description: 'Library' }, // 20%
]
const sMulti = computeCollectSummary(multi, 2000, 0, 20000)
expect('Multi: total due', sMulti.totalDue, 25000)
expect('Multi: net payable (25000 - 2000)', sMulti.netPayable, 23000)

const rMulti = applyCollectPayment(multi, 2000, 0, 20000)
expect('Multi: tuition discount share ≈ 800', rMulti.updated[0].discount, 800)
expect('Multi: transport discount share = 400', rMulti.updated[1].discount, 400)
expect('Multi: exam discount share = 400', rMulti.updated[2].discount, 400)
expect('Multi: library discount share = 400', rMulti.updated[3].discount, 400)
const totalDisc = rMulti.updated.reduce((s, e) => s + e.discount, 0)
expect('Multi: total discount = 2000', totalDisc, 2000)
const totalPaid = rMulti.updated.reduce((s, e) => s + e.paid, 0)
expect('Multi: total paid = 20000', totalPaid, 20000)
// Tuition is fully paid (net = 10000 - 800 = 9200), all 9200 paid → paid
expect('Multi: tuition status paid', rMulti.updated[0].status, 'paid')
expect('Multi: transport status paid', rMulti.updated[1].status, 'paid')
expect('Multi: exam status paid', rMulti.updated[2].status, 'paid')
// Library receives 16000 - 9200 - 4600 - 4600 = 1600, net = 4600 → partial
expect('Multi: library paid = 1600', rMulti.updated[3].paid, 1600)
expect('Multi: library status partial', rMulti.updated[3].status, 'partial')
const totalDue2 = rMulti.updated.reduce(
  (s, e) => s + dueAmount(e.amount, e.discount, e.concession, e.fine, e.paid),
  0,
)
expect('Multi: total due = 3000', totalDue2, 3000)

header('distributeProportionally — rounding correctness')
const w = distributeProportionally([1, 1, 1], 10, () => 1)
expect('Equal split sums to 10', w.reduce((s, x) => s + x, 0), 10)
const w2 = distributeProportionally([1, 1, 1], 7, () => 1)
expect('7 split into 3 equal parts sums to 7', w2.reduce((s, x) => s + x, 0), 7)
const w3 = distributeProportionally(
  [{ w: 7 }, { w: 2 }, { w: 1 }],
  10,
  (i) => (i as { w: number }).w,
)
expect('Weighted 7/2/1 sums to 10', w3.reduce((s, x) => s + x, 0), 10)

header('deriveLedgerStatus')
expect('due', deriveLedgerStatus(100, 0, 0, 0, 0), 'due')
expect('partial', deriveLedgerStatus(100, 0, 0, 0, 50), 'partial')
expect('paid', deriveLedgerStatus(100, 0, 0, 0, 100), 'paid')
expect('overpaid', deriveLedgerStatus(100, 0, 0, 0, 101), 'overpaid')

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
