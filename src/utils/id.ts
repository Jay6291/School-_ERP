// Tiny ID generator — stable across runs, no external dep
export function uid(prefix = 'id'): string {
  const r = Math.random().toString(36).slice(2, 9)
  const t = Date.now().toString(36)
  return `${prefix}_${t}${r}`
}

export function nowISO(): string {
  return new Date().toISOString()
}
