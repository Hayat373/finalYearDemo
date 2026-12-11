import clsx from 'clsx'
import { Camera, CheckCircle2, IdCard, RotateCcw, ShieldAlert, SkipForward, Upload } from 'lucide-react'
import { motion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Badge, Button, Spinner } from '../components/ui'
import { ID_ISSUES, t } from '../lib/i18n'
import type { IdInfo, Lang } from '../lib/types'

export function IdCapture({
  lang,
  required,
  holderName,
  onUpload,
  onConfirm,
}: {
  lang: Lang
  required: boolean
  holderName?: string
  onUpload: (blob: Blob) => Promise<IdInfo | null>
  onConfirm: (number: string | null) => Promise<string | null>
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [camera, setCamera] = useState<'starting' | 'on' | 'off'>('starting')
  const [preview, setPreview] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  const [ocr, setOcr] = useState<IdInfo | null>(null)
  const [num, setNum] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop())
    streamRef.current = null
  }
  const startCamera = useCallback(async () => {
    setCamera('starting')
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1600 } } })
      streamRef.current = s
      if (videoRef.current) videoRef.current.srcObject = s
      setCamera('on')
    } catch {
      setCamera('off')
    }
  }, [])
  useEffect(() => {
    startCamera()
    return stopCamera
  }, [startCamera])

  const process = async (blob: Blob) => {
    stopCamera()
    setPreview(URL.createObjectURL(blob))
    setReading(true)
    setErr(null)
    const r = await onUpload(blob)
    setReading(false)
    if (r) {
      setOcr(r)
      setNum(r.number ?? '')
    }
  }

  const snap = () => {
    const v = videoRef.current
    if (!v) return
    const c = document.createElement('canvas')
    c.width = v.videoWidth
    c.height = v.videoHeight
    c.getContext('2d')!.drawImage(v, 0, 0)
    c.toBlob((b) => b && process(b), 'image/jpeg', 0.92)
  }

  const specimen = async () => {
    const res = await fetch(`/api/kiosk/specimen-id?name=${encodeURIComponent(holderName ?? '')}`)
    process(await res.blob())
  }

  const retake = () => {
    setOcr(null)
    setPreview(null)
    setNum('')
    startCamera()
  }

  const confirm = async (skip = false) => {
    setSaving(true)
    const e = await onConfirm(skip ? null : num)
    setSaving(false)
    if (e) setErr(e)
  }

  const qualityTone = ocr?.quality === 'GOOD' ? 'ok' : ocr?.quality === 'FAIR' ? 'warn' : 'err'

  return (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-[28px] border border-line-strong bg-card">
      <div className="tibeb h-3 shrink-0" aria-hidden />
      <div className="flex items-start justify-between gap-4 px-6 pt-5">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-bold">
            <IdCard className="size-7 text-gold-deep" /> {t('idTitle', lang)}
          </h2>
          <p className="mt-1 text-[15px] text-muted">{t('idSub', lang)}</p>
        </div>
        <Badge tone={required ? 'ink' : 'neutral'}>{required ? t('required', lang) : t('optional', lang)}</Badge>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto scroll-thin px-6 py-4">
        <div className="relative aspect-[1.586] w-full overflow-hidden rounded-2xl bg-ink">
          {preview ? (
            <img src={preview} alt="Captured ID" className="size-full object-cover" />
          ) : (
            <video ref={videoRef} autoPlay playsInline muted className={clsx('size-full object-cover', camera !== 'on' && 'hidden')} />
          )}
          {!preview && camera !== 'on' && (
            <div className="absolute inset-0 grid place-items-center p-8 text-center text-white/70">
              {camera === 'starting' ? <Spinner className="size-8" /> : <p className="max-w-xs text-lg">{t('cameraOff', lang)}</p>}
            </div>
          )}
          {!preview && (
            <div className="pointer-events-none absolute inset-[8%] rounded-xl border-2 border-dashed border-gold/80">
              {['left-0 top-0 border-l-4 border-t-4 rounded-tl-xl', 'right-0 top-0 border-r-4 border-t-4 rounded-tr-xl', 'left-0 bottom-0 border-l-4 border-b-4 rounded-bl-xl', 'right-0 bottom-0 border-r-4 border-b-4 rounded-br-xl'].map((c) => (
                <span key={c} className={clsx('absolute size-8 border-gold', c)} />
              ))}
            </div>
          )}
          {reading && (
            <div className="absolute inset-0 grid place-items-center bg-ink/60 text-white">
              <motion.div
                className="absolute inset-x-[8%] h-1 rounded-full bg-gold shadow-[0_0_24px_4px_rgba(200,146,42,0.7)]"
                initial={{ top: '10%' }}
                animate={{ top: ['10%', '88%', '10%'] }}
                transition={{ repeat: Infinity, duration: 1.6, ease: 'easeInOut' }}
              />
              <span className="flex items-center gap-2 text-lg font-medium">
                <Spinner className="size-5" /> {t('reading', lang)}
              </span>
            </div>
          )}
        </div>

        {ocr && !reading && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={qualityTone}>
                {lang === 'am' ? 'የምስል ጥራት' : 'Image quality'}: {ocr.quality}
              </Badge>
              {ocr.issues?.map((i) => (
                <Badge key={i} tone="warn">
                  {ID_ISSUES[i]?.[lang] ?? i}
                </Badge>
              ))}
              <span className="ml-auto text-xs text-muted">
                {lang === 'am' ? 'እርግጠኝነት' : 'Confidence'} {Math.round((ocr.confidence ?? 0) * 100)}%
              </span>
            </div>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-ink-soft">{t('idNumber', lang)}</span>
              <input
                value={num}
                onChange={(e) => setNum(e.target.value.replace(/[^\d ]/g, ''))}
                inputMode="numeric"
                className="w-full rounded-2xl border-2 border-line-strong bg-white px-4 py-3 font-mono text-2xl tracking-[0.18em] outline-none focus:border-ink"
              />
            </label>
          </motion.div>
        )}
        {err && <p className="mt-2 text-err">{err}</p>}

        <p className="mt-4 flex items-start gap-2 rounded-xl bg-info-soft px-4 py-3 text-sm text-info">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" /> {t('idNote', lang)}
        </p>
      </div>

      <div className="flex flex-wrap gap-3 border-t border-line px-6 py-4">
        {ocr ? (
          <>
            <Button variant="secondary" size="lg" onClick={retake}>
              <RotateCcw className="size-5" /> {t('retake', lang)}
            </Button>
            <Button variant="ok" size="lg" className="flex-1" onClick={() => confirm()} loading={saving} disabled={num.replace(/\D/g, '').length < 8}>
              <CheckCircle2 className="size-6" /> {t('confirmId', lang)}
            </Button>
          </>
        ) : (
          <>
            <Button size="lg" className="flex-1" onClick={snap} disabled={camera !== 'on' || reading}>
              <Camera className="size-6" /> {t('capture', lang)}
            </Button>
            <Button variant="secondary" size="lg" onClick={() => fileRef.current?.click()} disabled={reading}>
              <Upload className="size-5" /> {t('upload', lang)}
            </Button>
            <Button variant="secondary" size="lg" onClick={specimen} disabled={reading}>
              <IdCard className="size-5" /> {t('specimen', lang)}
            </Button>
            {!required && (
              <Button variant="ghost" size="lg" onClick={() => confirm(true)} loading={saving}>
                <SkipForward className="size-5" /> {t('skipId', lang)}
              </Button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && process(e.target.files[0])}
            />
          </>
        )}
      </div>
    </section>
  )
}
