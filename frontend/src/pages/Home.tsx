import { ArrowUpRight, BarChart3, ListOrdered, MonitorSmartphone } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Logo } from '../components/ui'

const ROLES = [
  {
    to: '/kiosk',
    icon: MonitorSmartphone,
    title: 'Customer kiosk',
    am: 'የደንበኛ ኪዮስክ',
    text: 'Prepare a deposit, withdrawal or transfer slip by speaking Amharic, typing or touch. ID photo, on-form signature, queue ticket.',
  },
  {
    to: '/staff/queue',
    icon: ListOrdered,
    title: 'Teller console',
    am: 'የገንዘብ ተቀባይ',
    text: 'Unified queue, form review, ID evidence, verification checklist and a signed, hash-checked PDF record.',
  },
  {
    to: '/staff/manager',
    icon: BarChart3,
    title: 'Branch manager',
    am: 'የቅርንጫፍ ሥራ አስኪያጅ',
    text: 'Service counts, waiting and service times, assistance and correction rates, AI pipeline metrics and the audit log.',
  },
]

export function Home() {
  return (
    <div className="min-h-full bg-paper paper-grain">
      <div className="tibeb h-3" aria-hidden />
      <div className="mx-auto max-w-6xl px-8 py-14">
        <Logo />
        <h1 className="mt-14 max-w-3xl text-5xl font-bold leading-[1.08] tracking-tight md:text-6xl">
          Bank slips, prepared by <span className="text-gold-deep">conversation</span> in Amharic.
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-relaxed text-ink-soft">
          A single-branch academic prototype: customers prepare transaction forms by voice or touch, a classifier and a conversational
          model propose structured updates, deterministic rules validate every value, and a teller verifies and finalises the record.
        </p>

        <div className="mt-14 grid gap-5 md:grid-cols-3">
          {ROLES.map((r) => (
            <Link
              key={r.to}
              to={r.to}
              className="group flex flex-col rounded-3xl border border-line bg-card p-6 transition hover:-translate-y-0.5 hover:border-ink/40 hover:shadow-[0_24px_50px_-34px_rgba(14,27,44,0.6)]"
            >
              <div className="flex items-start justify-between">
                <span className="grid size-12 place-items-center rounded-2xl bg-ink text-gold">
                  <r.icon className="size-6" />
                </span>
                <ArrowUpRight className="size-5 text-faint transition group-hover:text-ink" />
              </div>
              <h2 className="mt-6 text-xl font-semibold">{r.title}</h2>
              <div className="text-sm text-muted">{r.am}</div>
              <p className="mt-3 text-[15px] leading-relaxed text-ink-soft">{r.text}</p>
            </Link>
          ))}
        </div>

        <div className="mt-14 grid gap-6 rounded-3xl bg-ink p-8 text-white md:grid-cols-4">
          {[
            ['ASR', 'Pretrained Amharic speech recognition (browser adapter in this build)'],
            ['Classifier', 'Intent + dialogue act — demo stand-in for fine-tuned Amharic BERT'],
            ['Conversational model', 'Field extraction, corrections, structured actions — demo stand-in for LoRA LLM'],
            ['Validator', 'Deterministic rules: nothing reaches the form without passing them'],
          ].map(([h, p], i) => (
            <div key={h}>
              <div className="font-mono text-xs text-gold">0{i + 1}</div>
              <div className="mt-1 font-semibold">{h}</div>
              <p className="mt-1 text-sm leading-relaxed text-white/60">{p}</p>
            </div>
          ))}
        </div>
        <p className="mt-8 text-sm text-muted">
          Academic prototype · Addis Ababa Institute of Technology · synthetic data only · no money is moved and no core-banking system is connected.
        </p>
      </div>
    </div>
  )
}
