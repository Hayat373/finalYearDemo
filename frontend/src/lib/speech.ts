import { useCallback, useEffect, useRef, useState } from 'react'

/* ---------------------------------------------------------------------------
 * ASR adapter: browser Web Speech API (am-ET). In the full system this is
 * replaced by the pretrained Amharic ASR service behind the same interface:
 * start() → interim text → onFinal(text, confidence).
 * ------------------------------------------------------------------------- */

interface RecognitionLike {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives: number
  start(): void
  stop(): void
  abort(): void
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string; confidence: number }> & { isFinal: boolean }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
}

function recognitionCtor(): (new () => RecognitionLike) | null {
  const w = window as unknown as Record<string, unknown>
  return (w.SpeechRecognition || w.webkitSpeechRecognition || null) as (new () => RecognitionLike) | null
}

export function useSpeechRecognition(lang: 'am' | 'en', onFinal: (text: string, confidence: number) => void) {
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [level, setLevel] = useState(0)
  const recRef = useRef<RecognitionLike | null>(null)
  const finalRef = useRef(onFinal)
  const audioRef = useRef<{ stream: MediaStream; ctx: AudioContext; raf: number } | null>(null)
  finalRef.current = onFinal
  const supported = recognitionCtor() !== null

  const stopMeter = useCallback(() => {
    const a = audioRef.current
    if (!a) return
    cancelAnimationFrame(a.raf)
    a.stream.getTracks().forEach((t) => t.stop())
    a.ctx.close().catch(() => {})
    audioRef.current = null
    setLevel(0)
  }, [])

  const startMeter = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const ctx = new AudioContext()
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      ctx.createMediaStreamSource(stream).connect(analyser)
      const data = new Uint8Array(analyser.frequencyBinCount)
      const tick = () => {
        analyser.getByteTimeDomainData(data)
        let sum = 0
        for (const v of data) sum += (v - 128) ** 2
        setLevel(Math.min(1, Math.sqrt(sum / data.length) / 40))
        if (audioRef.current) audioRef.current.raf = requestAnimationFrame(tick)
      }
      audioRef.current = { stream, ctx, raf: requestAnimationFrame(tick) }
    } catch {
      /* the meter is decorative; recognition still works without it */
    }
  }, [])

  const stop = useCallback(() => {
    recRef.current?.stop()
  }, [])

  const start = useCallback(() => {
    const Ctor = recognitionCtor()
    if (!Ctor) {
      setError('unsupported')
      return
    }
    recRef.current?.abort()
    const rec = new Ctor()
    rec.lang = lang === 'am' ? 'am-ET' : 'en-US'
    rec.interimResults = true
    rec.continuous = false
    rec.maxAlternatives = 1
    let finalText = ''
    let conf = 0
    rec.onresult = (e) => {
      let text = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]
        if (r.isFinal) {
          finalText += r[0].transcript
          conf = r[0].confidence
        } else text += r[0].transcript
      }
      setInterim(finalText + text)
    }
    rec.onerror = (e) => {
      if (e.error !== 'aborted' && e.error !== 'no-speech') setError(e.error)
    }
    rec.onend = () => {
      setListening(false)
      setInterim('')
      stopMeter()
      if (finalText.trim()) finalRef.current(finalText.trim(), conf)
    }
    recRef.current = rec
    setError(null)
    setInterim('')
    setListening(true)
    startMeter()
    try {
      rec.start()
    } catch {
      setListening(false)
    }
  }, [lang, startMeter, stopMeter])

  useEffect(() => () => {
    recRef.current?.abort()
    stopMeter()
  }, [stopMeter])

  return { supported, listening, interim, error, level, start, stop }
}

/* ---------------------------------------------------------------------------
 * TTS adapter: browser speechSynthesis. Returns false when no voice exists
 * for the language (common for Amharic) so the UI can say so honestly.
 * ------------------------------------------------------------------------- */
export function hasVoice(lang: 'am' | 'en'): boolean {
  if (!('speechSynthesis' in window)) return false
  return speechSynthesis.getVoices().some((v) => v.lang.toLowerCase().startsWith(lang))
}

export function speak(text: string, lang: 'am' | 'en'): boolean {
  if (!('speechSynthesis' in window)) return false
  const voice = speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(lang))
  if (!voice) return false
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text.replace(/[«»“”]/g, ''))
  u.voice = voice
  u.lang = voice.lang
  u.rate = lang === 'am' ? 0.92 : 1
  speechSynthesis.speak(u)
  return true
}

export function stopSpeaking() {
  if ('speechSynthesis' in window) speechSynthesis.cancel()
}
