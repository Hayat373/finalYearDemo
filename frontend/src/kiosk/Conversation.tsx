import clsx from 'clsx'
import { Keyboard, Mic, MicOff, SendHorizontal, Sparkles, Volume2 } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Logo } from '../components/ui'
import { t } from '../lib/i18n'
import { speak } from '../lib/speech'
import type { HistoryItem, KioskState, Lang } from '../lib/types'

type Speech = {
  supported: boolean
  listening: boolean
  interim: string
  error: string | null
  level: number
  start: () => void
  stop: () => void
}

function chipsFor(state: KioskState, lang: Lang): string[] {
  const am = lang === 'am'
  const f = state.fields
  if (state.phase === 'choose' || !state.transaction_type)
    return am
      ? ['ገንዘብ ማስገባት እፈልጋለሁ', 'ገንዘብ ማውጣት እፈልጋለሁ', 'ወደ 1000987654321 ሂሳብ 2500 ብር ማስተላለፍ እፈልጋለሁ', 'ይህ ምንድን ነው?']
      : ['I want to deposit money', 'I want to withdraw money', 'Transfer 2500 birr to account 1000987654321', 'What is this?']
  if (state.phase === 'review')
    return am
      ? ['አዎ ትክክል ነው', `${Number(f.amount ?? 0)} ሳይሆን ${Number(f.amount) === 3000 ? 4000 : 3000} ነው`, 'አይ ትክክል አይደለም']
      : ['Yes, that is correct', `Not ${Number(f.amount ?? 0)} but ${Number(f.amount) === 3000 ? 4000 : 3000}`, 'No, that is wrong']
  if (state.phase !== 'collect') return am ? ['እርዳታ እፈልጋለሁ'] : ['I need help']
  const byField: Record<string, [string, string][]> = {
    account_number: [['የሂሳብ ቁጥሬ 1000234567891 ነው', 'My account number is 1000234567891'], ['አንድ ዜሮ ዜሮ ዜሮ ሁለት ሶስት አራት አምስት ስድስት ሰባት ስምንት ዘጠኝ አንድ', 'one zero zero zero two three four five six seven eight nine one']],
    account_holder: [['ስሜ አበበ ከበደ ነው', 'My name is Abebe Kebede'], ['አበበ ከበደ', 'Abebe Kebede']],
    depositor_name: [['የራሴ ሂሳብ ነው', 'It is my own account'], ['ስሜ ሰላም ገብሬ ነው', 'My name is Selam Gebre']],
    depositor_phone: [['ስልኬ 0911234567 ነው', 'My phone is 0911234567']],
    amount: [['አምስት ሺህ ብር', 'Five thousand birr'], ['ሁለት ሺህ አምስት መቶ ብር', '2,500 birr']],
    beneficiary_account: [['ወደ 1000987654321 ሂሳብ', 'To account 1000987654321']],
    beneficiary_name: [['ተቀባዩ አልማዝ ታደሰ ነው', 'The beneficiary is Almaz Tadesse']],
    purpose: [['የቤት ኪራይ', 'House rent'], ['እለፍ', 'Skip']],
  }
  const out = (byField[state.last_asked ?? ''] ?? []).map(([a, e]) => (am ? a : e))
  const alt = Number(f.amount) === 3000 ? 4000 : 3000
  if (f.amount) out.push(am ? `${Number(f.amount)} ሳይሆን ${alt} ነው` : `Not ${Number(f.amount)} but ${alt}`)
  out.push(am ? 'ይህ ምን ማለት ነው?' : 'What does this mean?')
  return out
}

export function Conversation({
  state,
  lang,
  busy,
  speech,
  onSend,
}: {
  state: KioskState
  lang: Lang
  busy: boolean
  speech: Speech
  onSend: (text: string, source: 'typed' | 'chip') => void
}) {
  const [text, setText] = useState('')
  const [typing, setTyping] = useState(!speech.supported)
  const scroller = useRef<HTMLDivElement>(null)
  const chips = useMemo(() => chipsFor(state, lang), [state, lang])
  const other: Lang = lang === 'am' ? 'en' : 'am'

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' })
  }, [state.history.length, busy, speech.interim])

  const submit = () => {
    const v = text.trim()
    if (!v || busy) return
    onSend(v, 'typed')
    setText('')
  }

  return (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-[28px] border border-line bg-card">
      <div ref={scroller} className="scroll-thin flex-1 space-y-4 overflow-y-auto px-6 py-6" aria-live="polite">
        {state.history.map((h, i) => (
          <Bubble key={i} h={h} lang={lang} other={other} />
        ))}
        <AnimatePresence>
          {busy && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-3 pl-1">
              <Logo compact />
              <span className="flex gap-1 rounded-2xl bg-paper px-4 py-3">
                {[0, 1, 2].map((d) => (
                  <motion.span
                    key={d}
                    className="size-2 rounded-full bg-ink-soft"
                    animate={{ opacity: [0.25, 1, 0.25] }}
                    transition={{ repeat: Infinity, duration: 1, delay: d * 0.15 }}
                  />
                ))}
              </span>
            </motion.div>
          )}
          {speech.listening && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="ml-auto max-w-[85%] rounded-2xl rounded-br-md border-2 border-dashed border-gold/60 bg-gold-soft/60 px-4 py-3 text-lg text-ink-soft"
            >
              {speech.interim || t('listening', lang)}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="border-t border-line bg-paper/60 px-5 pb-5 pt-3">
        <div className="mb-3 flex items-center gap-2 overflow-x-auto pb-1 scroll-thin">
          <span className="flex shrink-0 items-center gap-1 text-xs font-semibold uppercase tracking-wider text-muted">
            <Sparkles className="size-3.5" /> {t('trySaying', lang)}
          </span>
          {chips.map((c) => (
            <button
              key={c}
              disabled={busy}
              onClick={() => onSend(c, 'chip')}
              className="shrink-0 rounded-full border border-line-strong bg-card px-3.5 py-1.5 text-[15px] text-ink transition hover:border-ink hover:bg-white disabled:opacity-50"
            >
              {c}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-4">
          <MicButton speech={speech} lang={lang} disabled={busy} />
          <div className="min-w-0 flex-1">
            {typing || !speech.supported ? (
              <form
                className="flex items-center gap-2 rounded-2xl border border-line-strong bg-white p-1.5 focus-within:border-ink focus-within:ring-4 focus-within:ring-gold/25"
                onSubmit={(e) => {
                  e.preventDefault()
                  submit()
                }}
              >
                <input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={t('typeHere', lang)}
                  className="min-w-0 flex-1 bg-transparent px-3 py-2 text-lg outline-none placeholder:text-faint"
                  aria-label={t('typeHere', lang)}
                  autoFocus
                />
                <button
                  type="submit"
                  disabled={!text.trim() || busy}
                  className="grid size-11 place-items-center rounded-xl bg-ink text-white transition hover:bg-ink-2 disabled:opacity-30"
                  aria-label={t('send', lang)}
                >
                  <SendHorizontal className="size-5" />
                </button>
              </form>
            ) : (
              <div>
                <div className="text-xl font-semibold">{speech.listening ? t('tapToStop', lang) : t('tapToSpeak', lang)}</div>
                <div className="text-sm text-muted">{speech.listening ? t('listening', other) : t('tapToSpeak', other)}</div>
              </div>
            )}
            {speech.error && (
              <p className="mt-1 text-sm text-err">
                {speech.error === 'unsupported' || speech.error === 'language-not-supported'
                  ? t('micUnsupported', lang)
                  : speech.error === 'not-allowed'
                    ? lang === 'am' ? 'የማይክሮፎን ፈቃድ ተከልክሏል።' : 'Microphone permission was denied.'
                    : `${lang === 'am' ? 'የድምፅ ስህተት' : 'Speech error'}: ${speech.error}`}
              </p>
            )}
          </div>
          {speech.supported && (
            <button
              onClick={() => setTyping((v) => !v)}
              className={clsx(
                'grid size-12 shrink-0 place-items-center rounded-xl border transition',
                typing ? 'border-ink bg-ink text-white' : 'border-line-strong bg-card text-ink-soft hover:border-ink',
              )}
              aria-label="Toggle keyboard"
              aria-pressed={typing}
            >
              <Keyboard className="size-5" />
            </button>
          )}
        </div>
      </div>
    </section>
  )
}

function Bubble({ h, lang, other }: { h: HistoryItem; lang: Lang; other: Lang }) {
  if (h.role === 'user')
    return (
      <div className="flex animate-rise justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-md bg-ink px-4 py-3 text-lg leading-snug text-white">
          {h.text}
          <div className="mt-1 flex items-center justify-end gap-1 text-[11px] uppercase tracking-wider text-white/50">
            {h.source === 'voice' ? <Mic className="size-3" /> : <Keyboard className="size-3" />}
            {h.source}
          </div>
        </div>
      </div>
    )
  const main = (lang === 'am' ? h.am : h.en) ?? ''
  const sub = (other === 'am' ? h.am : h.en) ?? ''
  return (
    <div className="flex animate-rise items-start gap-3">
      <Logo compact />
      <div className="group max-w-[88%] rounded-2xl rounded-tl-md bg-paper px-4 py-3">
        <p className="text-lg leading-relaxed text-ink">{main}</p>
        <p className="mt-1.5 text-[13px] leading-snug text-muted">{sub}</p>
        <button
          onClick={() => speak(main, lang)}
          className="mt-1 -ml-1 inline-flex items-center gap-1 rounded-md px-1 py-0.5 text-xs text-faint opacity-0 transition group-hover:opacity-100 hover:text-ink focus:opacity-100"
        >
          <Volume2 className="size-3.5" /> {lang === 'am' ? 'ድገም' : 'Replay'}
        </button>
      </div>
    </div>
  )
}

function MicButton({ speech, lang, disabled }: { speech: Speech; lang: Lang; disabled: boolean }) {
  const bars = 5
  return (
    <button
      onClick={() => (speech.listening ? speech.stop() : speech.start())}
      disabled={disabled || !speech.supported}
      aria-label={speech.listening ? t('tapToStop', lang) : t('tapToSpeak', lang)}
      aria-pressed={speech.listening}
      className={clsx(
        'relative grid size-[84px] shrink-0 place-items-center rounded-full transition-colors duration-200',
        speech.listening ? 'bg-err text-white' : 'bg-gold text-ink hover:bg-gold-bright',
        'disabled:bg-line disabled:text-faint',
      )}
    >
      {speech.listening && (
        <>
          <span className="absolute inset-0 rounded-full bg-err/40 animate-ring" />
          <span
            className="absolute inset-0 rounded-full bg-err/25 transition-transform duration-75"
            style={{ transform: `scale(${1 + speech.level * 0.45})` }}
          />
        </>
      )}
      {speech.listening ? (
        <span className="relative flex h-8 items-center gap-1">
          {Array.from({ length: bars }).map((_, i) => (
            <span
              key={i}
              className="w-1.5 rounded-full bg-white transition-[height] duration-75"
              style={{ height: `${8 + speech.level * 26 * (1 - Math.abs(i - 2) / 3)}px` }}
            />
          ))}
        </span>
      ) : speech.supported ? (
        <Mic className="relative size-9" strokeWidth={2.2} />
      ) : (
        <MicOff className="size-8" />
      )}
    </button>
  )
}
