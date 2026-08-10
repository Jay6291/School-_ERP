import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { Modal, ConfirmDialog } from '@/components/Modal'
import { DataTable } from '@/components/DataTable'
import { useDB, useActiveSession, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { Field, FormSection, TextInput, TextArea } from '@/components/Field'
import { uid, nowISO } from '@/utils/id'
import { store } from '@/store/db'
import { formatDate } from '@/utils/format'
import type { Enquiry, EnquiryStatus, EnquiryCategory, DB } from '@/types'

interface Form {
  id?: string
  category: EnquiryCategory
  date: string
  name: string
  phone: string
  email: string
  interestedClassId: string
  source: string
  referencePerson: string
  remarks: string
  followUpDate: string
  status: EnquiryStatus
}

const empty = (): Form => ({
  category: 'admission',
  date: new Date().toISOString().slice(0, 10),
  name: '',
  phone: '',
  email: '',
  interestedClassId: '',
  source: 'Walk-in',
  referencePerson: '',
  remarks: '',
  followUpDate: '',
  status: 'new',
})

const CATEGORIES: { value: EnquiryCategory; label: string }[] = [
  { value: 'admission', label: 'Admission' },
  { value: 'general', label: 'General' },
  { value: 'complaint', label: 'Complaint' },
  { value: 'transfer', label: 'Transfer' },
  { value: 'fee', label: 'Fee' },
  { value: 'other', label: 'Other' },
]

const STATUSES: { value: EnquiryStatus; label: string; color: string }[] = [
  { value: 'new', label: 'New', color: 'badge-blue' },
  { value: 'in_progress', label: 'In Progress', color: 'badge-amber' },
  { value: 'follow_up', label: 'Follow-up', color: 'badge-amber' },
  { value: 'converted', label: 'Converted', color: 'badge-green' },
  { value: 'closed', label: 'Closed', color: 'badge-slate' },
  { value: 'lost', label: 'Lost', color: 'badge-red' },
]

export default function EnquiriesPage() {
  const db = useDB()
  const active = useActiveSession()
  const audit = useAudit()
  const toast = useToast()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [form, setForm] = useState<Form>(empty())
  const [open, setOpen] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [del, setDel] = useState<Enquiry | null>(null)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<EnquiryStatus | ''>('')
  const [cat, setCat] = useState<EnquiryCategory | ''>('')

  const sessionClasses = useMemo(
    () => (active ? db.classes.filter((c) => c.sessionId === active.id).sort((a, b) => a.order - b.order) : []),
    [db.classes, active],
  )

  const enquiries = useMemo(() => {
    if (!active) return []
    return db.enquiries
      .filter((e) => e.sessionId === active.id)
      .filter((e) => (status ? e.status === status : true))
      .filter((e) => (cat ? e.category === cat : true))
      .filter((e) => {
        if (!search.trim()) return true
        const q = search.toLowerCase()
        return (
          e.name.toLowerCase().includes(q) ||
          e.enquiryNo.toLowerCase().includes(q) ||
          e.phone.includes(q) ||
          (e.email ?? '').toLowerCase().includes(q)
        )
      })
      .sort((a, b) => b.date.localeCompare(a.date))
  }, [db.enquiries, active, status, cat, search])

  function openCreate() {
    if (!active) {
      toast.push('No active session.', 'error')
      return
    }
    setForm(empty())
    setErrors({})
    setOpen(true)
  }

  function openEdit(e: Enquiry) {
    setForm({
      id: e.id,
      category: e.category,
      date: e.date,
      name: e.name,
      phone: e.phone,
      email: e.email ?? '',
      interestedClassId: e.interestedClassId ?? '',
      source: e.source ?? '',
      referencePerson: e.referencePerson ?? '',
      remarks: e.remarks ?? '',
      followUpDate: e.followUpDate ?? '',
      status: e.status,
    })
    setErrors({})
    setOpen(true)
  }

  function validate(): boolean {
    const e: Record<string, string> = {}
    if (!form.name.trim()) e.name = 'Required'
    if (!form.phone.trim()) e.phone = 'Required'
    if (!form.date) e.date = 'Required'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  function save() {
    if (!active || !validate()) return
    if (form.id) {
      store.setState((s: DB) => ({
        ...s,
        enquiries: s.enquiries.map((e) => (e.id === form.id ? { ...e, ...form, updatedAt: nowISO() } : e)),
      }))
      audit.log(
        { action: 'update', entity: 'enquiry', entityId: form.id, entityLabel: form.name, description: `Updated enquiry from ${form.name}` },
        user,
      )
      toast.push('Enquiry updated', 'success')
    } else {
      const counter = db.enquiryCounter + 1
      const enquiryNo = `${db.settings.enquiryPrefix}-${String(counter).padStart(4, '0')}`
      const id = uid('enq')
      store.setState((s: DB) => ({
        ...s,
        enquiries: [
          ...s.enquiries,
          {
            id,
            enquiryNo,
            sessionId: active.id,
            ...form,
            assignedToId: user?.id,
            createdAt: nowISO(),
            updatedAt: nowISO(),
          },
        ],
        enquiryCounter: counter,
      }))
      audit.log(
        { action: 'create', entity: 'enquiry', entityId: id, entityLabel: form.name, description: `Created enquiry ${enquiryNo} from ${form.name}` },
        user,
      )
      toast.push(`Enquiry created — ${enquiryNo}`, 'success')
    }
    setOpen(false)
  }

  function handleDelete() {
    if (!del) return
    store.setState((s: DB) => ({ ...s, enquiries: s.enquiries.filter((e) => e.id !== del.id) }))
    audit.log(
      { action: 'delete', entity: 'enquiry', entityId: del.id, entityLabel: del.name, description: `Deleted enquiry ${del.enquiryNo}` },
      user,
    )
    toast.push('Enquiry deleted', 'success')
  }

  function convertToAdmission(e: Enquiry) {
    // pre-fill admission form via search params (we'll set a temporary state in DB)
    // Simplest: navigate to admission and pre-fill via localStorage flag
    localStorage.setItem('ncs-erp-prefill-admission', JSON.stringify({
      name: e.name,
      phone: e.phone,
      email: e.email,
      interestedClassId: e.interestedClassId,
      parentName: e.name,
      source: 'enquiry:' + e.enquiryNo,
    }))
    store.setState((s: DB) => ({
      ...s,
      enquiries: s.enquiries.map((x) => x.id === e.id ? { ...x, status: 'converted' as EnquiryStatus, updatedAt: nowISO() } : x),
    }))
    audit.log(
      { action: 'update', entity: 'enquiry', entityId: e.id, entityLabel: e.name, description: `Converted enquiry ${e.enquiryNo} to admission` },
      user,
    )
    toast.push('Enquiry marked as converted — opening admission form', 'success')
    navigate('/admission')
  }

  return (
    <Layout
      title="Enquiries"
      subtitle="Walk-ins, phone enquiries, online leads — track and convert to admissions."
      actions={
        <button className="btn-primary" onClick={openCreate} disabled={!active}>
          <Icon.Plus /> New Enquiry
        </button>
      }
    >
      <div className="card mb-4 card-pad">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2">
            <label className="label">Search</label>
            <div className="relative">
              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400"><Icon.Search /></span>
              <input className="input pl-8" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, enquiry no, phone, email…" />
            </div>
          </div>
          <div>
            <label className="label">Status</label>
            <select className="input" value={status} onChange={(e) => setStatus(e.target.value as any)}>
              <option value="">All</option>
              {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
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
          rows={enquiries}
          columns={[
            { key: 'enq', header: 'Enquiry No', width: '140px', render: (e) => <span className="font-mono">{e.enquiryNo}</span> },
            { key: 'name', header: 'Name', render: (e) => (
              <div>
                <div className="font-medium">{e.name}</div>
                <div className="text-xs text-slate-500">{e.phone}</div>
              </div>
            ) },
            { key: 'cat', header: 'Category', width: '110px', render: (e) => <span className="badge-blue capitalize">{e.category}</span> },
            { key: 'class', header: 'Class', width: '110px', render: (e) => {
              const c = db.classes.find((x) => x.id === e.interestedClassId)
              return c?.name ?? '—'
            } },
            { key: 'src', header: 'Source', width: '110px', render: (e) => e.source ?? '—' },
            { key: 'date', header: 'Date', width: '110px', render: (e) => formatDate(e.date, db.settings.dateFormat) },
            { key: 'follow', header: 'Follow-up', width: '110px', render: (e) => e.followUpDate ? formatDate(e.followUpDate, db.settings.dateFormat) : '—' },
            { key: 'status', header: 'Status', width: '120px', render: (e) => {
              const cfg = STATUSES.find((s) => s.value === e.status)
              return <span className={cfg?.color ?? 'badge-slate'}>{cfg?.label ?? e.status}</span>
            } },
            { key: 'actions', header: 'Actions', width: '230px', render: (e) => (
              <div className="flex flex-wrap gap-1">
                {e.status !== 'converted' && (
                  <button className="btn-secondary btn-sm" onClick={() => convertToAdmission(e)}>Convert</button>
                )}
                <button className="btn-secondary btn-sm" onClick={() => openEdit(e)}><Icon.Edit /></button>
                <button className="btn-danger btn-sm" onClick={() => setDel(e)}><Icon.Trash /></button>
              </div>
            ) },
          ]}
          empty={
            <div className="text-center py-6">
              <p className="text-sm text-slate-500 mb-3">No enquiries yet.</p>
              <button className="btn-primary" onClick={openCreate}><Icon.Plus /> Add first enquiry</button>
            </div>
          }
        />
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={form.id ? 'Edit Enquiry' : 'New Enquiry'}
        size="md"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={save}>{form.id ? 'Update' : 'Create'}</button>
          </>
        }
      >
        <FormSection title="Contact">
          <Field label="Name" required error={errors.name} htmlFor="n">
            <TextInput id="n" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="Phone" required error={errors.phone} htmlFor="p">
            <TextInput id="p" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
          <Field label="Email" htmlFor="em">
            <TextInput id="em" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label="Date" required error={errors.date} htmlFor="d">
            <TextInput id="d" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          </Field>
        </FormSection>

        <FormSection title="Details">
          <Field label="Category" htmlFor="c">
            <select id="c" className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as EnquiryCategory })}>
              {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </Field>
          <Field label="Status" htmlFor="st">
            <select id="st" className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as EnquiryStatus })}>
              {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </Field>
          <Field label="Source" htmlFor="sr">
            <TextInput id="sr" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} placeholder="Walk-in, Website, Reference…" />
          </Field>
          <Field label="Reference person" htmlFor="rp">
            <TextInput id="rp" value={form.referencePerson} onChange={(e) => setForm({ ...form, referencePerson: e.target.value })} />
          </Field>
          <Field label="Interested class" htmlFor="ic">
            <select id="ic" className="input" value={form.interestedClassId} onChange={(e) => setForm({ ...form, interestedClassId: e.target.value })}>
              <option value="">—</option>
              {sessionClasses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Follow-up date" htmlFor="fu">
            <TextInput id="fu" type="date" value={form.followUpDate} onChange={(e) => setForm({ ...form, followUpDate: e.target.value })} />
          </Field>
          <div className="md:col-span-2">
            <Field label="Remarks">
              <TextArea value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} />
            </Field>
          </div>
        </FormSection>
      </Modal>

      <ConfirmDialog
        open={!!del}
        onClose={() => setDel(null)}
        onConfirm={handleDelete}
        title="Delete enquiry?"
        message={`"${del?.name}" (${del?.enquiryNo}) will be removed permanently.`}
        danger
        confirmText="Delete"
      />
    </Layout>
  )
}
