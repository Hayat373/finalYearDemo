import clsx from 'clsx'
import { X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, type ButtonHTMLAttributes, type ReactNode } from 'react'

type Variant = 'primary' | 'gold' | 'secondary' | 'ghost' | 'danger' | 'ok'
type Size = 'sm' | 'md' | 'lg' | 'xl'

const VARIANT: Record<Variant, string> = {
  primary: 'bg-ink text-white hover:bg-ink-2 active:bg-ink-3 shadow-[0_1px_0_rgba(255,255,255,0.08)_inset]',
  gold: 'bg-gold text-ink hover:bg-gold-bright active:brightness-95 font-semibold',
  secondary: 'bg-card text-ink border border-line-strong hover:border-ink-soft hover:bg-white',
  ghost: 'text-ink-soft hover:bg-ink/5',
  danger: 'bg-err text-white hover:brightness-110',
  ok: 'bg-ok text-white hover:brightness-110',
}
const SIZE: Record<Size, string> = {
  sm: 'h-9 px-3 text-sm gap-1.5 rounded-lg',
  md: 'h-11 px-4 text-[15px] gap-2 rounded-xl',
  lg: 'h-14 px-6 text-lg gap-2.5 rounded-2xl',
  xl: 'h-[72px] px-8 text-xl gap-3 rounded-2xl',
}

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  loading,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean }) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      className={clsx(
        'inline-flex select-none items-center justify-center font-medium transition-[background-color,border-color,transform,filter] duration-200 active:scale-[0.98] disabled:opacity-45 disabled:active:scale-100',
        VARIANT[variant],
        SIZE[size],
        className,
      )}
    >
      {loading && <Spinner className="size-4" />}
      {children}
    </button>
  )
}

export function Spinner({ className }: { className?: string }) {
  return (
    <svg className={clsx('animate-spin', className)} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

type Tone = 'neutral' | 'gold' | 'ok' | 'err' | 'warn' | 'info' | 'ink'
const TONE: Record<Tone, string> = {
  neutral: 'bg-paper-2 text-ink-soft border-line',
  gold: 'bg-gold-soft text-gold-deep border-gold/30',
  ok: 'bg-ok-soft text-ok border-ok/20',
  err: 'bg-err-soft text-err border-err/20',
  warn: 'bg-warn-soft text-warn border-warn/20',
  info: 'bg-info-soft text-info border-info/20',
  ink: 'bg-ink text-white border-ink',
}

export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium',
        TONE[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

export function Logo({ dark = false, compact = false }: { dark?: boolean; compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <svg viewBox="0 0 64 64" className="size-10 shrink-0" aria-hidden>
        <rect width="64" height="64" rx="15" fill={dark ? '#fffdf9' : '#0E1B2C'} />
        <path d="M18 22h28M18 32h20M18 42h12" stroke="#C8922A" strokeWidth="5" strokeLinecap="round" />
        <circle cx="46" cy="42" r="5" fill="#C8922A" />
      </svg>
      {!compact && (
        <div className="leading-tight">
          <div className={clsx('text-xl font-bold tracking-tight', dark ? 'text-white' : 'text-ink')}>
            ቃል <span className="font-medium text-gold">Kal</span>
          </div>
          <div className={clsx('text-xs', dark ? 'text-white/60' : 'text-muted')}>Conversational Banking</div>
        </div>
      )}
    </div>
  )
}

export function Modal({
  open,
  onClose,
  title,
  children,
  width = 'max-w-lg',
}: {
  open: boolean
  onClose: () => void
  title?: ReactNode
  children: ReactNode
  width?: string
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4 backdrop-blur-[2px]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && onClose()}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            className={clsx('w-full rounded-3xl border border-line bg-card p-6 shadow-2xl', width)}
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98, transition: { duration: 0.12 } }}
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
          >
            {title && (
              <div className="mb-4 flex items-start justify-between gap-4">
                <h2 className="text-xl font-semibold">{title}</h2>
                <button onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-ink/5" aria-label="Close">
                  <X className="size-5" />
                </button>
              </div>
            )}
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={clsx('rounded-2xl border border-line bg-card', className)}>{children}</div>
}

export function Field({ label, children, hint, error }: { label: ReactNode; children: ReactNode; hint?: ReactNode; error?: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-ink-soft">{label}</span>
      {children}
      {error ? (
        <span className="mt-1 block text-sm text-err">{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-xs text-muted">{hint}</span>
      ) : null}
    </label>
  )
}

export const inputCls =
  'w-full rounded-xl border border-line-strong bg-white px-3.5 py-2.5 text-[15px] text-ink outline-none transition focus:border-ink focus:ring-4 focus:ring-gold/25 placeholder:text-faint'
