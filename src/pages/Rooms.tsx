import { useMemo, useState } from 'react'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { Modal, ConfirmDialog } from '@/components/Modal'
import { DataTable } from '@/components/DataTable'
import { useDB, useActiveSession, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { Field, TextInput, Select, FormSection, Checkbox } from '@/components/Field'
import { uid, nowISO } from '@/utils/id'
import { store } from '@/store/db'
import type { Room, RoomType, DB } from '@/types'

const ROOM_TYPES: { value: RoomType; label: string; color: string }[] = [
  { value: 'classroom', label: 'Classroom', color: 'bg-brand-50 text-brand-700' },
  { value: 'lab', label: 'Lab', color: 'bg-violet-50 text-violet-700' },
  { value: 'library', label: 'Library', color: 'bg-emerald-50 text-emerald-700' },
  { value: 'sports', label: 'Sports', color: 'bg-amber-50 text-amber-700' },
  { value: 'auditorium', label: 'Auditorium', color: 'bg-rose-50 text-rose-700' },
  { value: 'other', label: 'Other', color: 'bg-slate-100 text-slate-700' },
]

interface Form {
  id?: string
  code: string
  name: string
  type: RoomType
  capacity: number
  building: string
  active: boolean
}

const empty: Form = {
  code: '',
  name: '',
  type: 'classroom',
  capacity: 40,
  building: '',
  active: true,
}

export default function RoomsPage() {
  const db = useDB()
  const active = useActiveSession()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()
  const [form, setForm] = useState<Form>(empty)
  const [open, setOpen] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [del, setDel] = useState<Room | null>(null)
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState<RoomType | ''>('')

  const sessionRooms = useMemo(() => {
    if (!active) return [] as Room[]
    return db.rooms
      .filter((r) => r.sessionId === active.id)
      .filter((r) => (typeFilter ? r.type === typeFilter : true))
      .filter((r) =>
        search
          ? r.name.toLowerCase().includes(search.toLowerCase()) ||
            r.code.toLowerCase().includes(search.toLowerCase()) ||
            (r.building ?? '').toLowerCase().includes(search.toLowerCase())
          : true,
      )
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [db.rooms, active, search, typeFilter])

  function openCreate() {
    if (!active) {
      toast.push('No active session', 'error')
      return
    }
    setForm(empty)
    setErrors({})
    setOpen(true)
  }

  function openEdit(r: Room) {
    setForm({
      id: r.id,
      code: r.code,
      name: r.name,
      type: r.type,
      capacity: r.capacity,
      building: r.building ?? '',
      active: r.active,
    })
    setErrors({})
    setOpen(true)
  }

  function validate(): boolean {
    const e: Record<string, string> = {}
    if (!form.code.trim()) e.code = 'Required'
    if (!form.name.trim()) e.name = 'Required'
    if (
      db.rooms.some(
        (r) =>
          r.code.toLowerCase() === form.code.trim().toLowerCase() &&
          r.sessionId === active?.id &&
          r.id !== form.id,
      )
    )
      e.code = 'Code already exists in this session'
    if (form.capacity <= 0) e.capacity = 'Must be > 0'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  function save() {
    if (!active || !validate()) return
    if (form.id) {
      store.setState((s: DB) => ({
        ...s,
        rooms: s.rooms.map((r) => (r.id === form.id ? { ...r, ...form, updatedAt: nowISO() } : r)),
      }))
      audit.log(
        { action: 'update', entity: 'room', entityId: form.id, entityLabel: form.name, description: `Updated room "${form.name}"` },
        user,
      )
      toast.push('Room updated', 'success')
    } else {
      const id = uid('rm')
      store.setState((s: DB) => ({
        ...s,
        rooms: [...s.rooms, { id, sessionId: active.id, ...form, createdAt: nowISO(), updatedAt: nowISO() }],
      }))
      audit.log(
        { action: 'create', entity: 'room', entityId: id, entityLabel: form.name, description: `Created room "${form.name}"` },
        user,
      )
      toast.push('Room created', 'success')
    }
    setOpen(false)
  }

  function handleDelete() {
    if (!del) return
    const inUse = db.timetable.filter((t) => t.roomId === del.id).length
    if (inUse > 0) {
      toast.push(`Cannot delete — room is used in ${inUse} timetable slot(s).`, 'error')
      return
    }
    store.setState((s: DB) => ({ ...s, rooms: s.rooms.filter((r) => r.id !== del.id) }))
    audit.log(
      { action: 'delete', entity: 'room', entityId: del.id, entityLabel: del.name, description: `Deleted room "${del.name}"` },
      user,
    )
    toast.push('Room deleted', 'success')
  }

  function toggle(r: Room) {
    store.setState((s: DB) => ({
      ...s,
      rooms: s.rooms.map((x) => (x.id === r.id ? { ...x, active: !x.active, updatedAt: nowISO() } : x)),
    }))
  }

  return (
    <Layout
      title="Rooms"
      subtitle="Manage classrooms, labs, library and other spaces. Used by the timetable for room conflict detection."
      actions={
        <button className="btn-primary" onClick={openCreate} disabled={!active}>
          <Icon.Plus /> New Room
        </button>
      }
    >
      <div className="card mb-4 card-pad">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[200px]">
            <label className="label">Search</label>
            <div className="relative">
              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400"><Icon.Search /></span>
              <input className="input pl-8" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name / code / building…" />
            </div>
          </div>
          <div>
            <label className="label">Type</label>
            <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as any)}>
              <option value="">All</option>
              {ROOM_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </Select>
          </div>
        </div>
      </div>

      <div className="card card-pad">
        <DataTable
          rows={sessionRooms}
          columns={[
            { key: 'code', header: 'Code', width: '110px', render: (r) => <span className="font-mono">{r.code}</span> },
            { key: 'name', header: 'Name', render: (r) => (
              <div>
                <div className="font-medium">{r.name}</div>
                {r.building && <div className="text-xs text-slate-500">{r.building}</div>}
              </div>
            ) },
            { key: 'type', header: 'Type', width: '120px', render: (r) => {
              const t = ROOM_TYPES.find((x) => x.value === r.type)
              return <span className={'badge ' + (t?.color ?? 'badge-slate')}>{t?.label ?? r.type}</span>
            } },
            { key: 'cap', header: 'Capacity', width: '90px', render: (r) => <span className="font-mono">{r.capacity}</span> },
            { key: 'inUse', header: 'Slots in use', width: '110px', render: (r) => {
              const n = db.timetable.filter((t) => t.sessionId === active?.id && t.roomId === r.id).length
              return <span className="font-mono text-slate-700">{n}</span>
            } },
            { key: 'state', header: 'State', width: '110px', render: (r) => r.active ? <span className="badge-green">Active</span> : <span className="badge-amber">Inactive</span> },
            { key: 'actions', header: 'Actions', width: '220px', render: (r) => (
              <div className="flex flex-wrap gap-1">
                <button className="btn-secondary btn-sm" onClick={() => toggle(r)}>{r.active ? 'Deactivate' : 'Activate'}</button>
                <button className="btn-secondary btn-sm" onClick={() => openEdit(r)}><Icon.Edit /></button>
                <button className="btn-danger btn-sm" onClick={() => setDel(r)}><Icon.Trash /></button>
              </div>
            ) },
          ]}
          empty={
            <div className="text-center py-6">
              <p className="text-sm text-slate-500 mb-3">No rooms yet for this session.</p>
              <button className="btn-primary" onClick={openCreate}><Icon.Plus /> Add first room</button>
            </div>
          }
        />
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={form.id ? 'Edit Room' : 'New Room'}
        size="md"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={save}>{form.id ? 'Update' : 'Create'}</button>
          </>
        }
      >
        <FormSection title="Room details">
          <Field label="Code" required error={errors.code} htmlFor="rc">
            <TextInput id="rc" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="R101" />
          </Field>
          <Field label="Name" required error={errors.name} htmlFor="rn">
            <TextInput id="rn" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Room 101" />
          </Field>
          <Field label="Type" htmlFor="rt">
            <Select id="rt" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as RoomType })}>
              {ROOM_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </Select>
          </Field>
          <Field label="Capacity" required error={errors.capacity} htmlFor="rca">
            <TextInput id="rca" type="number" min={1} value={form.capacity} onChange={(e) => setForm({ ...form, capacity: Number(e.target.value) })} />
          </Field>
          <Field label="Building / Floor" htmlFor="rb">
            <TextInput id="rb" value={form.building} onChange={(e) => setForm({ ...form, building: e.target.value })} placeholder="Block A" />
          </Field>
          <Field label="Active" htmlFor="ra">
            <Checkbox label="Room is active" checked={form.active} onChange={(v) => setForm({ ...form, active: v })} />
          </Field>
        </FormSection>
      </Modal>

      <ConfirmDialog
        open={!!del}
        onClose={() => setDel(null)}
        onConfirm={handleDelete}
        title="Delete room?"
        message={`"${del?.name}" will be removed. Allowed only when not used in any timetable entry.`}
        danger
        confirmText="Delete"
      />
    </Layout>
  )
}
