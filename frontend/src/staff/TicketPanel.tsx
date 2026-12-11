import clsx from 'clsx'
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FileText,
  Fingerprint,
  History,
  PenLine,
  RotateCcw,
  ShieldCheck,
  Undo2,
  XCircle,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { SignaturePad, type SignaturePadHandle } from '../components/SignaturePad'
import { Badge, Button, Card, Field, Modal, Spinner, inputCls } from '../components/ui'
import { ApiError, staff } from '../lib/api'
import { clock, fieldDisplay, since } from '../lib/format'
import { ID_ISSUES } from '../lib/i18n'
import type { FieldDef, TicketDetail, TxType } from '../lib/types'
import { useCatalogue } from '../lib/useCatalogue'
import { ProcessingBadge, QueueBadge, TypeIcon, typeLabel } from './common'

function err(e: unknown): string {
  if (e instanceof ApiError) {
    const d = e.detail as { errors?: Record<string, string> } | string
    if (typeof d === 'string') return d
    if (d?.errors) return Object.entries(d.errors).map(([k, v]) => `${k}: ${v}`).join(' · ')
  }
  return 'Request failed'
}

export function TicketPanel({ id, onChanged, readOnly = false }: { id: string; onChanged?: () => void; readOnly?: boolean }) {
  const catalogue = useCatalogue()
  const [t, setT] = useState<TicketDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [editing, setEditing] = useState<FieldDef | null>(null)
  const [rejecting, setRejecting] = useState(false)
  const [integrity, setIntegrity] = useState<{ ok: boolean; actual: string | null } | null>(null)
  const [checks, setChecks] = useState({ identity_checked: false, account_checked: false, signature_checked: false, notes: '' })

  const load = useCallback(() => {
    staff
      .ticket(id)
      .then((d) => {
        setT(d)
        setChecks({
          identity_checked: !!d.verification.identity_checked,
          account_checked: !!d.verification.account_checked,
          signature_checked: !!d.verification.signature_checked,
          notes: d.verification.notes ?? '',
        })
      })
      .catch((e) => setError(err(e)))
  }, [id])
  useEffect(() => {
    setT(null)
    setIntegrity(null)
    setError(null)
    load()
  }, [load])

  const act = async (name: string, fn: () => Promise<TicketDetail>) => {
    setBusy(name)
    setError(null)
    try {
      const d = await fn()
      setT(d)
      setChecks({
        identity_checked: !!d.verification.identity_checked,
        account_checked: !!d.verification.account_checked,
        signature_checked: !!d.verification.signature_checked,
        notes: d.verification.notes ?? '',
      })
      onChanged?.()
    } catch (e) {
      setError(err(e))
    } finally {
      setBusy(null)
    }
  }

  if (!t || !catalogue)
    return (
      <div className="grid h-full place-items-center">
        {error ? <p className="text-err">{error}</p> : <Spinner className="size-7 text-ink-soft" />}
      </div>
    )

  const form = t.transaction_type ? catalogue[t.transaction_type] : null
  const closed = ['completed', 'rejected', 'cancelled'].includes(t.processing_status) || readOnly
  const allChecked = checks.identity_checked && checks.account_checked && checks.signature_checked
  const savedChecks = !!(t.verification.identity_checked && t.verification.account_checked && t.verification.signature_checked)
  const needsStaffForm = t.kind === 'assistance' && !form
  const canComplete = savedChecks && t.has_signature && !t.missing.filter((k) => form?.fields.find((f) => f.key === k)?.required).length && (!t.id_required || !!t.id_number)

  return (
    <div className="scroll-thin h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl space-y-5 p-6">
        {/* Header */}
        <div className="flex flex-wrap items-start gap-4">
          <div className="grid size-14 place-items-center rounded-2xl bg-ink text-gold">
            <TypeIcon t={t} className="size-7" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-mono text-3xl font-semibold tracking-tight">{t.number}</h1>
              <QueueBadge s={t.queue_status} />
              <ProcessingBadge s={t.processing_status} />
              {t.kind === 'assistance' && <Badge tone="gold">Assistance</Badge>}
              <Badge>{t.source === 'kiosk' ? 'Kiosk · conversational' : 'Teller-assisted'}</Badge>
            </div>
            <p className="mt-1 text-muted">
              {typeLabel(t)} · arrived {clock(t.created_at)} ({since(t.created_at)} ago)
              {t.teller && ` · ${t.teller.name}${t.teller.counter ? `, ${t.teller.counter}` : ''}`}
              {t.source === 'kiosk' && t.kind === 'normal' && ` · ${t.turn_count} turns, ${t.correction_count} customer corrections`}
            </p>
          </div>
          {!closed && (
            <div className="flex gap-2">
              {t.queue_status === 'waiting' && (
                <Button variant="gold" onClick={() => act('call', () => staff.call(t.id))} loading={busy === 'call'}>
                  <BellRing className="size-4" /> Call to counter
                </Button>
              )}
              {t.queue_status === 'serving' && (
                <Button variant="secondary" onClick={() => act('requeue', () => staff.requeue(t.id))} loading={busy === 'requeue'}>
                  <Undo2 className="size-4" /> Back to queue
                </Button>
              )}
            </div>
          )}
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-err/20 bg-err-soft px-4 py-3 text-err">
            <AlertTriangle className="size-4 shrink-0" /> {error}
          </div>
        )}
        {t.reject_reason && (
          <div className="flex items-center gap-2 rounded-xl border border-err/20 bg-err-soft px-4 py-3 text-err">
            <XCircle className="size-4 shrink-0" /> Rejected: {t.reject_reason}
          </div>
        )}

        {needsStaffForm && !closed && <StaffForm ticket={t} onSaved={setT} />}

        {form && (
          <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
            {/* Form */}
            <Card className="overflow-hidden">
              <div className="tibeb h-2" aria-hidden />
              <div className="flex items-center justify-between border-b border-line px-5 py-3">
                <div>
                  <div className="font-semibold">{form.title_en}</div>
                  <div className="text-sm text-muted">{form.title_am}</div>
                </div>
                {!closed && <span className="text-xs text-muted">Edits are logged and reset verification</span>}
              </div>
              <div className="divide-y divide-line">
                {form.fields.map((f) => {
                  const v = t.fields[f.key]
                  return (
                    <div key={f.key} className="group flex items-center gap-3 px-5 py-3">
                      <div className="w-44 shrink-0">
                        <div className="text-sm font-medium">{f.label_en}</div>
                        <div className="text-xs text-muted">{f.label_am}</div>
                      </div>
                      <div className={clsx('min-w-0 flex-1 truncate text-lg font-semibold', f.kind !== 'name' && f.kind !== 'text' && 'font-mono')}>
                        {v ? (
                          <>
                            {f.kind === 'amount' && <span className="mr-1 text-sm font-normal text-muted">ETB</span>}
                            {fieldDisplay(f.kind, v)}
                          </>
                        ) : (
                          <span className="text-sm font-normal italic text-faint">{f.required ? 'missing' : 'not provided'}</span>
                        )}
                      </div>
                      {!closed && (
                        <button
                          onClick={() => setEditing(f)}
                          className="rounded-lg p-2 text-faint opacity-0 transition hover:bg-paper hover:text-ink group-hover:opacity-100 focus:opacity-100"
                          aria-label={`Edit ${f.label_en}`}
                        >
                          <PenLine className="size-4" />
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
              {t.derived.amount_words_en && (
                <div className="border-t border-line bg-paper px-5 py-3">
                  <div className="text-xs uppercase tracking-wider text-muted">Amount in words</div>
                  <div className="font-medium">{t.derived.amount_words_am}</div>
                  <div className="text-sm text-muted">{t.derived.amount_words_en}</div>
                </div>
              )}
            </Card>

            {/* Evidence */}
            <div className="space-y-5">
              <Card className="p-4">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2 font-semibold">
                    <Fingerprint className="size-4 text-gold-deep" /> ID evidence
                  </div>
                  {t.id_quality_detail?.quality && (
                    <Badge tone={t.id_quality_detail.quality === 'GOOD' ? 'ok' : t.id_quality_detail.quality === 'FAIR' ? 'warn' : 'err'}>
                      OCR quality {t.id_quality_detail.quality}
                    </Badge>
                  )}
                </div>
                {t.has_id_image ? (
                  <a href={staff.fileUrl(t.id, 'id')} target="_blank" rel="noreferrer">
                    <img src={staff.fileUrl(t.id, 'id')} alt="Captured ID document" className="aspect-[1.586] w-full rounded-xl object-cover" />
                  </a>
                ) : (
                  <div className="grid aspect-[2.4] place-items-center rounded-xl border border-dashed border-line-strong text-sm text-muted">
                    No ID image {t.id_required ? '— check the physical ID' : '(optional for deposits)'}
                  </div>
                )}
                <IdNumberRow ticket={t} closed={closed} onSaved={setT} />
                {t.id_quality_detail?.issues?.length ? (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {t.id_quality_detail.issues.map((i) => (
                      <Badge key={i} tone="warn">
                        {ID_ISSUES[i]?.en ?? i}
                      </Badge>
                    ))}
                  </div>
                ) : null}
                <p className="mt-3 text-xs text-muted">OCR only reads the number. Compare the document with the customer in person.</p>
              </Card>

              <Card className="p-4">
                <div className="mb-3 flex items-center gap-2 font-semibold">
                  <PenLine className="size-4 text-gold-deep" /> Customer signature
                </div>
                {t.has_signature ? (
                  <img src={staff.fileUrl(t.id, 'signature')} alt="Customer signature" className="h-28 w-full rounded-xl border border-line bg-white object-contain" />
                ) : closed ? (
                  <p className="text-sm text-muted">No signature.</p>
                ) : (
                  <CounterSignature ticketId={t.id} onSaved={setT} />
                )}
              </Card>
            </div>
          </div>
        )}

        {/* Verification & actions */}
        {form && !closed && (
          <Card className="p-5">
            <div className="mb-4 flex items-center gap-2 font-semibold">
              <ClipboardCheck className="size-5 text-gold-deep" /> Teller verification
              <span className="text-sm font-normal text-muted">— performed under the bank's normal procedures</span>
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              {(
                [
                  ['identity_checked', 'Customer identity verified', 'Physical ID matches the customer'],
                  ['account_checked', 'Account details checked', 'Account number and holder name confirmed'],
                  ['signature_checked', 'Signature compared', 'Signature matches bank specimen'],
                ] as const
              ).map(([k, label, hint]) => (
                <label
                  key={k}
                  className={clsx(
                    'flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors',
                    checks[k] ? 'border-ok/40 bg-ok-soft' : 'border-line hover:border-line-strong',
                  )}
                >
                  <input
                    type="checkbox"
                    className="mt-1 size-4 accent-[var(--color-ok)]"
                    checked={checks[k]}
                    onChange={(e) => setChecks((c) => ({ ...c, [k]: e.target.checked }))}
                  />
                  <span>
                    <span className="block text-sm font-medium">{label}</span>
                    <span className="block text-xs text-muted">{hint}</span>
                  </span>
                </label>
              ))}
            </div>
            <input
              className={clsx(inputCls, 'mt-3')}
              placeholder="Notes (optional)"
              value={checks.notes}
              onChange={(e) => setChecks((c) => ({ ...c, notes: e.target.value }))}
            />
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button variant="secondary" onClick={() => act('verify', () => staff.verify(t.id, checks))} loading={busy === 'verify'}>
                <ShieldCheck className="size-4" /> Save verification
              </Button>
              <Button
                variant="ok"
                onClick={() => act('complete', () => staff.complete(t.id))}
                loading={busy === 'complete'}
                disabled={!canComplete || allChecked !== savedChecks}
                title={!canComplete ? 'Save all three checks, signature and required ID first' : undefined}
              >
                <FileCheck2 className="size-4" /> Complete &amp; generate signed PDF
              </Button>
              <Button variant="ghost" className="ml-auto text-err hover:bg-err-soft" onClick={() => setRejecting(true)}>
                <XCircle className="size-4" /> Reject
              </Button>
            </div>
            {!canComplete && (
              <p className="mt-3 text-xs text-muted">
                To complete: tick and save all three checks
                {!t.has_signature && ', capture the customer signature'}
                {t.id_required && !t.id_number && ', record the ID number'}.
              </p>
            )}
          </Card>
        )}

        {t.processing_status === 'completed' && (
          <Card className="flex flex-wrap items-center gap-4 border-ok/30 bg-ok-soft/50 p-5">
            <CheckCircle2 className="size-8 text-ok" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold">Signed record finalised {t.completed_at && `at ${clock(t.completed_at)}`}</div>
              <div className="truncate font-mono text-xs text-muted" title={t.pdf_sha256 ?? ''}>
                SHA-256 {t.pdf_sha256}
              </div>
              {integrity && (
                <div className={clsx('mt-1 text-sm font-medium', integrity.ok ? 'text-ok' : 'text-err')}>
                  {integrity.ok ? 'Integrity verified — file matches the stored hash.' : 'Integrity FAILED — file has changed!'}
                </div>
              )}
            </div>
            <Button variant="secondary" onClick={() => staff.verifyRecord(t.id).then(setIntegrity)}>
              <ShieldCheck className="size-4" /> Verify integrity
            </Button>
            <a href={staff.fileUrl(t.id, 'pdf')} target="_blank" rel="noreferrer">
              <Button>
                <FileText className="size-4" /> Open PDF
              </Button>
            </a>
          </Card>
        )}

        {/* Timeline */}
        <Card className="p-5">
          <div className="mb-3 flex items-center gap-2 font-semibold">
            <History className="size-4 text-gold-deep" /> Audit trail
          </div>
          <ol className="relative space-y-3 border-l border-line pl-5">
            {t.timeline.map((e, i) => (
              <li key={i} className="relative text-sm">
                <span className="absolute -left-[25px] top-1.5 size-2.5 rounded-full border-2 border-card bg-ink-soft" />
                <span className="font-mono text-xs text-muted">{clock(e.at)}</span> <span className="font-medium">{e.action}</span>{' '}
                <span className="text-muted">by {e.actor}</span>
                {e.action === 'ticket.field_edited' && (
                  <span className="text-muted">
                    {' '}
                    — {String(e.details.field)}: {String(e.details.old ?? '∅')} → {String(e.details.new)}
                    {e.details.reason ? ` (${String(e.details.reason)})` : ''}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </Card>
      </div>

      <EditFieldModal
        field={editing}
        current={editing ? t.fields[editing.key] ?? '' : ''}
        onClose={() => setEditing(null)}
        onSave={async (value, reason) => {
          try {
            const d = await staff.editField(t.id, editing!.key, value, reason)
            setT(d)
            setChecks((c) => ({ ...c, identity_checked: false, account_checked: false, signature_checked: false }))
            onChanged?.()
            return null
          } catch (e) {
            return err(e)
          }
        }}
      />
      <RejectModal
        open={rejecting}
        onClose={() => setRejecting(false)}
        onReject={async (reason) => {
          await act('reject', () => staff.reject(t.id, reason))
          setRejecting(false)
        }}
      />
    </div>
  )
}

function IdNumberRow({ ticket, closed, onSaved }: { ticket: TicketDetail; closed: boolean; onSaved: (t: TicketDetail) => void }) {
  const [edit, setEdit] = useState(false)
  const [v, setV] = useState(ticket.id_number ?? '')
  const [e, setE] = useState<string | null>(null)
  if (!edit)
    return (
      <div className="mt-3 flex items-center justify-between rounded-xl bg-paper px-3 py-2">
        <span className="text-sm text-muted">ID number</span>
        <span className="font-mono font-semibold">{ticket.id_number ?? '—'}</span>
        {!closed && (
          <button onClick={() => setEdit(true)} className="text-xs font-medium text-info hover:underline">
            {ticket.id_number ? 'Correct' : 'Enter'}
          </button>
        )}
      </div>
    )
  return (
    <form
      className="mt-3 flex gap-2"
      onSubmit={async (ev) => {
        ev.preventDefault()
        try {
          onSaved(await staff.idNumber(ticket.id, v))
          setEdit(false)
        } catch (x) {
          setE(err(x))
        }
      }}
    >
      <input className={clsx(inputCls, 'font-mono')} value={v} onChange={(ev) => setV(ev.target.value)} placeholder="ID number" autoFocus />
      <Button type="submit" size="md">
        Save
      </Button>
      {e && <p className="text-sm text-err">{e}</p>}
    </form>
  )
}

function CounterSignature({ ticketId, onSaved }: { ticketId: string; onSaved: (t: TicketDetail) => void }) {
  const pad = useRef<SignaturePadHandle>(null)
  const [empty, setEmpty] = useState(true)
  return (
    <div>
      <div className="h-32 rounded-xl border-2 border-dashed border-line-strong bg-white">
        <SignaturePad ref={pad} className="size-full" onChange={setEmpty} placeholder="Customer signs here at the counter" />
      </div>
      <div className="mt-2 flex gap-2">
        <Button size="sm" variant="secondary" onClick={() => pad.current?.clear()}>
          <RotateCcw className="size-3.5" /> Clear
        </Button>
        <Button size="sm" disabled={empty} onClick={async () => onSaved(await staff.signature(ticketId, pad.current!.toDataURL()!))}>
          Save signature
        </Button>
      </div>
    </div>
  )
}

function StaffForm({ ticket, onSaved }: { ticket: TicketDetail; onSaved: (t: TicketDetail) => void }) {
  const catalogue = useCatalogue()!
  const [type, setType] = useState<TxType>(ticket.reference_draft?.transaction_type ?? 'DEPOSIT')
  const [values, setValues] = useState<Record<string, string>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const form = catalogue[type]
  const draft = ticket.reference_draft

  const save = async () => {
    setBusy(true)
    setErrors({})
    try {
      onSaved(await staff.staffForm(ticket.id, type, values))
    } catch (e) {
      const d = e instanceof ApiError ? (e.detail as { errors?: Record<string, string> }) : null
      setErrors(d?.errors ?? { _: err(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-gold/30 bg-gold-soft/60 px-5 py-4">
        <div className="font-semibold">Customer asked for assistance</div>
        <p className="text-sm text-ink-soft">
          Start a fresh staff-side form with the customer. Any partial kiosk draft below is reference only — it is not used as your working form.
        </p>
      </div>
      {draft && Object.keys(draft.fields).length > 0 && (
        <div className="border-b border-line bg-paper px-5 py-3 text-sm">
          <span className="font-medium">Kiosk draft ({draft.transaction_type ?? 'no service chosen'}):</span>{' '}
          <span className="text-muted">
            {Object.entries(draft.fields)
              .map(([k, v]) => `${k} = ${v}`)
              .join(' · ')}
          </span>
        </div>
      )}
      <div className="space-y-4 p-5">
        <div className="flex gap-2">
          {(Object.keys(catalogue) as TxType[]).map((k) => (
            <button
              key={k}
              onClick={() => setType(k)}
              className={clsx(
                'rounded-xl border px-4 py-2 text-sm font-medium transition',
                type === k ? 'border-ink bg-ink text-white' : 'border-line-strong hover:border-ink',
              )}
            >
              {catalogue[k].name.en}
            </button>
          ))}
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {form.fields.map((f) => (
            <Field key={f.key} label={`${f.label_en} · ${f.label_am}${f.required ? '' : ' (optional)'}`} error={errors[f.key]}>
              <input
                className={clsx(inputCls, f.kind !== 'name' && f.kind !== 'text' && 'font-mono')}
                inputMode={f.kind === 'account' || f.kind === 'amount' || f.kind === 'phone' ? 'decimal' : 'text'}
                value={values[f.key] ?? ''}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
              />
            </Field>
          ))}
        </div>
        {errors._ && <p className="text-sm text-err">{errors._}</p>}
        <Button onClick={save} loading={busy}>
          Save staff form
        </Button>
      </div>
    </Card>
  )
}

function EditFieldModal({
  field,
  current,
  onClose,
  onSave,
}: {
  field: FieldDef | null
  current: string
  onClose: () => void
  onSave: (value: string, reason: string) => Promise<string | null>
}) {
  const [v, setV] = useState('')
  const [reason, setReason] = useState('')
  const [e, setE] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setV(field?.kind === 'amount' && current ? String(Number(current)) : current)
    setReason('')
    setE(null)
  }, [field, current])
  return (
    <Modal open={!!field} onClose={onClose} title={field ? `Correct: ${field.label_en}` : ''}>
      <form
        className="space-y-4"
        onSubmit={async (ev) => {
          ev.preventDefault()
          setBusy(true)
          const r = await onSave(v, reason)
          setBusy(false)
          if (r) setE(r)
          else onClose()
        }}
      >
        <Field label="New value" error={e}>
          <input className={inputCls} value={v} onChange={(ev) => setV(ev.target.value)} autoFocus />
        </Field>
        <Field label="Reason (recorded in the audit trail)">
          <input className={inputCls} value={reason} onChange={(ev) => setReason(ev.target.value)} placeholder="e.g. customer corrected at counter" />
        </Field>
        <p className="text-xs text-muted">Saving resets the verification checks so the corrected form is re-verified.</p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            Save correction
          </Button>
        </div>
      </form>
    </Modal>
  )
}

function RejectModal({ open, onClose, onReject }: { open: boolean; onClose: () => void; onReject: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState('')
  const presets = ['Account holder name does not match', 'ID document not acceptable', 'Signature does not match specimen', 'Customer withdrew the request']
  return (
    <Modal open={open} onClose={onClose} title="Reject this form">
      <div className="mb-3 flex flex-wrap gap-2">
        {presets.map((p) => (
          <button key={p} onClick={() => setReason(p)} className="rounded-full border border-line-strong px-3 py-1 text-sm hover:border-ink">
            {p}
          </button>
        ))}
      </div>
      <textarea className={clsx(inputCls, 'h-24 resize-none')} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" />
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="danger" disabled={reason.trim().length < 3} onClick={() => onReject(reason.trim())}>
          Reject form
        </Button>
      </div>
    </Modal>
  )
}
