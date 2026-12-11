import { ArrowDownToLine, ArrowLeftRight, ArrowRight, ArrowUpFromLine, Mic } from 'lucide-react'
import { motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { kiosk } from '../lib/api'
import { t } from '../lib/i18n'
import type { Lang, TxType } from '../lib/types'

const SERVICES: { type: TxType; icon: typeof ArrowDownToLine; am: string; en: string; am_sub: string; en_sub: string }[] = [
  { type: 'DEPOSIT', icon: ArrowDownToLine, am: 'ገንዘብ ገቢ', en: 'Deposit', am_sub: 'ወደ ሂሳብ ጥሬ ገንዘብ ማስገባት', en_sub: 'Put cash into an account' },
  { type: 'WITHDRAWAL', icon: ArrowUpFromLine, am: 'ገንዘብ ወጪ', en: 'Withdrawal', am_sub: 'ከሂሳብዎ ጥሬ ገንዘብ ማውጣት', en_sub: 'Take cash out of your account' },
  { type: 'TRANSFER', icon: ArrowLeftRight, am: 'ገንዘብ ማስተላለፍ', en: 'Transfer', am_sub: 'ከሂሳብ ወደ ሂሳብ ማስተላለፍ', en_sub: 'Move money to another account' },
]

export function Welcome({ lang, busy, onPick, onSpeak }: { lang: Lang; busy: boolean; onPick: (t: TxType) => void; onSpeak: () => void }) {
  const [display, setDisplay] = useState<{ waiting: number; serving: { number: string; counter: string | null }[] } | null>(null)
  useEffect(() => {
    let alive = true
    const load = () => kiosk.display().then((d) => alive && setDisplay(d)).catch(() => {})
    load()
    const id = setInterval(load, 5000)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [])
  const other: Lang = lang === 'am' ? 'en' : 'am'

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-10 px-8 py-10 lg:grid-cols-[1.05fr_1fr] lg:px-16 lg:py-14">
      <section className="flex flex-col justify-center gap-12">
        <div className="animate-rise">
          <p className="mb-4 text-sm font-semibold uppercase tracking-[0.18em] text-gold-deep">{t('branch', lang)}</p>
          <h1 className="text-6xl font-bold leading-[1.05] tracking-tight text-ink xl:text-7xl">{t('welcome', lang)}</h1>
          <p className="mt-2 text-2xl text-muted">{t('welcome', other)}</p>
          <p className="mt-8 max-w-xl text-xl leading-relaxed text-ink-soft">{t('welcomeSub', lang)}</p>
        </div>

        <div className="animate-rise [animation-delay:120ms]">
          <button
            onClick={onSpeak}
            disabled={busy}
            className="group flex items-center gap-6 rounded-[28px] border border-line bg-card p-4 pr-8 text-left shadow-[0_18px_40px_-28px_rgba(14,27,44,0.55)] transition hover:border-gold/60"
          >
            <span className="relative grid size-20 place-items-center rounded-full bg-gold text-ink">
              <span className="absolute inset-0 rounded-full bg-gold/50 animate-ring" />
              <Mic className="relative size-9" strokeWidth={2.2} />
            </span>
            <span>
              <span className="block text-2xl font-semibold">{t('orSay', lang)}</span>
              <span className="mt-1 block text-lg text-muted">
                {lang === 'am' ? '«ገንዘብ ማስገባት እፈልጋለሁ»' : '“I want to deposit money”'}
              </span>
            </span>
          </button>
        </div>

        {display && (
          <div className="flex flex-wrap items-center gap-x-8 gap-y-3 text-ink-soft">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-muted">{t('nowServing', lang)}</div>
              <div className="mt-1 flex gap-2">
                {display.serving.length ? (
                  display.serving.map((s) => (
                    <span key={s.number} className="rounded-lg bg-ink px-3 py-1 font-mono text-lg font-semibold text-white">
                      {s.number}
                      {s.counter && <span className="ml-2 text-xs font-normal text-white/60">{s.counter}</span>}
                    </span>
                  ))
                ) : (
                  <span className="text-lg">—</span>
                )}
              </div>
            </div>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-muted">{lang === 'am' ? 'በወረፋ ላይ' : 'Waiting'}</div>
              <div className="mt-1 font-mono text-2xl font-semibold">{display.waiting}</div>
            </div>
          </div>
        )}
      </section>

      <section className="flex flex-col justify-center">
        <h2 className="mb-5 text-lg font-semibold text-muted">
          {t('chooseService', lang)} <span className="font-normal text-faint">· {t('chooseService', other)}</span>
        </h2>
        <div className="flex flex-col gap-4">
          {SERVICES.map((s, i) => (
            <motion.button
              key={s.type}
              disabled={busy}
              onClick={() => onPick(s.type)}
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.08 * i + 0.1, type: 'spring', stiffness: 260, damping: 28 }}
              whileTap={{ scale: 0.985 }}
              className="group flex items-center gap-6 rounded-3xl border border-line bg-card px-6 py-6 text-left transition-colors hover:border-ink/40 hover:bg-white disabled:opacity-60"
            >
              <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-ink text-gold transition-transform group-hover:-rotate-3">
                <s.icon className="size-8" strokeWidth={2} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-3xl font-bold tracking-tight">{lang === 'am' ? s.am : s.en}</span>
                <span className="mt-0.5 block text-lg text-muted">
                  {lang === 'am' ? s.am_sub : s.en_sub} · <span className="text-faint">{lang === 'am' ? s.en : s.am}</span>
                </span>
              </span>
              <ArrowRight className="size-7 text-faint transition group-hover:translate-x-1 group-hover:text-ink" />
            </motion.button>
          ))}
        </div>
      </section>
    </div>
  )
}
