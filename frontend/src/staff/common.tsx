import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, Headset } from 'lucide-react'
import { Badge } from '../components/ui'
import type { TicketSummary, TxType } from '../lib/types'

export const TYPE_ICON: Record<TxType, typeof ArrowDownToLine> = {
  DEPOSIT: ArrowDownToLine,
  WITHDRAWAL: ArrowUpFromLine,
  TRANSFER: ArrowLeftRight,
}

export function TypeIcon({ t, className }: { t: TicketSummary; className?: string }) {
  const Icon = t.kind === 'assistance' && !t.transaction_type ? Headset : TYPE_ICON[t.transaction_type ?? 'DEPOSIT']
  return <Icon className={className} />
}

export function QueueBadge({ s }: { s: TicketSummary['queue_status'] }) {
  const m = { waiting: ['neutral', 'Waiting'], called: ['info', 'Called'], serving: ['info', 'At counter'], done: ['neutral', 'Done'] } as const
  return <Badge tone={m[s][0]}>{m[s][1]}</Badge>
}

export function ProcessingBadge({ s }: { s: TicketSummary['processing_status'] }) {
  const m = {
    pending_review: ['warn', 'Pending review'],
    verified: ['info', 'Verified'],
    completed: ['ok', 'Completed'],
    rejected: ['err', 'Rejected'],
    cancelled: ['neutral', 'Cancelled'],
  } as const
  return <Badge tone={m[s][0]}>{m[s][1]}</Badge>
}

export function typeLabel(t: TicketSummary) {
  if (t.kind === 'assistance' && !t.transaction_type) return 'Assistance request'
  return t.type_name?.en ?? t.transaction_type ?? '—'
}
