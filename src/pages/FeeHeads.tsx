import { useMemo, useState } from 'react'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { Modal, ConfirmDialog } from '@/components/Modal'
import { DataTable } from '@/components/DataTable'
import { useDB, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { Field, FormSection, TextInput, Checkbox } from '@/components/Field'
import { uid, nowISO } from '@/utils/id'
import { store } from '@/store/db'
import type { FeeHead, FeeCategory, FeeFrequency, FeeTaxType, DB } from '@/types'

interface Form {
  id?: string
  name: string
  code: string
  category: FeeCategory
  description: string
  frequency: FeeFrequency
  defaultAmount: number
  taxType: FeeTaxType
  taxPercent: number
  refundable: boolean
  active: boolean
}

const empty: Form = {
  name: '',
  code: '',
  category: 'tuition',
  description: '',
  frequency: 'monthly',
  defaultAmount: 0,
  taxType: 'none',
  taxPercent: 0,
  refundable: true,
  active: true,
}

const CATEGORIES: { value: FeeCategory; label: string }[] = [
  { value: 'tuition', label: 'Tuition' },
  { value: 'admission', label: 'Admission' },
  { value: 'exam', label: 'Examination' },
  { value: 'lab', label: 'Lab' },
  { value: 'library', label: 'Library' },
  { value: 'sports', label: 'Sports' },
  { value: 'transport', label: 'Transport' },
  { value: 'hostel', label: 'Hostel' },
  { value: 'computer', label: 'Computer' },
  { value: 'activity', label: 'Activity' },
  { value: 'development', label: 'Development' },
  { value: 'misc', label: 'Misc' },
]

const FREQUENCIES: { value: FeeFrequency; label: string }[] = [
  { value: 'one_time', label: 'One-time' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'half_yearly', label: 'Half-yearly' },
  { value: 'annual', label: 'Annual' },
]

const TAX_TYPES: { value: FeeTaxType; label: string }[] = [
  { value: 'none', label: 'No tax' },
  { value: 'cgst_sgst', label: 'CGST + SGST' },
  { value: 'igst', label: 'IGST' },
  { value: 'included', label: 'Tax included' },
]

export default function FeeHeadsPage() {
  const db = useDB()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()
  const [form, setForm] = useState<Form>(empty)
  const [open, setOpen] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [del, setDel] = useState<FeeHead | null>(null)
  const [search, setSearch] = useState('')
  const [cat, setCat] = useState<FeeCategory | ''>('')
  const [activeOnly, setActiveOnly] = useState(false)

  const filtered = useMemo(() => {
    return db.feeHeads
      .filter((h) => (activeOnly ? h.active : true))
      .filter((h) => (cat ? h.category === cat : true))
      .filter((h) =>
        search
          ? h.name.toLowerCase().includes(search.toLowerCase()) ||
            h.code.toLowerCase().includes(search.toLowerCase())
          : true,
      )
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [db.feeHeads, activeOnly, cat, search])

  function openCreate() {
    setForm(empty)
    setErrors({})
    setOpen(true)
  }

  function openEdit(h: FeeHead) {
    setForm({
      id: h.id,
      name: h.name,
      code: h.code,
      category: h.category,
      description: h.description ?? '',
      frequency: h.frequency,
      defaultAmount: h.defaultAmount,
      taxType: h.taxType,
      taxPercent: h.taxPercent,
      refundable: h.refundable,
      active: h.active,
    })
    setErrors({})
    setOpen(true)
  }

  function validate(): boolean {
    const e: Record<string, string> = {}
    if (!form.name.trim()) e.name = 'Required'
    if (!form.code.trim()) e.code = 'Required'
    if (
      db.feeHeads.some(
        (h) => h.code.toLowerCase() === form.code.trim().toLowerCase() && h.id !== form.id,
      )
    )
      e.code = 'Code already exists'
    if (form.defaultAmount < 0) e.defaultAmount = 'Must be ≥ 0'
    if (form.taxPercent < 0 || form.taxPercent > 100) e.taxPercent = '0-100 only'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  function save() {
    if (!validate()) return
    if (form.id) {
      store.setState((s: DB) => ({
        ...s,
        feeHeads: s.feeHeads.map((h) => (h.id === form.id ? { ...h, ...form, updatedAt: nowISO() } : h)),
      }))
      audit.log(
        { action: 'update', entity: 'fee_head', entityId: form.id, entityLabel: form.name, description: `Updated fee head "${form.name}"` },
        user,
      )
      toast.push('Fee head updated', 'success')
    } else {
      const id = uid('fh')
      store.setState((s: DB) => ({
        ...s,
        feeHeads: [...s.feeHeads, { id, ...form, createdAt: nowISO(), updatedAt: nowISO() }],
      }))
      audit.log(
        { action: 'create', entity: 'fee_head', entityId: id, entityLabel: form.name, description: `Created fee head "${form.name}"` },
        user,
      )
      toast.push('Fee head created', 'success')
    }
    setOpen(false)
  }

  function handleDelete() {
    if (!del) return
    const usedInStructures = db.feeStructures.filter((s) => s.items.some((i) => i.feeHeadId === del.id)).length
    const usedInLedger = db.feeLedger.filter((l) => l.feeHeadId === del.id).length
    if (usedInStructures || usedInLedger) {
      toast.push(
        `Cannot delete — used in ${usedInStructures} structure(s) and ${usedInLedger} ledger entry(ies).`,
        'error',
      )
      return
    }
    store.setState((s: DB) => ({ ...s, feeHeads: s.feeHeads.filter((h) => h.id !== del.id) }))
    audit.log(
      { action: 'delete', entity: 'fee_head', entityId: del.id, entityLabel: del.name, description: `Deleted fee head "${del.name}"` },
      user,
    )
    toast.push('Fee head deleted', 'success')
  }

  function toggle(h: FeeHead) {
    store.setState((s: DB) => ({
      ...s,
      feeHeads: s.feeHeads.map((x) => (x.id === h.id ? { ...x, active: !x.active, updatedAt: nowISO() } : x)),
    }))
    audit.log(
      { action: 'update', entity: 'fee_head', entityId: h.id, entityLabel: h.name, description: `${h.active ? 'Deactivated' : 'Activated'} fee head "${h.name}"` },
      user,
    )
  }

  return (
    <Layout
      title="Fee Heads"
      subtitle="Master list of fee components used in structures and ledger."
      actions={
        <button className="btn-primary" onClick={openCreate}>
          <Icon.Plus /> New Fee Head
        </button>
      }
    >
      <div className="card mb-4 card-pad">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[200px]">
            <label className="label">Search</label>
            <div className="relative">
              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400"><Icon.Search /></span>
              <input className="input pl-8" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or code…" />
            </div>
          </div>
          <div>
            <label className="label">Category</label>
            <select className="input" value={cat} onChange={(e) => setCat(e.target.value as any)}>
              <option value="">All</option>
              {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </div>
          <Checkbox label="Active only" checked={activeOnly} onChange={setActiveOnly} />
        </div>
      </div>

      <div className="card card-pad">
        <DataTable
          rows={filtered}
          columns={[
            { key: 'name', header: 'Name', render: (h) => <div className="font-medium">{h.name}</div> },
            { key: 'code', header: 'Code', width: '120px', render: (h) => <span className="font-mono">{h.code}</span> },
            { key: 'category', header: 'Category', width: '120px', render: (h) => <span className="badge-blue capitalize">{h.category}</span> },
            { key: 'frequency', header: 'Frequency', width: '120px', render: (h) => <span className="capitalize">{h.frequency.replace('_', ' ')}</span> },
            { key: 'default', header: 'Default Amount', width: '140px', render: (h) => <span className="font-mono">₹ {h.defaultAmount.toLocaleString('en-IN')}</span> },
            { key: 'tax', header: 'Tax', width: '100px', render: (h) => h.taxType === 'none' ? '—' : `${h.taxPercent}%` },
            { key: 'refund', header: 'Refundable', width: '110px', render: (h) => h.refundable ? <span className="badge-green">Yes</span> : <span className="badge-slate">No</span> },
            {
              key: 'state', header: 'State', width: '110px', render: (h) =>
                h.active ? <span className="badge-green">Active</span> : <span className="badge-amber">Inactive</span>,
            },
            {
              key: 'actions', header: 'Actions', width: '240px', render: (h) => (
                <div className="flex flex-wrap gap-1">
                  <button className="btn-secondary btn-sm" onClick={() => toggle(h)}>{h.active ? 'Deactivate' : 'Activate'}</button>
                  <button className="btn-secondary btn-sm" onClick={() => openEdit(h)}><Icon.Edit /> Edit</button>
                  <button className="btn-danger btn-sm" onClick={() => setDel(h)}><Icon.Trash /></button>
                </div>
              ),
            },
          ]}
          empty={
            <div className="text-center py-6">
              <p className="text-sm text-slate-500 mb-3">No fee heads yet.</p>
              <button className="btn-primary" onClick={openCreate}><Icon.Plus /> Add first fee head</button>
            </div>
          }
        />
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={form.id ? 'Edit Fee Head' : 'New Fee Head'}
        size="lg"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={save}>{form.id ? 'Update' : 'Create'}</button>
          </>
        }
      >
        <FormSection title="Fee head details">
          <Field label="Name" required error={errors.name} htmlFor="fn">
            <TextInput id="fn" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Tuition Fee" />
          </Field>
          <Field label="Code" required error={errors.code} htmlFor="fc">
            <TextInput id="fc" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="TUI" />
          </Field>
          <Field label="Category" htmlFor="fcat">
            <select id="fcat" className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as FeeCategory })}>
              {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </Field>
          <Field label="Frequency" htmlFor="ff">
            <select id="ff" className="input" value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value as FeeFrequency })}>
              {FREQUENCIES.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>
          </Field>
          <Field label="Default amount (₹)" required error={errors.defaultAmount} htmlFor="fa">
            <TextInput id="fa" type="number" min={0} value={form.defaultAmount} onChange={(e) => setForm({ ...form, defaultAmount: Number(e.target.value) })} />
          </Field>
          <Field label="Tax type" htmlFor="ftt">
            <select id="ftt" className="input" value={form.taxType} onChange={(e) => setForm({ ...form, taxType: e.target.value as FeeTaxType })}>
              {TAX_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </Field>
          <Field label="Tax percent" error={errors.taxPercent} htmlFor="ftp">
            <TextInput id="ftp" type="number" min={0} max={100} step={0.5} value={form.taxPercent} onChange={(e) => setForm({ ...form, taxPercent: Number(e.target.value) })} disabled={form.taxType === 'none' || form.taxType === 'included'} />
          </Field>
          <Field label="Refundable" htmlFor="fr">
            <Checkbox label="Can be refunded" checked={form.refundable} onChange={(v) => setForm({ ...form, refundable: v })} />
          </Field>
          <Field label="Active" htmlFor="fac">
            <Checkbox label="Fee head is active" checked={form.active} onChange={(v) => setForm({ ...form, active: v })} />
          </Field>
          <div className="md:col-span-2">
            <Field label="Description">
              <textarea className="input min-h-[60px]" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
          </div>
        </FormSection>
      </Modal>

      <ConfirmDialog
        open={!!del}
        onClose={() => setDel(null)}
        onConfirm={handleDelete}
        title="Delete fee head?"
        message={`"${del?.name}" will be removed. Only allowed when no structure or ledger references it.`}
        danger
        confirmText="Delete"
      />
    </Layout>
  )
}
