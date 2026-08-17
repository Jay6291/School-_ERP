import { useState } from 'react'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { useDB, useActiveSession, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { Field } from '@/components/Field'
import { uid, nowISO } from '@/utils/id'
import { store } from '@/store/db'
import type { DB, FeeLedgerEntry } from '@/types'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export default function GenerateLedgerPage() {
  const db = useDB()
  const active = useActiveSession()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()
  const now = new Date()
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [year, setYear] = useState(now.getFullYear())
  const [busy, setBusy] = useState(false)

  function eligibleStudents() {
    if (!active) return []
    return db.students.filter((s) => s.sessionId === active.id && s.status === 'active')
  }

  function assignmentsForStudent(studentId: string) {
    if (!active) return []
    return db.feeAssignments.filter(
      (a) =>
        a.sessionId === active!.id &&
        a.active &&
        (a.scope === 'student' ? a.studentId === studentId : true),
    )
  }

  function shouldGenerateMonth(head: { frequency: string }, targetMonth: number): boolean {
    if (head.frequency === 'one_time') return false
    if (head.frequency === 'monthly') return true
    if (head.frequency === 'quarterly') return [1, 4, 7, 10].includes(targetMonth)
    if (head.frequency === 'half_yearly') return [4, 10].includes(targetMonth)
    if (head.frequency === 'annual') return [4].includes(targetMonth)
    return false
  }

  async function run() {
    if (!active) {
      toast.push('No active session.', 'error')
      return
    }
    if (busy) return
    setBusy(true)
    const billingMonth = `${year}-${String(month).padStart(2, '0')}`
    const existingKey = new Set(
      db.feeLedger
        .filter((l) => l.sessionId === active.id && l.billingMonth === billingMonth)
        .map((l) => `${l.studentId}__${l.feeHeadId}`),
    )

    const newEntries: FeeLedgerEntry[] = []
    const students = eligibleStudents()
    let count = 0
    for (const stu of students) {
      const cls = db.classes.find((c) => c.id === stu.classId)
      if (!cls) continue
      // Find applicable assignments
      const structures: { structureId: string; effectiveFromMonth: number }[] = []
      // Class-level
      db.feeAssignments
        .filter((a) => a.sessionId === active.id && a.active && a.scope === 'class' && a.classId === cls.id)
        .forEach((a) => structures.push({ structureId: a.structureId, effectiveFromMonth: a.effectiveFromMonth }))
      // Section-level
      db.feeAssignments
        .filter((a) => a.sessionId === active.id && a.active && a.scope === 'section' && a.classId === cls.id && a.sectionId === stu.sectionId)
        .forEach((a) => structures.push({ structureId: a.structureId, effectiveFromMonth: a.effectiveFromMonth }))
      // Student-level
      assignmentsForStudent(stu.id)
        .filter((a) => a.scope === 'student')
        .forEach((a) => structures.push({ structureId: a.structureId, effectiveFromMonth: a.effectiveFromMonth }))

      // Deduplicate
      const seen = new Set<string>()
      const unique = structures.filter((s) => {
        if (seen.has(s.structureId)) return false
        seen.add(s.structureId)
        return true
      })

      for (const { structureId, effectiveFromMonth } of unique) {
        if (month < effectiveFromMonth) continue
        const structure = db.feeStructures.find((x) => x.id === structureId)
        if (!structure) continue
        for (const item of structure.items) {
          const head = db.feeHeads.find((h) => h.id === item.feeHeadId)
          if (!head) continue
          if (!shouldGenerateMonth(head, month)) continue
          const key = `${stu.id}__${head.id}`
          if (existingKey.has(key)) continue
          existingKey.add(key)

          // Apply discount if exists for this student.
          // Convention (v4+): `entry.amount` is the GROSS assigned fee;
          // `entry.discount` is the discount applied. We do NOT mutate
          // `amount` to net — Net Payable is computed as
          // `amount - discount + fine` at read time.
          const discount = db.feeDiscounts.find(
            (d) =>
              d.studentId === stu.id &&
              d.sessionId === active.id &&
              d.active &&
              (d.feeHeadId == null || d.feeHeadId === head.id),
          )
          let grossAmount = item.amount
          let discountAmt = 0
          if (discount) {
            if (discount.percent) {
              discountAmt = Math.round((item.amount * discount.percent) / 100)
              discountAmt = Math.min(discountAmt, item.amount)
            } else if (discount.amount) {
              discountAmt = Math.min(item.amount, discount.amount)
            }
          }
          const dueDay = Math.min(Math.max(1, item.dueDay ?? 10), 28)
          newEntries.push({
            id: uid('fl'),
            sessionId: active.id,
            studentId: stu.id,
            feeHeadId: head.id,
            structureId: structure.id,
            billingMonth,
            description: `${head.name} — ${MONTHS[month - 1]} ${year}`,
            amount: grossAmount,
            discount: discountAmt,
            concession: 0,
            fine: 0,
            paid: 0,
            status: 'due',
            dueDate: `${billingMonth}-${String(dueDay).padStart(2, '0')}`,
            createdAt: nowISO(),
            updatedAt: nowISO(),
          })
          count++
        }
      }
    }

    if (newEntries.length === 0) {
      toast.push(`No new entries to generate for ${MONTHS[month - 1]} ${year} (all already exist or no assignments).`, 'info')
      setBusy(false)
      return
    }

    store.setState((s: DB) => ({ ...s, feeLedger: [...s.feeLedger, ...newEntries] }))
    audit.log(
      {
        action: 'create',
        entity: 'fee_ledger',
        entityLabel: billingMonth,
        description: `Generated ${count} ledger entries for ${MONTHS[month - 1]} ${year}`,
      },
      user,
    )
    toast.push(`Generated ${count} new ledger entries for ${MONTHS[month - 1]} ${year}`, 'success')
    setBusy(false)
  }

  const years = [year - 1, year, year + 1]
  const eligibleCount = eligibleStudents().length
  const existingForMonth = active
    ? db.feeLedger.filter((l) => l.sessionId === active.id && l.billingMonth === `${year}-${String(month).padStart(2, '0')}`).length
    : 0

  return (
    <Layout
      title="Generate Fee Ledger"
      subtitle="Auto-create monthly dues for all assigned students. Skips entries that already exist."
      actions={
        <button className="btn-primary" onClick={run} disabled={busy || !active}>
          <Icon.Refresh /> {busy ? 'Generating…' : 'Generate'}
        </button>
      }
    >
      <div className="card card-pad max-w-2xl space-y-3">
        <p className="text-sm text-slate-600">
          Pick a billing month. The system will:
        </p>
        <ul className="text-sm text-slate-600 list-disc ml-5 space-y-1">
          <li>Find all active students in the active session</li>
          <li>Apply all matching class / section / student fee assignments</li>
          <li>Generate ledger entries per fee head based on its frequency (monthly, quarterly, half-yearly, annual)</li>
          <li>Apply any active student discounts automatically</li>
          <li>Skip months that already have ledger entries for the same fee head (safe to re-run)</li>
        </ul>
        <div className="grid grid-cols-2 gap-3 pt-2">
          <Field label="Billing month" htmlFor="m">
            <select id="m" className="input" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>{m}</option>
              ))}
            </select>
          </Field>
          <Field label="Year" htmlFor="y">
            <select id="y" className="input" value={year} onChange={(e) => setYear(Number(e.target.value))}>
              {years.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </Field>
        </div>
        <div className="rounded border border-slate-200 bg-slate-50 p-3 text-sm space-y-1">
          <div><span className="text-slate-500">Active session:</span> <span className="font-medium">{active?.name ?? '—'}</span></div>
          <div><span className="text-slate-500">Eligible students:</span> <span className="font-medium">{eligibleCount}</span></div>
          <div><span className="text-slate-500">Existing entries for this month:</span> <span className="font-medium">{existingForMonth}</span></div>
          <div><span className="text-slate-500">Total fee structures:</span> <span className="font-medium">{active ? db.feeStructures.filter((s) => s.sessionId === active.id).length : 0}</span></div>
          <div><span className="text-slate-500">Total assignments:</span> <span className="font-medium">{active ? db.feeAssignments.filter((a) => a.sessionId === active.id).length : 0}</span></div>
        </div>
        <div className="rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          <strong>Tip:</strong> Run this at the start of each month (e.g. 1st April for new session). It's safe to re-run — already-generated entries are skipped.
        </div>
      </div>
    </Layout>
  )
}
