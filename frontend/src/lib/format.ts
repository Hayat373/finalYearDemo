export function money(v: string | number | null | undefined): string {
  if (v === null || v === undefined || v === '') return '—'
  const n = typeof v === 'number' ? v : Number(v)
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** 1000234567891 → 1000 2345 6789 1 (easier to read back) */
export function groupDigits(v: string | null | undefined, size = 4): string {
  if (!v) return '—'
  return v.replace(new RegExp(`(\\d{${size}})(?=\\d)`, 'g'), '$1 ')
}

export function fieldDisplay(kind: string, v: string | null | undefined): string {
  if (!v) return ''
  if (kind === 'amount') return money(v)
  if (kind === 'account') return groupDigits(v)
  if (kind === 'phone') return v.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3')
  return v
}

export function since(iso: string | null, to: Date = new Date()): string {
  if (!iso) return '—'
  const s = Math.max(0, Math.round((to.getTime() - new Date(iso).getTime()) / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} min`
  return `${Math.floor(m / 60)}h ${m % 60}m`
}

export function clock(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

export function duration(sec: number | null | undefined): string {
  if (sec === null || sec === undefined) return '—'
  if (sec < 60) return `${Math.round(sec)}s`
  return `${Math.floor(sec / 60)}m ${Math.round(sec % 60)}s`
}
