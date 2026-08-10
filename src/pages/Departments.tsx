import { useMemo, useState } from 'react'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { Modal, ConfirmDialog } from '@/components/Modal'
import { DataTable } from '@/components/DataTable'
import { useDB, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { Field, FormSection, TextInput, Checkbox } from '@/components/Field'
import { uid, nowISO } from '@/utils/id'
import type { Department, DB } from '@/types'
import { store } from '@/store/db'

interface Form {
  id?: string
  name: string
  code: string
  description: string
  active: boolean
}

const empty: Form = { name: '', code: '', description: '', active: true }

export default function DepartmentsPage() {
  const db = useDB()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()
  const [form, setForm] = useState<Form>(empty)
  const [open, setOpen] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [del, setDel] = useState<Department | null>(null)
  const [search, setSearch] = useState('')
  const [activeOnly, setActiveOnly] = useState(false)

  const filtered = useMemo(() => {
    return db.departments
      .filter((d) => (activeOnly ? d.active : true))
      .filter((d) =>
        search
          ? d.name.toLowerCase().includes(search.toLowerCase()) ||
            d.code.toLowerCase().includes(search.toLowerCase())
          : true,
      )
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [db.departments, activeOnly, search])

  function openCreate() {
    setForm(empty)
    setErrors({})
    setOpen(true)
  }
  function openEdit(d: Department) {
    setForm({
      id: d.id,
      name: d.name,
      code: d.code,
      description: d.description ?? '',
      active: d.active,
    })
    setErrors({})
    setOpen(true)
  }

  function validate(): boolean {
    const e: Record<string, string> = {}
    if (!form.name.trim()) e.name = 'Required'
    if (!form.code.trim()) e.code = 'Required'
    if (
      db.departments.some(
        (d) => d.code.toLowerCase() === form.code.trim().toLowerCase() && d.id !== form.id,
      )
    ) {
      e.code = 'Code already exists'
    }
    setErrors(e)
    return Object.keys(e).length === 0
  }

  function save() {
    if (!validate()) return
    if (form.id) {
      store.setState((s: DB) => ({
        ...s,
        departments: s.departments.map((d) => (d.id === form.id ? { ...d, ...form, updatedAt: nowISO() } : d)),
      }))
      audit.log(
        { action: 'update', entity: 'department', entityId: form.id, entityLabel: form.name, description: `Updated department "${form.name}"` },
        user,
      )
      toast.push('Department updated', 'success')
    } else {
      const id = uid('dept')
      store.setState((s: DB) => ({
        ...s,
        departments: [...s.departments, { id, ...form, createdAt: nowISO(), updatedAt: nowISO() }],
      }))
      audit.log(
        { action: 'create', entity: 'department', entityId: id, entityLabel: form.name, description: `Created department "${form.name}"` },
        user,
      )
      toast.push('Department created', 'success')
    }
    setOpen(false)
  }

  function handleDelete() {
    if (!del) return
    const usedBy = db.staff.filter((s) => s.departmentId === del.id).length
    if (usedBy) {
      toast.push(`Cannot delete — ${usedBy} staff member(s) belong to this department.`, 'error')
      return
    }
    store.setState((s: DB) => ({ ...s, departments: s.departments.filter((d) => d.id !== del.id) }))
    audit.log(
      { action: 'delete', entity: 'department', entityId: del.id, entityLabel: del.name, description: `Deleted department "${del.name}"` },
      user,
    )
    toast.push('Department deleted', 'success')
  }

  function toggle(d: Department) {
    store.setState((s: DB) => ({
      ...s,
      departments: s.departments.map((x) => (x.id === d.id ? { ...x, active: !x.active, updatedAt: nowISO() } : x)),
    }))
    audit.log(
      { action: 'update', entity: 'department', entityId: d.id, entityLabel: d.name, description: `${d.active ? 'Deactivated' : 'Activated'} department "${d.name}"` },
      user,
    )
  }

  return (
    <Layout
      title="Departments"
      subtitle="Master list of departments. Staff are assigned to a department at the time of joining."
      actions={
        <button className="btn-primary" onClick={openCreate}>
          <Icon.Plus /> New Department
        </button>
      }
    >
      <div className="card mb-4 card-pad">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[200px]">
            <label className="label">Search</label>
            <div className="relative">
              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400">
                <Icon.Search />
              </span>
              <input className="input pl-8" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or code…" />
            </div>
          </div>
          <Checkbox label="Active only" checked={activeOnly} onChange={setActiveOnly} />
        </div>
      </div>

      <div className="card card-pad">
        <DataTable
          rows={filtered}
          columns={[
            {
              key: 'name',
              header: 'Department',
              render: (d) => (
                <div>
                  <div className="font-medium">{d.name}</div>
                  {d.description && <div className="text-xs text-slate-500">{d.description}</div>}
                </div>
              ),
            },
            {
              key: 'code',
              header: 'Code',
              width: '120px',
              render: (d) => <span className="font-mono">{d.code}</span>,
            },
            {
              key: 'staff',
              header: 'Staff',
              width: '80px',
              render: (d) => db.staff.filter((s) => s.departmentId === d.id).length,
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
              <p className="text-sm text-slate-500 mb-3">No departments yet.</p>
              <button className="btn-primary" onClick={openCreate}><Icon.Plus /> Add first department</button>
            </div>
          }
        />
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={form.id ? 'Edit Department' : 'New Department'}
        size="md"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={save}>{form.id ? 'Update' : 'Create'}</button>
          </>
        }
      >
        <FormSection title="Department details">
          <Field label="Name" required error={errors.name} htmlFor="dn">
            <TextInput id="dn" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Mathematics" />
          </Field>
          <Field label="Code" required error={errors.code} htmlFor="dc">
            <TextInput id="dc" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="MATH" />
          </Field>
          <Field label="Active" htmlFor="da">
            <Checkbox label="Department is active" checked={form.active} onChange={(v) => setForm({ ...form, active: v })} />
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
        title="Delete department?"
        message={`"${del?.name}" will be removed. Only allowed when no staff members reference it.`}
        danger
        confirmText="Delete"
      />
    </Layout>
  )
}
