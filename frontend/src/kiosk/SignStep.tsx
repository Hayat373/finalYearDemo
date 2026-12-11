import { Eraser, Send } from 'lucide-react'
import { useRef, useState } from 'react'
import { SignaturePad, type SignaturePadHandle } from '../components/SignaturePad'
import { Button } from '../components/ui'
import { fieldDisplay } from '../lib/format'
import { t } from '../lib/i18n'
import type { FormDef, KioskState, Lang } from '../lib/types'

export function SignStep({
  form,
  state,
  lang,
  onSubmit,
}: {
  form: FormDef
  state: KioskState
  lang: Lang
  onSubmit: (dataUrl: string) => Promise<void>
}) {
  const pad = useRef<SignaturePadHandle>(null)
  const [empty, setEmpty] = useState(true)
  const [busy, setBusy] = useState(false)
  const other: Lang = lang === 'am' ? 'en' : 'am'

  return (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-[28px] border border-line-strong bg-card shadow-[0_30px_60px_-40px_rgba(14,27,44,0.6)]">
      <div className="tibeb h-3 shrink-0" aria-hidden />
      <div className="px-6 pt-5">
        <div className="text-xs font-semibold uppercase tracking-[0.16em] text-gold-deep">{lang === 'am' ? form.title_am : form.title_en}</div>
        <h2 className="mt-1 text-2xl font-bold">{t('signTitle', lang)}</h2>
      </div>

      <dl className="mx-6 mt-4 grid grid-cols-2 gap-x-6 gap-y-2 rounded-2xl bg-paper px-5 py-4">
        {form.fields
          .filter((f) => state.fields[f.key])
          .map((f) => (
            <div key={f.key} className="min-w-0">
              <dt className="text-xs text-muted">{lang === 'am' ? f.label_am : f.label_en}</dt>
              <dd className={f.kind === 'name' || f.kind === 'text' ? 'truncate font-semibold' : 'truncate font-mono font-semibold'}>
                {f.kind === 'amount' && 'ETB '}
                {fieldDisplay(f.kind, state.fields[f.key])}
              </dd>
            </div>
          ))}
        {state.id?.number && (
          <div>
            <dt className="text-xs text-muted">{t('idNumber', lang)}</dt>
            <dd className="font-mono font-semibold">{state.id.number}</dd>
          </div>
        )}
      </dl>

      <div className="flex min-h-0 flex-1 flex-col px-6 pt-4">
        <p className="text-[15px] font-medium">{t('signDeclare', lang)}</p>
        <p className="text-sm text-muted">{t('signDeclare', other)}</p>
        <div className="mt-3 min-h-[200px] flex-1 rounded-2xl border-2 border-dashed border-gold/60 bg-white">
          <SignaturePad ref={pad} className="size-full min-h-[200px]" onChange={setEmpty} placeholder={t('signHere', lang)} />
        </div>
      </div>

      <div className="flex gap-3 px-6 py-5">
        <Button variant="secondary" size="lg" onClick={() => pad.current?.clear()} disabled={empty}>
          <Eraser className="size-5" /> {t('clear', lang)}
        </Button>
        <Button
          variant="gold"
          size="lg"
          className="flex-1"
          disabled={empty}
          loading={busy}
          onClick={async () => {
            const url = pad.current?.toDataURL()
            if (!url) return
            setBusy(true)
            await onSubmit(url)
            setBusy(false)
          }}
        >
          <Send className="size-5" /> {t('submit', lang)}
        </Button>
      </div>
    </section>
  )
}
