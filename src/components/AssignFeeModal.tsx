// =====================================================
// AssignFeeModal
//
// Assign one or more fee heads directly to a student for a
// specific academic session + billing month. Each selected
// fee head creates (or updates) a FeeLedgerEntry, which is
// what the Collect Fee screen reads from.
//
// Safety:
//   - Duplicate (same student + fee head + month) is blocked.
//   - All monetary values are integer ₹ (no decimals).
//   - Discount + fine are folded into the per-entry ledger
//     row, and net payable = amount + fine - discount.
// =====================================================

import { useEffect, useMemo, useState } from 'react'
import { Modal } from './Modal'
import { Field, TextInput, Select, FormSection } from './Field'
import { useDB, useActiveSession, useAudit, useAuth } from '@/store/useDB'
import { useToast } from './Toast'
import { Icon } from './Icons'
import { fullName } from '@/utils/format'
import { uid, nowISO } from '@/utils/id'
import { store } from '@/store/db'
import {
  toINR,
  netPayable,
  monthLabelsForSession,
  currentBillingMonthForSession,
  billingMonthLabel,
  isDuplicateAssignment,
} from '@/utils/fee'
import type { DB, FeeLedgerEntry, FeeHead } from '@/types'

interface LineItem {
  feeHeadId: string
  amount: number
  discount: number
  fine: number
  /** yyyy-mm-dd */
  dueDate: string
}

interface Props {
  open: boolean
  onClose: () => void
  /** Required — the student receiving the assignment */
  studentId: string
  /** Optional — open the modal pre-configured for an existing ledger entry (edit mode) */
  editingEntryId?: string
}

function defaultDueDate(billingMonth: string): string {
  // Default due day = 10 of the billing month
  return `${billingMonth}-10`
}

function headName(db: DB, id: string): string {
  return db.feeHeads.find((h) => h.id === id)?.name ?? 'Fee'
}

export function AssignFeeModal({ open, onClose, studentId, editingEntryId }: Props) {
  const db = useDB()
  const activeSession = useActiveSession()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()

  const student = useMemo(
    () => db.students.find((s) => s.id === studentId) ?? null,
    [db.students, studentId],
  )

  const editingEntry = useMemo(
    () => (editingEntryId ? db.feeLedger.find((l) => l.id === editingEntryId) ?? null : null),
    [db.feeLedger, editingEntryId],
  )

  const [sessionId, setSessionId] = useState<string>(editingEntry?.sessionId ?? activeSession?.id ?? '')
  const [billingMonth, setBillingMonth] = useState<string>(
    editingEntry?.billingMonth ??
      (activeSession ? currentBillingMonthForSession(activeSession, db.settings.sessionStartMonth) : ''),
  )
  const [items, setItems] = useState<LineItem[]>([])
  const [pickerOpen, setPickerOpen] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})

  // Re-init when modal opens
  useEffect(() => {
    if (!open) return
    setErrors({})
    if (editingEntry) {
      setSessionId(editingEntry.sessionId)
      setBillingMonth(editingEntry.billingMonth)
      setItems([
        {
          feeHeadId: editingEntry.feeHeadId,
          amount: toINR(editingEntry.amount),
          discount: toINR(editingEntry.discount),
          fine: toINR(editingEntry.fine),
          dueDate: editingEntry.dueDate,
        },
      ])
    } else {
      setSessionId(activeSession?.id ?? db.sessions[0]?.id ?? '')
      setBillingMonth(
        activeSession
          ? currentBillingMonthForSession(activeSession, db.settings.sessionStartMonth)
          : '',
      )
      setItems([])
    }
    setPickerOpen(false)
  }, [open, editingEntry, activeSession, db.sessions, db.settings.sessionStartMonth])

  const session = useMemo(
    () => db.sessions.find((s) => s.id === sessionId) ?? null,
    [db.sessions, sessionId],
  )

  const monthOptions = useMemo(
    () => (session ? monthLabelsForSession(session, db.settings.sessionStartMonth) : []),
    [session, db.settings.sessionStartMonth],
  )

  const activeFeeHeads = useMemo(
    () => db.feeHeads.filter((h) => h.active).sort((a, b) => a.name.localeCompare(b.name)),
    [db.feeHeads],
  )

  // Heads already used in items
  const usedHeadIds = useMemo(() => new Set(items.map((i) => i.feeHeadId)), [items])

  // Available heads to pick from
  const availableHeads = useMemo(
    () => activeFeeHeads.filter((h) => !usedHeadIds.has(h.id)),
    [activeFeeHeads, usedHeadIds],
  )

  // Duplicates against existing ledger
  const duplicateSet = useMemo(() => {
    const set = new Set<string>()
    if (!student) return set
    items.forEach((i) => {
      if (
        isDuplicateAssignment(
          db,
          student.id,
          sessionId,
          i.feeHeadId,
          billingMonth,
          editingEntry?.id,
        )
      ) {
        set.add(i.feeHeadId)
      }
    })
    return set
  }, [db, student, sessionId, billingMonth, items, editingEntry?.id])

  const totals = useMemo(() => {
    let amount = 0
    let discount = 0
    let fine = 0
    items.forEach((i) => {
      amount += toINR(i.amount)
      discount += toINR(i.discount)
      fine += toINR(i.fine)
    })
    return { amount, discount, fine, net: netPayable(amount, discount, 0, fine) }
  }, [items])

  function addHead(head: FeeHead) {
    if (usedHeadIds.has(head.id)) return
    const newItem: LineItem = {
      feeHeadId: head.id,
      amount: toINR(head.defaultAmount),
      discount: 0,
      fine: 0,
      dueDate: defaultDueDate(billingMonth),
    }
    setItems((p) => [...p, newItem])
    setPickerOpen(false)
  }

  function removeItem(idx: number) {
    setItems((p) => p.filter((_, i) => i !== idx))
  }

  function updateItem(idx: number, patch: Partial<LineItem>) {
    setItems((p) => p.map((it, i) => (i === idx ? { ...it, ...patch } : it)))
  }

  function validate(): boolean {
    const e: Record<string, string> = {}
    if (!sessionId) e.session = 'Select a session'
    if (!billingMonth) e.billingMonth = 'Pick a month'
    if (items.length === 0) e.items = 'Add at least one fee head'
    if (session && !monthOptions.includes(billingMonth)) e.billingMonth = 'Month outside session range'
    items.forEach((i, idx) => {
      if (toINR(i.amount) < 0) e[`amount-${idx}`] = 'Must be ≥ 0'
      if (toINR(i.discount) < 0) e[`discount-${idx}`] = 'Must be ≥ 0'
      if (toINR(i.fine) < 0) e[`fine-${idx}`] = 'Must be ≥ 0'
      if (i.discount > i.amount) e[`discount-${idx}`] = 'Discount cannot exceed amount'
    })
    if (duplicateSet.size > 0) e.duplicate = 'One or more fee heads already assigned for this month'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  function save() {
    if (!validate() || !student || !session) return

    if (editingEntry) {
      // Update the existing entry (only safe if paid === 0)
      if (toINR(editingEntry.paid) > 0) {
        toast.push('Cannot edit — payments already exist on this entry.', 'error')
        return
      }
      const item = items[0]
      const amount = toINR(item.amount)
      const discount = Math.min(toINR(item.discount), amount)
      const fine = toINR(item.fine)
      const net = netPayable(amount, discount, 0, fine)
      const paid = toINR(editingEntry.paid)
      const status = paid === 0 ? 'due' : paid >= net ? (paid > net ? 'overpaid' : 'paid') : 'partial'
      store.setState((s: DB) => ({
        ...s,
        feeLedger: s.feeLedger.map((l) =>
          l.id === editingEntry.id
            ? {
                ...l,
                sessionId,
                billingMonth,
                feeHeadId: item.feeHeadId,
                description: `${headName(s, item.feeHeadId)} — ${billingMonthLabel(billingMonth)}`,
                amount,
                discount,
                fine,
                dueDate: item.dueDate,
                status,
                updatedAt: nowISO(),
              }
            : l,
        ),
      }))
      audit.log(
        {
          action: 'update',
          entity: 'fee_ledger',
          entityId: editingEntry.id,
          entityLabel: student.admissionNo,
          description: `Updated fee assignment for ${fullName(student)} (${billingMonthLabel(billingMonth)})`,
        },
        user,
      )
      toast.push('Assignment updated', 'success')
    } else {
      // Create new entries
      const newEntries: FeeLedgerEntry[] = items.map((i) => {
        const amount = toINR(i.amount)
        const discount = Math.min(toINR(i.discount), amount)
        const fine = toINR(i.fine)
        return {
          id: uid('fl'),
          sessionId,
          studentId: student.id,
          feeHeadId: i.feeHeadId,
          billingMonth,
          description: `${headName(db, i.feeHeadId)} — ${billingMonthLabel(billingMonth)}`,
          amount,
          discount,
          concession: 0,
          fine,
          paid: 0,
          status: 'due',
          dueDate: i.dueDate,
          createdAt: nowISO(),
          updatedAt: nowISO(),
        }
      })
      store.setState((s: DB) => ({ ...s, feeLedger: [...s.feeLedger, ...newEntries] }))
      audit.log(
        {
          action: 'create',
          entity: 'fee_ledger',
          entityLabel: student.admissionNo,
          description: `Assigned ${newEntries.length} fee head(s) to ${fullName(student)} for ${billingMonthLabel(billingMonth)}`,
        },
        user,
      )
      toast.push(
        newEntries.length === 1
          ? 'Fee assigned'
          : `${newEntries.length} fees assigned`,
        'success',
      )
    }
    onClose()
  }

  if (!student) {
    return (
      <Modal open={open} onClose={onClose} title="Assign Fee" size="md">
        <p className="text-sm text-slate-500">Student not found.</p>
      </Modal>
    )
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingEntry ? 'Edit Assigned Fee' : `Assign Fee — ${fullName(student)}`}
      description={
        editingEntry
          ? `Edit the fee entry for ${billingMonthLabel(editingEntry.billingMonth)}`
          : `${student.admissionNo} · pick session, month and fee heads to assign`
      }
      size="full"
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn-primary"
            onClick={save}
            disabled={items.length === 0 || duplicateSet.size > 0}
          >
            <Icon.Check />{' '}
            {editingEntry
              ? 'Update Assignment'
              : `Assign ${items.length || ''} Fee${items.length === 1 ? '' : 's'}`}
          </button>
        </>
      }
    >
      {/* Session / Month */}
      <FormSection title="Billing period" icon={<Icon.Session />}>
        <Field label="Academic session" required error={errors.session} htmlFor="as-session">
          <Select
            id="as-session"
            value={sessionId}
            onChange={(e) => {
              setSessionId(e.target.value)
              const next = db.sessions.find((s) => s.id === e.target.value)
              if (next) {
                const months = monthLabelsForSession(next, db.settings.sessionStartMonth)
                if (!months.includes(billingMonth)) setBillingMonth(months[months.length - 1] ?? '')
              }
            }}
          >
            <option value="">Select session</option>
            {db.sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Billing month" required error={errors.billingMonth} htmlFor="as-month">
          <Select
            id="as-month"
            value={billingMonth}
            onChange={(e) => {
              setBillingMonth(e.target.value)
              setItems((p) =>
                p.map((it) => ({
                  ...it,
                  dueDate: it.dueDate.startsWith(e.target.value)
                    ? it.dueDate
                    : defaultDueDate(e.target.value),
                })),
              )
            }}
            disabled={!session}
          >
            <option value="">Select month</option>
            {monthOptions.map((m) => (
              <option key={m} value={m}>
                {billingMonthLabel(m)}
              </option>
            ))}
          </Select>
        </Field>
      </FormSection>

      {/* Fee head list */}
      <div className="form-section mt-4">
        <div className="flex items-center justify-between mb-3">
          <div className="form-section-title">
            <Icon.Book /> Fee heads to assign
          </div>
          {!editingEntry && (
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => setPickerOpen((p) => !p)}
              disabled={availableHeads.length === 0}
            >
              <Icon.Plus /> {pickerOpen ? 'Close picker' : 'Add fee head'}
            </button>
          )}
        </div>
        {errors.items && <p className="text-xs text-rose-600 mb-2">{errors.items}</p>}
        {errors.duplicate && (
          <p className="text-xs text-rose-600 mb-2">
            One or more fee heads are already assigned to this student for{' '}
            {billingMonthLabel(billingMonth)}. Remove the duplicate to continue.
          </p>
        )}

        {pickerOpen && !editingEntry && (
          <div className="mb-3 rounded border border-slate-200 bg-slate-50/50 p-2 max-h-60 overflow-y-auto">
            <div className="text-xs text-slate-500 mb-1 px-1">
              {availableHeads.length} available
            </div>
            {availableHeads.length === 0 ? (
              <p className="text-xs text-slate-500 px-1">All fee heads already added.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {availableHeads.map((h) => (
                  <li
                    key={h.id}
                    className="flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-white cursor-pointer"
                    onClick={() => addHead(h)}
                  >
                    <div>
                      <div className="text-sm font-medium">{h.name}</div>
                      <div className="text-[10px] text-slate-500">
                        {h.code} · {h.category} · default ₹ {h.defaultAmount.toLocaleString('en-IN')}
                      </div>
                    </div>
                    <Icon.Plus />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {items.length === 0 ? (
          <p className="text-xs text-slate-500">No fee heads yet. Click "Add fee head" to start.</p>
        ) : (
          <div className="space-y-2">
            {items.map((it, idx) => {
              const head = db.feeHeads.find((h) => h.id === it.feeHeadId)
              const net = netPayable(it.amount, it.discount, 0, it.fine)
              const isDup = duplicateSet.has(it.feeHeadId)
              return (
                <div
                  key={`${it.feeHeadId}-${idx}`}
                  className={
                    'rounded border p-2 ' +
                    (isDup
                      ? 'border-rose-200 bg-rose-50/40'
                      : 'border-slate-200 bg-white')
                  }
                >
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end">
                    <div className="md:col-span-3">
                      <label className="label">Fee head</label>
                      <Select
                        value={it.feeHeadId}
                        onChange={(e) => updateItem(idx, { feeHeadId: e.target.value })}
                        disabled={!!editingEntry}
                      >
                        {activeFeeHeads.map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="md:col-span-2">
                      <label className="label">Amount (₹)</label>
                      <TextInput
                        type="number"
                        min={0}
                        step={1}
                        value={it.amount}
                        onChange={(e) => updateItem(idx, { amount: toINR(e.target.value) })}
                        className={
                          errors[`amount-${idx}`] || errors[`discount-${idx}`]
                            ? 'input-error'
                            : undefined
                        }
                      />
                      {(errors[`amount-${idx}`] || errors[`discount-${idx}`]) && (
                        <p className="mt-1 text-xs text-rose-600">
                          {errors[`amount-${idx}`] || errors[`discount-${idx}`]}
                        </p>
                      )}
                    </div>
                    <div className="md:col-span-2">
                      <label className="label">Discount (₹)</label>
                      <TextInput
                        type="number"
                        min={0}
                        step={1}
                        value={it.discount}
                        onChange={(e) => updateItem(idx, { discount: toINR(e.target.value) })}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="label">Fine (₹)</label>
                      <TextInput
                        type="number"
                        min={0}
                        step={1}
                        value={it.fine}
                        onChange={(e) => updateItem(idx, { fine: toINR(e.target.value) })}
                        className={errors[`fine-${idx}`] ? 'input-error' : undefined}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="label">Due date</label>
                      <TextInput
                        type="date"
                        value={it.dueDate}
                        onChange={(e) => updateItem(idx, { dueDate: e.target.value })}
                      />
                    </div>
                    <div className="md:col-span-1 flex justify-end">
                      {!editingEntry && (
                        <button
                          type="button"
                          className="btn-ghost btn-sm text-rose-600"
                          onClick={() => removeItem(idx)}
                          title="Remove"
                        >
                          <Icon.Trash />
                        </button>
                      )}
                    </div>
                    <div className="md:col-span-12 -mt-1 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="text-slate-500">
                        {head?.code} · {head?.category} · {head?.frequency.replace('_', ' ')}
                      </div>
                      <div className="font-mono">
                        Net payable:{' '}
                        <span className="font-semibold text-slate-800">
                          ₹ {net.toLocaleString('en-IN')}
                        </span>
                        {it.discount > 0 && (
                          <span className="text-emerald-700 ml-2">
                            (−₹ {it.discount.toLocaleString('en-IN')})
                          </span>
                        )}
                        {it.fine > 0 && (
                          <span className="text-rose-700 ml-2">
                            (+₹ {it.fine.toLocaleString('en-IN')})
                          </span>
                        )}
                      </div>
                    </div>
                    {isDup && (
                      <div className="md:col-span-12 text-xs text-rose-700">
                        ⚠ A ledger entry already exists for this fee head + month. Remove or pick a different month.
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Totals */}
      {items.length > 0 && (
        <div className="mt-3 rounded border border-slate-200 bg-slate-50/60 p-3 grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
          <Tile label="Total assigned" value={`₹ ${totals.amount.toLocaleString('en-IN')}`} />
          <Tile
            label="Total discount"
            value={totals.discount > 0 ? `−₹ ${totals.discount.toLocaleString('en-IN')}` : '—'}
            accent="text-emerald-700"
          />
          <Tile
            label="Total fine"
            value={totals.fine > 0 ? `+₹ ${totals.fine.toLocaleString('en-IN')}` : '—'}
            accent="text-rose-700"
          />
          <Tile
            label="Net payable"
            value={`₹ ${totals.net.toLocaleString('en-IN')}`}
            accent="text-brand-700"
          />
        </div>
      )}

      <p className="text-[11px] text-slate-500 mt-3">
        Tip: amounts are stored as whole rupees (no decimals). After assigning, the student can
        pay these fees from <strong>Collect Fee</strong>. Partial payments are supported and
        dues are reduced automatically.
      </p>
    </Modal>
  )
}

function Tile({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div>
      <div className="text-[10px] uppercase text-slate-500">{label}</div>
      <div className={'font-semibold ' + (accent ?? 'text-slate-800')}>{value}</div>
    </div>
  )
}
