import clsx from 'clsx'
import { BrainCircuit, Check, Headset, Languages, Volume2, VolumeX, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, Logo, Modal } from '../components/ui'
import { ApiError, kiosk, type SessionResponse, type SubmitResponse } from '../lib/api'
import { steps, t } from '../lib/i18n'
import { hasVoice, speak, stopSpeaking, useSpeechRecognition } from '../lib/speech'
import type { Catalogue, IdInfo, Lang, Reply, Trace, TxType } from '../lib/types'
import { AiTrace } from './AiTrace'
import { Conversation } from './Conversation'
import { FormSlip } from './FormSlip'
import { IdCapture } from './IdCapture'
import { SignStep } from './SignStep'
import { TicketDone } from './TicketDone'
import { Welcome } from './Welcome'

const IDLE_MS = 90_000
const IDLE_GRACE = 20

const PHASE_STEP: Record<string, number> = { choose: 0, collect: 1, review: 2, id: 3, sign: 4, done: 5, assistance: 5 }

function errText(e: unknown, lang: Lang): string {
  if (e instanceof ApiError && typeof e.detail === 'string') return e.detail
  return lang === 'am' ? 'ስህተት ተፈጥሯል። እንደገና ይሞክሩ።' : 'Something went wrong. Please try again.'
}

export default function Kiosk() {
  const [lang, setLang] = useState<Lang>('am')
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null)
  const [session, setSession] = useState<SessionResponse | null>(null)
  const [traces, setTraces] = useState<Trace[]>([])
  const [busy, setBusy] = useState(false)
  const [voiceOn, setVoiceOn] = useState(true)
  const [showTrace, setShowTrace] = useState(false)
  const [done, setDone] = useState<SubmitResponse | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [idle, setIdle] = useState<number | null>(null)
  const [noVoice, setNoVoice] = useState(false)
  const sidRef = useRef<string | null>(null)
  const lastActivity = useRef(Date.now())
  const langRef = useRef(lang)
  langRef.current = lang
  const voiceRef = useRef(voiceOn)
  voiceRef.current = voiceOn

  useEffect(() => {
    kiosk.forms().then(setCatalogue).catch(() => setToast('Backend not reachable — start the API on port 8000.'))
    if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = () => setNoVoice(!hasVoice(langRef.current))
  }, [])
  useEffect(() => setNoVoice(!hasVoice(lang)), [lang])

  const say = useCallback((reply: Reply | null) => {
    if (!reply || !voiceRef.current) return
    speak(langRef.current === 'am' ? reply.am : reply.en, langRef.current)
  }, [])

  const reset = useCallback(() => {
    if (sidRef.current && session?.status === 'active' && !done) kiosk.cancel(sidRef.current).catch(() => {})
    stopSpeaking()
    sidRef.current = null
    setSession(null)
    setTraces([])
    setDone(null)
    setIdle(null)
    setShowTrace(false)
  }, [session, done])

  const apply = useCallback(
    (r: SessionResponse) => {
      sidRef.current = r.session_id
      setSession(r)
      if (r.trace) setTraces((ts) => [...ts, r.trace!])
      say(r.reply)
      lastActivity.current = Date.now()
      if (r.reply?.event === 'CANCELLED') {
        setTimeout(() => {
          sidRef.current = null
          setSession(null)
          setTraces([])
        }, 2200)
      }
      if (r.reply?.event === 'ASSISTANCE' && r.ticket) setDone({ ticket: r.ticket, ahead: 0 })
    },
    [say],
  )

  const run = useCallback(
    async (fn: () => Promise<SessionResponse>) => {
      setBusy(true)
      try {
        apply(await fn())
      } catch (e) {
        if (e instanceof ApiError && e.status === 410) {
          setToast(lang === 'am' ? 'ክፍለ ጊዜው አብቅቷል።' : 'This session has ended.')
          reset()
        } else setToast(errText(e, lang))
      } finally {
        setBusy(false)
      }
    },
    [apply, lang, reset],
  )

  const ensureSession = useCallback(async (): Promise<string> => {
    if (sidRef.current) return sidRef.current
    const r = await kiosk.start(lang)
    apply(r)
    return r.session_id
  }, [apply, lang])

  const send = useCallback(
    (text: string, source: 'voice' | 'typed' | 'chip') =>
      run(async () => {
        const sid = await ensureSession()
        return kiosk.turn(sid, text, source)
      }),
    [ensureSession, run],
  )

  const speech = useSpeechRecognition(lang, (text) => send(text, 'voice'))

  const pick = (type: TxType) =>
    run(async () => {
      const sid = await ensureSession()
      return kiosk.intent(sid, type)
    })

  const startBySpeaking = async () => {
    await run(() => kiosk.start(lang))
    speech.start()
  }

  const editField = async (field: string, value: string): Promise<string | null> => {
    if (!sidRef.current) return null
    try {
      const r = await kiosk.field(sidRef.current, field, value)
      if (r.rejected?.length) return lang === 'am' ? r.rejected[0].reason_am : r.rejected[0].reason_en
      apply(r)
      return null
    } catch (e) {
      return errText(e, lang)
    }
  }

  const uploadId = async (blob: Blob): Promise<IdInfo | null> => {
    try {
      const r = await kiosk.idDocument(sidRef.current!, blob)
      setSession(r)
      return r.ocr ?? null
    } catch (e) {
      setToast(errText(e, lang))
      return null
    }
  }

  const confirmId = async (number: string | null): Promise<string | null> => {
    try {
      apply(await kiosk.idConfirm(sidRef.current!, number === null ? { skip: true } : { id_number: number }))
      return null
    } catch (e) {
      return errText(e, lang)
    }
  }

  const submit = async (signature: string) => {
    try {
      const r = await kiosk.submit(sidRef.current!, signature)
      setDone(r)
      const reply = {
        am: `ቅጽዎ ተልኳል። የወረፋ ቁጥርዎ ${r.ticket.number} ነው።`,
        en: `Your form has been submitted. Your queue number is ${r.ticket.number}.`,
      }
      if (voiceRef.current) speak(lang === 'am' ? reply.am : reply.en, lang)
    } catch (e) {
      setToast(errText(e, lang))
    }
  }

  const assistance = async () => {
    try {
      const sid = await ensureSession()
      const r = await kiosk.assistance(sid)
      setDone(r)
      if (voiceRef.current)
        speak(lang === 'am' ? `ሰራተኛ በቅርቡ ይረዳዎታል። ቁጥርዎ ${r.ticket.number} ነው።` : `A teller will help you shortly. Your number is ${r.ticket.number}.`, lang)
    } catch (e) {
      setToast(errText(e, lang))
    }
  }

  const readAloud = () => {
    const last = [...(session?.state.history ?? [])].reverse().find((h) => h.role === 'assistant')
    if (last) {
      const ok = speak((lang === 'am' ? last.am : last.en) ?? '', lang)
      if (!ok) setToast(t('noVoice', lang))
    }
  }

  // ---- inactivity reset (privacy: clear the kiosk after idle time) ----
  useEffect(() => {
    const bump = () => {
      lastActivity.current = Date.now()
    }
    window.addEventListener('pointerdown', bump)
    window.addEventListener('keydown', bump)
    const id = setInterval(() => {
      if (!sidRef.current || done) return
      if (speech.listening || busy) {
        lastActivity.current = Date.now()
        return
      }
      const idleFor = Date.now() - lastActivity.current
      if (idleFor > IDLE_MS) {
        const left = IDLE_GRACE - Math.floor((idleFor - IDLE_MS) / 1000)
        if (left <= 0) reset()
        else setIdle(left)
      } else setIdle(null)
    }, 1000)
    return () => {
      clearInterval(id)
      window.removeEventListener('pointerdown', bump)
      window.removeEventListener('keydown', bump)
    }
  }, [done, reset, speech.listening, busy])

  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(null), 4500)
    return () => clearTimeout(id)
  }, [toast])

  const state = session?.state
  const form = state?.transaction_type && catalogue ? catalogue[state.transaction_type] : null
  const step = done ? 5 : PHASE_STEP[state?.phase ?? 'choose'] ?? 0
  const inSession = !!session && !done

  return (
    <div className="flex h-full flex-col overflow-hidden bg-paper paper-grain">
      <div className="tibeb h-2 shrink-0" aria-hidden />
      <header className="flex shrink-0 items-center gap-6 px-6 py-4 lg:px-8">
        <Link to="/" aria-label="Home" onClick={reset}>
          <Logo />
        </Link>

        {inSession && (
          <ol className="mx-auto hidden items-center gap-1 2xl:flex" aria-label="Progress">
            {steps(lang).map((s, i) => (
              <li key={s} className="flex items-center gap-1">
                <span
                  className={clsx(
                    'flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium transition-colors',
                    i === step ? 'bg-ink text-white' : i < step ? 'text-ok' : 'text-faint',
                  )}
                >
                  <span
                    className={clsx(
                      'grid size-5 place-items-center rounded-full text-[11px]',
                      i === step ? 'bg-gold text-ink' : i < step ? 'bg-ok text-white' : 'border border-line-strong',
                    )}
                  >
                    {i < step ? <Check className="size-3" strokeWidth={3} /> : i + 1}
                  </span>
                  {s}
                </span>
                {i < 5 && <span className={clsx('h-px w-5', i < step ? 'bg-ok' : 'bg-line-strong')} />}
              </li>
            ))}
          </ol>
        )}

        {inSession && (
          <div className="mx-auto flex items-center gap-2 rounded-full bg-ink px-3 py-1.5 text-sm font-medium text-white 2xl:hidden">
            <span className="grid size-5 place-items-center rounded-full bg-gold text-[11px] text-ink">{step + 1}</span>
            {steps(lang)[step]}
            <span className="text-white/50">/ 6</span>
          </div>
        )}

        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={() => {
              setVoiceOn((v) => !v)
              stopSpeaking()
            }}
            className="relative grid size-12 place-items-center rounded-xl border border-line-strong bg-card text-ink-soft transition hover:border-ink"
            aria-label={voiceOn ? t('voiceOn', lang) : t('voiceOff', lang)}
            aria-pressed={voiceOn}
            title={noVoice && voiceOn ? t('noVoice', lang) : voiceOn ? t('voiceOn', lang) : t('voiceOff', lang)}
          >
            {voiceOn ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}
            {noVoice && voiceOn && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-warn" aria-hidden />}
          </button>
          <button
            onClick={() => setLang((l) => (l === 'am' ? 'en' : 'am'))}
            className="flex h-12 items-center gap-2 rounded-xl border border-line-strong bg-card px-3 font-medium transition hover:border-ink"
            aria-label="Switch language"
          >
            <Languages className="size-5 text-ink-soft" />
            <span className={clsx(lang === 'am' ? 'text-ink' : 'text-faint')}>አማ</span>
            <span className="text-faint">/</span>
            <span className={clsx(lang === 'en' ? 'text-ink' : 'text-faint')}>EN</span>
          </button>
          {inSession && (
            <>
              <button
                onClick={() => setShowTrace((v) => !v)}
                className={clsx(
                  'grid size-12 place-items-center rounded-xl border transition',
                  showTrace ? 'border-ink bg-ink text-gold' : 'border-line-strong bg-card text-ink-soft hover:border-ink',
                )}
                aria-label={t('aiTrace', lang)}
                title={t('aiTrace', lang)}
              >
                <BrainCircuit className="size-5" />
              </button>
              <Button variant="gold" size="lg" onClick={assistance} className="h-12 whitespace-nowrap">
                <Headset className="size-5" /> <span className="hidden md:inline">{t('help', lang)}</span>
              </Button>
              <Button variant="secondary" size="lg" onClick={reset} className="h-12" aria-label={t('cancel', lang)}>
                <X className="size-5" />
              </Button>
            </>
          )}
        </div>
      </header>

      {done ? (
        <TicketDone ticket={done.ticket} ahead={done.ahead} lang={lang} onDone={reset} />
      ) : !session || !state ? (
        <Welcome lang={lang} busy={busy} onPick={pick} onSpeak={startBySpeaking} />
      ) : (
        <main
          className={clsx(
            'grid min-h-0 flex-1 grid-cols-1 gap-5 px-6 pb-6 lg:px-8',
            form ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]' : 'mx-auto w-full max-w-4xl',
          )}
        >
          <Conversation state={state} lang={lang} busy={busy} speech={speech} onSend={send} />
          {form && (state.phase === 'collect' || state.phase === 'review' || state.phase === 'cancelled') && (
            <FormSlip
              form={form}
              state={state}
              lang={lang}
              busy={busy}
              onEdit={editField}
              onConfirm={() => run(() => kiosk.confirm(sidRef.current!))}
              onChange={() => send(lang === 'am' ? 'አይ፣ መቀየር እፈልጋለሁ' : 'No, I want to change something', 'chip')}
              onReadAloud={readAloud}
            />
          )}
          {form && state.phase === 'id' && (
            <IdCapture
              lang={lang}
              required={form.id_required}
              holderName={state.fields.account_holder}
              onUpload={uploadId}
              onConfirm={confirmId}
            />
          )}
          {form && state.phase === 'sign' && <SignStep form={form} state={state} lang={lang} onSubmit={submit} />}
        </main>
      )}

      <AiTrace open={showTrace && inSession} traces={traces} onClose={() => setShowTrace(false)} />

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 20, opacity: 0 }}
            role="status"
            className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-2xl bg-ink px-5 py-3 text-white shadow-xl"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      <Modal open={idle !== null} onClose={() => setIdle(null)} title={t('stillThere', lang)}>
        <p className="text-lg text-ink-soft">{t('stillThereSub', lang, { n: idle ?? 0 })}</p>
        <div className="mt-6 flex gap-3">
          <Button size="lg" className="flex-1" onClick={() => {
            lastActivity.current = Date.now()
            setIdle(null)
          }}>
            {t('imHere', lang)}
          </Button>
          <Button variant="secondary" size="lg" onClick={reset}>
            {t('startOver', lang)}
          </Button>
        </div>
      </Modal>
    </div>
  )
}
