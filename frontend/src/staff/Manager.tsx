import clsx from 'clsx'
import { BrainCircuit, Clock, Headset, ListChecks, PenLine, Users } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, Spinner } from '../components/ui'
import { staff, type AuditRow, type ManagerSummary } from '../lib/api'
import { clock, duration } from '../lib/format'

// Validated against the card surface (#fffdf9) with the dataviz palette checker.
const SERIES = '#2563a6'
const ACCENT = '#b07a1e'

const TYPE_LABEL: Record<string, string> = { DEPOSIT: 'Deposit', WITHDRAWAL: 'Withdrawal', TRANSFER: 'Transfer', UNSPECIFIED: 'Assistance (no form yet)' }
const STATUS_LABEL: Record<string, string> = { pending_review: 'Pending review', verified: 'Verified', completed: 'Completed', rejected: 'Rejected', cancelled: 'Cancelled' }

function Kpi({ icon, label, value, sub }: { icon: ReactNode; label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <Card className="p-5">
      <div className="flex items-center gap-2 text-sm text-muted">
        {icon}
        {label}
      </div>
      <div className="mt-2 font-mono text-3xl font-semibold tracking-tight">{value}</div>
      {sub && <div className="mt-1 text-xs text-muted">{sub}</div>}
    </Card>
  )
}

function ChartTip({ active, payload, label, unit }: { active?: boolean; payload?: { value: number }[]; label?: string; unit: string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border border-line bg-card px-3 py-2 text-sm shadow-lg">
      <div className="text-xs text-muted">{label}</div>
      <div className="font-mono font-semibold">
        {payload[0].value} {unit}
      </div>
    </div>
  )
}

function HBars({ data, color = SERIES, unit }: { data: { name: string; value: number }[]; color?: string; unit: string }) {
  const max = Math.max(1, ...data.map((d) => d.value))
  return (
    <div className="space-y-2.5">
      {data.map((d) => (
        <div key={d.name} className="group grid grid-cols-[160px_1fr_48px] items-center gap-3 text-sm" title={`${d.name}: ${d.value} ${unit}`}>
          <span className="truncate text-ink-soft">{d.name}</span>
          <span className="h-3 rounded-r-[4px] bg-paper-2">
            <span className="block h-full rounded-r-[4px] transition-[width] duration-500 group-hover:brightness-110" style={{ width: `${(d.value / max) * 100}%`, background: color }} />
          </span>
          <span className="text-right font-mono text-ink">{d.value}</span>
        </div>
      ))}
      {!data.length && <p className="text-sm text-muted">No data yet.</p>}
    </div>
  )
}

export function Manager() {
  const [days, setDays] = useState(1)
  const [s, setS] = useState<ManagerSummary | null>(null)
  const [audit, setAudit] = useState<AuditRow[]>([])
  const [filter, setFilter] = useState('')

  useEffect(() => {
    const load = () => {
      staff.summary(days).then(setS).catch(() => {})
      staff.audit().then(setAudit).catch(() => {})
    }
    load()
    const id = setInterval(load, 10000)
    return () => clearInterval(id)
  }, [days])

  if (!s)
    return (
      <div className="grid h-full place-items-center">
        <Spinner className="size-7 text-ink-soft" />
      </div>
    )

  const typeData = Object.entries(s.by_type).map(([k, v]) => ({ name: TYPE_LABEL[k] ?? k, value: v }))
  const statusData = Object.entries(s.by_status).map(([k, v]) => ({ name: STATUS_LABEL[k] ?? k, value: v }))
  const actData = Object.entries(s.ai.dialogue_acts)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => ({ name: k.replace(/_/g, ' ').toLowerCase(), value: v }))
  const edits = Object.entries(s.teller_field_edits).map(([k, v]) => ({ name: k.replace(/_/g, ' '), value: v }))
  const rows = audit.filter((a) => !filter || `${a.action} ${a.actor} ${a.ticket ?? ''}`.toLowerCase().includes(filter.toLowerCase()))

  return (
    <div className="scroll-thin h-full overflow-y-auto">
      <div className="mx-auto max-w-7xl space-y-6 p-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Branch overview</h1>
            <p className="text-sm text-muted">Single simulated branch · refreshes every 10 seconds · synthetic data</p>
          </div>
          <div className="flex rounded-xl bg-paper-2 p-1 text-sm font-medium" role="tablist" aria-label="Time range">
            {[
              [1, 'Today'],
              [7, '7 days'],
              [30, '30 days'],
            ].map(([d, l]) => (
              <button
                key={d}
                role="tab"
                aria-selected={days === d}
                onClick={() => setDays(d as number)}
                className={clsx('rounded-lg px-4 py-1.5 transition', days === d ? 'bg-card shadow-sm' : 'text-muted hover:text-ink')}
              >
                {l}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
          <Kpi icon={<ListChecks className="size-4" />} label="Forms received" value={s.total} sub={`${s.by_status.completed ?? 0} completed`} />
          <Kpi icon={<Users className="size-4" />} label="Waiting now" value={s.waiting_now} />
          <Kpi icon={<Clock className="size-4" />} label="Avg. wait" value={duration(s.avg_wait_s)} sub="arrival → called" />
          <Kpi icon={<Clock className="size-4" />} label="Avg. service" value={duration(s.avg_service_s)} sub="called → finished" />
          <Kpi icon={<Headset className="size-4" />} label="Assistance rate" value={`${Math.round(s.assistance_rate * 100)}%`} sub={`${s.by_kind.assistance ?? 0} requests`} />
          <Kpi icon={<PenLine className="size-4" />} label="Customer corrections" value={s.avg_customer_corrections} sub="avg per kiosk form" />
        </div>

        <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
          <Card className="p-5">
            <div className="mb-1 font-semibold">Arrivals by hour</div>
            <div className="mb-4 text-sm text-muted">Forms and assistance requests entering the queue</div>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={s.hourly.map((h) => ({ ...h, label: `${String(h.hour).padStart(2, '0')}:00` }))} margin={{ left: -24, right: 8, top: 8 }}>
                  <CartesianGrid vertical={false} stroke="#ece5d7" />
                  <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: '#cfc4ae' }} tick={{ fontSize: 12, fill: '#5b6676' }} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#5b6676' }} />
                  <Tooltip cursor={{ fill: 'rgba(14,27,44,0.05)' }} content={<ChartTip unit="arrivals" />} />
                  <Bar dataKey="count" fill={SERIES} radius={[4, 4, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card className="space-y-6 p-5">
            <div>
              <div className="mb-3 font-semibold">By service</div>
              <HBars data={typeData} unit="forms" />
            </div>
            <div>
              <div className="mb-3 font-semibold">By processing status</div>
              <HBars data={statusData} color={ACCENT} unit="forms" />
            </div>
          </Card>
        </div>

        <Card className="overflow-hidden">
          <div className="flex items-center gap-2 border-b border-line bg-ink px-5 py-3 text-white">
            <BrainCircuit className="size-5 text-gold" />
            <span className="font-semibold">Conversational AI</span>
            <span className="text-sm text-white/50">— live measurements from kiosk turns</span>
          </div>
          <div className="grid gap-6 p-5 lg:grid-cols-[1fr_1.3fr_1fr]">
            <div className="grid grid-cols-2 content-start gap-3">
              {[
                ['Turns', s.ai.turns],
                ['Voice share', `${Math.round(s.ai.voice_share * 100)}%`],
                ['Pipeline latency', `${s.ai.avg_latency_ms} ms`],
                ['Validator rejections', `${Math.round(s.ai.validator_rejection_rate * 100)}%`],
              ].map(([l, v]) => (
                <div key={l} className="rounded-xl bg-paper p-3">
                  <div className="text-xs text-muted">{l}</div>
                  <div className="mt-1 font-mono text-xl font-semibold">{v}</div>
                </div>
              ))}
            </div>
            <div>
              <div className="mb-3 text-sm font-semibold">Dialogue acts (classifier head 2)</div>
              <HBars data={actData} unit="turns" />
            </div>
            <div>
              <div className="mb-3 text-sm font-semibold">Models in use</div>
              <dl className="space-y-2 text-sm">
                {Object.entries(s.models).map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs uppercase tracking-wider text-muted">{k}</dt>
                    <dd className="text-ink-soft">{v}</dd>
                  </div>
                ))}
              </dl>
              {edits.length > 0 && (
                <div className="mt-5">
                  <div className="mb-2 text-sm font-semibold">Fields corrected by tellers</div>
                  <HBars data={edits} color={ACCENT} unit="edits" />
                </div>
              )}
            </div>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
            <div className="font-semibold">Audit log</div>
            <input
              className="w-64 rounded-lg border border-line-strong bg-white px-3 py-1.5 text-sm outline-none focus:border-ink"
              placeholder="Filter actions, actors, tickets"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              aria-label="Filter audit log"
            />
          </div>
          <div className="scroll-thin max-h-96 overflow-y-auto">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-paper text-xs uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-5 py-2 font-medium">Time</th>
                  <th className="px-5 py-2 font-medium">Actor</th>
                  <th className="px-5 py-2 font-medium">Action</th>
                  <th className="px-5 py-2 font-medium">Ticket</th>
                  <th className="px-5 py-2 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((a) => (
                  <tr key={a.id} className="hover:bg-paper/60">
                    <td className="whitespace-nowrap px-5 py-2 font-mono text-xs text-muted">{clock(a.at)}</td>
                    <td className="px-5 py-2">{a.actor}</td>
                    <td className="px-5 py-2 font-medium">{a.action}</td>
                    <td className="px-5 py-2 font-mono">{a.ticket ?? '—'}</td>
                    <td className="max-w-md truncate px-5 py-2 text-xs text-muted">
                      {Object.entries(a.details)
                        .filter(([k]) => !['pdf_sha256', 'session'].includes(k))
                        .map(([k, v]) => `${k}: ${String(v)}`)
                        .join(' · ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  )
}
