"""Dialogue manager: ASR text → classifier → conversational model → validation → response.

The conversational model only *proposes* an action. This module checks the
action against the allow-list, the current phase and the deterministic field
rules, and only then mutates the form state. Responses are generated from
templates after validation, so the customer is never told something was
recorded when it was rejected.
"""
from __future__ import annotations

import time
from dataclasses import asdict
from datetime import datetime, timezone

from .ai.base import ALLOWED_ACTIONS, ProposedAction
from .ai.registry import classifier, conversational_model
from .forms import FORMS, TRANSACTION_TYPES, TYPE_NAMES, FormDef, display_value, missing_fields, validate_field

GREETING = {
    "am": "እንኳን ደህና መጡ! ዛሬ ምን ልርዳዎት? ገንዘብ ማስገባት፣ ማውጣት ወይስ ማስተላለፍ ይፈልጋሉ?",
    "en": "Welcome! How can I help you today? Would you like to deposit, withdraw or transfer money?",
}
CHOOSE_AGAIN = {
    "am": "ይቅርታ፣ አልገባኝም። ገንዘብ ማስገባት፣ ማውጣት ወይስ ማስተላለፍ ይፈልጋሉ?",
    "en": "Sorry, I didn't catch that. Would you like to deposit, withdraw or transfer money?",
}
GENERAL_HELP = {
    "am": "ይህ ረዳት የባንክ ቅጽዎን በድምፅ ወይም በመንካት እንዲሞሉ ይረዳዎታል። ገንዘብ ማስገባት፣ ማውጣት ወይም ማስተላለፍ ይችላሉ። "
          "ቅጹን ከሞሉ በኋላ ገንዘብ ተቀባዩ ያረጋግጣል።",
    "en": "This assistant helps you fill in your bank slip by voice or touch. You can deposit, withdraw or transfer "
          "money. A teller checks the form after you finish.",
}


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def new_state(language: str = "am") -> dict:
    return {
        "transaction_type": None, "phase": "choose", "fields": {}, "skipped": [], "last_asked": None,
        "history": [{"role": "assistant", **GREETING, "at": _now()}],
        "corrections": 0, "turns": 0, "voice_turns": 0, "field_sources": {}, "highlight": [],
        "language": language, "id": None,
    }


def _reply(am: str, en: str, kind: str = "question", event: str | None = None) -> dict:
    return {"am": am.strip(), "en": en.strip(), "kind": kind, "event": event}


def _readback(form: FormDef, f: dict) -> tuple[str, str]:
    amt = display_value(form.get("amount"), f.get("amount"))
    amt_en = amt.replace(" ብር", " ETB")
    if form.type == "DEPOSIT":
        am = (f"እባክዎ ያረጋግጡ፦ ወደ ሂሳብ ቁጥር {f['account_number']} ({f['account_holder']}) {amt} ገቢ ይደረጋል። "
              f"አስገቢ፦ {f['depositor_name']}፣ ስልክ፦ {f['depositor_phone']}።")
        en = (f"Please check: {amt_en} will be deposited to account {f['account_number']} ({f['account_holder']}). "
              f"Depositor: {f['depositor_name']}, phone {f['depositor_phone']}.")
    elif form.type == "WITHDRAWAL":
        am = f"እባክዎ ያረጋግጡ፦ ከሂሳብ ቁጥር {f['account_number']} ({f['account_holder']}) {amt} ወጪ ይደረጋል።"
        en = f"Please check: {amt_en} will be withdrawn from account {f['account_number']} ({f['account_holder']})."
    else:
        am = (f"እባክዎ ያረጋግጡ፦ ከሂሳብ ቁጥር {f['account_number']} ({f['account_holder']}) ወደ ሂሳብ ቁጥር "
              f"{f['beneficiary_account']} ({f['beneficiary_name']}) {amt} ይተላለፋል።")
        en = (f"Please check: {amt_en} will be transferred from account {f['account_number']} "
              f"({f['account_holder']}) to account {f['beneficiary_account']} ({f['beneficiary_name']}).")
        if f.get("purpose"):
            am += f" ምክንያት፦ {f['purpose']}።"
            en += f" Purpose: {f['purpose']}."
    return am + " ትክክል ነው? «አዎ» ይበሉ ወይም መቀየር የሚፈልጉትን ይንገሩኝ።", en + " Is this correct? Say “yes”, or tell me what to change."


def advance(state: dict) -> tuple[str, str, str]:
    """Pick the next question (or move to review). Returns (am, en, kind)."""
    form = FORMS[state["transaction_type"]]
    missing = missing_fields(form, state["fields"], state["skipped"])
    if missing:
        f = missing[0]
        state["last_asked"] = f.key
        if state["phase"] == "review":
            state["phase"] = "collect"
        return f.prompt_am, f.prompt_en, "question"
    state["last_asked"] = None
    state["phase"] = "review"
    am, en = _readback(form, state["fields"])
    return am, en, "review"


def apply_updates(state: dict, updates: dict[str, str], source: str) -> tuple[list[dict], list[dict]]:
    """Validate and apply proposed values. Returns (accepted, rejected)."""
    form = FORMS[state["transaction_type"]]
    accepted, rejected = [], []
    for key, raw in updates.items():
        fdef = form.get(key)
        res = validate_field(form, key, raw, {**state["fields"], **{a["field"]: a["value"] for a in accepted}})
        if res.ok:
            old = state["fields"].get(key)
            if old == res.value:
                continue
            accepted.append({"field": key, "value": res.value, "old": old})
        else:
            rejected.append({"field": key, "value": raw, "reason_am": res.reason_am, "reason_en": res.reason_en,
                             "label_am": fdef.label_am if fdef else key, "label_en": fdef.label_en if fdef else key})
    for a in accepted:
        state["fields"][a["field"]] = a["value"]
        state["field_sources"][a["field"]] = source
        if a["field"] in state["skipped"]:
            state["skipped"].remove(a["field"])
        if a["old"]:
            state["corrections"] += 1
    state["highlight"] = [a["field"] for a in accepted]
    return accepted, rejected


def _ack(form: FormDef, accepted: list[dict], rejected: list[dict]) -> tuple[str, str]:
    am_parts, en_parts = [], []
    new = [a for a in accepted if not a["old"]]
    fixed = [a for a in accepted if a["old"]]
    if new:
        am_parts.append("ተመዝግቧል፦ " + "፣ ".join(
            f"{form.get(a['field']).label_am} {display_value(form.get(a['field']), a['value'])}" for a in new) + "።")
        en_parts.append("Noted: " + ", ".join(
            f"{form.get(a['field']).label_en} {display_value(form.get(a['field']), a['value']).replace(' ብር', ' ETB')}"
            for a in new) + ".")
    if fixed:
        am_parts.append("ተስተካክሏል፦ " + "፣ ".join(
            f"{form.get(a['field']).label_am} → {display_value(form.get(a['field']), a['value'])}" for a in fixed) + "።")
        en_parts.append("Updated: " + ", ".join(
            f"{form.get(a['field']).label_en} → {display_value(form.get(a['field']), a['value']).replace(' ብር', ' ETB')}"
            for a in fixed) + ".")
    for r in rejected:
        am_parts.append(f"{r['label_am']}፦ {r['reason_am']}")
        en_parts.append(f"{r['label_en']}: {r['reason_en']}")
    return " ".join(am_parts), " ".join(en_parts)


def _validate_action(state: dict, p: ProposedAction) -> tuple[bool, str]:
    if p.action not in ALLOWED_ACTIONS:
        return False, f"Action {p.action} is not on the allow-list"
    if p.transaction_type and p.transaction_type not in TRANSACTION_TYPES:
        return False, "Unknown transaction type"
    phase = state["phase"]
    if phase in ("id", "sign", "done") and p.action not in ("CANCEL", "REQUEST_ASSISTANCE", "EXPLAIN_FIELD"):
        return False, f"Action {p.action} not permitted in phase '{phase}'"
    if p.action == "CONFIRM_FORM":
        form = FORMS.get(state["transaction_type"] or "")
        if phase != "review" or not form or missing_fields(form, state["fields"], state["skipped"]):
            return False, "Form cannot be confirmed before all required fields are complete"
    if p.action in ("UPDATE_FIELDS", "SKIP_FIELD") and not (p.transaction_type or state["transaction_type"]):
        return False, "No transaction type selected"
    if p.action == "SKIP_FIELD":
        form = FORMS[p.transaction_type or state["transaction_type"]]
        f = form.get(p.field or "")
        if not f or f.required:
            return False, "Only optional fields may be skipped"
    return True, "ok"


def set_transaction(state: dict, ttype: str) -> dict:
    state.update(transaction_type=ttype, phase="collect", fields={}, skipped=[], field_sources={}, highlight=[])
    form = FORMS[ttype]
    am, en, kind = advance(state)
    return _reply(f"እሺ፣ {form.title_am} እንሞላለን። {am}", f"Okay, let's fill in the {form.title_en.lower()}. {en}", kind)


def process_turn(state: dict, text: str, source: str = "typed") -> tuple[dict, dict]:
    """Run one conversational turn. Returns (reply, trace)."""
    t0 = time.perf_counter()
    state["turns"] += 1
    if source == "voice":
        state["voice_turns"] += 1
    state["history"].append({"role": "user", "text": text, "source": source, "at": _now()})
    state["highlight"] = []

    labels = classifier.classify(text)
    t1 = time.perf_counter()
    proposal = conversational_model.propose(text, state, labels)
    t2 = time.perf_counter()
    ok, why = _validate_action(state, proposal)

    accepted: list[dict] = []
    rejected: list[dict] = []
    reply: dict
    if not ok:
        if state["phase"] in ("id", "sign"):
            reply = _reply("ለመቀጠል በስክሪኑ ላይ ያለውን መመሪያ ይከተሉ። እርዳታ ከፈለጉ «እርዳታ» ይበሉ።",
                           "Please follow the instructions on the screen to continue. Say “help” if you need a teller.",
                           "info")
        else:
            am, en, kind = advance(state) if state["transaction_type"] else (CHOOSE_AGAIN["am"], CHOOSE_AGAIN["en"], "question")
            reply = _reply(f"ይቅርታ፣ ያንን ማድረግ አልችልም። {am}", f"Sorry, I can't do that. {en}", kind)
    else:
        reply = _execute(state, proposal, source, accepted, rejected)

    t3 = time.perf_counter()
    state["history"].append({"role": "assistant", "am": reply["am"], "en": reply["en"], "at": _now()})
    trace = {
        "input": {"text": text, "source": source},
        "classifier": {"model": labels.model, "intent": asdict(labels.intent),
                       "dialogue_act": asdict(labels.dialogue_act), "latency_ms": round((t1 - t0) * 1000, 2)},
        "llm": {"model": proposal.model, "proposal": {
            "action": proposal.action, "transaction_type": proposal.transaction_type, "updates": proposal.updates,
            "field": proposal.field, "is_correction": proposal.is_correction}, "rationale": proposal.rationale,
            "latency_ms": round((t2 - t1) * 1000, 2)},
        "validation": {"action_allowed": ok, "detail": why, "accepted": accepted, "rejected": rejected,
                       "latency_ms": round((t3 - t2) * 1000, 2)},
        "total_ms": round((t3 - t0) * 1000, 2),
    }
    return reply, trace


def _execute(state: dict, p: ProposedAction, source: str, accepted: list, rejected: list) -> dict:
    if p.action == "CANCEL":
        state["phase"] = "cancelled"
        return _reply("ቅጹ ተሰርዟል። ስለጎበኙን እናመሰግናለን።", "The form has been cancelled. Thank you for visiting.", "info", "CANCELLED")
    if p.action == "REQUEST_ASSISTANCE":
        return _reply("የባንክ ሰራተኛ እንዲረዳዎ ጥያቄ እየላክሁ ነው።", "I'm asking a teller to help you.", "info", "ASSISTANCE")

    if p.transaction_type and p.transaction_type != state["transaction_type"]:
        intro = set_transaction(state, p.transaction_type)
        if p.action == "SET_TRANSACTION" or not p.updates:
            return intro

    if p.action == "EXPLAIN_FIELD":
        if not state["transaction_type"]:
            return _reply(GENERAL_HELP["am"] + " " + CHOOSE_AGAIN["am"].split("። ", 1)[1],
                          GENERAL_HELP["en"] + " " + CHOOSE_AGAIN["en"].split(". ", 1)[1], "info")
        form = FORMS[state["transaction_type"]]
        f = form.get(p.field or "") or form.get(state.get("last_asked") or "")
        if state["phase"] in ("id", "sign"):
            return _reply(GENERAL_HELP["am"], GENERAL_HELP["en"], "info")
        am, en, kind = advance(state)
        if not f:
            return _reply(f"{GENERAL_HELP['am']} {am}", f"{GENERAL_HELP['en']} {en}", kind)
        return _reply(f"{f.label_am}፦ {f.help_am} {am}", f"{f.label_en}: {f.help_en} {en}", kind)

    form = FORMS[state["transaction_type"]]
    if p.action == "CONFIRM_FORM":
        state["phase"] = "id"
        state["last_asked"] = None
        if form.id_required:
            return _reply("እናመሰግናለን! አሁን የመታወቂያ ካርድዎን ፎቶ እናንሳ። ካርዱን ከካሜራው ፊት ያድርጉት።",
                          "Thank you! Now let's take a photo of your ID card. Hold it in front of the camera.",
                          "info", "PROCEED_ID")
        return _reply("እናመሰግናለን! ከፈለጉ የመታወቂያ ካርድዎን ፎቶ ማንሳት ይችላሉ፤ ካልሆነ ወደ ፊርማ ይለፉ።",
                      "Thank you! You may photograph your ID card, or skip straight to signing.", "info", "PROCEED_ID")
    if p.action == "ASK_WHICH_CHANGE":
        return _reply("የትኛውን መረጃ መቀየር ይፈልጋሉ? ለምሳሌ «መጠኑ 3000 ብር ነው» ይበሉ ወይም በቅጹ ላይ መስኩን ነክተው ያስተካክሉ።",
                      "What would you like to change? For example say “the amount is 3000 birr”, or tap the field on the form.")
    if p.action == "SKIP_FIELD":
        state["skipped"].append(p.field)
        am, en, kind = advance(state)
        return _reply(f"እሺ፣ ተዘሏል። {am}", f"Okay, skipped. {en}", kind)
    if p.action == "UPDATE_FIELDS":
        acc, rej = apply_updates(state, p.updates, source)
        accepted.extend(acc)
        rejected.extend(rej)
        ack_am, ack_en = _ack(form, acc, rej)
        if rej and not acc:
            f = form.get(rej[0]["field"])
            state["last_asked"] = f.key
            return _reply(f"{ack_am} {f.prompt_am}", f"{ack_en} {f.prompt_en}", "error")
        am, en, kind = advance(state)
        return _reply(f"{ack_am} {am}", f"{ack_en} {en}", kind)

    # CLARIFY
    if not state["transaction_type"]:
        return _reply(CHOOSE_AGAIN["am"], CHOOSE_AGAIN["en"])
    am, en, kind = advance(state)
    return _reply(f"ይቅርታ፣ በደንብ አልገባኝም። {am}", f"Sorry, I didn't quite get that. {en}", kind)


def public_state(state: dict) -> dict:
    """State sent to the kiosk UI (history included; nothing sensitive beyond the form itself)."""
    from .forms import derived_fields

    form = FORMS.get(state.get("transaction_type") or "")
    out = {k: v for k, v in state.items()}
    out["derived"] = derived_fields(form, state["fields"]) if form else {}
    out["missing"] = [f.key for f in missing_fields(form, state["fields"], state["skipped"])] if form else []
    out["type_name"] = TYPE_NAMES.get(state.get("transaction_type") or "")
    return out
