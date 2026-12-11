"""Conversational Banking System — FastAPI backend (single simulated branch)."""
from __future__ import annotations

import base64
from contextlib import asynccontextmanager
import json
import re
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Literal

from fastapi import Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import or_
from sqlalchemy.orm import Session

from . import dialogue
from .ai.registry import classifier, conversational_model, id_ocr
from .auth import current_user, get_db, issue_token, require_role, seed_users, verify_password
from .db import STORAGE_DIR, AiTurn, AuditEvent, KioskSession, SessionLocal, Ticket, User, init_db, now
from .forms import FORMS, TRANSACTION_TYPES, TYPE_NAMES, catalogue, derived_fields, missing_fields, validate_field
from .pdf import build_pdf, file_hash

@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    with SessionLocal() as db:
        seed_users(db)
        from .seed import seed_demo_tickets

        seed_demo_tickets(db)
    yield


app = FastAPI(title="Conversational Banking System API", version="1.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

SESSION_IDLE = timedelta(minutes=20)
MAX_UPLOAD = 8 * 1024 * 1024
for sub in ("ids", "signatures", "records"):
    (STORAGE_DIR / sub).mkdir(parents=True, exist_ok=True)

StaffUser = Depends(require_role("teller", "manager"))
Manager = Depends(require_role("manager"))


# ---------------------------------------------------------------- helpers
def audit(db: Session, actor: str, action: str, ticket_id: str | None = None, **details) -> None:
    db.add(AuditEvent(actor=actor, action=action, ticket_id=ticket_id,
                      details_json=json.dumps(details, ensure_ascii=False, default=str)))


def aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def next_ticket_number(db: Session, prefix: str) -> str:
    start = now().replace(hour=0, minute=0, second=0, microsecond=0)
    count = db.query(Ticket).filter(Ticket.number.like(f"{prefix}-%"), Ticket.created_at >= start).count()
    return f"{prefix}-{count + 1:03d}"


def save_data_url(data_url: str, path: Path) -> None:
    m = re.match(r"^data:image/(png|jpeg|webp);base64,(.+)$", data_url or "")
    if not m:
        raise HTTPException(422, "Signature must be a PNG/JPEG data URL")
    raw = base64.b64decode(m.group(2))
    if len(raw) > MAX_UPLOAD:
        raise HTTPException(413, "Image too large")
    path.write_bytes(raw)


def get_session(db: Session, sid: str) -> KioskSession:
    s = db.get(KioskSession, sid)
    if not s:
        raise HTTPException(404, "Session not found")
    if s.status == "active" and aware(s.updated_at) < now() - SESSION_IDLE:
        s.status = "expired"
        db.commit()
    if s.status != "active":
        raise HTTPException(410, f"Session {s.status}")
    return s


def session_payload(s: KioskSession, reply: dict | None = None, trace: dict | None = None, **extra) -> dict:
    return {"session_id": s.id, "status": s.status, "state": dialogue.public_state(s.state),
            "reply": reply, "trace": trace, **extra}


def ticket_summary(t: Ticket, db: Session | None = None) -> dict:
    fields = t.fields
    teller = db.get(User, t.teller_id) if (db and t.teller_id) else None
    return {
        "id": t.id, "number": t.number, "kind": t.kind, "source": t.source,
        "transaction_type": t.transaction_type,
        "type_name": TYPE_NAMES.get(t.transaction_type or ""),
        "queue_status": t.queue_status, "processing_status": t.processing_status,
        "amount": fields.get("amount"), "account_number": fields.get("account_number"),
        "customer_name": fields.get("depositor_name") or fields.get("account_holder"),
        "created_at": aware(t.created_at).isoformat(),
        "called_at": aware(t.called_at).isoformat() if t.called_at else None,
        "completed_at": aware(t.completed_at).isoformat() if t.completed_at else None,
        "correction_count": t.correction_count, "turn_count": t.turn_count,
        "id_quality": t.id_quality.get("quality") if t.id_quality else None,
        "teller": {"name": teller.full_name, "counter": teller.counter} if teller else None,
        "has_pdf": bool(t.pdf_path),
    }


def ticket_detail(t: Ticket, db: Session) -> dict:
    out = ticket_summary(t, db)
    form = FORMS.get(t.transaction_type or "")
    out.update(
        fields=t.fields, derived=derived_fields(form, t.fields) if form else {},
        missing=[f.key for f in missing_fields(form, t.fields, [])] if form else [],
        verification={k: v for k, v in t.verification.items()},
        id_number=t.id_number, id_quality_detail=t.id_quality,
        has_id_image=bool(t.id_image_path), has_signature=bool(t.signature_path),
        pdf_sha256=t.pdf_sha256, data_sha256=t.data_sha256, reject_reason=t.reject_reason,
        id_required=form.id_required if form else False,
    )
    if t.kind == "assistance" and t.session_id:
        s = db.get(KioskSession, t.session_id)
        if s:
            st = s.state
            out["reference_draft"] = {"transaction_type": st.get("transaction_type"), "fields": st.get("fields", {})}
    events = db.query(AuditEvent).filter(AuditEvent.ticket_id == t.id).order_by(AuditEvent.at).all()
    out["timeline"] = [{"at": aware(e.at).isoformat(), "actor": e.actor, "action": e.action,
                        "details": json.loads(e.details_json)} for e in events]
    return out


# ---------------------------------------------------------------- public / kiosk
class NewSession(BaseModel):
    language: Literal["am", "en"] = "am"


class TurnIn(BaseModel):
    text: str = Field(min_length=1, max_length=500)
    source: Literal["voice", "typed", "chip"] = "typed"


class IntentIn(BaseModel):
    transaction_type: Literal["DEPOSIT", "WITHDRAWAL", "TRANSFER"]


class FieldIn(BaseModel):
    field: str
    value: str = Field(max_length=120)


class IdConfirmIn(BaseModel):
    id_number: str | None = Field(default=None, max_length=40)
    skip: bool = False


class SignatureIn(BaseModel):
    signature: str


@app.get("/api/health")
def health():
    return {"ok": True, "models": {"classifier": classifier.name, "conversational": conversational_model.name,
                                   "ocr": id_ocr.name, "asr": "browser Web Speech API (am-ET) — pretrained ASR adapter",
                                   "tts": "browser speechSynthesis — pretrained TTS adapter"}}


@app.get("/api/forms")
def forms():
    return catalogue()


@app.get("/api/queue/display")
def queue_display(db: Session = Depends(get_db)):
    serving = db.query(Ticket).filter(Ticket.queue_status.in_(["called", "serving"])).order_by(Ticket.called_at.desc()).all()
    waiting = db.query(Ticket).filter(Ticket.queue_status == "waiting").count()
    return {"waiting": waiting, "serving": [
        {"number": t.number, "counter": (db.get(User, t.teller_id).counter if t.teller_id else None)} for t in serving[:4]]}


@app.get("/api/kiosk/specimen-id")
def specimen_id(name: str = ""):
    """Fictional specimen ID image for demonstrations without a physical card."""
    from fastapi import Response

    from .specimen import specimen_card

    raw, _ = specimen_card(name[:40])
    return Response(raw, media_type="image/jpeg", headers={"Cache-Control": "no-store"})


@app.post("/api/kiosk/sessions")
def start_session(body: NewSession, db: Session = Depends(get_db)):
    s = KioskSession()
    s.state = dialogue.new_state(body.language)
    db.add(s)
    audit(db, "kiosk", "kiosk.session_started", session=s.id)
    db.commit()
    return session_payload(s, {**dialogue.GREETING, "kind": "question", "event": None})


@app.get("/api/kiosk/sessions/{sid}")
def read_session(sid: str, db: Session = Depends(get_db)):
    return session_payload(get_session(db, sid))


def _save(db: Session, s: KioskSession, state: dict) -> None:
    s.state = state
    s.updated_at = now()
    db.commit()


@app.post("/api/kiosk/sessions/{sid}/turn")
def kiosk_turn(sid: str, body: TurnIn, db: Session = Depends(get_db)):
    s = get_session(db, sid)
    state = s.state
    reply, trace = dialogue.process_turn(state, body.text, body.source)
    db.add(AiTurn(session_id=s.id, source=body.source, intent=trace["classifier"]["intent"]["label"],
                  dialogue_act=trace["classifier"]["dialogue_act"]["label"], action=trace["llm"]["proposal"]["action"],
                  accepted=len(trace["validation"]["accepted"]), rejected=len(trace["validation"]["rejected"]),
                  latency_ms=trace["total_ms"]))
    extra = {}
    if reply.get("event") == "CANCELLED":
        s.status = "cancelled"
        audit(db, "kiosk", "kiosk.cancelled", session=s.id)
    elif reply.get("event") == "ASSISTANCE":
        ticket = _create_assistance(db, s, state)
        reply["am"] = f"የባንክ ሰራተኛ እንዲረዳዎ ጥያቄ ተልኳል። የወረፋ ቁጥርዎ {ticket.number} ነው።"
        reply["en"] = f"A teller has been asked to help you. Your queue number is {ticket.number}."
        state["history"][-1].update(am=reply["am"], en=reply["en"])
        extra["ticket"] = ticket_summary(ticket)
    _save(db, s, state)
    return session_payload(s, reply, trace, **extra)


@app.post("/api/kiosk/sessions/{sid}/intent")
def kiosk_intent(sid: str, body: IntentIn, db: Session = Depends(get_db)):
    s = get_session(db, sid)
    state = s.state
    if state["phase"] not in ("choose", "collect", "review"):
        raise HTTPException(409, "Service can no longer be changed")
    reply = dialogue.set_transaction(state, body.transaction_type)
    state["history"].append({"role": "assistant", "am": reply["am"], "en": reply["en"], "at": now().isoformat()})
    _save(db, s, state)
    return session_payload(s, reply)


@app.patch("/api/kiosk/sessions/{sid}/fields")
def kiosk_field(sid: str, body: FieldIn, db: Session = Depends(get_db)):
    s = get_session(db, sid)
    state = s.state
    if not state.get("transaction_type") or state["phase"] not in ("collect", "review"):
        raise HTTPException(409, "Fields cannot be edited now")
    accepted, rejected = dialogue.apply_updates(state, {body.field: body.value}, "touch")
    if rejected:
        r = rejected[0]
        reply = {"am": f"{r['label_am']}፦ {r['reason_am']}", "en": f"{r['label_en']}: {r['reason_en']}",
                 "kind": "error", "event": None}
    else:
        am, en, kind = dialogue.advance(state)
        reply = {"am": am, "en": en, "kind": kind, "event": None}
    state["history"].append({"role": "assistant", "am": reply["am"], "en": reply["en"], "at": now().isoformat()})
    _save(db, s, state)
    return session_payload(s, reply, None, accepted=accepted, rejected=rejected)


@app.post("/api/kiosk/sessions/{sid}/confirm")
def kiosk_confirm(sid: str, db: Session = Depends(get_db)):
    s = get_session(db, sid)
    state = s.state
    reply, trace = dialogue.process_turn(state, "አዎ", "chip")
    if state["phase"] != "id":
        raise HTTPException(409, "Form is not complete")
    _save(db, s, state)
    return session_payload(s, reply, trace)


@app.post("/api/kiosk/sessions/{sid}/id-document")
async def kiosk_id(sid: str, image: UploadFile = File(...), db: Session = Depends(get_db)):
    s = get_session(db, sid)
    state = s.state
    if state["phase"] != "id":
        raise HTTPException(409, "Not at the ID step")
    if not (image.content_type or "").startswith("image/"):
        raise HTTPException(415, "Upload an image")
    raw = await image.read()
    if len(raw) > MAX_UPLOAD:
        raise HTTPException(413, "Image too large")
    path = STORAGE_DIR / "ids" / f"{s.id}.jpg"
    path.write_bytes(raw)
    result = id_ocr.read(raw)
    state["id"] = {"number": result.id_number, "confidence": result.confidence, "quality": result.quality,
                   "issues": result.issues, "metrics": result.metrics, "engine": result.engine,
                   "image": str(path.relative_to(STORAGE_DIR)), "confirmed": False}
    _save(db, s, state)
    return session_payload(s, None, None, ocr=state["id"])


@app.post("/api/kiosk/sessions/{sid}/id-confirm")
def kiosk_id_confirm(sid: str, body: IdConfirmIn, db: Session = Depends(get_db)):
    s = get_session(db, sid)
    state = s.state
    form = FORMS[state["transaction_type"]]
    if state["phase"] != "id":
        raise HTTPException(409, "Not at the ID step")
    if body.skip:
        if form.id_required:
            raise HTTPException(422, "An ID document is required for this transaction")
        state["id"] = {"skipped": True}
    else:
        number = re.sub(r"\D", "", body.id_number or "")
        if not 8 <= len(number) <= 20:
            raise HTTPException(422, "ID number must have 8–20 digits")
        if not state.get("id"):
            raise HTTPException(422, "Capture the ID image first")
        state["id"].update(number=number, confirmed=True)
    state["phase"] = "sign"
    reply = {"am": "አሁን እባክዎ በቅጹ የፊርማ ቦታ ላይ ይፈርሙ።", "en": "Now please sign in the signature area of the form.",
             "kind": "info", "event": "PROCEED_SIGN"}
    state["history"].append({"role": "assistant", "am": reply["am"], "en": reply["en"], "at": now().isoformat()})
    _save(db, s, state)
    return session_payload(s, reply)


@app.post("/api/kiosk/sessions/{sid}/submit")
def kiosk_submit(sid: str, body: SignatureIn, db: Session = Depends(get_db)):
    s = get_session(db, sid)
    state = s.state
    form = FORMS[state["transaction_type"]]
    if state["phase"] != "sign":
        raise HTTPException(409, "Not at the signature step")
    # Final deterministic re-validation of every field before submission.
    for f in form.fields:
        val = state["fields"].get(f.key)
        if val is None:
            if f.required:
                raise HTTPException(422, f"Missing field {f.key}")
            continue
        if not validate_field(form, f.key, val, state["fields"]).ok:
            raise HTTPException(422, f"Invalid field {f.key}")
    prefix = state["transaction_type"][0]
    t = Ticket(number=next_ticket_number(db, prefix), kind="normal", source="kiosk",
               transaction_type=state["transaction_type"], session_id=s.id,
               correction_count=state["corrections"], turn_count=state["turns"])
    t.fields = state["fields"]
    idinfo = state.get("id") or {}
    if idinfo.get("number"):
        t.id_number = idinfo["number"]
        t.id_quality = {k: idinfo.get(k) for k in ("quality", "issues", "metrics", "confidence", "engine")}
        src = STORAGE_DIR / idinfo["image"]
        dst = STORAGE_DIR / "ids" / f"{t.id}.jpg"
        if src.exists():
            src.rename(dst)
            t.id_image_path = str(dst.relative_to(STORAGE_DIR))
    sig = STORAGE_DIR / "signatures" / f"{t.id}.png"
    save_data_url(body.signature, sig)
    t.signature_path = str(sig.relative_to(STORAGE_DIR))
    db.add(t)
    db.flush()
    audit(db, "kiosk", "kiosk.submitted", t.id, number=t.number, turns=state["turns"],
          corrections=state["corrections"], voice_turns=state["voice_turns"])
    state["phase"] = "done"
    state["history"].append({"role": "assistant", "at": now().isoformat(),
                             "am": f"ቅጽዎ ተልኳል። የወረፋ ቁጥርዎ {t.number} ነው።",
                             "en": f"Your form has been submitted. Your queue number is {t.number}."})
    s.status = "submitted"
    _save(db, s, state)
    ahead = db.query(Ticket).filter(Ticket.queue_status == "waiting", Ticket.created_at < t.created_at).count()
    return {"ticket": ticket_summary(t), "ahead": ahead}


def _create_assistance(db: Session, s: KioskSession, state: dict) -> Ticket:
    t = Ticket(number=next_ticket_number(db, "A"), kind="assistance", source="kiosk",
               transaction_type=state.get("transaction_type"), session_id=s.id, turn_count=state["turns"])
    t.fields = {}
    db.add(t)
    db.flush()
    audit(db, "kiosk", "kiosk.assistance_requested", t.id, number=t.number, phase=state["phase"])
    s.status = "submitted"
    state["phase"] = "assistance"
    return t


@app.post("/api/kiosk/sessions/{sid}/assistance")
def kiosk_assistance(sid: str, db: Session = Depends(get_db)):
    s = get_session(db, sid)
    state = s.state
    t = _create_assistance(db, s, state)
    _save(db, s, state)
    ahead = db.query(Ticket).filter(Ticket.queue_status == "waiting", Ticket.created_at < t.created_at).count()
    return {"ticket": ticket_summary(t), "ahead": ahead}


@app.post("/api/kiosk/sessions/{sid}/cancel")
def kiosk_cancel(sid: str, db: Session = Depends(get_db)):
    s = db.get(KioskSession, sid)
    if s and s.status == "active":
        s.status = "cancelled"
        audit(db, "kiosk", "kiosk.cancelled", session=s.id)
        db.commit()
    return {"ok": True}


# ---------------------------------------------------------------- auth
class LoginIn(BaseModel):
    username: str
    password: str


@app.post("/api/auth/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == body.username.strip().lower()).first()
    if not user or not verify_password(body.password, user.password_hash):
        audit(db, body.username[:40], "auth.failed")
        db.commit()
        raise HTTPException(401, "Invalid username or password")
    token = issue_token(db, user)
    audit(db, user.username, "auth.login")
    db.commit()
    return {"token": token, "user": _user(user)}


def _user(u: User) -> dict:
    return {"id": u.id, "username": u.username, "full_name": u.full_name, "role": u.role, "counter": u.counter}


@app.get("/api/auth/me")
def me(user: User = Depends(current_user)):
    return _user(user)


# ---------------------------------------------------------------- teller
class EditFieldIn(BaseModel):
    field: str
    value: str = Field(max_length=120)
    reason: str = Field(default="", max_length=200)


class VerifyIn(BaseModel):
    identity_checked: bool = False
    account_checked: bool = False
    signature_checked: bool = False
    notes: str = Field(default="", max_length=300)


class RejectIn(BaseModel):
    reason: str = Field(min_length=3, max_length=300)


class StaffFormIn(BaseModel):
    transaction_type: Literal["DEPOSIT", "WITHDRAWAL", "TRANSFER"]
    fields: dict[str, str]


class IdNumberIn(BaseModel):
    id_number: str = Field(max_length=40)


def _ticket(db: Session, tid: str) -> Ticket:
    t = db.get(Ticket, tid)
    if not t:
        raise HTTPException(404, "Ticket not found")
    return t


def _editable(t: Ticket) -> None:
    if t.processing_status in ("completed", "rejected", "cancelled"):
        raise HTTPException(409, "Ticket is closed")


@app.get("/api/staff/queue")
def staff_queue(scope: Literal["active", "done", "all"] = "active", user: User = StaffUser,
                db: Session = Depends(get_db)):
    q = db.query(Ticket)
    if scope == "active":
        q = q.filter(Ticket.queue_status != "done")
    elif scope == "done":
        start = now().replace(hour=0, minute=0, second=0, microsecond=0)
        q = q.filter(Ticket.queue_status == "done", Ticket.created_at >= start)
    tickets = q.order_by(Ticket.created_at).all()
    return [ticket_summary(t, db) for t in tickets]


@app.post("/api/staff/queue/call-next")
def call_next(user: User = StaffUser, db: Session = Depends(get_db)):
    t = db.query(Ticket).filter(Ticket.queue_status == "waiting").order_by(Ticket.created_at).first()
    if not t:
        raise HTTPException(404, "No customers waiting")
    return _call(t, user, db)


@app.post("/api/staff/tickets/{tid}/call")
def call_ticket(tid: str, user: User = StaffUser, db: Session = Depends(get_db)):
    t = _ticket(db, tid)
    if t.queue_status == "done":
        raise HTTPException(409, "Ticket already finished")
    return _call(t, user, db)


def _call(t: Ticket, user: User, db: Session) -> dict:
    t.queue_status = "serving"
    t.teller_id = user.id
    t.called_at = t.called_at or now()
    audit(db, user.username, "ticket.called", t.id, number=t.number, counter=user.counter)
    db.commit()
    return ticket_detail(t, db)


@app.get("/api/staff/tickets/{tid}")
def get_ticket(tid: str, user: User = StaffUser, db: Session = Depends(get_db)):
    return ticket_detail(_ticket(db, tid), db)


@app.patch("/api/staff/tickets/{tid}/fields")
def edit_ticket_field(tid: str, body: EditFieldIn, user: User = StaffUser, db: Session = Depends(get_db)):
    t = _ticket(db, tid)
    _editable(t)
    form = FORMS.get(t.transaction_type or "")
    if not form:
        raise HTTPException(409, "Ticket has no form yet")
    fields = t.fields
    res = validate_field(form, body.field, body.value, fields)
    if not res.ok:
        raise HTTPException(422, res.reason_en)
    old = fields.get(body.field)
    fields[body.field] = res.value
    t.fields = fields
    t.correction_count += 1
    t.verification = {**t.verification, "identity_checked": False, "account_checked": False,
                      "signature_checked": False}
    audit(db, user.username, "ticket.field_edited", t.id, field=body.field, old=old, new=res.value, reason=body.reason)
    db.commit()
    return ticket_detail(t, db)


@app.post("/api/staff/tickets/{tid}/staff-form")
def staff_form(tid: str, body: StaffFormIn, user: User = StaffUser, db: Session = Depends(get_db)):
    """Assistance tickets: the teller fills a fresh staff-side form (AI draft is reference only)."""
    t = _ticket(db, tid)
    _editable(t)
    if t.kind != "assistance":
        raise HTTPException(409, "Staff forms are only started for assistance requests")
    form = FORMS[body.transaction_type]
    clean: dict[str, str] = {}
    errors: dict[str, str] = {}
    for f in form.fields:
        raw = (body.fields.get(f.key) or "").strip()
        if not raw:
            if f.required:
                errors[f.key] = "Required"
            continue
        res = validate_field(form, f.key, raw, clean)
        if res.ok:
            clean[f.key] = res.value
        else:
            errors[f.key] = res.reason_en
    if errors:
        raise HTTPException(422, {"errors": errors})
    t.transaction_type = body.transaction_type
    t.fields = clean
    t.source = "staff"
    audit(db, user.username, "ticket.staff_form_saved", t.id, type=body.transaction_type)
    db.commit()
    return ticket_detail(t, db)


@app.post("/api/staff/tickets/{tid}/signature")
def staff_signature(tid: str, body: SignatureIn, user: User = StaffUser, db: Session = Depends(get_db)):
    t = _ticket(db, tid)
    _editable(t)
    sig = STORAGE_DIR / "signatures" / f"{t.id}.png"
    save_data_url(body.signature, sig)
    t.signature_path = str(sig.relative_to(STORAGE_DIR))
    audit(db, user.username, "ticket.signature_captured_at_counter", t.id)
    db.commit()
    return ticket_detail(t, db)


@app.post("/api/staff/tickets/{tid}/id-number")
def staff_id_number(tid: str, body: IdNumberIn, user: User = StaffUser, db: Session = Depends(get_db)):
    t = _ticket(db, tid)
    _editable(t)
    number = re.sub(r"\D", "", body.id_number)
    if not 8 <= len(number) <= 20:
        raise HTTPException(422, "ID number must have 8–20 digits")
    old = t.id_number
    t.id_number = number
    audit(db, user.username, "ticket.id_number_set", t.id, old=old, new=number)
    db.commit()
    return ticket_detail(t, db)


@app.post("/api/staff/tickets/{tid}/verify")
def verify_ticket(tid: str, body: VerifyIn, user: User = StaffUser, db: Session = Depends(get_db)):
    t = _ticket(db, tid)
    _editable(t)
    t.verification = {**t.verification, **body.model_dump(), "by": user.username, "at": now().isoformat()}
    all_ok = body.identity_checked and body.account_checked and body.signature_checked
    t.processing_status = "verified" if all_ok else "pending_review"
    audit(db, user.username, "ticket.verification_updated", t.id, **body.model_dump())
    db.commit()
    return ticket_detail(t, db)


@app.post("/api/staff/tickets/{tid}/complete")
def complete_ticket(tid: str, user: User = StaffUser, db: Session = Depends(get_db)):
    t = _ticket(db, tid)
    _editable(t)
    form = FORMS.get(t.transaction_type or "")
    if not form:
        raise HTTPException(409, "No form on this ticket")
    if missing_fields(form, t.fields, [f.key for f in form.fields if not f.required]):
        raise HTTPException(409, "Form is incomplete")
    v = t.verification
    if not (v.get("identity_checked") and v.get("account_checked") and v.get("signature_checked")):
        raise HTTPException(409, "All teller verification checks must be ticked first")
    if not t.signature_path:
        raise HTTPException(409, "Customer signature missing")
    if form.id_required and not t.id_number:
        raise HTTPException(409, "ID number required for this transaction")
    t.completed_at = now()
    pdf_path = STORAGE_DIR / "records" / f"{t.number}_{t.id[:8]}.pdf"
    t.data_sha256 = build_pdf(
        pdf_path, ticket_number=t.number, transaction_type=t.transaction_type, fields=t.fields,
        created_at=aware(t.created_at), completed_at=t.completed_at, teller=f"{user.full_name} ({user.counter or user.role})",
        id_number=t.id_number, id_quality=t.id_quality, verification=v,
        signature_png=STORAGE_DIR / t.signature_path, source=t.source)
    pdf_path.chmod(0o444)
    t.pdf_path = str(pdf_path.relative_to(STORAGE_DIR))
    t.pdf_sha256 = file_hash(pdf_path)
    t.processing_status = "completed"
    t.queue_status = "done"
    audit(db, user.username, "ticket.completed", t.id, number=t.number, pdf_sha256=t.pdf_sha256)
    db.commit()
    return ticket_detail(t, db)


@app.post("/api/staff/tickets/{tid}/reject")
def reject_ticket(tid: str, body: RejectIn, user: User = StaffUser, db: Session = Depends(get_db)):
    t = _ticket(db, tid)
    _editable(t)
    t.processing_status = "rejected"
    t.queue_status = "done"
    t.reject_reason = body.reason
    t.completed_at = now()
    t.teller_id = t.teller_id or user.id
    audit(db, user.username, "ticket.rejected", t.id, reason=body.reason)
    db.commit()
    return ticket_detail(t, db)


@app.post("/api/staff/tickets/{tid}/requeue")
def requeue_ticket(tid: str, user: User = StaffUser, db: Session = Depends(get_db)):
    t = _ticket(db, tid)
    _editable(t)
    t.queue_status = "waiting"
    t.teller_id = None
    audit(db, user.username, "ticket.returned_to_queue", t.id)
    db.commit()
    return ticket_detail(t, db)


@app.get("/api/staff/tickets/{tid}/files/{kind}")
def ticket_file(tid: str, kind: Literal["id", "signature", "pdf"], user: User = StaffUser,
                db: Session = Depends(get_db)):
    t = _ticket(db, tid)
    rel = {"id": t.id_image_path, "signature": t.signature_path, "pdf": t.pdf_path}[kind]
    if not rel:
        raise HTTPException(404, "File not available")
    if kind in ("pdf", "id"):
        audit(db, user.username, f"record.{kind}_viewed", t.id)
        db.commit()
    media = {"id": "image/jpeg", "signature": "image/png", "pdf": "application/pdf"}[kind]
    return FileResponse(STORAGE_DIR / rel, media_type=media,
                        filename=f"{t.number}.pdf" if kind == "pdf" else None,
                        content_disposition_type="inline")


# ---------------------------------------------------------------- records
@app.get("/api/staff/records")
def records(q: str = "", type: str = "", status: str = "", date_from: str = "", date_to: str = "",
            user: User = StaffUser, db: Session = Depends(get_db)):
    query = db.query(Ticket).filter(Ticket.processing_status.in_(["completed", "rejected"]))
    if type in TRANSACTION_TYPES:
        query = query.filter(Ticket.transaction_type == type)
    if status in ("completed", "rejected"):
        query = query.filter(Ticket.processing_status == status)
    if date_from:
        query = query.filter(Ticket.created_at >= datetime.fromisoformat(date_from).replace(tzinfo=timezone.utc))
    if date_to:
        query = query.filter(Ticket.created_at < datetime.fromisoformat(date_to).replace(tzinfo=timezone.utc)
                             + timedelta(days=1))
    if q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(or_(Ticket.number.ilike(like), Ticket.fields_json.ilike(like), Ticket.id_number.ilike(like)))
    return [ticket_summary(t, db) for t in query.order_by(Ticket.completed_at.desc()).limit(200)]


@app.get("/api/staff/records/{tid}/verify")
def verify_record(tid: str, user: User = StaffUser, db: Session = Depends(get_db)):
    t = _ticket(db, tid)
    if not t.pdf_path:
        raise HTTPException(404, "No signed PDF for this record")
    path = STORAGE_DIR / t.pdf_path
    actual = file_hash(path) if path.exists() else None
    ok = actual == t.pdf_sha256
    audit(db, user.username, "record.integrity_checked", t.id, ok=ok)
    db.commit()
    return {"ok": ok, "stored": t.pdf_sha256, "actual": actual, "checked_at": now().isoformat()}


# ---------------------------------------------------------------- manager
@app.get("/api/manager/summary")
def manager_summary(days: int = 1, user: User = Manager, db: Session = Depends(get_db)):
    start = now().replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=days - 1)
    tickets = db.query(Ticket).filter(Ticket.created_at >= start).all()
    by_type = Counter(t.transaction_type or "UNSPECIFIED" for t in tickets)
    by_status = Counter(t.processing_status for t in tickets)
    by_kind = Counter(t.kind for t in tickets)
    waits = [(aware(t.called_at) - aware(t.created_at)).total_seconds() for t in tickets if t.called_at]
    services = [(aware(t.completed_at) - aware(t.called_at)).total_seconds()
                for t in tickets if t.completed_at and t.called_at]
    hourly = Counter(aware(t.created_at).astimezone().hour for t in tickets)
    turns = db.query(AiTurn).filter(AiTurn.at >= start).all()
    acc = sum(x.accepted for x in turns)
    rej = sum(x.rejected for x in turns)
    edits = db.query(AuditEvent).filter(AuditEvent.at >= start, AuditEvent.action == "ticket.field_edited").all()
    edited_fields = Counter(json.loads(e.details_json).get("field") for e in edits)
    kiosk_tickets = [t for t in tickets if t.source == "kiosk" and t.kind == "normal"]
    return {
        "total": len(tickets),
        "by_type": dict(by_type), "by_status": dict(by_status), "by_kind": dict(by_kind),
        "waiting_now": db.query(Ticket).filter(Ticket.queue_status == "waiting").count(),
        "avg_wait_s": round(sum(waits) / len(waits), 1) if waits else None,
        "avg_service_s": round(sum(services) / len(services), 1) if services else None,
        "hourly": [{"hour": h, "count": hourly.get(h, 0)} for h in range(7, 19)],
        "assistance_rate": round(by_kind.get("assistance", 0) / len(tickets), 3) if tickets else 0,
        "avg_customer_corrections": round(sum(t.correction_count for t in kiosk_tickets) / len(kiosk_tickets), 2)
        if kiosk_tickets else 0,
        "teller_field_edits": dict(edited_fields),
        "ai": {
            "turns": len(turns),
            "voice_share": round(sum(1 for x in turns if x.source == "voice") / len(turns), 3) if turns else 0,
            "avg_latency_ms": round(sum(x.latency_ms for x in turns) / len(turns), 2) if turns else 0,
            "validator_rejection_rate": round(rej / (acc + rej), 3) if acc + rej else 0,
            "actions": dict(Counter(x.action for x in turns)),
            "dialogue_acts": dict(Counter(x.dialogue_act for x in turns)),
            "intents": dict(Counter(x.intent for x in turns)),
        },
        "models": health()["models"],
    }


@app.get("/api/manager/audit")
def manager_audit(limit: int = 100, user: User = Manager, db: Session = Depends(get_db)):
    events = db.query(AuditEvent).order_by(AuditEvent.at.desc()).limit(min(limit, 500)).all()
    numbers = {t.id: t.number for t in db.query(Ticket).filter(Ticket.id.in_({e.ticket_id for e in events if e.ticket_id}))}
    return [{"id": e.id, "at": aware(e.at).isoformat(), "actor": e.actor, "action": e.action,
             "ticket": numbers.get(e.ticket_id), "details": json.loads(e.details_json)} for e in events]


# ---------------------------------------------------------------- serve built frontend (optional)
_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if _DIST.exists():
    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        target = _DIST / path
        if path and target.is_file():
            return FileResponse(target)
        return FileResponse(_DIST / "index.html")
