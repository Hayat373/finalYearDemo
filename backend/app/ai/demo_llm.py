"""Demo stand-in for the LoRA-adapted conversational LLM.

Given the utterance, the current form/conversation state and the classifier
labels, it proposes ONE structured action from the allow-list together with
field updates. It handles:
  * multi-field statements ("ወደ 1000123456789 ሂሳብ 5000 ብር ማስገባት እፈልጋለሁ")
  * Amharic number words and digit-by-digit dictation
  * corrections ("5000 ሳይሆን 3000 ነው", "not 5000 but 3000")
  * names introduced by markers (ስሜ … ነው, … እባላለሁ, ለአበበ …)
  * answers to the field that was just asked
Its output is a *proposal*; the dialogue manager validates it deterministically.
"""
from __future__ import annotations

import re

from ..amharic import NumberSpan, find_numbers, is_number_token, normalize
from ..forms import FORMS, FormDef
from .base import ClassifierOutput, ProposedAction
from .demo_classifier import INTENT_STEMS, SKIP_WORDS, _hit

_AM_STEMS = [s for stems in INTENT_STEMS.values() for s in stems if not s.isascii()]

ACCOUNT_KW = ("ሂሳብ", "አካውንት", "account", "acc")
AMOUNT_TOKENS = {"ብር", "ብሩ", "ብሩን", "ብርን", "birr", "etb", "br"}
AMOUNT_KW = ("መጠን", "amount")
PHONE_KW = ("ስልክ", "phone", "ሞባይል", "mobile")
TO_MARKERS = {"ወደ", "to", "ተቀባይ", "ተቀባዩ", "ተቀባዩን", "beneficiary", "receiver", "recipient"}
FROM_MARKERS = {"ከ", "from", "የእኔ", "የኔ", "my", "ከእኔ", "ከኔ", "ላኪ"}
CORRECTION_SPLITTERS = ("ሳይሆን",)

STOP_WORDS = {
    "ነው", "ናቸው", "ይባላል", "ይባላሉ", "እባላለሁ", "ነኝ", "እና", "and", "is", "the", "please", "እባክዎ", "እባክህ",
    "ስም", "ስሙ", "ስሜ", "name", "my", "his", "her", "i", "am", "its", "it's", "it", "called", "full",
    "ሙሉ", "የ", "ሂሳብ", "ቁጥር", "ቁጥሩ", "ቁጥሬ", "ብር", "birr", "account", "number", "ደግሞ", "also", "ሲሆን",
    "ወደ", "ከ", "to", "from", "for", "ባለቤት", "ባለቤቱ", "ተቀባይ", "ተቀባዩ", "ላኪ", "ላኪው", "አስገቢ", "አስገቢው",
    "holder", "owner", "beneficiary", "receiver", "depositor", "sender", "ok", "yes", "no", "አዎ", "እሺ",
    "ገንዘብ", "money", "want", "like", "would", "need", "እፈልጋለሁ", "ነበር", "ቅጽ", "form", "slip", "this",
    "that", "ይህ", "ያ", "የራሴ", "ራሴ", "እኔው", "እራሴ", "ያው", "own", "myself", "me", "same", "person", "ነኝ", "ላይ", "ውስጥ", "በ", "እንዲሁም", "ጋር", "with", "of", "in",
    "ሳይሆን", "not", "but", "ይቅርታ", "sorry", "actually", "change", "ቀይር", "the", "a",
}
SELF_MARKERS = ("ስሜ", "my name", "i am", "i'm", "እባላለሁ")
OWN_ACCOUNT = ("የራሴ", "ራሴ", "እኔው", "እራሴ", "my own", "myself", "it's me", "it is me", "same person", "ያው")


def _is_name_token(tok: str) -> bool:
    if is_number_token(tok) or tok in STOP_WORDS or any(c.isdigit() for c in tok):
        return False
    if any(tok.startswith(p) for p in ("ማስ", "ማው", "ለማ", "እፈል", "ፈልጋ", "አስገባ", "አውጣ", "አስተላ")):
        return False
    if any(s in tok for s in _AM_STEMS) or tok in SKIP_WORDS:
        return False
    return len(tok) >= 2


class DemoConversationalModel:
    name = "demo-rule-extractor (stand-in for LoRA-adapted Qwen3.5-2B)"

    # ----- public -------------------------------------------------------------
    def propose(self, text: str, state: dict, labels: ClassifierOutput) -> ProposedAction:
        act = labels.dialogue_act.label
        ttype = state.get("transaction_type")
        phase = state.get("phase", "choose")
        last_asked = state.get("last_asked")
        norm = normalize(text)
        tokens = norm.split()

        def done(**kw) -> ProposedAction:
            return ProposedAction(model=self.name, **kw)

        if act == "CANCEL":
            return done(action="CANCEL", rationale="Dialogue act CANCEL")
        if act == "REQUEST_ASSISTANCE":
            return done(action="REQUEST_ASSISTANCE", rationale="Customer asked for a teller")

        new_type = None
        if labels.intent.label != "UNKNOWN" and labels.intent.confidence >= 0.5:
            if ttype is None or (ttype != labels.intent.label and not state.get("fields")):
                new_type = labels.intent.label
        form_type = new_type or ttype
        if form_type is None:
            if act == "ASK_EXPLANATION":
                return done(action="EXPLAIN_FIELD", field=None, rationale="General explanation before a service is chosen")
            return done(action="CLARIFY", rationale="No transaction type yet and none detected")
        form = FORMS[form_type]

        if act == "ASK_EXPLANATION":
            return done(action="EXPLAIN_FIELD", field=self._mentioned_field(norm, form) or last_asked,
                        transaction_type=new_type, rationale="Explain requested or current field")

        fields = dict(state.get("fields", {}))
        updates, is_correction, why = self._extract(text, norm, tokens, form, fields, last_asked, act)

        if phase == "review" and not updates:
            if act == "CONFIRM":
                return done(action="CONFIRM_FORM", rationale="Customer confirmed the read-back")
            if act in ("REJECT", "CORRECT_INFORMATION"):
                return done(action="ASK_WHICH_CHANGE", rationale="Customer rejected the read-back without a new value")

        if (last_asked and not form.get(last_asked).required and not updates
                and any(_hit(norm, s) for s in SKIP_WORDS)):
            return done(action="SKIP_FIELD", field=last_asked, transaction_type=new_type,
                        rationale="Optional field skipped")

        if updates:
            return done(action="UPDATE_FIELDS", transaction_type=new_type, updates=updates,
                        is_correction=is_correction or act == "CORRECT_INFORMATION", rationale="; ".join(why))
        if new_type:
            return done(action="SET_TRANSACTION", transaction_type=new_type, rationale="Intent detected")
        return done(action="CLARIFY", rationale="Nothing extractable in the utterance")

    # ----- helpers ------------------------------------------------------------
    @staticmethod
    def _mentioned_field(norm: str, form: FormDef) -> str | None:
        if any(k in norm for k in ("ተቀባይ", "beneficiary")):
            return "beneficiary_account" if any(k in norm for k in ACCOUNT_KW) else "beneficiary_name"
        if any(k in norm for k in ACCOUNT_KW):
            return "account_number"
        if any(k in norm for k in PHONE_KW):
            return "depositor_phone" if form.get("depositor_phone") else None
        if any(k in norm for k in ("ስም", "name")):
            return "account_holder"
        if any(k in norm for k in ("ብር", "መጠን", "amount")):
            return "amount"
        if any(k in norm for k in ("ምክንያት", "purpose")):
            return "purpose" if form.get("purpose") else None
        return None

    def _extract(self, raw: str, norm: str, tokens: list[str], form: FormDef, fields: dict,
                 last_asked: str | None, act: str) -> tuple[dict[str, str], bool, list[str]]:
        updates: dict[str, str] = {}
        why: list[str] = []
        is_correction = False
        target_override: str | None = None

        # Correction split: "<old> ሳይሆን <new>" / "not <old> but <new>"
        work = tokens
        split_at = next((i for i, t in enumerate(tokens) if t in CORRECTION_SPLITTERS), None)
        if split_at is None and "not" in tokens and "but" in tokens and tokens.index("not") < tokens.index("but"):
            split_at = tokens.index("but")
            before = tokens[tokens.index("not") + 1: split_at]
        else:
            before = tokens[:split_at] if split_at is not None else []
        if split_at is not None:
            is_correction = True
            work = tokens[split_at + 1:]
            for span in find_numbers(before):
                for key, val in fields.items():
                    if val and (val == span.text or self._same_amount(val, span.value)):
                        target_override = key
                        why.append(f"correction: old value {span.text} matched field {key}")
                        break
            # name correction: "<old name> ሳይሆን <new name>"
            if target_override is None:
                old_words = [t for t in before if _is_name_token(t)]
                for key, val in fields.items():
                    if val and old_words and normalize(val).split()[0] in old_words:
                        target_override = key
                        why.append(f"correction: old name matched field {key}")
                        break

        # Numbers
        spans = find_numbers(work)
        for idx, span in enumerate(spans):
            key = target_override if (target_override and idx == 0) else \
                self._classify_span(span, work, form, fields, updates, last_asked)
            if key and key not in updates:
                updates[key] = span.text
                why.append(f"{key} ← '{span.text}'")

        # Names
        for key, value in self._extract_names(work, form, fields, last_asked, target_override).items():
            if key not in updates:
                updates[key] = value
                why.append(f"{key} ← name '{value}'")

        # Own account: depositor and holder are the same person.
        if form.type == "DEPOSIT" and any(k in norm for k in OWN_ACCOUNT):
            holder = updates.get("account_holder") or fields.get("account_holder")
            depositor = updates.get("depositor_name") or fields.get("depositor_name")
            if holder and not depositor:
                updates["depositor_name"] = holder
                why.append("depositor = account holder (own account)")
            elif depositor and not holder:
                updates["account_holder"] = depositor
                why.append("account holder = depositor (own account)")

        # Free-text purpose
        if last_asked == "purpose" and not updates and not spans \
                and not any(_hit(norm, s) for s in SKIP_WORDS) and act in ("PROVIDE_INFORMATION", "OTHER"):
            updates["purpose"] = raw.strip().rstrip("።.")
            why.append("purpose ← free text answer")

        if any(fields.get(k) for k in updates):
            is_correction = True
        return updates, is_correction, why

    @staticmethod
    def _same_amount(val: str, num: float) -> bool:
        try:
            return abs(float(val) - num) < 0.005
        except ValueError:
            return False

    @staticmethod
    def _classify_span(span: NumberSpan, tokens: list[str], form: FormDef, fields: dict,
                       updates: dict, last_asked: str | None) -> str | None:
        before = tokens[max(0, span.start - 4): span.start]
        after = tokens[span.end: span.end + 3]
        ctx = " ".join(before + after)
        near = before[-2:] + after[:2]
        t = span.text
        has = lambda k: form.get(k) is not None  # noqa: E731
        last_kind = form.get(last_asked).kind if last_asked and form.get(last_asked) else None

        if has("depositor_phone") and (re.fullmatch(r"0[79]\d{8}", t) or any(k in ctx for k in PHONE_KW)):
            return "depositor_phone"
        if any(tok in AMOUNT_TOKENS for tok in after[:2]) or any(k in " ".join(before[-2:]) for k in AMOUNT_KW):
            return "amount"
        looks_account = any(k in ctx for k in ACCOUNT_KW) or (span.digit_string and len(t) >= 8)
        if looks_account:
            if form.type != "TRANSFER":
                return "account_number"
            if any(m in near for m in TO_MARKERS) or any(m in ctx for m in ("ተቀባይ", "beneficiary")):
                return "beneficiary_account"
            if any(m in near for m in FROM_MARKERS):
                return "account_number"
            if last_asked in ("account_number", "beneficiary_account"):
                return last_asked
            taken = fields.get("account_number") or updates.get("account_number")
            return "beneficiary_account" if taken and taken != t else "account_number"
        if last_kind in ("amount", "account", "phone"):
            return last_asked
        if not span.digit_string and "amount" not in updates:
            return "amount"
        return None

    @staticmethod
    def _extract_names(tokens: list[str], form: FormDef, fields: dict, last_asked: str | None,
                       target_override: str | None) -> dict[str, str]:
        out: dict[str, str] = {}
        joined = " ".join(tokens)
        self_field = "depositor_name" if form.type == "DEPOSIT" else "account_holder"

        def take_after(i: int, n: int = 3) -> list[str]:
            words = []
            for t in tokens[i:]:
                if _is_name_token(t):
                    words.append(t)
                    if len(words) == n:
                        break
                elif words or t not in STOP_WORDS:
                    break
            return words

        def take_before(i: int, n: int = 3) -> list[str]:
            words = []
            for t in reversed(tokens[:i]):
                if _is_name_token(t) and len(words) < n:
                    words.insert(0, t)
                else:
                    break
            return words

        markers = [
            (("ተቀባይ", "ተቀባዩ", "beneficiary", "receiver"), "beneficiary_name"),
            (("ባለቤት", "ባለቤቱ", "holder", "owner"), "account_holder"),
            (("አስገቢ", "አስገቢው", "depositor"), "depositor_name"),
            (("ላኪ", "ላኪው", "sender"), "account_holder"),
            (("ስሜ",), self_field),
        ]
        for words, key in markers:
            if form.get(key) is None:
                continue
            for i, t in enumerate(tokens):
                if t in words:
                    nxt = tokens[i + 1] if i + 1 < len(tokens) else ""
                    if nxt in ACCOUNT_KW or nxt in ("ሂሳብ", "account") or is_number_token(nxt):
                        continue  # "ተቀባይ ሂሳብ …" is about the account, not the name
                    name = take_after(i + 1)
                    if name:
                        out.setdefault(key, " ".join(name))
        m = re.search(r"my name is ([a-z' ]+?)(?: and| my|$|,)", joined)
        if m:
            out.setdefault(self_field, m.group(1).strip())
        for i, t in enumerate(tokens):  # "<name> እባላለሁ / ይባላል"
            if t in ("እባላለሁ", "ይባላል", "ይባላሉ"):
                name = take_before(i)
                if name:
                    key = self_field if t == "እባላለሁ" else (last_asked if last_asked and "name" in last_asked
                                                               or last_asked == "account_holder" else self_field)
                    out.setdefault(key or self_field, " ".join(name))
        if form.type == "TRANSFER" and "beneficiary_name" not in out:  # "ለአበበ ከበደ …"
            for i, t in enumerate(tokens):
                if t.startswith("ለ") and len(t) > 2 and _is_name_token(t[1:]) and t[1] not in "ማራምኔእ":
                    rest = take_after(i + 1, 2)
                    out["beneficiary_name"] = " ".join([t[1:], *rest])
                    break

        # Plain answer to a name question: "አበበ ከበደ"
        name_field = target_override if target_override and form.get(target_override) and \
            form.get(target_override).kind == "name" else last_asked
        if not out and name_field and form.get(name_field) and form.get(name_field).kind == "name":
            if not any(is_number_token(t) for t in tokens):
                words = [t for t in tokens if _is_name_token(t)]
                if 1 <= len(words) <= 4 and len(words) >= len(tokens) - 3:
                    out[name_field] = " ".join(words)
        return out
