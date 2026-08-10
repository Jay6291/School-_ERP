import { useMemo, useState } from 'react'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { Modal, ConfirmDialog } from '@/components/Modal'
import { DataTable } from '@/components/DataTable'
import { useDB, useActiveSession, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { Field, FormSection, TextInput, Checkbox } from '@/components/Field'
import { uid, nowISO } from '@/utils/id'
import { store } from '@/store/db'
import type { FeeStructure, FeeStructureItem, DB } from '@/types'

interface Form {
  id?: string
  name: string
  description: string
  targetClassIds: string[]
  items: FeeStructureItem[]
  lateFinePerDay: number
  lateFineGraceDays: number
  active: boolean
}

const empty = (): Form => ({
  name: '',
  description: '',
  targetClassIds: [],
  items: [],
  lateFinePerDay: 5,
  lateFineGraceDays: 7,
  active: true,
})

export default function FeeStructuresPage() {
  const db = useDB()
  const active = useActiveSession()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()
  const [form, setForm] = useState<Form>(empty())
  const [open, setOpen] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [del, setDel] = useState<FeeStructure | null>(null)
  const [view, setView] = useState<FeeStructure | null>(null)
  const [search, setSearch] = useState('')

  const structures = useMemo(() => {
    if (!active) return []
    return db.feeStructures
      .filter((s) => s.sessionId === active.id)
      .filter((s) => (search ? s.name.toLowerCase().includes(search.toLowerCase()) : true))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [db.feeStructures, active, search])

  const sessionClasses = useMemo(
    () => (active ? db.classes.filter((c) => c.sessionId === active.id).sort((a, b) => a.order - b.order) : []),
    [db.classes, active],
  )

  function openCreate() {
    if (!active) {
      toast.push('No active session — set one in Sessions first.', 'error')
      return
    }
    setForm(empty())
    setErrors({})
    setOpen(true)
  }

  function openEdit(s: FeeStructure) {
    setForm({
      id: s.id,
      name: s.name,
      description: s.description ?? '',
      targetClassIds: [...s.targetClassIds],
      items: s.items.map((i) => ({ ...i })),
      lateFinePerDay: s.lateFinePerDay,
      lateFineGraceDays: s.lateFineGraceDays,
      active: s.active,
    })
    setErrors({})
    setOpen(true)
  }

  function validate(): boolean {
    const e: Record<string, string> = {}
    if (!form.name.trim()) e.name = 'Required'
    if (form.items.length === 0) e.items = 'Add at least one fee head'
    if (form.lateFinePerDay < 0) e.lateFinePerDay = 'Must be ≥ 0'
    if (form.lateFineGraceDays < 0) e.lateFineGraceDays = 'Must be ≥ 0'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  function save() {
    if (!active || !validate()) return
    if (form.id) {
      store.setState((s: DB) => ({
        ...s,
        feeStructures: s.feeStructures.map((s) => (s.id === form.id ? { ...s, ...form, updatedAt: nowISO() } : s)),
      }))
      audit.log(
        { action: 'update', entity: 'fee_structure', entityId: form.id, entityLabel: form.name, description: `Updated fee structure "${form.name}"` },
        user,
      )
      toast.push('Structure updated', 'success')
    } else {
      const id = uid('fs')
      store.setState((s: DB) => ({
        ...s,
        feeStructures: [
          ...s.feeStructures,
          {
            id,
            sessionId: active.id,
            ...form,
            createdAt: nowISO(),
            updatedAt: nowISO(),
          },
        ],
      }))
      audit.log(
        { action: 'create', entity: 'fee_structure', entityId: id, entityLabel: form.name, description: `Created fee structure "${form.name}"` },
        user,
      )
      toast.push('Structure created', 'success')
    }
    setOpen(false)
  }

  function handleDelete() {
    if (!del) return
    const inAssignments = db.feeAssignments.filter((a) => a.structureId === del.id).length
    const inLedger = db.feeLedger.filter((l) => l.structureId === del.id).length
    if (inAssignments || inLedger) {
      toast.push(
        `Cannot delete — used in ${inAssignments} assignment(s) and ${inLedger} ledger entry(ies).`,
        'error',
      )
      return
    }
    store.setState((s: DB) => ({ ...s, feeStructures: s.feeStructures.filter((x) => x.id !== del.id) }))
    audit.log(
      { action: 'delete', entity: 'fee_structure', entityId: del.id, entityLabel: del.name, description: `Deleted fee structure "${del.name}"` },
      user,
    )
    toast.push('Structure deleted', 'success')
  }

  function addItem() {
    const available = db.feeHeads.filter((h) => h.active && !form.items.some((i) => i.feeHeadId === h.id))
    if (available.length === 0) {
      toast.push('All fee heads already added.', 'warning')
      return
    }
    setForm((p) => ({
      ...p,
      items: [...p.items, { feeHeadId: available[0].id, amount: available[0].defaultAmount, dueDay: 10 }],
    }))
  }

  function updateItem(idx: number, patch: Partial<FeeStructureItem>) {
    setForm((p) => ({
      ...p,
      items: p.items.map((it, i) => (i === idx ? { ...it, ...patch } : it)),
    }))
  }

  function removeItem(idx: number) {
    setForm((p) => ({ ...p, items: p.items.filter((_, i) => i !== idx) }))
  }

  function toggleClass(cid: string) {
    setForm((p) => ({
      ...p,
      targetClassIds: p.targetClassIds.includes(cid)
        ? p.targetClassIds.filter((x) => x !== cid)
        : [...p.targetClassIds, cid],
    }))
  }

  function structureTotal(s: FeeStructure): number {
    return s.items.reduce((sum, i) => sum + i.amount, 0)
  }

  return (
    <Layout
      title="Fee Structures"
      subtitle="Bundle of fee heads with amounts. Structures are then assigned to classes or individual students."
      actions={
        <button className="btn-primary" onClick={openCreate} disabled={!active}>
          <Icon.Plus /> New Structure
        </button>
      }
    >
      <div className="card mb-4 card-pad">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[200px]">
            <label className="label">Search</label>
            <div className="relative">
              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400"><Icon.Search /></span>
              <input className="input pl-8" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Structure name…" />
            </div>
          </div>
          <div className="text-xs text-slate-500">{structures.length} structure(s) in {active?.name ?? '—'}</div>
        </div>
      </div>

      <div className="card card-pad">
        <DataTable
          rows={structures}
          columns={[
            { key: 'name', header: 'Structure', render: (s) => (
              <div>
                <div className="font-medium">{s.name}</div>
                {s.description && <div className="text-xs text-slate-500">{s.description}</div>}
              </div>
            ) },
            { key: 'classes', header: 'Target Classes', render: (s) => (
              <div className="flex flex-wrap gap-1">
                {s.targetClassIds.length === 0 ? (
                  <span className="text-slate-400">Individual only</span>
                ) : (
                  s.targetClassIds.map((cid) => {
                    const c = db.classes.find((x) => x.id === cid)
                    return c ? <span key={cid} className="badge-blue">{c.name}</span> : null
                  })
                )}
              </div>
            ) },
            { key: 'items', header: 'Heads', width: '80px', render: (s) => s.items.length },
            { key: 'total', header: 'Per-cycle Total', render: (s) => (
              <span className="font-mono">₹ {structureTotal(s).toLocaleString('en-IN')}</span>
            ) },
            { key: 'fine', header: 'Late Fine', render: (s) => (
              <span className="text-xs text-slate-600">₹ {s.lateFinePerDay}/day after {s.lateFineGraceDays} days</span>
            ) },
            { key: 'state', header: 'State', width: '110px', render: (s) => s.active ? <span className="badge-green">Active</span> : <span className="badge-amber">Inactive</span> },
            { key: 'actions', header: 'Actions', width: '200px', render: (s) => (
              <div className="flex flex-wrap gap-1">
                <button className="btn-secondary btn-sm" onClick={() => setView(s)}><Icon.Eye /></button>
                <button className="btn-secondary btn-sm" onClick={() => openEdit(s)}><Icon.Edit /></button>
                <button className="btn-danger btn-sm" onClick={() => setDel(s)}><Icon.Trash /></button>
              </div>
            ) },
          ]}
          empty={
            <div className="text-center py-6">
              <p className="text-sm text-slate-500 mb-3">No fee structures yet for this session.</p>
              <button className="btn-primary" onClick={openCreate}><Icon.Plus /> Add first structure</button>
            </div>
          }
        />
      </div>

      {/* View modal */}
      <Modal open={!!view} onClose={() => setView(null)} title={view?.name ?? ''} description={view?.description} size="lg"
        footer={<button className="btn-secondary" onClick={() => setView(null)}>Close</button>}>
        {view && (
          <div className="space-y-3 text-sm">
            <div className="rounded border border-slate-200">
              <table className="table">
                <thead>
                  <tr><th>Fee Head</th><th>Amount</th><th>Due day</th></tr>
                </thead>
                <tbody>
                  {view.items.map((i) => {
                    const head = db.feeHeads.find((h) => h.id === i.feeHeadId)
                    return (
                      <tr key={i.feeHeadId}>
                        <td>{head?.name ?? '—'}</td>
                        <td className="font-mono">₹ {i.amount.toLocaleString('en-IN')}</td>
                        <td>{i.dueDay ?? '—'}</td>
                      </tr>
                    )
                  })}
                  <tr className="bg-slate-50 font-semibold">
                    <td>Total</td>
                    <td className="font-mono">₹ {structureTotal(view).toLocaleString('en-IN')}</td>
                    <td></td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="text-xs text-slate-500">
              Late fine: ₹ {view.lateFinePerDay}/day after {view.lateFineGraceDays} days grace.
            </div>
          </div>
        )}
      </Modal>

      {/* Form modal */}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={form.id ? 'Edit Fee Structure' : 'New Fee Structure'}
        size="full"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={save}>{form.id ? 'Update' : 'Create'}</button>
          </>
        }
      >
        <FormSection title="Structure details">
          <Field label="Name" required error={errors.name} htmlFor="sname">
            <TextInput id="sname" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Primary Monthly" />
          </Field>
          <Field label="Late fine per day (₹)" error={errors.lateFinePerDay} htmlFor="lfd">
            <TextInput id="lfd" type="number" min={0} value={form.lateFinePerDay} onChange={(e) => setForm({ ...form, lateFinePerDay: Number(e.target.value) })} />
          </Field>
          <Field label="Grace period (days)" error={errors.lateFineGraceDays} htmlFor="lfg">
            <TextInput id="lfg" type="number" min={0} value={form.lateFineGraceDays} onChange={(e) => setForm({ ...form, lateFineGraceDays: Number(e.target.value) })} />
          </Field>
          <Field label="Active" htmlFor="sa">
            <Checkbox label="Structure is active" checked={form.active} onChange={(v) => setForm({ ...form, active: v })} />
          </Field>
          <div className="md:col-span-2">
            <Field label="Description">
              <textarea className="input min-h-[60px]" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
          </div>
        </FormSection>

        <div className="form-section">
          <div className="flex items-center justify-between mb-3">
            <div className="form-section-title"><Icon.Book /> Fee heads in this structure</div>
            <button type="button" className="btn-secondary btn-sm" onClick={addItem}>
              <Icon.Plus /> Add fee head
            </button>
          </div>
          {errors.items && <p className="text-xs text-rose-600 mb-2">{errors.items}</p>}
          {form.items.length === 0 ? (
            <p className="text-xs text-slate-500">No fee heads yet. Add at least one.</p>
          ) : (
            <div className="space-y-2">
              {form.items.map((it, idx) => {
                const head = db.feeHeads.find((h) => h.id === it.feeHeadId)
                return (
                  <div key={it.feeHeadId} className="rounded border border-slate-200 p-2 grid grid-cols-1 md:grid-cols-7 gap-2 items-end">
                    <div className="md:col-span-3">
                      <label className="label">Fee head</label>
                      <select className="input" value={it.feeHeadId} onChange={(e) => updateItem(idx, { feeHeadId: e.target.value })}>
                        {db.feeHeads.filter((h) => h.active).map((h) => (
                          <option key={h.id} value={h.id}>{h.name} ({h.code})</option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <label className="label">Amount (₹)</label>
                      <input className="input" type="number" min={0} value={it.amount} onChange={(e) => updateItem(idx, { amount: Number(e.target.value) })} />
                    </div>
                    <div>
                      <label className="label">Due day</label>
                      <input className="input" type="number" min={1} max={28} value={it.dueDay ?? ''} onChange={(e) => updateItem(idx, { dueDay: e.target.value === '' ? undefined : Number(e.target.value) })} />
                    </div>
                    <div className="md:col-span-1 text-xs text-slate-500">
                      {head ? `Default: ₹ ${head.defaultAmount.toLocaleString('en-IN')}` : ''}
                    </div>
                    <div className="md:col-span-7 -mt-1 flex justify-end">
                      <button type="button" className="btn-ghost btn-sm text-rose-600" onClick={() => removeItem(idx)}>
                        <Icon.Trash /> Remove
                      </button>
                    </div>
                  </div>
                )
              })}
              <div className="text-right text-sm font-semibold text-slate-700">
                Per-cycle total: ₹ {form.items.reduce((s, i) => s + i.amount, 0).toLocaleString('en-IN')}
              </div>
            </div>
          )}
        </div>

        <div className="form-section">
          <div className="form-section-title"><Icon.Class /> Target classes</div>
          <p className="text-xs text-slate-500 mb-2">Leave empty if this structure is only for individual student assignment.</p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            {sessionClasses.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.targetClassIds.includes(c.id)}
                  onChange={() => toggleClass(c.id)}
                  className="h-4 w-4 rounded border-slate-300 text-brand-600"
                />
                {c.name} {c.level && <span className="text-xs text-slate-500">({c.level})</span>}
              </label>
            ))}
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!del}
        onClose={() => setDel(null)}
        onConfirm={handleDelete}
        title="Delete fee structure?"
        message={`"${del?.name}" will be removed. Only allowed when no assignment or ledger references it.`}
        danger
        confirmText="Delete"
      />
    </Layout>
  )
}
