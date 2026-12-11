import clsx from 'clsx'
import { BellRing, Inbox } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useState } from 'react'
import { Badge, Button } from '../components/ui'
import { ApiError, staff } from '../lib/api'
import { groupDigits, money, since } from '../lib/format'
import type { TicketSummary } from '../lib/types'
import { useAuth } from './auth'
import { QueueBadge, ProcessingBadge, TypeIcon, typeLabel } from './common'
import { TicketPanel } from './TicketPanel'

export function Queue() {
  const { user } = useAuth()
  const [scope, setScope] = useState<'active' | 'done'>('active')
  const [items, setItems] = useState<TicketSummary[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [now, setNow] = useState(new Date())
  const [msg, setMsg] = useState<string | null>(null)
  const [calling, setCalling] = useState(false)

  const load = useCallback(() => staff.queue(scope).then(setItems).catch(() => {}), [scope])
  useEffect(() => {
    load()
    const id = setInterval(() => {
      load()
      setNow(new Date())
    }, 3000)
    return () => clearInterval(id)
  }, [load])

  const callNext = async () => {
    setCalling(true)
    setMsg(null)
    try {
      const t = await staff.callNext()
      setSelected(t.id)
      setScope('active')
      load()
    } catch (e) {
      setMsg(e instanceof ApiError ? String(e.detail) : 'Failed')
    } finally {
      setCalling(false)
    }
  }

  const waiting = items.filter((t) => t.queue_status === 'waiting')
  const mine = items.filter((t) => t.queue_status === 'serving' && t.teller?.name === user?.full_name)

  return (
    <div className="flex h-full">
      <section className="flex w-[400px] shrink-0 flex-col border-r border-line bg-card">
        <div className="border-b border-line p-5">
          <div className="flex items-end justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Queue</h1>
              <p className="text-sm text-muted">
                {user?.counter} · <span className="font-mono">{waiting.length}</span> waiting
              </p>
            </div>
            <Button variant="gold" onClick={callNext} loading={calling} disabled={!waiting.length}>
              <BellRing className="size-4" /> Call next
            </Button>
          </div>
          {msg && <p className="mt-2 text-sm text-err">{msg}</p>}
          <div className="mt-4 grid grid-cols-2 rounded-xl bg-paper-2 p-1 text-sm font-medium">
            {(['active', 'done'] as const).map((s) => (
              <button
                key={s}
                onClick={() => setScope(s)}
                className={clsx('rounded-lg py-1.5 transition', scope === s ? 'bg-card shadow-sm' : 'text-muted hover:text-ink')}
              >
                {s === 'active' ? 'Active' : 'Finished today'}
              </button>
            ))}
          </div>
        </div>
        <div className="scroll-thin flex-1 overflow-y-auto p-3">
          {!items.length && (
            <div className="grid h-64 place-items-center text-center text-muted">
              <div>
                <Inbox className="mx-auto mb-2 size-8" />
                No tickets here yet.
              </div>
            </div>
          )}
          <AnimatePresence initial={false}>
            {items.map((t) => (
              <motion.button
                layout
                key={t.id}
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                onClick={() => setSelected(t.id)}
                className={clsx(
                  'mb-2 flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition-colors',
                  selected === t.id ? 'border-ink bg-white shadow-sm' : 'border-transparent hover:bg-paper',
                  mine.some((m) => m.id === t.id) && selected !== t.id && 'border-info/30 bg-info-soft/40',
                )}
              >
                <span
                  className={clsx(
                    'grid size-11 shrink-0 place-items-center rounded-xl',
                    t.kind === 'assistance' ? 'bg-gold-soft text-gold-deep' : 'bg-ink text-gold',
                  )}
                >
                  <TypeIcon t={t} className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="font-mono text-lg font-semibold">{t.number}</span>
                    {t.kind === 'assistance' && <Badge tone="gold">Assist</Badge>}
                    <span className="ml-auto text-xs text-muted">{since(t.created_at, now)}</span>
                  </span>
                  <span className="flex items-center gap-2 text-sm text-ink-soft">
                    <span className="truncate">{typeLabel(t)}</span>
                    {t.amount && <span className="ml-auto shrink-0 font-mono">ETB {money(t.amount)}</span>}
                  </span>
                  <span className="mt-1 flex items-center gap-1.5">
                    {scope === 'active' ? <QueueBadge s={t.queue_status} /> : <ProcessingBadge s={t.processing_status} />}
                    {t.account_number && <span className="truncate font-mono text-xs text-faint">{groupDigits(t.account_number)}</span>}
                  </span>
                </span>
              </motion.button>
            ))}
          </AnimatePresence>
        </div>
      </section>
      <section className="min-w-0 flex-1 overflow-hidden bg-paper">
        {selected ? (
          <TicketPanel id={selected} onChanged={load} />
        ) : (
          <div className="grid h-full place-items-center p-10 text-center">
            <div className="max-w-sm">
              <div className="mx-auto mb-4 grid size-16 place-items-center rounded-2xl bg-ink text-gold">
                <BellRing className="size-7" />
              </div>
              <h2 className="text-xl font-semibold">Ready for the next customer</h2>
              <p className="mt-2 text-muted">Press “Call next” to bring the oldest waiting ticket to your counter, or pick a ticket from the list.</p>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
