import clsx from 'clsx'
import { BrainCircuit, CheckCircle2, ShieldCheck, Type, X, XCircle } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import type { Trace } from '../lib/types'

function Bars({ scores }: { scores: Record<string, number> }) {
  const top = Object.entries(scores)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
  return (
    <div className="mt-2 space-y-1">
      {top.map(([k, v], i) => (
        <div key={k} className="flex items-center gap-2 text-[11px]">
          <span className={clsx('w-40 truncate font-mono', i === 0 ? 'text-white' : 'text-white/50')}>{k}</span>
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
            <span className={clsx('block h-full rounded-full', i === 0 ? 'bg-gold' : 'bg-white/30')} style={{ width: `${v * 100}%` }} />
          </span>
          <span className="w-10 text-right font-mono text-white/60">{(v * 100).toFixed(0)}%</span>
        </div>
      ))}
    </div>
  )
}

export function AiTrace({ open, traces, onClose }: { open: boolean; traces: Trace[]; onClose: () => void }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          initial={{ x: '100%' }}
          animate={{ x: 0 }}
          exit={{ x: '100%' }}
          transition={{ type: 'spring', stiffness: 320, damping: 36 }}
          className="fixed inset-y-0 right-0 z-40 flex w-[460px] max-w-full flex-col bg-ink text-white shadow-2xl"
          aria-label="AI pipeline trace"
        >
          <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
            <div>
              <div className="flex items-center gap-2 font-semibold">
                <BrainCircuit className="size-5 text-gold" /> AI pipeline trace
              </div>
              <div className="text-xs text-white/50">ASR → BERT classifier → conversational LLM → validator</div>
            </div>
            <button onClick={onClose} className="rounded-lg p-2 text-white/60 hover:bg-white/10" aria-label="Close trace">
              <X className="size-5" />
            </button>
          </div>
          <div className="scroll-thin flex-1 space-y-4 overflow-y-auto p-5">
            {traces.length === 0 && <p className="text-sm text-white/50">Speak or type to see how each turn is processed.</p>}
            {[...traces].reverse().map((tr, i) => (
              <div key={traces.length - i} className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                <div className="flex items-start gap-2">
                  <Type className="mt-0.5 size-4 shrink-0 text-white/40" />
                  <p className="flex-1 text-[15px]">“{tr.input.text}”</p>
                  <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] uppercase">{tr.input.source}</span>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-white/[0.05] p-3">
                    <div className="text-[10px] uppercase tracking-wider text-white/40">Intent</div>
                    <div className="font-mono text-sm text-gold-bright">{tr.classifier.intent.label}</div>
                  </div>
                  <div className="rounded-xl bg-white/[0.05] p-3">
                    <div className="text-[10px] uppercase tracking-wider text-white/40">Dialogue act</div>
                    <div className="truncate font-mono text-sm text-gold-bright">{tr.classifier.dialogue_act.label}</div>
                  </div>
                </div>
                <Bars scores={tr.classifier.dialogue_act.scores} />

                <div className="mt-3 rounded-xl bg-black/30 p-3">
                  <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-wider text-white/40">
                    <span>LLM proposed action</span>
                    <span className="font-mono normal-case">{tr.llm.proposal.action}</span>
                  </div>
                  <pre className="scroll-thin overflow-x-auto font-mono text-[11px] leading-relaxed text-white/80">
                    {JSON.stringify(
                      Object.fromEntries(Object.entries(tr.llm.proposal).filter(([, v]) => v !== null && v !== false && !(typeof v === 'object' && !Object.keys(v as object).length))),
                      null,
                      2,
                    )}
                  </pre>
                  {tr.llm.rationale && <p className="mt-1 text-[11px] text-white/40">{tr.llm.rationale}</p>}
                </div>

                <div className="mt-3 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs text-white/60">
                    <ShieldCheck className="size-3.5" /> Validator: {tr.validation.action_allowed ? 'action allowed' : tr.validation.detail}
                  </div>
                  {tr.validation.accepted.map((a) => (
                    <div key={a.field} className="flex items-center gap-1.5 text-xs text-emerald-300">
                      <CheckCircle2 className="size-3.5" /> {a.field} = {a.value}
                      {a.old && <span className="text-white/40">(was {a.old})</span>}
                    </div>
                  ))}
                  {tr.validation.rejected.map((r) => (
                    <div key={r.field} className="flex items-start gap-1.5 text-xs text-red-300">
                      <XCircle className="mt-0.5 size-3.5 shrink-0" /> {r.field} = {r.value} — {r.reason_en}
                    </div>
                  ))}
                </div>

                <div className="mt-3 flex h-1.5 overflow-hidden rounded-full bg-white/10" title="latency split">
                  {[
                    [tr.classifier.latency_ms, 'bg-sky-400'],
                    [tr.llm.latency_ms, 'bg-gold'],
                    [tr.validation.latency_ms, 'bg-emerald-400'],
                  ].map(([ms, c], k) => (
                    <span key={k} className={c as string} style={{ width: `${((ms as number) / Math.max(tr.total_ms, 0.01)) * 100}%` }} />
                  ))}
                </div>
                <div className="mt-1 flex justify-between font-mono text-[10px] text-white/40">
                  <span>cls {tr.classifier.latency_ms}ms · llm {tr.llm.latency_ms}ms · val {tr.validation.latency_ms}ms</span>
                  <span>{tr.total_ms}ms</span>
                </div>
              </div>
            ))}
          </div>
          {traces[0] && (
            <div className="border-t border-white/10 px-5 py-3 text-[11px] leading-relaxed text-white/40">
              <div>Classifier: {traces[0].classifier.model}</div>
              <div>LLM: {traces[0].llm.model}</div>
            </div>
          )}
        </motion.aside>
      )}
    </AnimatePresence>
  )
}
