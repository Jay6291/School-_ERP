import { useState, useRef } from 'react'
import { Layout } from '@/components/Layout'
import { useDB, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { Field, FormSection, TextInput } from '@/components/Field'
import { Icon } from '@/components/Icons'
import { nowISO } from '@/utils/id'
import { store } from '@/store/db'
import { isEmail, isPhone, isPincode } from '@/utils/validation'
import type { DB } from '@/types'

export default function SettingsPage() {
  const db = useDB()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()
  const logoInput = useRef<HTMLInputElement>(null)
  const [s, setS] = useState(db.settings)
  const [errors, setErrors] = useState<Record<string, string>>({})

  function update<K extends keyof typeof s>(key: K, value: (typeof s)[K]) {
    setS((prev) => ({ ...prev, [key]: value }))
  }

  function updateAddress<K extends keyof typeof s.address>(key: K, value: (typeof s.address)[K]) {
    setS((prev) => ({ ...prev, address: { ...prev.address, [key]: value } }))
  }

  function validate(): boolean {
    const e: Record<string, string> = {}
    if (!s.name.trim()) e.name = 'Required'
    if (!s.code.trim()) e.code = 'Required'
    if (!isPhone(s.phone)) e.phone = 'Invalid phone'
    if (!isEmail(s.email)) e.email = 'Invalid email'
    if (!s.address.line1.trim()) e.line1 = 'Required'
    if (!s.address.city.trim()) e.city = 'Required'
    if (!s.address.state.trim()) e.state = 'Required'
    if (!isPincode(s.address.pincode)) e.pincode = 'Invalid pincode (6 digits)'
    if (!s.admissionPrefix.trim()) e.admissionPrefix = 'Required'
    if (s.admissionPadding < 2) e.admissionPadding = 'Min 2'
    if (s.admissionCounter < 0) e.admissionCounter = 'Must be ≥ 0'
    if (!s.employeeIdPrefix.trim()) e.employeeIdPrefix = 'Required'
    if (s.employeeIdPadding < 2) e.employeeIdPadding = 'Min 2'
    if (s.employeeIdCounter < 0) e.employeeIdCounter = 'Must be ≥ 0'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  function save() {
    if (!validate()) return
    const before = db.settings
    store.setState((state: DB) => ({ ...state, settings: { ...s, updatedAt: nowISO() } }))
    audit.log(
      {
        action: 'update',
        entity: 'settings',
        entityId: 'school',
        entityLabel: s.name,
        description: `Updated school settings`,
        before,
        after: s,
      },
      user,
    )
    toast.push('Settings saved', 'success')
  }

  async function pickLogo(file: File) {
    if (!file.type.startsWith('image/')) {
      toast.push('Please choose an image file', 'error')
      return
    }
    if (file.size > 800_000) {
      toast.push('Logo too large. Use < 800KB.', 'error')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      setS((p) => ({ ...p, logoDataUrl: reader.result as string }))
    }
    reader.readAsDataURL(file)
  }

  return (
    <Layout title="School Settings" subtitle="Central configuration used across the ERP.">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-4">
          <FormSection title="School identity">
            <Field label="School name" required error={errors.name} htmlFor="sn">
              <TextInput id="sn" value={s.name} onChange={(e) => update('name', e.target.value)} />
            </Field>
            <Field label="School code" required error={errors.code} htmlFor="sc">
              <TextInput id="sc" value={s.code} onChange={(e) => update('code', e.target.value.toUpperCase())} />
            </Field>
            <Field label="Phone" required error={errors.phone} htmlFor="ph">
              <TextInput id="ph" value={s.phone} onChange={(e) => update('phone', e.target.value)} />
            </Field>
            <Field label="Email" required error={errors.email} htmlFor="em">
              <TextInput id="em" type="email" value={s.email} onChange={(e) => update('email', e.target.value)} />
            </Field>
            <Field label="Website" htmlFor="wb">
              <TextInput id="wb" value={s.website ?? ''} onChange={(e) => update('website', e.target.value)} />
            </Field>
          </FormSection>

          <FormSection title="Address">
            <div className="md:col-span-2">
              <Field label="Address line 1" required error={errors.line1} htmlFor="l1">
                <TextInput id="l1" value={s.address.line1} onChange={(e) => updateAddress('line1', e.target.value)} />
              </Field>
            </div>
            <div className="md:col-span-2">
              <Field label="Address line 2" htmlFor="l2">
                <TextInput id="l2" value={s.address.line2 ?? ''} onChange={(e) => updateAddress('line2', e.target.value)} />
              </Field>
            </div>
            <Field label="City" required error={errors.city} htmlFor="ct">
              <TextInput id="ct" value={s.address.city} onChange={(e) => updateAddress('city', e.target.value)} />
            </Field>
            <Field label="State" required error={errors.state} htmlFor="st">
              <TextInput id="st" value={s.address.state} onChange={(e) => updateAddress('state', e.target.value)} />
            </Field>
            <Field label="Pincode" required error={errors.pincode} htmlFor="pn">
              <TextInput id="pn" value={s.address.pincode} onChange={(e) => updateAddress('pincode', e.target.value)} />
            </Field>
            <Field label="Country" htmlFor="co">
              <TextInput id="co" value={s.address.country ?? 'India'} onChange={(e) => updateAddress('country', e.target.value)} />
            </Field>
          </FormSection>

          <FormSection title="Admission numbering">
            <Field label="Prefix" required error={errors.admissionPrefix} htmlFor="pfx">
              <TextInput
                id="pfx"
                value={s.admissionPrefix}
                onChange={(e) => update('admissionPrefix', e.target.value.toUpperCase())}
              />
            </Field>
            <Field label="Padding (digits)" required error={errors.admissionPadding} htmlFor="pad">
              <TextInput
                id="pad"
                type="number"
                min={2}
                max={8}
                value={s.admissionPadding}
                onChange={(e) => update('admissionPadding', Number(e.target.value))}
              />
            </Field>
            <Field label="Next counter" required error={errors.admissionCounter} htmlFor="cnt">
              <TextInput
                id="cnt"
                type="number"
                min={0}
                value={s.admissionCounter}
                onChange={(e) => update('admissionCounter', Number(e.target.value))}
              />
            </Field>
            <Field label="Preview" htmlFor="prev">
              <div className="input bg-slate-50 text-slate-500" id="prev">
                {s.admissionPrefix}-{String(s.admissionCounter + 1).padStart(s.admissionPadding, '0')}
              </div>
            </Field>
          </FormSection>

          <FormSection title="Employee numbering">
            <Field label="Prefix" required error={errors.employeeIdPrefix} htmlFor="epfx">
              <TextInput
                id="epfx"
                value={s.employeeIdPrefix}
                onChange={(e) => update('employeeIdPrefix', e.target.value.toUpperCase())}
              />
            </Field>
            <Field label="Padding (digits)" required error={errors.employeeIdPadding} htmlFor="epad">
              <TextInput
                id="epad"
                type="number"
                min={2}
                max={8}
                value={s.employeeIdPadding}
                onChange={(e) => update('employeeIdPadding', Number(e.target.value))}
              />
            </Field>
            <Field label="Next counter" required error={errors.employeeIdCounter} htmlFor="ecnt">
              <TextInput
                id="ecnt"
                type="number"
                min={0}
                value={s.employeeIdCounter}
                onChange={(e) => update('employeeIdCounter', Number(e.target.value))}
              />
            </Field>
            <Field label="Preview" htmlFor="eprev">
              <div className="input bg-slate-50 text-slate-500" id="eprev">
                {s.employeeIdPrefix}-{String(s.employeeIdCounter + 1).padStart(s.employeeIdPadding, '0')}
              </div>
            </Field>
          </FormSection>

          <FormSection title="Localization">
            <Field label="Currency" htmlFor="cur">
              <TextInput id="cur" value={s.currency} onChange={(e) => update('currency', e.target.value.toUpperCase())} />
            </Field>
            <Field label="Date format" htmlFor="df">
              <select id="df" className="input" value={s.dateFormat} onChange={(e) => update('dateFormat', e.target.value as any)}>
                <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD</option>
              </select>
            </Field>
            <Field label="Session start month" hint="Default April (4) for India" htmlFor="ssm">
              <select
                id="ssm"
                className="input"
                value={s.sessionStartMonth}
                onChange={(e) => update('sessionStartMonth', Number(e.target.value))}
              >
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                  <option key={m} value={m}>
                    {new Date(2000, m - 1, 1).toLocaleString('en', { month: 'long' })}
                  </option>
                ))}
              </select>
            </Field>
          </FormSection>

          <div className="flex justify-end">
            <button className="btn-primary" onClick={save}>
              <Icon.Check /> Save settings
            </button>
          </div>
        </div>

        <div className="space-y-4">
          <div className="card card-pad">
            <div className="text-sm font-semibold text-slate-700 mb-2">Logo</div>
            <div className="flex items-center gap-4">
              {s.logoDataUrl ? (
                <img src={s.logoDataUrl} className="h-20 w-20 rounded object-contain border border-slate-200 bg-white" />
              ) : (
                <div className="h-20 w-20 rounded bg-slate-100 flex items-center justify-center text-slate-400">
                  <Icon.School />
                </div>
              )}
              <div className="flex-1">
                <input
                  ref={logoInput}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => e.target.files?.[0] && pickLogo(e.target.files[0])}
                />
                <button className="btn-secondary w-full" onClick={() => logoInput.current?.click()}>
                  <Icon.Upload /> Upload logo
                </button>
                {s.logoDataUrl && (
                  <button
                    className="btn-ghost w-full mt-2"
                    onClick={() => setS((p) => ({ ...p, logoDataUrl: undefined }))}
                  >
                    Remove
                  </button>
                )}
                <p className="text-xs text-slate-500 mt-2">PNG/JPG/SVG, &lt; 800KB.</p>
              </div>
            </div>
          </div>

          <div className="card card-pad">
            <div className="text-sm font-semibold text-slate-700 mb-2">Receipt / certificate templates</div>
            <p className="text-xs text-slate-500">
              Will be wired to Finance and Certificate modules in upcoming releases. Today, the school name, code, logo, address, and admission prefix are used wherever a school identity is required.
            </p>
          </div>

          <div className="card card-pad">
            <div className="text-sm font-semibold text-slate-700 mb-2">System</div>
            <div className="text-xs text-slate-500 space-y-1">
              <div>DB version: <span className="font-mono">{db.meta.version}</span></div>
              <div>Seeded: {new Date(db.meta.seededAt ?? '').toLocaleString()}</div>
              <div>Updated: {new Date(s.updatedAt).toLocaleString()}</div>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  )
}
