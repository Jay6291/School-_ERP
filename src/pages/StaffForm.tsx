import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { useDB, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { Field, FormSection, TextInput, TextArea } from '@/components/Field'
import { uid, nowISO } from '@/utils/id'
import { isEmail, isPhone, isPincode, isDate, isAadhaar } from '@/utils/validation'
import { fileSize } from '@/utils/format'
import type {
  Staff,
  StaffDocument,
  Gender,
  StaffStatus,
  EmploymentType,
  Qualification,
  PriorExperience,
  BankDetails,
  EmergencyContact,
  DB,
} from '@/types'
import { store } from '@/store/db'

interface FormState {
  firstName: string
  middleName: string
  lastName: string
  gender: Gender
  dob: string
  bloodGroup: string
  nationality: string
  religion: string
  aadhaar: string
  email: string
  phone: string
  address: {
    line1: string
    line2: string
    city: string
    state: string
    pincode: string
    country: string
  }

  departmentId: string
  designationId: string

  dateOfJoining: string
  dateOfLeaving: string
  employmentType: EmploymentType

  basicSalary: string
  hra: string
  otherAllowances: string

  qualifications: Qualification[]
  experience: PriorExperience[]
  bank: BankDetails
  emergency: EmergencyContact

  status: StaffStatus
  remarks: string

  documents: StaffDocument[]
  photo: string | undefined
}

function emptyForm(): FormState {
  return {
    firstName: '',
    middleName: '',
    lastName: '',
    gender: 'male',
    dob: '',
    bloodGroup: '',
    nationality: 'Indian',
    religion: '',
    aadhaar: '',
    email: '',
    phone: '',
    address: { line1: '', line2: '', city: '', state: '', pincode: '', country: 'India' },
    departmentId: '',
    designationId: '',
    dateOfJoining: new Date().toISOString().slice(0, 10),
    dateOfLeaving: '',
    employmentType: 'permanent',
    basicSalary: '',
    hra: '',
    otherAllowances: '',
    qualifications: [],
    experience: [],
    bank: { accountName: '', accountNumber: '', ifsc: '', bankName: '', branch: '' },
    emergency: { name: '', phone: '', relation: '' },
    status: 'active',
    remarks: '',
    documents: [],
    photo: undefined,
  }
}

function toForm(s: Staff): FormState {
  return {
    firstName: s.firstName,
    middleName: s.middleName ?? '',
    lastName: s.lastName,
    gender: s.gender,
    dob: s.dob,
    bloodGroup: s.bloodGroup ?? '',
    nationality: s.nationality ?? '',
    religion: s.religion ?? '',
    aadhaar: s.aadhaar ?? '',
    email: s.email ?? '',
    phone: s.phone,
    address: {
      line1: s.address.line1,
      line2: s.address.line2 ?? '',
      city: s.address.city,
      state: s.address.state,
      pincode: s.address.pincode,
      country: s.address.country ?? 'India',
    },
    departmentId: s.departmentId,
    designationId: s.designationId,
    dateOfJoining: s.dateOfJoining,
    dateOfLeaving: s.dateOfLeaving ?? '',
    employmentType: s.employmentType,
    basicSalary: s.basicSalary != null ? String(s.basicSalary) : '',
    hra: s.hra != null ? String(s.hra) : '',
    otherAllowances: s.otherAllowances != null ? String(s.otherAllowances) : '',
    qualifications: s.qualifications,
    experience: s.experience,
    bank: s.bank ?? { accountName: '', accountNumber: '', ifsc: '', bankName: '', branch: '' },
    emergency: s.emergency ?? { name: '', phone: '', relation: '' },
    status: s.status,
    remarks: s.remarks ?? '',
    documents: s.documents,
    photo: s.photo,
  }
}

export default function StaffFormPage({ mode }: { mode: 'create' | 'edit' }) {
  const db = useDB()
  const navigate = useNavigate()
  const toast = useToast()
  const audit = useAudit()
  const { user } = useAuth()
  const params = useParams<{ id?: string }>()

  const editing = useMemo(
    () => (mode === 'edit' && params.id ? db.staff.find((s) => s.id === params.id) ?? null : null),
    [db.staff, mode, params.id],
  )

  const [form, setForm] = useState<FormState>(() => (editing ? toForm(editing) : emptyForm()))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const photoInput = useRef<HTMLInputElement>(null)
  const docInput = useRef<HTMLInputElement>(null)

  useEffect(() => { /* hook reserved */ }, [editing])

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((p) => ({ ...p, [key]: value }))
  }
  function updateAddress<K extends keyof FormState['address']>(key: K, value: FormState['address'][K]) {
    setForm((p) => ({ ...p, address: { ...p.address, [key]: value } }))
  }
  function updateBank<K extends keyof FormState['bank']>(key: K, value: FormState['bank'][K]) {
    setForm((p) => ({ ...p, bank: { ...p.bank, [key]: value } }))
  }
  function updateEmergency<K extends keyof FormState['emergency']>(key: K, value: FormState['emergency'][K]) {
    setForm((p) => ({ ...p, emergency: { ...p.emergency, [key]: value } }))
  }

  function validate(): boolean {
    const e: Record<string, string> = {}
    if (!form.firstName.trim()) e.firstName = 'Required'
    if (!form.lastName.trim()) e.lastName = 'Required'
    if (!form.dob || !isDate(form.dob)) e.dob = 'Invalid date'
    if (!form.phone || !isPhone(form.phone)) e.phone = 'Required / invalid'
    if (form.aadhaar && !isAadhaar(form.aadhaar)) e.aadhaar = 'Must be 12 digits'
    if (form.email && !isEmail(form.email)) e.email = 'Invalid'
    if (!form.departmentId) e.dept = 'Required'
    if (!form.designationId) e.des = 'Required'
    if (!form.dateOfJoining) e.doj = 'Required'
    if (!form.address.line1.trim()) e.line1 = 'Required'
    if (!form.address.city.trim()) e.city = 'Required'
    if (!form.address.state.trim()) e.state = 'Required'
    if (!isPincode(form.address.pincode)) e.pincode = 'Invalid (6 digits)'
    if (form.basicSalary && (Number.isNaN(parseFloat(form.basicSalary)) || parseFloat(form.basicSalary) < 0))
      e.basicSalary = 'Must be a non-negative number'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  function genEmployeeId(): string {
    const { employeeIdPrefix, employeeIdPadding, employeeIdCounter } = db.settings
    const next = employeeIdCounter + 1
    return `${employeeIdPrefix}-${String(next).padStart(employeeIdPadding, '0')}`
  }

  function save() {
    if (!validate()) {
      toast.push('Please fix the highlighted fields', 'error')
      return
    }
    if (mode === 'create') {
      const newStaff: Staff = {
        id: uid('stf'),
        employeeId: genEmployeeId(),
        firstName: form.firstName.trim(),
        middleName: form.middleName.trim() || undefined,
        lastName: form.lastName.trim(),
        gender: form.gender,
        dob: form.dob,
        bloodGroup: form.bloodGroup || undefined,
        nationality: form.nationality || undefined,
        religion: form.religion || undefined,
        aadhaar: form.aadhaar || undefined,
        email: form.email || undefined,
        phone: form.phone.trim(),
        address: {
          line1: form.address.line1.trim(),
          line2: form.address.line2.trim() || undefined,
          city: form.address.city.trim(),
          state: form.address.state.trim(),
          pincode: form.address.pincode.trim(),
          country: form.address.country.trim() || 'India',
        },
        departmentId: form.departmentId,
        designationId: form.designationId,
        dateOfJoining: form.dateOfJoining,
        dateOfLeaving: form.dateOfLeaving || undefined,
        employmentType: form.employmentType,
        basicSalary: form.basicSalary ? Number(form.basicSalary) : undefined,
        hra: form.hra ? Number(form.hra) : undefined,
        otherAllowances: form.otherAllowances ? Number(form.otherAllowances) : undefined,
        qualifications: form.qualifications,
        experience: form.experience,
        bank:
          form.bank.accountName || form.bank.accountNumber
            ? form.bank
            : undefined,
        emergency:
          form.emergency.name || form.emergency.phone
            ? form.emergency
            : undefined,
        status: form.status,
        remarks: form.remarks.trim() || undefined,
        documents: form.documents,
        photo: form.photo,
        createdAt: nowISO(),
        updatedAt: nowISO(),
        createdBy: user?.id,
        updatedBy: user?.id,
      }
      store.setState((s: DB) => ({
        ...s,
        staff: [...s.staff, newStaff],
        settings: { ...s.settings, employeeIdCounter: s.settings.employeeIdCounter + 1 },
      }))
      audit.log(
        {
          action: 'create',
          entity: 'staff',
          entityId: newStaff.id,
          entityLabel: newStaff.employeeId,
          description: `Onboarded staff ${newStaff.employeeId} — ${newStaff.firstName} ${newStaff.lastName}`,
        },
        user,
      )
      toast.push(`Staff onboarded: ${newStaff.employeeId}`, 'success')
      navigate(`/staff/${newStaff.id}`)
    } else if (editing) {
      const before = editing
      const updated: Staff = {
        ...editing,
        firstName: form.firstName.trim(),
        middleName: form.middleName.trim() || undefined,
        lastName: form.lastName.trim(),
        gender: form.gender,
        dob: form.dob,
        bloodGroup: form.bloodGroup || undefined,
        nationality: form.nationality || undefined,
        religion: form.religion || undefined,
        aadhaar: form.aadhaar || undefined,
        email: form.email || undefined,
        phone: form.phone.trim(),
        address: {
          line1: form.address.line1.trim(),
          line2: form.address.line2.trim() || undefined,
          city: form.address.city.trim(),
          state: form.address.state.trim(),
          pincode: form.address.pincode.trim(),
          country: form.address.country.trim() || 'India',
        },
        departmentId: form.departmentId,
        designationId: form.designationId,
        dateOfJoining: form.dateOfJoining,
        dateOfLeaving: form.dateOfLeaving || undefined,
        employmentType: form.employmentType,
        basicSalary: form.basicSalary ? Number(form.basicSalary) : undefined,
        hra: form.hra ? Number(form.hra) : undefined,
        otherAllowances: form.otherAllowances ? Number(form.otherAllowances) : undefined,
        qualifications: form.qualifications,
        experience: form.experience,
        bank:
          form.bank.accountName || form.bank.accountNumber
            ? form.bank
            : undefined,
        emergency:
          form.emergency.name || form.emergency.phone
            ? form.emergency
            : undefined,
        status: form.status,
        remarks: form.remarks.trim() || undefined,
        documents: form.documents,
        photo: form.photo,
        updatedAt: nowISO(),
        updatedBy: user?.id,
      }
      store.setState((s: DB) => ({ ...s, staff: s.staff.map((st) => (st.id === updated.id ? updated : st)) }))
      audit.log(
        {
          action: 'update',
          entity: 'staff',
          entityId: updated.id,
          entityLabel: updated.employeeId,
          description: `Updated staff ${updated.employeeId}`,
          before,
          after: updated,
        },
        user,
      )
      toast.push('Staff updated', 'success')
      navigate(`/staff/${updated.id}`)
    }
  }

  // Photo & document handlers (similar to Student)
  async function pickPhoto(file: File) {
    if (!file.type.startsWith('image/')) return toast.push('Photo must be an image', 'error')
    if (file.size > 600_000) return toast.push('Photo too large. < 600KB', 'error')
    const reader = new FileReader()
    reader.onload = () => update('photo', reader.result as string)
    reader.readAsDataURL(file)
  }

  async function pickDocuments(files: FileList) {
    const list: StaffDocument[] = []
    for (const file of Array.from(files)) {
      if (file.size > 1_500_000) {
        toast.push(`Skipped ${file.name}`, 'warning')
        continue
      }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const r = new FileReader()
        r.onload = () => resolve(r.result as string)
        r.onerror = reject
        r.readAsDataURL(file)
      })
      list.push({
        id: uid('doc'),
        type: detectStaffDocType(file.name),
        name: file.name,
        mime: file.type,
        size: file.size,
        dataUrl,
        uploadedAt: nowISO(),
        uploadedBy: user?.name,
      })
    }
    setForm((p) => ({ ...p, documents: [...p.documents, ...list] }))
  }

  function removeDocument(id: string) {
    setForm((p) => ({ ...p, documents: p.documents.filter((d) => d.id !== id) }))
  }

  function changeDocType(id: string, type: string) {
    setForm((p) => ({ ...p, documents: p.documents.map((d) => (d.id === id ? { ...d, type } : d)) }))
  }

  // Qualifications
  function addQualification() {
    setForm((p) => ({
      ...p,
      qualifications: [
        ...p.qualifications,
        { id: uid('qual'), degree: '', institution: '', yearOfPassing: new Date().getFullYear(), percentage: undefined, specialization: '' },
      ],
    }))
  }
  function updateQualification(id: string, patch: Partial<Qualification>) {
    setForm((p) => ({
      ...p,
      qualifications: p.qualifications.map((q) => (q.id === id ? { ...q, ...patch } : q)),
    }))
  }
  function removeQualification(id: string) {
    setForm((p) => ({ ...p, qualifications: p.qualifications.filter((q) => q.id !== id) }))
  }

  // Experience
  function addExperience() {
    setForm((p) => ({
      ...p,
      experience: [
        ...p.experience,
        { id: uid('exp'), organization: '', role: '', from: '', to: '', remarks: '' },
      ],
    }))
  }
  function updateExperience(id: string, patch: Partial<PriorExperience>) {
    setForm((p) => ({
      ...p,
      experience: p.experience.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    }))
  }
  function removeExperience(id: string) {
    setForm((p) => ({ ...p, experience: p.experience.filter((e) => e.id !== id) }))
  }

  return (
    <Layout
      title={mode === 'create' ? 'Onboard New Staff' : `Edit — ${editing?.employeeId ?? ''}`}
      subtitle={
        mode === 'create'
          ? 'Employee ID is auto-generated. All required fields must be filled.'
          : 'Update staff record. Audit log will record changes.'
      }
      actions={
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={() => navigate(-1)}>
            <Icon.ChevronLeft /> Back
          </button>
          <button className="btn-primary" onClick={save}>
            <Icon.Check /> {mode === 'create' ? 'Onboard Staff' : 'Save Changes'}
          </button>
        </div>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-4">
          <FormSection title="Personal information">
            <Field label="First name" required error={errors.firstName} htmlFor="fn">
              <TextInput id="fn" value={form.firstName} onChange={(e) => update('firstName', e.target.value)} />
            </Field>
            <Field label="Middle name" htmlFor="mn">
              <TextInput id="mn" value={form.middleName} onChange={(e) => update('middleName', e.target.value)} />
            </Field>
            <Field label="Last name" required error={errors.lastName} htmlFor="ln">
              <TextInput id="ln" value={form.lastName} onChange={(e) => update('lastName', e.target.value)} />
            </Field>
            <Field label="Gender" required htmlFor="gd">
              <select id="gd" className="input" value={form.gender} onChange={(e) => update('gender', e.target.value as Gender)}>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
              </select>
            </Field>
            <Field label="Date of birth" required error={errors.dob} htmlFor="dob">
              <TextInput id="dob" type="date" value={form.dob} onChange={(e) => update('dob', e.target.value)} />
            </Field>
            <Field label="Blood group" htmlFor="bg">
              <select id="bg" className="input" value={form.bloodGroup} onChange={(e) => update('bloodGroup', e.target.value)}>
                <option value="">—</option>
                {['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'].map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </Field>
            <Field label="Nationality" htmlFor="nt">
              <TextInput id="nt" value={form.nationality} onChange={(e) => update('nationality', e.target.value)} />
            </Field>
            <Field label="Religion" htmlFor="rl">
              <TextInput id="rl" value={form.religion} onChange={(e) => update('religion', e.target.value)} />
            </Field>
            <Field label="Aadhaar" hint="12 digits" error={errors.aadhaar} htmlFor="ad">
              <TextInput id="ad" value={form.aadhaar} onChange={(e) => update('aadhaar', e.target.value)} />
            </Field>
            <Field label="Phone" required error={errors.phone} htmlFor="ph">
              <TextInput id="ph" value={form.phone} onChange={(e) => update('phone', e.target.value)} />
            </Field>
            <Field label="Email" error={errors.email} htmlFor="em">
              <TextInput id="em" type="email" value={form.email} onChange={(e) => update('email', e.target.value)} />
            </Field>
          </FormSection>

          <FormSection title="Employment">
            <Field label="Department" required error={errors.dept} htmlFor="dep">
              <select id="dep" className="input" value={form.departmentId} onChange={(e) => update('departmentId', e.target.value)}>
                <option value="">Select department</option>
                {db.departments.filter((d) => d.active).map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Designation" required error={errors.des} htmlFor="des">
              <select id="des" className="input" value={form.designationId} onChange={(e) => update('designationId', e.target.value)}>
                <option value="">Select designation</option>
                {db.designations.filter((d) => d.active).sort((a, b) => a.level - b.level).map((d) => (
                  <option key={d.id} value={d.id}>{d.title}</option>
                ))}
              </select>
            </Field>
            <Field label="Date of joining" required error={errors.doj} htmlFor="doj">
              <TextInput id="doj" type="date" value={form.dateOfJoining} onChange={(e) => update('dateOfJoining', e.target.value)} />
            </Field>
            <Field label="Date of leaving" htmlFor="dol">
              <TextInput id="dol" type="date" value={form.dateOfLeaving} onChange={(e) => update('dateOfLeaving', e.target.value)} />
            </Field>
            <Field label="Employment type" htmlFor="et">
              <select id="et" className="input" value={form.employmentType} onChange={(e) => update('employmentType', e.target.value as EmploymentType)}>
                <option value="permanent">Permanent</option>
                <option value="contract">Contract</option>
                <option value="temporary">Temporary</option>
                <option value="visiting">Visiting</option>
                <option value="probation">Probation</option>
              </select>
            </Field>
            <Field label="Status" htmlFor="st">
              <select id="st" className="input" value={form.status} onChange={(e) => update('status', e.target.value as StaffStatus)}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="on_leave">On Leave</option>
                <option value="terminated">Terminated</option>
                <option value="retired">Retired</option>
                <option value="archived">Archived</option>
                <option value="alumni">Alumni</option>
              </select>
            </Field>
          </FormSection>

          <FormSection title="Salary (gross monthly)">
            <Field label="Basic" error={errors.basicSalary} htmlFor="bs">
              <TextInput id="bs" type="number" min={0} value={form.basicSalary} onChange={(e) => update('basicSalary', e.target.value)} />
            </Field>
            <Field label="HRA" htmlFor="hra">
              <TextInput id="hra" type="number" min={0} value={form.hra} onChange={(e) => update('hra', e.target.value)} />
            </Field>
            <Field label="Other allowances" htmlFor="oa">
              <TextInput id="oa" type="number" min={0} value={form.otherAllowances} onChange={(e) => update('otherAllowances', e.target.value)} />
            </Field>
            <Field label="Total (auto)" htmlFor="tot">
              <div className="input bg-slate-50 text-slate-700" id="tot">
                ₹ {((Number(form.basicSalary) || 0) + (Number(form.hra) || 0) + (Number(form.otherAllowances) || 0)).toLocaleString('en-IN')}
              </div>
            </Field>
          </FormSection>

          <FormSection title="Address">
            <div className="md:col-span-2">
              <Field label="Address line 1" required error={errors.line1} htmlFor="l1">
                <TextInput id="l1" value={form.address.line1} onChange={(e) => updateAddress('line1', e.target.value)} />
              </Field>
            </div>
            <div className="md:col-span-2">
              <Field label="Address line 2" htmlFor="l2">
                <TextInput id="l2" value={form.address.line2} onChange={(e) => updateAddress('line2', e.target.value)} />
              </Field>
            </div>
            <Field label="City" required error={errors.city} htmlFor="ct">
              <TextInput id="ct" value={form.address.city} onChange={(e) => updateAddress('city', e.target.value)} />
            </Field>
            <Field label="State" required error={errors.state} htmlFor="stt">
              <TextInput id="stt" value={form.address.state} onChange={(e) => updateAddress('state', e.target.value)} />
            </Field>
            <Field label="Pincode" required error={errors.pincode} htmlFor="pc">
              <TextInput id="pc" value={form.address.pincode} onChange={(e) => updateAddress('pincode', e.target.value)} />
            </Field>
            <Field label="Country" htmlFor="co">
              <TextInput id="co" value={form.address.country} onChange={(e) => updateAddress('country', e.target.value)} />
            </Field>
          </FormSection>

          {/* Qualifications */}
          <div className="form-section">
            <div className="flex items-center justify-between mb-3">
              <div className="form-section-title"><Icon.Book /> Qualifications</div>
              <button type="button" className="btn-secondary btn-sm" onClick={addQualification}>
                <Icon.Plus /> Add
              </button>
            </div>
            {form.qualifications.length === 0 ? (
              <p className="text-xs text-slate-500">No qualifications added yet.</p>
            ) : (
              <div className="space-y-3">
                {form.qualifications.map((q) => (
                  <div key={q.id} className="rounded border border-slate-200 p-3 grid grid-cols-1 md:grid-cols-6 gap-2">
                    <div className="md:col-span-2">
                      <label className="label">Degree</label>
                      <input className="input" value={q.degree} onChange={(e) => updateQualification(q.id, { degree: e.target.value })} placeholder="B.Ed., M.Sc." />
                    </div>
                    <div className="md:col-span-2">
                      <label className="label">Institution</label>
                      <input className="input" value={q.institution} onChange={(e) => updateQualification(q.id, { institution: e.target.value })} />
                    </div>
                    <div>
                      <label className="label">Year</label>
                      <input className="input" type="number" min={1950} max={2100} value={q.yearOfPassing} onChange={(e) => updateQualification(q.id, { yearOfPassing: Number(e.target.value) })} />
                    </div>
                    <div>
                      <label className="label">%</label>
                      <div className="flex gap-1">
                        <input className="input" type="number" min={0} max={100} step={0.1} value={q.percentage ?? ''} onChange={(e) => updateQualification(q.id, { percentage: e.target.value === '' ? undefined : Number(e.target.value) })} />
                        <button type="button" className="btn-ghost btn-sm text-rose-600" onClick={() => removeQualification(q.id)}>
                          <Icon.Trash />
                        </button>
                      </div>
                    </div>
                    <div className="md:col-span-6">
                      <label className="label">Specialization</label>
                      <input className="input" value={q.specialization ?? ''} onChange={(e) => updateQualification(q.id, { specialization: e.target.value })} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Prior experience */}
          <div className="form-section">
            <div className="flex items-center justify-between mb-3">
              <div className="form-section-title"><Icon.Book /> Prior experience</div>
              <button type="button" className="btn-secondary btn-sm" onClick={addExperience}>
                <Icon.Plus /> Add
              </button>
            </div>
            {form.experience.length === 0 ? (
              <p className="text-xs text-slate-500">No prior experience added.</p>
            ) : (
              <div className="space-y-3">
                {form.experience.map((e) => (
                  <div key={e.id} className="rounded border border-slate-200 p-3 grid grid-cols-1 md:grid-cols-6 gap-2">
                    <div className="md:col-span-2">
                      <label className="label">Organization</label>
                      <input className="input" value={e.organization} onChange={(ev) => updateExperience(e.id, { organization: ev.target.value })} />
                    </div>
                    <div className="md:col-span-2">
                      <label className="label">Role</label>
                      <input className="input" value={e.role} onChange={(ev) => updateExperience(e.id, { role: ev.target.value })} />
                    </div>
                    <div>
                      <label className="label">From</label>
                      <input className="input" type="date" value={e.from} onChange={(ev) => updateExperience(e.id, { from: ev.target.value })} />
                    </div>
                    <div>
                      <label className="label">To</label>
                      <div className="flex gap-1">
                        <input className="input" type="date" value={e.to ?? ''} onChange={(ev) => updateExperience(e.id, { to: ev.target.value })} />
                        <button type="button" className="btn-ghost btn-sm text-rose-600" onClick={() => removeExperience(e.id)}>
                          <Icon.Trash />
                        </button>
                      </div>
                    </div>
                    <div className="md:col-span-6">
                      <label className="label">Remarks</label>
                      <input className="input" value={e.remarks ?? ''} onChange={(ev) => updateExperience(e.id, { remarks: ev.target.value })} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <FormSection title="Bank details">
            <Field label="Account name" htmlFor="an">
              <TextInput id="an" value={form.bank.accountName} onChange={(e) => updateBank('accountName', e.target.value)} />
            </Field>
            <Field label="Account number" htmlFor="acn">
              <TextInput id="acn" value={form.bank.accountNumber} onChange={(e) => updateBank('accountNumber', e.target.value)} />
            </Field>
            <Field label="IFSC" htmlFor="ifsc">
              <TextInput id="ifsc" value={form.bank.ifsc} onChange={(e) => updateBank('ifsc', e.target.value.toUpperCase())} />
            </Field>
            <Field label="Bank name" htmlFor="bn">
              <TextInput id="bn" value={form.bank.bankName} onChange={(e) => updateBank('bankName', e.target.value)} />
            </Field>
            <Field label="Branch" htmlFor="br">
              <TextInput id="br" value={form.bank.branch ?? ''} onChange={(e) => updateBank('branch', e.target.value)} />
            </Field>
          </FormSection>

          <FormSection title="Emergency contact">
            <Field label="Name" htmlFor="en">
              <TextInput id="en" value={form.emergency.name} onChange={(e) => updateEmergency('name', e.target.value)} />
            </Field>
            <Field label="Phone" htmlFor="ep">
              <TextInput id="ep" value={form.emergency.phone} onChange={(e) => updateEmergency('phone', e.target.value)} />
            </Field>
            <Field label="Relation" htmlFor="er">
              <TextInput id="er" value={form.emergency.relation} onChange={(e) => updateEmergency('relation', e.target.value)} />
            </Field>
          </FormSection>

          <FormSection title="Remarks">
            <div className="md:col-span-2">
              <TextArea value={form.remarks} onChange={(e) => update('remarks', e.target.value)} />
            </div>
          </FormSection>
        </div>

        <div className="space-y-4">
          <div className="card card-pad">
            <div className="text-sm font-semibold text-slate-700 mb-2">Photo</div>
            <div className="flex items-center gap-3">
              {form.photo ? (
                <img src={form.photo} className="h-20 w-20 rounded-full object-cover border border-slate-200" />
              ) : (
                <div className="h-20 w-20 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                  <Icon.User />
                </div>
              )}
              <div className="flex-1">
                <input ref={photoInput} type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && pickPhoto(e.target.files[0])} />
                <button className="btn-secondary w-full" onClick={() => photoInput.current?.click()}>
                  <Icon.Upload /> Upload
                </button>
                {form.photo && (
                  <button className="btn-ghost w-full mt-2" onClick={() => update('photo', undefined)}>
                    Remove
                  </button>
                )}
                <p className="text-xs text-slate-500 mt-2">JPG/PNG, &lt; 600KB.</p>
              </div>
            </div>
          </div>

          <div className="card card-pad">
            <div className="flex items-center justify-between mb-2">
              <div className="text-sm font-semibold text-slate-700">Documents</div>
              <button className="btn-secondary btn-sm" onClick={() => docInput.current?.click()}>
                <Icon.Upload /> Add
              </button>
              <input ref={docInput} type="file" multiple className="hidden" onChange={(e) => e.target.files && pickDocuments(e.target.files)} />
            </div>
            {form.documents.length === 0 && <p className="text-xs text-slate-500">No documents uploaded yet.</p>}
            <ul className="space-y-2">
              {form.documents.map((d) => (
                <li key={d.id} className="rounded border border-slate-200 p-2">
                  <div className="flex items-start gap-2">
                    {d.mime.startsWith('image/') ? (
                      <img src={d.dataUrl} alt={d.name} className="h-10 w-10 rounded object-cover border" />
                    ) : (
                      <div className="h-10 w-10 rounded bg-slate-100 flex items-center justify-center text-slate-400">
                        <Icon.Book />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <input
                        className="input input-sm"
                        value={d.type}
                        onChange={(e) => changeDocType(d.id, e.target.value)}
                        placeholder="Document type"
                      />
                      <div className="text-xs text-slate-500 truncate">{d.name}</div>
                      <div className="text-[10px] text-slate-400">{fileSize(d.size)}</div>
                    </div>
                    <a href={d.dataUrl} download={d.name} className="btn-ghost btn-sm" title="Download">
                      <Icon.Export />
                    </a>
                    <button onClick={() => removeDocument(d.id)} className="btn-ghost btn-sm text-rose-600" title="Remove">
                      <Icon.Trash />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="card card-pad">
            <div className="text-sm font-semibold text-slate-700 mb-2">Preview</div>
            {mode === 'create' && (
              <div className="text-xs text-slate-500 mb-2">
                Employee ID: <span className="font-mono font-semibold text-slate-700">{genEmployeeId()}</span>
              </div>
            )}
            {mode === 'edit' && editing && (
              <div className="text-xs text-slate-500 mb-2">
                Employee ID: <span className="font-mono font-semibold text-slate-700">{editing.employeeId}</span>
              </div>
            )}
            <div className="text-xs text-slate-500">
              {db.departments.find((d) => d.id === form.departmentId)?.name ?? 'No dept'} · {db.designations.find((d) => d.id === form.designationId)?.title ?? 'No designation'}
            </div>
          </div>
        </div>
      </div>
    </Layout>
  )
}

function detectStaffDocType(name: string): string {
  const lower = name.toLowerCase()
  if (lower.includes('resume') || lower.includes('cv')) return 'Resume'
  if (lower.includes('aadhaar') || lower.includes('aadhar')) return 'Aadhaar'
  if (lower.includes('pan')) return 'PAN'
  if (lower.includes('degree') || lower.includes('certificate') || lower.includes('marksheet') || lower.includes('mark')) return 'Education Certificate'
  if (lower.includes('experience')) return 'Experience Letter'
  if (lower.includes('appointment') || lower.includes('offer')) return 'Appointment Letter'
  if (lower.includes('photo') || lower.endsWith('.jpg') || lower.endsWith('.png') || lower.endsWith('.jpeg')) return 'Photo'
  return 'Other'
}
