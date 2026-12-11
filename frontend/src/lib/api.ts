import type { Catalogue, KioskState, Reply, TicketDetail, TicketSummary, Trace, IdInfo, StaffUser } from './types'

export class ApiError extends Error {
  status: number
  detail: unknown
  constructor(status: number, detail: unknown) {
    super(typeof detail === 'string' ? detail : `Request failed (${status})`)
    this.status = status
    this.detail = detail
  }
}

const TOKEN_KEY = 'cbs.staff.token'
export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
}

async function request<T>(path: string, init: RequestInit = {}, auth = false): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  if (auth) {
    const t = tokenStore.get()
    if (t) headers.set('Authorization', `Bearer ${t}`)
  }
  const res = await fetch(path, { ...init, headers })
  if (!res.ok) {
    let detail: unknown = res.statusText
    try {
      detail = (await res.json()).detail
    } catch {
      /* not json */
    }
    if (res.status === 401 && auth) {
      tokenStore.clear()
      window.dispatchEvent(new Event('cbs:logout'))
    }
    throw new ApiError(res.status, detail)
  }
  return res.json() as Promise<T>
}

const post = <T>(path: string, body?: unknown, auth = false) =>
  request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) }, auth)

export interface SessionResponse {
  session_id: string
  status: string
  state: KioskState
  reply: Reply | null
  trace: Trace | null
  ticket?: TicketSummary
  ocr?: IdInfo
  rejected?: { field: string; reason_en: string; reason_am: string }[]
}
export interface SubmitResponse {
  ticket: TicketSummary
  ahead: number
}

export const kiosk = {
  forms: () => request<Catalogue>('/api/forms'),
  display: () => request<{ waiting: number; serving: { number: string; counter: string | null }[] }>('/api/queue/display'),
  start: (language: string) => post<SessionResponse>('/api/kiosk/sessions', { language }),
  turn: (sid: string, text: string, source: 'voice' | 'typed' | 'chip') =>
    post<SessionResponse>(`/api/kiosk/sessions/${sid}/turn`, { text, source }),
  intent: (sid: string, transaction_type: string) =>
    post<SessionResponse>(`/api/kiosk/sessions/${sid}/intent`, { transaction_type }),
  field: (sid: string, field: string, value: string) =>
    request<SessionResponse>(`/api/kiosk/sessions/${sid}/fields`, {
      method: 'PATCH',
      body: JSON.stringify({ field, value }),
    }),
  confirm: (sid: string) => post<SessionResponse>(`/api/kiosk/sessions/${sid}/confirm`),
  idDocument: (sid: string, blob: Blob) => {
    const fd = new FormData()
    fd.append('image', blob, 'id.jpg')
    return request<SessionResponse>(`/api/kiosk/sessions/${sid}/id-document`, { method: 'POST', body: fd })
  },
  idConfirm: (sid: string, body: { id_number?: string; skip?: boolean }) =>
    post<SessionResponse>(`/api/kiosk/sessions/${sid}/id-confirm`, body),
  submit: (sid: string, signature: string) => post<SubmitResponse>(`/api/kiosk/sessions/${sid}/submit`, { signature }),
  assistance: (sid: string) => post<SubmitResponse>(`/api/kiosk/sessions/${sid}/assistance`),
  cancel: (sid: string) => post<{ ok: boolean }>(`/api/kiosk/sessions/${sid}/cancel`),
}

export interface ManagerSummary {
  total: number
  by_type: Record<string, number>
  by_status: Record<string, number>
  by_kind: Record<string, number>
  waiting_now: number
  avg_wait_s: number | null
  avg_service_s: number | null
  hourly: { hour: number; count: number }[]
  assistance_rate: number
  avg_customer_corrections: number
  teller_field_edits: Record<string, number>
  ai: {
    turns: number
    voice_share: number
    avg_latency_ms: number
    validator_rejection_rate: number
    actions: Record<string, number>
    dialogue_acts: Record<string, number>
    intents: Record<string, number>
  }
  models: Record<string, string>
}
export interface AuditRow {
  id: number
  at: string
  actor: string
  action: string
  ticket: string | null
  details: Record<string, unknown>
}

export const staff = {
  login: (username: string, password: string) =>
    post<{ token: string; user: StaffUser }>('/api/auth/login', { username, password }),
  me: () => request<StaffUser>('/api/auth/me', {}, true),
  queue: (scope: 'active' | 'done') => request<TicketSummary[]>(`/api/staff/queue?scope=${scope}`, {}, true),
  callNext: () => post<TicketDetail>('/api/staff/queue/call-next', undefined, true),
  ticket: (id: string) => request<TicketDetail>(`/api/staff/tickets/${id}`, {}, true),
  call: (id: string) => post<TicketDetail>(`/api/staff/tickets/${id}/call`, undefined, true),
  requeue: (id: string) => post<TicketDetail>(`/api/staff/tickets/${id}/requeue`, undefined, true),
  editField: (id: string, field: string, value: string, reason: string) =>
    request<TicketDetail>(
      `/api/staff/tickets/${id}/fields`,
      { method: 'PATCH', body: JSON.stringify({ field, value, reason }) },
      true,
    ),
  verify: (id: string, body: Record<string, unknown>) => post<TicketDetail>(`/api/staff/tickets/${id}/verify`, body, true),
  complete: (id: string) => post<TicketDetail>(`/api/staff/tickets/${id}/complete`, undefined, true),
  reject: (id: string, reason: string) => post<TicketDetail>(`/api/staff/tickets/${id}/reject`, { reason }, true),
  staffForm: (id: string, transaction_type: string, fields: Record<string, string>) =>
    post<TicketDetail>(`/api/staff/tickets/${id}/staff-form`, { transaction_type, fields }, true),
  signature: (id: string, signature: string) => post<TicketDetail>(`/api/staff/tickets/${id}/signature`, { signature }, true),
  idNumber: (id: string, id_number: string) => post<TicketDetail>(`/api/staff/tickets/${id}/id-number`, { id_number }, true),
  fileUrl: (id: string, kind: 'id' | 'signature' | 'pdf') =>
    `/api/staff/tickets/${id}/files/${kind}?token=${encodeURIComponent(tokenStore.get() ?? '')}`,
  records: (params: Record<string, string>) =>
    request<TicketSummary[]>(`/api/staff/records?${new URLSearchParams(params)}`, {}, true),
  verifyRecord: (id: string) =>
    request<{ ok: boolean; stored: string; actual: string | null; checked_at: string }>(
      `/api/staff/records/${id}/verify`,
      {},
      true,
    ),
  summary: (days = 1) => request<ManagerSummary>(`/api/manager/summary?days=${days}`, {}, true),
  audit: () => request<AuditRow[]>('/api/manager/audit?limit=150', {}, true),
}
