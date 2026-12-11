import clsx from 'clsx'
import { FileText, Search, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { inputCls } from '../components/ui'

const ctl = inputCls.replace('w-full ', '')
import { staff } from '../lib/api'
import { clock, groupDigits, money } from '../lib/format'
import type { TicketSummary } from '../lib/types'
import { ProcessingBadge, TypeIcon, typeLabel } from './common'
import { TicketPanel } from './TicketPanel'

export function Records() {
  const [q, setQ] = useState('')
  const [type, setType] = useState('')
  const [status, setStatus] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [rows, setRows] = useState<TicketSummary[] | null>(null)
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => {
    const id = setTimeout(() => {
      staff
        .records({ q, type, status, date_from: from, date_to: to })
        .then(setRows)
        .catch(() => setRows([]))
    }, 250)
    return () => clearTimeout(id)
  }, [q, type, status, from, to])

  return (
    <div className="relative flex h-full flex-col">
      <div className="border-b border-line bg-card px-8 py-6">
        <h1 className="text-2xl font-bold tracking-tight">Signed records</h1>
        <p className="text-sm text-muted">Finalised read-only PDF snapshots with integrity hashes. Search by ticket, account, name or ID number.</p>
        <div className="mt-5 flex flex-wrap items-end gap-3">
          <div className="relative min-w-72 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
            <input className={clsx(inputCls, 'pl-9')} placeholder="Ticket, account number, name, ID…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search records" />
          </div>
          <select className={clsx(ctl, 'w-44')} value={type} onChange={(e) => setType(e.target.value)} aria-label="Type">
            <option value="">All types</option>
            <option value="DEPOSIT">Deposit</option>
            <option value="WITHDRAWAL">Withdrawal</option>
            <option value="TRANSFER">Transfer</option>
          </select>
          <select className={clsx(ctl, 'w-40')} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
            <option value="">Any outcome</option>
            <option value="completed">Completed</option>
            <option value="rejected">Rejected</option>
          </select>
          <input type="date" className={clsx(ctl, 'w-40')} value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
          <input type="date" className={clsx(ctl, 'w-40')} value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
        </div>
      </div>

      <div className="scroll-thin flex-1 overflow-auto px-8 py-5">
        <table className="w-full border-separate border-spacing-y-1.5 text-left">
          <thead className="text-xs uppercase tracking-wider text-muted">
            <tr>
              <th className="px-4 py-2 font-medium">Ticket</th>
              <th className="px-4 py-2 font-medium">Type</th>
              <th className="px-4 py-2 font-medium">Customer</th>
              <th className="px-4 py-2 font-medium">Account</th>
              <th className="px-4 py-2 text-right font-medium">Amount (ETB)</th>
              <th className="px-4 py-2 font-medium">Processed</th>
              <th className="px-4 py-2 font-medium">Outcome</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody>
            {rows?.map((r) => (
              <tr key={r.id} onClick={() => setOpen(r.id)} className="cursor-pointer bg-card transition hover:bg-white [&>td:first-child]:rounded-l-xl [&>td:last-child]:rounded-r-xl">
                <td className="px-4 py-3 font-mono font-semibold">{r.number}</td>
                <td className="px-4 py-3">
                  <span className="flex items-center gap-2">
                    <TypeIcon t={r} className="size-4 text-gold-deep" /> {typeLabel(r)}
                  </span>
                </td>
                <td className="max-w-52 truncate px-4 py-3">{r.customer_name ?? '—'}</td>
                <td className="px-4 py-3 font-mono text-sm">{groupDigits(r.account_number)}</td>
                <td className="px-4 py-3 text-right font-mono">{money(r.amount)}</td>
                <td className="px-4 py-3 text-sm text-muted">
                  {r.completed_at ? new Date(r.completed_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : '—'} {clock(r.completed_at)}
                </td>
                <td className="px-4 py-3">
                  <ProcessingBadge s={r.processing_status} />
                </td>
                <td className="px-4 py-3 text-right">{r.has_pdf && <FileText className="ml-auto size-4 text-faint" aria-label="Has PDF" />}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows && !rows.length && <p className="py-16 text-center text-muted">No records match these filters.</p>}
      </div>

      <AnimatePresence>
        {open && (
          <>
            <motion.div className="fixed inset-0 z-30 bg-ink/30" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(null)} />
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 320, damping: 36 }}
              className="fixed inset-y-0 right-0 z-40 w-[min(1000px,92vw)] bg-paper shadow-2xl"
            >
              <button onClick={() => setOpen(null)} className="absolute right-4 top-4 z-10 rounded-lg bg-card p-2 shadow hover:bg-white" aria-label="Close">
                <X className="size-5" />
              </button>
              <TicketPanel id={open} readOnly />
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}
