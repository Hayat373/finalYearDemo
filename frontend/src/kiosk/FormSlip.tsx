import clsx from 'clsx'
import { Check, CircleDashed, Delete, Hand, Keyboard, Mic, PenLine, Volume2 } from 'lucide-react'
import { motion } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'
import { Badge, Button, Modal } from '../components/ui'
import { fieldDisplay } from '../lib/format'
import { t } from '../lib/i18n'
import type { FieldDef, FormDef, KioskState, Lang } from '../lib/types'

const SOURCE_ICON: Record<string, typeof Mic> = { voice: Mic, typed: Keyboard, chip: Keyboard, touch: Hand }

export function FormSlip({
  form,
  state,
  lang,
  busy,
  onEdit,
  onConfirm,
  onChange,
  onReadAloud,
  footer,
  compact,
}: {
  form: FormDef
  state: KioskState
  lang: Lang
  busy: boolean
  onEdit: (field: string, value: string) => Promise<string | null>
  onConfirm?: () => void
  onChange?: () => void
  onReadAloud?: () => void
  footer?: ReactNode
  compact?: boolean
}) {
  const [editing, setEditing] = useState<FieldDef | null>(null)
  const other: Lang = lang === 'am' ? 'en' : 'am'
  const editable = state.phase === 'collect' || state.phase === 'review'
  const filled = form.fields.filter((f) => state.fields[f.key] || state.skipped.includes(f.key)).length
  const today = new Date().toLocaleDateString(lang === 'am' ? 'en-GB' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric' })

  return (
    <section className="relative flex min-h-0 flex-col overflow-hidden rounded-[28px] border border-line-strong bg-card shadow-[0_30px_60px_-40px_rgba(14,27,44,0.6)]">
      <div className="tibeb h-3 shrink-0" aria-hidden />
      <header className="flex items-start justify-between gap-4 border-b border-line px-6 pb-4 pt-5">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.16em] text-gold-deep">{t('yourForm', lang)}</div>
          <h2 className="mt-1 text-2xl font-bold tracking-tight">{lang === 'am' ? form.title_am : form.title_en}</h2>
          <div className="text-sm text-muted">{lang === 'am' ? form.title_en : form.title_am}</div>
        </div>
        <div className="text-right">
          <div className="text-xs text-muted">{t('date', lang)}</div>
          <div className="font-mono text-sm font-medium">{today}</div>
          <div className="mt-2 flex items-center justify-end gap-2">
            <div className="h-1.5 w-20 overflow-hidden rounded-full bg-paper-2">
              <motion.div
                className="h-full rounded-full bg-gold"
                animate={{ width: `${(filled / form.fields.length) * 100}%` }}
                transition={{ type: 'spring', stiffness: 160, damping: 24 }}
              />
            </div>
            <span className="font-mono text-xs text-muted">
              {filled}/{form.fields.length}
            </span>
          </div>
        </div>
      </header>

      <div className={clsx('scroll-thin min-h-0 flex-1 overflow-y-auto px-3', compact ? 'py-1' : 'py-2')}>
        {form.fields.map((f) => {
          const value = state.fields[f.key]
          const active = state.last_asked === f.key && state.phase === 'collect'
          const skipped = state.skipped.includes(f.key)
          const flash = state.highlight.includes(f.key)
          const SrcIcon = SOURCE_ICON[state.field_sources[f.key] ?? '']
          return (
            <button
              key={f.key}
              disabled={!editable || busy}
              onClick={() => setEditing(f)}
              className={clsx(
                'slip-rule group relative flex w-full items-center gap-4 rounded-xl px-3 text-left transition-colors',
                compact ? 'py-2' : 'py-3.5',
                active ? 'bg-gold-soft/70' : editable ? 'hover:bg-paper' : '',
              )}
              aria-label={`${f.label_en}: ${value || 'empty'}`}
            >
              {active && <motion.span layoutId="active-field" className="absolute inset-y-2 left-0 w-1 rounded-full bg-gold" />}
              <span
                className={clsx(
                  'grid size-8 shrink-0 place-items-center rounded-full border transition-colors',
                  value ? 'border-ok bg-ok text-white' : active ? 'border-gold bg-card text-gold-deep' : 'border-line-strong text-faint',
                )}
              >
                {value ? <Check className="size-4" strokeWidth={3} /> : <CircleDashed className="size-4" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="text-[15px] font-semibold text-ink">{lang === 'am' ? f.label_am : f.label_en}</span>
                  {!f.required && <span className="text-xs text-faint">({t('optional', lang)})</span>}
                  {active && <Badge tone="gold">{t('nowAsking', lang)}</Badge>}
                </span>
                <span className="block text-xs text-muted">{lang === 'am' ? f.label_en : f.label_am}</span>
              </span>
              <span key={`${f.key}-${value}`} className={clsx('rounded-lg px-2 py-1 text-right', flash && 'animate-flash')}>
                {value ? (
                  <span className={clsx('block font-semibold text-ink', f.kind === 'name' || f.kind === 'text' ? 'text-lg' : 'font-mono text-lg')}>
                    {f.kind === 'amount' && <span className="mr-1 text-sm font-medium text-muted">ETB</span>}
                    {fieldDisplay(f.kind, value)}
                  </span>
                ) : skipped ? (
                  <span className="text-sm italic text-faint">{t('skipped', lang)}</span>
                ) : (
                  <span className="block h-6 w-28 border-b-2 border-dotted border-line-strong" />
                )}
                {SrcIcon && value && (
                  <span className="mt-0.5 flex items-center justify-end gap-1 text-[11px] text-faint">
                    <SrcIcon className="size-3" /> {state.field_sources[f.key]}
                  </span>
                )}
              </span>
              {editable && <PenLine className="size-4 shrink-0 text-faint opacity-0 transition group-hover:opacity-100" />}
            </button>
          )
        })}

        {state.derived.amount_words_am && (
          <div className="mx-3 my-3 rounded-xl bg-paper px-4 py-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted">{t('amountWords', lang)}</div>
            <div className="mt-1 text-[15px] font-medium">{lang === 'am' ? state.derived.amount_words_am : state.derived.amount_words_en}</div>
            <div className="text-xs text-muted">{lang === 'am' ? state.derived.amount_words_en : state.derived.amount_words_am}</div>
          </div>
        )}
      </div>

      {footer ??
        (state.phase === 'review' ? (
          <motion.div
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className="space-y-3 border-t border-line bg-gold-soft/40 px-6 py-5"
          >
            <div className="flex gap-3">
              <Button variant="ok" size="lg" className="flex-1" onClick={onConfirm} loading={busy}>
                <Check className="size-6" /> {t('confirmForm', lang)}
              </Button>
              <Button variant="secondary" size="lg" onClick={onReadAloud} aria-label={t('readAloud', lang)}>
                <Volume2 className="size-6" />
              </Button>
            </div>
            <button onClick={onChange} className="w-full text-center text-[15px] font-medium text-ink-soft underline-offset-4 hover:underline">
              {t('changeSomething', lang)} · <span className="text-muted">{t('changeSomething', other)}</span>
            </button>
          </motion.div>
        ) : editable ? (
          <div className="flex items-center justify-between gap-4 border-t border-line px-6 py-3 text-sm text-muted">
            <span className="flex items-center gap-2">
              <Hand className="size-4" /> {t('tapToEdit', lang)}
            </span>
            <span className="rounded-md border border-dashed border-line-strong px-3 py-1 text-xs">
              {lang === 'am' ? 'ፊርማ — በመጨረሻ' : 'Signature — at the end'}
            </span>
          </div>
        ) : null)}

      <EditSheet field={editing} lang={lang} value={editing ? state.fields[editing.key] ?? '' : ''} onClose={() => setEditing(null)} onSave={onEdit} />
    </section>
  )
}

function EditSheet({
  field,
  lang,
  value,
  onClose,
  onSave,
}: {
  field: FieldDef | null
  lang: Lang
  value: string
  onClose: () => void
  onSave: (field: string, value: string) => Promise<string | null>
}) {
  const [v, setV] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (field) {
      setV(field.kind === 'amount' && value ? String(Number(value)) : value)
      setErr(null)
    }
  }, [field, value])
  if (!field) return <Modal open={false} onClose={onClose}>{null}</Modal>
  const numeric = field.kind === 'account' || field.kind === 'amount' || field.kind === 'phone'
  const save = async () => {
    setSaving(true)
    const e = await onSave(field.key, v)
    setSaving(false)
    if (e) setErr(e)
    else onClose()
  }
  const press = (k: string) => setV((s) => (k === '⌫' ? s.slice(0, -1) : k === '.' && (field.kind !== 'amount' || s.includes('.')) ? s : s + k))
  return (
    <Modal open onClose={onClose} title={lang === 'am' ? field.label_am : field.label_en} width="max-w-md">
      <p className="-mt-2 mb-4 text-[15px] leading-relaxed text-muted">{lang === 'am' ? field.help_am : field.help_en}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <input
          value={v}
          onChange={(e) => setV(e.target.value)}
          inputMode={numeric ? 'decimal' : 'text'}
          autoFocus={!numeric}
          readOnly={numeric}
          className={clsx(
            'w-full rounded-2xl border-2 bg-white px-4 py-3.5 text-2xl outline-none transition',
            numeric && 'font-mono tracking-wider',
            err ? 'border-err' : 'border-line-strong focus:border-ink',
          )}
          aria-invalid={!!err}
        />
        {err && <p className="mt-2 text-[15px] text-err">{err}</p>}
        {numeric && (
          <div className="mt-4 grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', field.kind === 'amount' ? '.' : '', '0', '⌫'].map((k, i) =>
              k ? (
                <button
                  type="button"
                  key={i}
                  onClick={() => press(k)}
                  className="grid h-16 place-items-center rounded-2xl border border-line bg-paper text-2xl font-medium transition hover:bg-paper-2 active:scale-95"
                  aria-label={k === '⌫' ? 'Delete' : k}
                >
                  {k === '⌫' ? <Delete className="size-6" /> : k}
                </button>
              ) : (
                <span key={i} />
              ),
            )}
          </div>
        )}
        <div className="mt-5 flex gap-3">
          <Button type="button" variant="secondary" size="lg" className="flex-1" onClick={onClose}>
            {t('close', lang)}
          </Button>
          <Button type="submit" size="lg" className="flex-1" loading={saving} disabled={!v.trim()}>
            {t('save', lang)}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
