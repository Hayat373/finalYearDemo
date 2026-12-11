import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'

export interface SignaturePadHandle {
  clear(): void
  toDataURL(): string | null
  isEmpty(): boolean
}

/** Pressure-smoothed signature capture on a canvas (pointer events: touch, pen, mouse). */
export const SignaturePad = forwardRef<SignaturePadHandle, { onChange?: (empty: boolean) => void; placeholder?: string; className?: string }>(
  function SignaturePad({ onChange, placeholder, className }, ref) {
    const canvasRef = useRef<HTMLCanvasElement>(null)
    const drawing = useRef(false)
    const last = useRef<{ x: number; y: number; t: number; w: number } | null>(null)
    const [empty, setEmpty] = useState(true)

    const resize = useCallback(() => {
      const c = canvasRef.current
      if (!c) return
      const r = c.getBoundingClientRect()
      const dpr = window.devicePixelRatio || 1
      const prev = !empty ? c.toDataURL() : null
      c.width = r.width * dpr
      c.height = r.height * dpr
      const ctx = c.getContext('2d')!
      ctx.scale(dpr, dpr)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.strokeStyle = '#0E1B2C'
      if (prev) {
        const img = new Image()
        img.onload = () => ctx.drawImage(img, 0, 0, r.width, r.height)
        img.src = prev
      }
    }, [empty])

    useEffect(() => {
      resize()
      const ro = new ResizeObserver(resize)
      if (canvasRef.current) ro.observe(canvasRef.current)
      return () => ro.disconnect()
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    const point = (e: React.PointerEvent) => {
      const r = canvasRef.current!.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now() }
    }

    const down = (e: React.PointerEvent) => {
      e.currentTarget.setPointerCapture(e.pointerId)
      drawing.current = true
      const p = point(e)
      last.current = { ...p, w: 3 }
      const ctx = canvasRef.current!.getContext('2d')!
      ctx.beginPath()
      ctx.fillStyle = '#0E1B2C'
      ctx.arc(p.x, p.y, 1.4, 0, Math.PI * 2)
      ctx.fill()
    }
    const move = (e: React.PointerEvent) => {
      if (!drawing.current || !last.current) return
      const p = point(e)
      const l = last.current
      const dist = Math.hypot(p.x - l.x, p.y - l.y)
      const v = dist / Math.max(1, p.t - l.t)
      const target = e.pressure && e.pointerType === 'pen' ? 1.5 + e.pressure * 3.5 : Math.max(1.6, Math.min(4.2, 4.4 - v * 1.6))
      const w = l.w * 0.65 + target * 0.35
      const ctx = canvasRef.current!.getContext('2d')!
      ctx.lineWidth = w
      ctx.beginPath()
      ctx.moveTo(l.x, l.y)
      ctx.quadraticCurveTo(l.x, l.y, (l.x + p.x) / 2, (l.y + p.y) / 2)
      ctx.lineTo(p.x, p.y)
      ctx.stroke()
      last.current = { ...p, w }
      if (empty) {
        setEmpty(false)
        onChange?.(false)
      }
    }
    const up = () => {
      drawing.current = false
      last.current = null
    }

    useImperativeHandle(ref, () => ({
      clear() {
        const c = canvasRef.current!
        c.getContext('2d')!.clearRect(0, 0, c.width, c.height)
        setEmpty(true)
        onChange?.(true)
      },
      toDataURL: () => (empty ? null : canvasRef.current!.toDataURL('image/png')),
      isEmpty: () => empty,
    }))

    return (
      <div className={`relative ${className ?? ''}`}>
        <canvas
          ref={canvasRef}
          className="absolute inset-0 size-full touch-none cursor-crosshair"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          aria-label="Signature area"
        />
        <div className="pointer-events-none absolute inset-x-8 bottom-10 border-b-2 border-dashed border-line-strong" />
        {empty && placeholder && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-lg text-faint">{placeholder}</div>
        )}
      </div>
    )
  },
)
