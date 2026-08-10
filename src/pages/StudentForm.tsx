import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { useDB, useActiveSession, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { Field, FormSection, TextInput, TextArea, Checkbox } from '@/components/Field'
import { uid, nowISO } from '@/utils/id'
import { isEmail, isPhone, isPincode, isDate, isAadhaar } from '@/utils/validation'
import { fileSize } from '@/utils/format'
import type { Student, StudentDocument, Gender, StudentStatus, DB } from '@/types'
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
  category: string
  aadhaar: string
  email: string
  phone: string
  classId: string
  sectionId: string
  rollNo: string
  address: {
    line1: string
    line2: string
    city: string
    state: string
    pincode: string
    country: string
  }
  primary: {
    relation: 'father' | 'mother' | 'guardian'
    name: string
    phone: string
    email: string
    occupation: string
    annualIncome: string
  }
  secondary: {
    enabled: boolean
    relation: 'father' | 'mother' | 'guardian'
    name: string
    phone: string
    email: string
    occupation: string
  }
  emergency: { name: string; phone: string }
  previousSchool: string
  admissionDate: string
  status: StudentStatus
  remarks: string
  documents: StudentDocument[]
  photo: string | undefined
}

function emptyForm(classId: string, sectionId: string): FormState {
  return {
    firstName: '',
    middleName: '',
    lastName: '',
    gender: 'male',
    dob: '',
    bloodGroup: '',
    nationality: 'Indian',
    religion: '',
    category: 'General',
    aadhaar: '',
    email: '',
    phone: '',
    classId,
    sectionId,
    rollNo: '',
    address: { line1: '', line2: '', city: '', state: '', pincode: '', country: 'India' },
    primary: { relation: 'father', name: '', phone: '', email: '', occupation: '', annualIncome: '' },
    secondary: { enabled: false, relation: 'mother', name: '', phone: '', email: '', occupation: '' },
    emergency: { name: '', phone: '' },
    previousSchool: '',
    admissionDate: new Date().toISOString().slice(0, 10),
    status: 'active',
    remarks: '',
    documents: [],
    photo: undefined,
  }
}

function toForm(s: Student): FormState {
  return {
    firstName: s.firstName,
    middleName: s.middleName ?? '',
    lastName: s.lastName,
    gender: s.gender,
    dob: s.dob,
    bloodGroup: s.bloodGroup ?? '',
    nationality: s.nationality ?? '',
    religion: s.religion ?? '',
    category: s.category ?? '',
    aadhaar: s.aadhaar ?? '',
    email: s.email ?? '',
    phone: s.phone ?? '',
    classId: s.classId,
    sectionId: s.sectionId,
    rollNo: s.rollNo ? String(s.rollNo) : '',
    address: {
      line1: s.address.line1,
      line2: s.address.line2 ?? '',
      city: s.address.city,
      state: s.address.state,
      pincode: s.address.pincode,
      country: s.address.country ?? 'India',
    },
    primary: {
      relation: s.primaryGuardian.relation,
      name: s.primaryGuardian.name,
      phone: s.primaryGuardian.phone,
      email: s.primaryGuardian.email ?? '',
      occupation: s.primaryGuardian.occupation ?? '',
      annualIncome: s.primaryGuardian.annualIncome ? String(s.primaryGuardian.annualIncome) : '',
    },
    secondary: s.secondaryGuardian
      ? {
          enabled: true,
          relation: s.secondaryGuardian.relation,
          name: s.secondaryGuardian.name,
          phone: s.secondaryGuardian.phone,
          email: s.secondaryGuardian.email ?? '',
          occupation: s.secondaryGuardian.occupation ?? '',
        }
      : { enabled: false, relation: 'mother', name: '', phone: '', email: '', occupation: '' },
    emergency: { name: s.emergencyContactName ?? '', phone: s.emergencyContactPhone ?? '' },
    previousSchool: s.previousSchool ?? '',
    admissionDate: s.admissionDate,
    status: s.status,
    remarks: s.remarks ?? '',
    documents: s.documents,
    photo: s.photo,
  }
}

export default function StudentFormPage({ mode }: { mode: 'create' | 'edit' }) {
  const db = useDB()
  const navigate = useNavigate()
  const toast = useToast()
  const audit = useAudit()
  const { user } = useAuth()
  const active = useActiveSession()
  const params = useParams<{ id?: string }>()

  const editing = useMemo(
    () => (mode === 'edit' && params.id ? db.students.find((s) => s.id === params.id) ?? null : null),
    [db.students, mode, params.id],
  )

  const firstClass = db.classes.find((c) => c.sessionId === active?.id && c.active)
  const firstSection = db.sections.find((s) => s.classId === firstClass?.id && s.active)

  const [form, setForm] = useState<FormState>(() => {
    if (editing) return toForm(editing)
    return emptyForm(firstClass?.id ?? '', firstSection?.id ?? '')
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const photoInput = useRef<HTMLInputElement>(null)
  const docInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    /* hook reserved for future use */
  }, [active, editing])

  const sessionClasses = useMemo(
    () => (active ? db.classes.filter((c) => c.sessionId === active.id && c.active).sort((a, b) => a.order - b.order) : []),
    [db.classes, active],
  )
  const sessionSections = useMemo(
    () => (active ? db.sections.filter((s) => s.classId === form.classId && s.active) : []),
    [db.sections, active, form.classId],
  )

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((p) => ({ ...p, [key]: value }))
  }
  function updateAddress<K extends keyof FormState['address']>(key: K, value: FormState['address'][K]) {
    setForm((p) => ({ ...p, address: { ...p.address, [key]: value } }))
  }
  function updatePrimary<K extends keyof FormState['primary']>(key: K, value: FormState['primary'][K]) {
    setForm((p) => ({ ...p, primary: { ...p.primary, [key]: value } }))
  }
  function updateSecondary<K extends keyof FormState['secondary']>(key: K, value: FormState['secondary'][K]) {
    setForm((p) => ({ ...p, secondary: { ...p.secondary, [key]: value } }))
  }
  function updateEmergency<K extends keyof FormState['emergency']>(key: K, value: FormState['emergency'][K]) {
    setForm((p) => ({ ...p, emergency: { ...p.emergency, [key]: value } }))
  }

  function validate(): boolean {
    const e: Record<string, string> = {}
    if (!form.firstName.trim()) e.firstName = 'Required'
    if (!form.lastName.trim()) e.lastName = 'Required'
    if (!form.dob || !isDate(form.dob)) e.dob = 'Invalid date'
    if (form.aadhaar && !isAadhaar(form.aadhaar)) e.aadhaar = 'Must be 12 digits'
    if (form.email && !isEmail(form.email)) e.email = 'Invalid'
    if (form.phone && !isPhone(form.phone)) e.phone = 'Invalid'
    if (!form.classId) e.classId = 'Required'
    if (!form.sectionId) e.sectionId = 'Required'
    if (!form.admissionDate) e.admissionDate = 'Required'
    if (!form.address.line1.trim()) e.line1 = 'Required'
    if (!form.address.city.trim()) e.city = 'Required'
    if (!form.address.state.trim()) e.state = 'Required'
    if (!isPincode(form.address.pincode)) e.pincode = 'Invalid (6 digits)'
    if (!form.primary.name.trim()) e.pname = 'Required'
    if (!isPhone(form.primary.phone)) e.pphone = 'Invalid'
    if (form.primary.email && !isEmail(form.primary.email)) e.pemail = 'Invalid'
    if (form.secondary.enabled) {
      if (!form.secondary.name.trim()) e.sname = 'Required'
      if (!isPhone(form.secondary.phone)) e.sphone = 'Invalid'
    }
    if (form.emergency.phone && !isPhone(form.emergency.phone)) e.ephone = 'Invalid'
    if (form.rollNo && (Number.isNaN(parseInt(form.rollNo, 10)) || parseInt(form.rollNo, 10) < 0))
      e.rollNo = 'Must be a positive number'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  function genAdmissionNo(): string {
    const { admissionPrefix, admissionPadding, admissionCounter } = db.settings
    const next = admissionCounter + 1
    const num = String(next).padStart(admissionPadding, '0')
    return `${admissionPrefix}-${num}`
  }

  function save() {
    if (!validate()) {
      toast.push('Please fix the highlighted fields', 'error')
      return
    }
    if (!active && !editing) {
      toast.push('Select or create an active academic session first', 'error')
      return
    }
    if (mode === 'create') {
      const newStudent: Student = {
        id: uid('stu'),
        admissionNo: genAdmissionNo(),
        sessionId: active!.id,
        classId: form.classId,
        sectionId: form.sectionId,
        rollNo: form.rollNo ? parseInt(form.rollNo, 10) : undefined,
        firstName: form.firstName.trim(),
        middleName: form.middleName.trim() || undefined,
        lastName: form.lastName.trim(),
        gender: form.gender,
        dob: form.dob,
        bloodGroup: form.bloodGroup || undefined,
        nationality: form.nationality || undefined,
        religion: form.religion || undefined,
        category: form.category || undefined,
        aadhaar: form.aadhaar || undefined,
        email: form.email || undefined,
        phone: form.phone || undefined,
        address: {
          line1: form.address.line1.trim(),
          line2: form.address.line2.trim() || undefined,
          city: form.address.city.trim(),
          state: form.address.state.trim(),
          pincode: form.address.pincode.trim(),
          country: form.address.country.trim() || 'India',
        },
        primaryGuardian: {
          relation: form.primary.relation,
          name: form.primary.name.trim(),
          phone: form.primary.phone.trim(),
          email: form.primary.email.trim() || undefined,
          occupation: form.primary.occupation.trim() || undefined,
          annualIncome: form.primary.annualIncome ? Number(form.primary.annualIncome) : undefined,
        },
        secondaryGuardian: form.secondary.enabled
          ? {
              relation: form.secondary.relation,
              name: form.secondary.name.trim(),
              phone: form.secondary.phone.trim(),
              email: form.secondary.email.trim() || undefined,
              occupation: form.secondary.occupation.trim() || undefined,
            }
          : undefined,
        emergencyContactName: form.emergency.name.trim() || undefined,
        emergencyContactPhone: form.emergency.phone.trim() || undefined,
        previousSchool: form.previousSchool.trim() || undefined,
        admissionDate: form.admissionDate,
        status: form.status,
        documents: form.documents,
        photo: form.photo,
        remarks: form.remarks.trim() || undefined,
        createdAt: nowISO(),
        updatedAt: nowISO(),
        createdBy: user?.id,
        updatedBy: user?.id,
      }
      store.setState((s: DB) => ({
        ...s,
        students: [...s.students, newStudent],
        settings: { ...s.settings, admissionCounter: s.settings.admissionCounter + 1 },
      }))
      audit.log(
        {
          action: 'create',
          entity: 'student',
          entityId: newStudent.id,
          entityLabel: newStudent.admissionNo,
          description: `Admitted student ${newStudent.admissionNo} — ${newStudent.firstName} ${newStudent.lastName}`,
        },
        user,
      )
      toast.push(`Student admitted: ${newStudent.admissionNo}`, 'success')
      navigate(`/students/${newStudent.id}`)
    } else if (editing) {
      const before = editing
      const updated: Student = {
        ...editing,
        classId: form.classId,
        sectionId: form.sectionId,
        rollNo: form.rollNo ? parseInt(form.rollNo, 10) : undefined,
        firstName: form.firstName.trim(),
        middleName: form.middleName.trim() || undefined,
        lastName: form.lastName.trim(),
        gender: form.gender,
        dob: form.dob,
        bloodGroup: form.bloodGroup || undefined,
        nationality: form.nationality || undefined,
        religion: form.religion || undefined,
        category: form.category || undefined,
        aadhaar: form.aadhaar || undefined,
        email: form.email || undefined,
        phone: form.phone || undefined,
        address: {
          line1: form.address.line1.trim(),
          line2: form.address.line2.trim() || undefined,
          city: form.address.city.trim(),
          state: form.address.state.trim(),
          pincode: form.address.pincode.trim(),
          country: form.address.country.trim() || 'India',
        },
        primaryGuardian: {
          relation: form.primary.relation,
          name: form.primary.name.trim(),
          phone: form.primary.phone.trim(),
          email: form.primary.email.trim() || undefined,
          occupation: form.primary.occupation.trim() || undefined,
          annualIncome: form.primary.annualIncome ? Number(form.primary.annualIncome) : undefined,
        },
        secondaryGuardian: form.secondary.enabled
          ? {
              relation: form.secondary.relation,
              name: form.secondary.name.trim(),
              phone: form.secondary.phone.trim(),
              email: form.secondary.email.trim() || undefined,
              occupation: form.secondary.occupation.trim() || undefined,
            }
          : undefined,
        emergencyContactName: form.emergency.name.trim() || undefined,
        emergencyContactPhone: form.emergency.phone.trim() || undefined,
        previousSchool: form.previousSchool.trim() || undefined,
        admissionDate: form.admissionDate,
        status: form.status,
        documents: form.documents,
        photo: form.photo,
        remarks: form.remarks.trim() || undefined,
        updatedAt: nowISO(),
        updatedBy: user?.id,
      }
      store.setState((s: DB) => ({ ...s, students: s.students.map((st) => (st.id === updated.id ? updated : st)) }))
      audit.log(
        {
          action: 'update',
          entity: 'student',
          entityId: updated.id,
          entityLabel: updated.admissionNo,
          description: `Updated student ${updated.admissionNo}`,
          before,
          after: updated,
        },
        user,
      )
      toast.push('Student updated', 'success')
      navigate(`/students/${updated.id}`)
    }
  }

  async function pickPhoto(file: File) {
    if (!file.type.startsWith('image/')) {
      toast.push('Photo must be an image', 'error')
      return
    }
    if (file.size > 600_000) {
      toast.push('Photo too large. Use < 600KB', 'error')
      return
    }
    const reader = new FileReader()
    reader.onload = () => update('photo', reader.result as string)
    reader.readAsDataURL(file)
  }

  async function pickDocuments(files: FileList) {
    const list: StudentDocument[] = []
    for (const file of Array.from(files)) {
      if (file.size > 1_500_000) {
        toast.push(`Skipped ${file.name} (too large)`, 'warning')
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
        type: detectDocType(file.name),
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

  return (
    <Layout
      title={mode === 'create' ? 'New Admission' : `Edit — ${editing?.admissionNo ?? ''}`}
      subtitle={
        mode === 'create'
          ? 'All required fields must be filled. The admission number is generated automatically.'
          : 'Update student record. Audit log will record changes.'
      }
      actions={
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={() => navigate(-1)}>
            <Icon.ChevronLeft /> Back
          </button>
          <button className="btn-primary" onClick={save}>
            <Icon.Check /> {mode === 'create' ? 'Admit Student' : 'Save Changes'}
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
            <Field label="Category" htmlFor="ct">
              <TextInput id="ct" value={form.category} onChange={(e) => update('category', e.target.value)} />
            </Field>
            <Field label="Aadhaar" hint="12 digits, optional" error={errors.aadhaar} htmlFor="ad">
              <TextInput id="ad" value={form.aadhaar} onChange={(e) => update('aadhaar', e.target.value)} />
            </Field>
            <Field label="Email" error={errors.email} htmlFor="em">
              <TextInput id="em" type="email" value={form.email} onChange={(e) => update('email', e.target.value)} />
            </Field>
            <Field label="Phone" error={errors.phone} htmlFor="ph">
              <TextInput id="ph" value={form.phone} onChange={(e) => update('phone', e.target.value)} />
            </Field>
          </FormSection>

          <FormSection title="Class & section">
            <Field label="Class" required error={errors.classId} htmlFor="cls">
              <select
                id="cls"
                className="input"
                value={form.classId}
                onChange={(e) => {
                  const cid = e.target.value
                  const first = db.sections.find((s) => s.classId === cid && s.active)
                  setForm((p) => ({ ...p, classId: cid, sectionId: first?.id ?? '' }))
                }}
                disabled={!!editing && editing.sessionId !== active?.id}
              >
                <option value="">Select class</option>
                {sessionClasses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.level ? `(${c.level})` : ''}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Section" required error={errors.sectionId} htmlFor="sec">
              <select
                id="sec"
                className="input"
                value={form.sectionId}
                onChange={(e) => update('sectionId', e.target.value)}
              >
                <option value="">Select section</option>
                {sessionSections.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Roll number" error={errors.rollNo} htmlFor="rn">
              <TextInput id="rn" type="number" min={0} value={form.rollNo} onChange={(e) => update('rollNo', e.target.value)} />
            </Field>
            <Field label="Admission date" required error={errors.admissionDate} htmlFor="adx">
              <TextInput id="adx" type="date" value={form.admissionDate} onChange={(e) => update('admissionDate', e.target.value)} />
            </Field>
            <Field label="Status" required htmlFor="st">
              <select id="st" className="input" value={form.status} onChange={(e) => update('status', e.target.value as StudentStatus)}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="archived">Archived</option>
                <option value="transferred">Transferred</option>
                <option value="alumni">Alumni</option>
              </select>
            </Field>
            <Field label="Previous school" htmlFor="ps">
              <TextInput id="ps" value={form.previousSchool} onChange={(e) => update('previousSchool', e.target.value)} />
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
            <Field label="City" required error={errors.city} htmlFor="cty">
              <TextInput id="cty" value={form.address.city} onChange={(e) => updateAddress('city', e.target.value)} />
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

          <FormSection title="Primary guardian">
            <Field label="Relation" required htmlFor="pr">
              <select id="pr" className="input" value={form.primary.relation} onChange={(e) => updatePrimary('relation', e.target.value as any)}>
                <option value="father">Father</option>
                <option value="mother">Mother</option>
                <option value="guardian">Guardian</option>
              </select>
            </Field>
            <Field label="Name" required error={errors.pname} htmlFor="pn">
              <TextInput id="pn" value={form.primary.name} onChange={(e) => updatePrimary('name', e.target.value)} />
            </Field>
            <Field label="Phone" required error={errors.pphone} htmlFor="pp">
              <TextInput id="pp" value={form.primary.phone} onChange={(e) => updatePrimary('phone', e.target.value)} />
            </Field>
            <Field label="Email" error={errors.pemail} htmlFor="pe">
              <TextInput id="pe" type="email" value={form.primary.email} onChange={(e) => updatePrimary('email', e.target.value)} />
            </Field>
            <Field label="Occupation" htmlFor="po">
              <TextInput id="po" value={form.primary.occupation} onChange={(e) => updatePrimary('occupation', e.target.value)} />
            </Field>
            <Field label="Annual income (₹)" htmlFor="pi">
              <TextInput id="pi" type="number" min={0} value={form.primary.annualIncome} onChange={(e) => updatePrimary('annualIncome', e.target.value)} />
            </Field>
          </FormSection>

          <FormSection title="Secondary guardian (optional)">
            <div className="md:col-span-2">
              <Checkbox
                label="Add secondary guardian"
                checked={form.secondary.enabled}
                onChange={(v) => updateSecondary('enabled', v)}
              />
            </div>
            {form.secondary.enabled && (
              <>
                <Field label="Relation" htmlFor="sr">
                  <select id="sr" className="input" value={form.secondary.relation} onChange={(e) => updateSecondary('relation', e.target.value as any)}>
                    <option value="father">Father</option>
                    <option value="mother">Mother</option>
                    <option value="guardian">Guardian</option>
                  </select>
                </Field>
                <Field label="Name" required error={errors.sname} htmlFor="sn">
                  <TextInput id="sn" value={form.secondary.name} onChange={(e) => updateSecondary('name', e.target.value)} />
                </Field>
                <Field label="Phone" required error={errors.sphone} htmlFor="sp">
                  <TextInput id="sp" value={form.secondary.phone} onChange={(e) => updateSecondary('phone', e.target.value)} />
                </Field>
                <Field label="Email" htmlFor="se">
                  <TextInput id="se" type="email" value={form.secondary.email} onChange={(e) => updateSecondary('email', e.target.value)} />
                </Field>
                <Field label="Occupation" htmlFor="so">
                  <TextInput id="so" value={form.secondary.occupation} onChange={(e) => updateSecondary('occupation', e.target.value)} />
                </Field>
              </>
            )}
          </FormSection>

          <FormSection title="Emergency contact">
            <Field label="Name" htmlFor="en">
              <TextInput id="en" value={form.emergency.name} onChange={(e) => updateEmergency('name', e.target.value)} />
            </Field>
            <Field label="Phone" error={errors.ephone} htmlFor="ep">
              <TextInput id="ep" value={form.emergency.phone} onChange={(e) => updateEmergency('phone', e.target.value)} />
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
                <input
                  ref={photoInput}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => e.target.files?.[0] && pickPhoto(e.target.files[0])}
                />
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
              <input
                ref={docInput}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => e.target.files && pickDocuments(e.target.files)}
              />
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
                      <div className="text-[10px] text-slate-400">{fileSize(d.size)} · {d.mime}</div>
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
                Admission number will be: <span className="font-mono font-semibold text-slate-700">{genAdmissionNo()}</span>
              </div>
            )}
            {mode === 'edit' && editing && (
              <div className="text-xs text-slate-500 mb-2">
                Admission number: <span className="font-mono font-semibold text-slate-700">{editing.admissionNo}</span>
              </div>
            )}
            <div className="text-xs text-slate-500">
              Active session: <span className="font-semibold text-slate-700">{active?.name ?? '—'}</span>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  )
}

function detectDocType(name: string): string {
  const lower = name.toLowerCase()
  if (lower.includes('birth')) return 'Birth Certificate'
  if (lower.includes('aadhaar') || lower.includes('aadhar')) return 'Aadhaar'
  if (lower.includes('tc') || lower.includes('transfer')) return 'Transfer Certificate'
  if (lower.includes('migration')) return 'Migration'
  if (lower.includes('marksheet') || lower.includes('mark')) return 'Marksheet'
  if (lower.includes('photo') || lower.endsWith('.jpg') || lower.endsWith('.png') || lower.endsWith('.jpeg')) return 'Photo'
  return 'Other'
}
