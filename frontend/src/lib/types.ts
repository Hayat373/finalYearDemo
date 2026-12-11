export type TxType = 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER'
export type Lang = 'am' | 'en'
export type Bi = { am: string; en: string }

export interface FieldDef {
  key: string
  kind: 'account' | 'name' | 'amount' | 'phone' | 'text'
  label_am: string
  label_en: string
  prompt_am: string
  prompt_en: string
  help_am: string
  help_en: string
  required: boolean
}

export interface FormDef {
  type: TxType
  title_am: string
  title_en: string
  id_required: boolean
  fields: FieldDef[]
  name: Bi
}
export type Catalogue = Record<TxType, FormDef>

export type Phase = 'choose' | 'collect' | 'review' | 'id' | 'sign' | 'done' | 'cancelled' | 'assistance'

export interface HistoryItem {
  role: 'user' | 'assistant'
  text?: string
  source?: 'voice' | 'typed' | 'chip'
  am?: string
  en?: string
  at: string
}

export interface IdInfo {
  number?: string | null
  confidence?: number
  quality?: 'GOOD' | 'FAIR' | 'POOR'
  issues?: string[]
  metrics?: Record<string, number>
  engine?: string
  confirmed?: boolean
  skipped?: boolean
}

export interface KioskState {
  transaction_type: TxType | null
  phase: Phase
  fields: Record<string, string>
  skipped: string[]
  last_asked: string | null
  history: HistoryItem[]
  corrections: number
  turns: number
  voice_turns: number
  field_sources: Record<string, string>
  highlight: string[]
  language: Lang
  id: IdInfo | null
  derived: { amount_words_am?: string; amount_words_en?: string }
  missing: string[]
  type_name?: Bi
}

export interface Reply extends Bi {
  kind: 'question' | 'review' | 'info' | 'error'
  event: string | null
}

export interface Trace {
  input: { text: string; source: string }
  classifier: {
    model: string
    intent: { label: string; confidence: number; scores: Record<string, number> }
    dialogue_act: { label: string; confidence: number; scores: Record<string, number> }
    latency_ms: number
  }
  llm: {
    model: string
    proposal: {
      action: string
      transaction_type: string | null
      updates: Record<string, string>
      field: string | null
      is_correction: boolean
    }
    rationale: string
    latency_ms: number
  }
  validation: {
    action_allowed: boolean
    detail: string
    accepted: { field: string; value: string; old: string | null }[]
    rejected: { field: string; value: string; reason_en: string; reason_am: string }[]
    latency_ms: number
  }
  total_ms: number
}

export interface TicketSummary {
  id: string
  number: string
  kind: 'normal' | 'assistance'
  source: 'kiosk' | 'staff'
  transaction_type: TxType | null
  type_name?: Bi
  queue_status: 'waiting' | 'called' | 'serving' | 'done'
  processing_status: 'pending_review' | 'verified' | 'completed' | 'rejected' | 'cancelled'
  amount: string | null
  account_number: string | null
  customer_name: string | null
  created_at: string
  called_at: string | null
  completed_at: string | null
  correction_count: number
  turn_count: number
  id_quality: string | null
  teller: { name: string; counter: string | null } | null
  has_pdf: boolean
}

export interface TicketDetail extends TicketSummary {
  fields: Record<string, string>
  derived: { amount_words_am?: string; amount_words_en?: string }
  missing: string[]
  verification: {
    identity_checked?: boolean
    account_checked?: boolean
    signature_checked?: boolean
    notes?: string
    by?: string
  }
  id_number: string | null
  id_quality_detail: IdInfo
  has_id_image: boolean
  has_signature: boolean
  pdf_sha256: string | null
  data_sha256: string | null
  reject_reason: string | null
  id_required: boolean
  reference_draft?: { transaction_type: TxType | null; fields: Record<string, string> }
  timeline: { at: string; actor: string; action: string; details: Record<string, unknown> }[]
}

export interface StaffUser {
  id: number
  username: string
  full_name: string
  role: 'teller' | 'manager'
  counter: string | null
}
