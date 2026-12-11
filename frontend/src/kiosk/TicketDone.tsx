import { CheckCircle2, Headset } from 'lucide-react'
import { motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { Button } from '../components/ui'
import { kiosk } from '../lib/api'
import { money } from '../lib/format'
import { t } from '../lib/i18n'
import type { Lang, TicketSummary } from '../lib/types'

const RESET_AFTER = 30

export function TicketDone({ ticket, ahead, lang, onDone }: { ticket: TicketSummary; ahead: number; lang: Lang; onDone: () => void }) {
  const [left, setLeft] = useState(RESET_AFTER)
  const [serving, setServing] = useState<{ number: string; counter: string | null }[]>([])
  const assist = ticket.kind === 'assistance'
  const other: Lang = lang === 'am' ? 'en' : 'am'

  useEffect(() => {
    const id = setInterval(() => setLeft((s) => s - 1), 1000)
    kiosk.display().then((d) => setServing(d.serving)).catch(() => {})
    return () => clearInterval(id)
  }, [])
  useEffect(() => {
    if (left <= 0) onDone()
  }, [left, onDone])

  return (
    <div className="flex flex-1 items-center justify-center p-8">
      <div className="grid w-full max-w-5xl items-center gap-12 lg:grid-cols-[1fr_400px]">
        <div className="animate-rise">
          <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 18 }}>
            {assist ? <Headset className="size-16 text-gold-deep" /> : <CheckCircle2 className="size-16 text-ok" />}
          </motion.div>
          <h1 className="mt-6 text-5xl font-bold tracking-tight">
            {assist ? t('assistTitle', lang) : lang === 'am' ? 'ቅጽዎ ተልኳል' : 'Your form is submitted'}
          </h1>
          <p className="mt-2 text-xl text-muted">{assist ? t('assistTitle', other) : other === 'am' ? 'ቅጽዎ ተልኳል' : 'Your form is submitted'}</p>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-soft">{t('ticketSub', lang)}</p>
          <div className="mt-10 flex flex-wrap items-center gap-4">
            <Button size="xl" onClick={onDone}>
              {t('done', lang)}
            </Button>
            <span className="text-muted">{t('resetIn', lang, { n: Math.max(0, left) })}</span>
          </div>
        </div>

        <motion.div
          initial={{ y: 40, opacity: 0, rotate: 2 }}
          animate={{ y: 0, opacity: 1, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 180, damping: 20, delay: 0.1 }}
          className="relative overflow-hidden rounded-[28px] bg-ink text-white shadow-[0_40px_80px_-40px_rgba(14,27,44,0.9)]"
        >
          <div className="tibeb h-3" aria-hidden />
          <div className="px-8 pb-6 pt-7 text-center">
            <div className="text-sm uppercase tracking-[0.2em] text-white/60">{t('ticketTitle', lang)}</div>
            <div className="mt-3 font-mono text-[88px] font-semibold leading-none tracking-tight text-gold-bright">{ticket.number}</div>
            <div className="mt-4 text-lg">
              {assist ? (lang === 'am' ? 'የሰራተኛ እርዳታ' : 'Teller assistance') : ticket.type_name?.[lang]}
            </div>
            {ticket.amount && <div className="mt-1 font-mono text-white/70">ETB {money(ticket.amount)}</div>}
          </div>
          <div className="relative mx-6 border-t-2 border-dashed border-white/20">
            <span className="absolute -left-10 -top-4 size-8 rounded-full bg-paper" />
            <span className="absolute -right-10 -top-4 size-8 rounded-full bg-paper" />
          </div>
          <div className="grid grid-cols-2 gap-4 px-8 py-6 text-center">
            <div>
              <div className="text-xs uppercase tracking-wider text-white/50">{t('ahead', lang)}</div>
              <div className="mt-1 font-mono text-3xl font-semibold">{ahead}</div>
            </div>
            <div>
              <div className="text-xs uppercase tracking-wider text-white/50">{t('nowServing', lang)}</div>
              <div className="mt-1 font-mono text-3xl font-semibold">{serving[0]?.number ?? '—'}</div>
            </div>
          </div>
          <div className="bg-white/5 px-8 py-3 text-center text-xs text-white/50">
            {new Date(ticket.created_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })} · Branch 001
          </div>
        </motion.div>
      </div>
    </div>
  )
}
