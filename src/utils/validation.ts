export function isEmail(s: string | undefined | null): boolean {
  if (!s) return false
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim())
}

export function isPhone(s: string | undefined | null): boolean {
  if (!s) return false
  const digits = s.replace(/\D/g, '')
  return digits.length >= 7 && digits.length <= 15
}

export function isPincode(s: string | undefined | null): boolean {
  if (!s) return false
  return /^\d{6}$/.test(s.trim())
}

export function isAadhaar(s: string | undefined | null): boolean {
  if (!s) return false
  return /^\d{12}$/.test(s.replace(/\s/g, ''))
}

export function isDate(s: string | undefined | null): boolean {
  if (!s) return false
  const d = new Date(s)
  return !isNaN(d.getTime())
}

export function isFuture(s: string | undefined | null): boolean {
  if (!s) return false
  return new Date(s).getTime() > Date.now()
}

export function isAdult(s: string | undefined | null): boolean {
  if (!s) return false
  const d = new Date(s)
  if (isNaN(d.getTime())) return false
  const age = (Date.now() - d.getTime()) / (1000 * 60 * 60 * 24 * 365.25)
  return age >= 18
}
