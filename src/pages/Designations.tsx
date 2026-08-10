import { useMemo, useState } from 'react'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { Modal, ConfirmDialog } from '@/components/Modal'
import { DataTable } from '@/components/DataTable'
import { useDB, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { Field, FormSection, TextInput, Checkbox, Select } from '@/components/Field'
import { uid, nowISO } from '@/utils/id'
import type { Designation, DesignationCategory, DB } from '@/types'
import { store } from '@/store/db'

interface Form {
  id?: string
  title: string
  level: number
  category: DesignationCategory
  active: boolean
}

const empty: Form = { title: '', level: 5, category: 'teaching', active: true }

const CATEGORIES: { value: DesignationCategory; label: string }[] = [
  { value: 'teaching', label: 'Teaching' },
  { value: 'admin', label: 'Administration' },
  { value: 'support', label: 'Support' },
  { value: 'driver', label: 'Driver' },
  { value: 'helper', label: 'Helper' },
  { value: 'other', label: 'Other' },
]

export default function DesignationsPage() {
  const db = useDB()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()
  const [form, setForm] = useState<Form>(empty)
  const [open, setOpen] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [del, setDel] = useState<Designation | null>(null)
  const [search, setSearch] = useState('')
  const [cat, setCat] = useState<DesignationCategory | ''>('')

  const filtered = useMemo(() => {
    return db.designations
      .filter((d) => (cat ? d.category === cat : true))
      .filter((d) => (search ? d.title.toLowerCase().includes(search.toLowerCase()) : true))
      .sort((a, b) => a.level - b.level || a.title.localeCompare(b.title))
  }, [db.designations, cat, search])

  function openCreate() {
    setForm(empty)
    setErrors({})
    setOpen(true)
  }
  function openEdit(d: Designation) {
    setForm({ id: d.id, title: d.title, level: d.level, category: d.category, active: d.active })
    setErrors({})
    setOpen(true)
  }

  function validate(): boolean {
    const e: Record<string, string> = {}
    if (!form.title.trim()) e.title = 'Required'
    if (form.level < 1) e.level = 'Must be ≥ 1'
    if (
      db.designations.some(
        (d) => d.title.toLowerCase() === form.title.trim().toLowerCase() && d.id !== form.id,
      )
    ) {
      e.title = 'A designation with this title exists'
    }
    setErrors(e)
    return Object.keys(e).length === 0
  }

  function save() {
    if (!validate()) return
    if (form.id) {
      store.setState((s: DB) => ({
        ...s,
        designations: s.designations.map((d) => (d.id === form.id ? { ...d, ...form, updatedAt: nowISO() } : d)),
      }))
      audit.log(
        { action: 'update', entity: 'designation', entityId: form.id, entityLabel: form.title, description: `Updated designation "${form.title}"` },
        user,
      )
      toast.push('Designation updated', 'success')
    } else {
      const id = uid('des')
      store.setState((s: DB) => ({
        ...s,
        designations: [...s.designations, { id, ...form, createdAt: nowISO(), updatedAt: nowISO() }],
      }))
      audit.log(
        { action: 'create', entity: 'designation', entityId: id, entityLabel: form.title, description: `Created designation "${form.title}"` },
        user,
      )
      toast.push('Designation created', 'success')
    }
    setOpen(false)
  }

  function handleDelete() {
    if (!del) return
    const usedBy = db.staff.filter((s) => s.designationId === del.id).length
    if (usedBy) {
      toast.push(`Cannot delete — ${usedBy} staff member(s) have this designation.`, 'error')
      return
    }
    store.setState((s: DB) => ({ ...s, designations: s.designations.filter((d) => d.id !== del.id) }))
    audit.log(
      { action: 'delete', entity: 'designation', entityId: del.id, entityLabel: del.title, description: `Deleted designation "${del.title}"` },
      user,
    )
    toast.push('Designation deleted', 'success')
  }

  function toggle(d: Designation) {
    store.setState((s: DB) => ({
      ...s,
      designations: s.designations.map((x) => (x.id === d.id ? { ...x, active: !x.active, updatedAt: nowISO() } : x)),
    }))
    audit.log(
      { action: 'update', entity: 'designation', entityId: d.id, entityLabel: d.title, description: `${d.active ? 'Deactivated' : 'Activated'} designation "${d.title}"` },
      user,
    )
  }

  return (
    <Layout
      title="Designations"
      subtitle="Job titles and ranks. Lower level = higher rank. Used to sort and filter staff."
      actions={
        <button className="btn-primary" onClick={openCreate}>
          <Icon.Plus /> New Designation
        </button>
      }
    >
      <div className="card mb-4 card-pad">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[200px]">
            <label className="label">Search</label>
            <div className="relative">
              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400"><Icon.Search /></span>
              <input className="input pl-8" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Title…" />
            </div>
          </div>
          <div>
            <label className="label">Category</label>
            <select className="input" value={cat} onChange={(e) => setCat(e.target.value as any)}>
              <option value="">All</option>
              {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </div>
        </div>
      </div>

      <div className="card card-pad">
        <DataTable
          rows={filtered}
          columns={[
            { key: 'level', header: 'Level', width: '80px', render: (d) => <span className="text-slate-500">{d.level}</span> },
            {
              key: 'title',
              header: 'Title',
              render: (d) => <div className="font-medium">{d.title}</div>,
            },
            {
              key: 'category',
              header: 'Category',
              width: '140px',
              render: (d) => <span className="badge-blue capitalize">{d.category}</span>,
            },
            {
              key: 'staff',
              header: 'Staff',
              width: '80px',
              render: (d) => db.staff.filter((s) => s.designationId === d.id).length,
            },
            {
              key: 'state',
              header: 'State',
              width: '120px',
              render: (d) => (d.active ? <span className="badge-green">Active</span> : <span className="badge-amber">Inactive</span>),
            },
            {
              key: 'actions',
              header: 'Actions',
              width: '260px',
              render: (d) => (
                <div className="flex flex-wrap gap-1">
                  <button className="btn-secondary btn-sm" onClick={() => toggle(d)}>{d.active ? 'Deactivate' : 'Activate'}</button>
                  <button className="btn-secondary btn-sm" onClick={() => openEdit(d)}><Icon.Edit /> Edit</button>
                  <button className="btn-danger btn-sm" onClick={() => setDel(d)}><Icon.Trash /></button>
                </div>
              ),
            },
          ]}
          empty={
            <div className="text-center py-6">
              <p className="text-sm text-slate-500 mb-3">No designations yet.</p>
              <button className="btn-primary" onClick={openCreate}><Icon.Plus /> Add first designation</button>
            </div>
          }
        />
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={form.id ? 'Edit Designation' : 'New Designation'}
        size="md"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={save}>{form.id ? 'Update' : 'Create'}</button>
          </>
        }
      >
        <FormSection title="Designation details">
          <Field label="Title" required error={errors.title} htmlFor="dt">
            <TextInput id="dt" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. PGT (Post Graduate Teacher)" />
          </Field>
          <Field label="Level" hint="1 = highest (Principal), higher = lower rank" required error={errors.level} htmlFor="dl">
            <TextInput id="dl" type="number" min={1} max={99} value={form.level} onChange={(e) => setForm({ ...form, level: Number(e.target.value) })} />
          </Field>
          <Field label="Category" htmlFor="dc">
            <Select id="dc" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as DesignationCategory })}>
              {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </Select>
          </Field>
          <Field label="Active" htmlFor="da">
            <Checkbox label="Designation is active" checked={form.active} onChange={(v) => setForm({ ...form, active: v })} />
          </Field>
        </FormSection>
      </Modal>

      <ConfirmDialog
        open={!!del}
        onClose={() => setDel(null)}
        onConfirm={handleDelete}
        title="Delete designation?"
        message={`"${del?.title}" will be removed. Only allowed when no staff members reference it.`}
        danger
        confirmText="Delete"
      />
    </Layout>
  )
}
