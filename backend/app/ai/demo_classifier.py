"""Demo stand-in for the fine-tuned Amharic BERT intent / dialogue-act classifier.

Keyword and stem matching over normalised Amharic (with some English
code-switching). Produces a probability-like score per label so that the UI
and evaluation pipeline already handle the same output shape a two-head BERT
classifier would produce. This also doubles as the "rule/keyword baseline"
the proposal plans to compare the fine-tuned model against.
"""
from __future__ import annotations

import math
import re

from ..amharic import find_numbers, normalize
from .base import DIALOGUE_ACTS, INTENTS, ClassifierOutput, Label

INTENT_STEMS: dict[str, list[str]] = {
    "DEPOSIT": ["ስገባ", "ገቢ", "ስቀምጥ", "ማስቀመጥ", "deposit", "put money", "save money"],
    "WITHDRAWAL": ["ውጣ", "ወጪ", "ማውጣት", "withdraw", "take out", "cash out"],
    "TRANSFER": ["ተላለፍ", "ተላልፍ", "ዝውውር", "ላክ", "transfer", "send money", "send"],
}

ACT_STEMS: dict[str, list[str]] = {
    "CANCEL": ["ሰርዝ", "ይሰረዝ", "አቋርጥ", "ተወው", "ይቅርብኝ", "cancel", "stop", "quit", "never mind"],
    "REQUEST_ASSISTANCE": ["እርዳታ", "እርዱኝ", "እርዳኝ", "ሰራተኛ", "ረዳት", "help me", "help", "assist", "teller", "staff"],
    "ASK_EXPLANATION": ["ምንድን", "ምንድነው", "ምን ማለት", "አልገባኝም", "ማለት ነው", "የት አገኛለሁ", "የት ነው",
                        "what is", "what's", "what does", "explain", "mean", "where do i", "don't understand"],
    "CORRECT_INFORMATION": ["ሳይሆን", "አስተካክል", "ይስተካከል", "ቀይር", "ይቀየር", "ተሳስቼ", "ተሳስቻለሁ", "ይቅርታ",
                            "change", "mistake", "actually", "instead", "not ", "i meant", "fix"],
    "REJECT": ["አይደለም", "አይ ", "አልፈልግም", "ልክ አይደለም", "no", "nope", "wrong", "not right"],
    "CONFIRM": ["አዎ", "አዎን", "ትክክል", "እሺ", "ልክ ነው", "እስማማለሁ", "yes", "yeah", "yep", "correct", "ok", "okay",
                "confirm", "right", "sure"],
}
SKIP_WORDS = ["እለፍ", "ዝለል", "የለም", "skip", "none", "pass"]
NAME_MARKERS = ["ስሜ", "ስም", "ባለቤት", "ተቀባይ", "ተቀባዩ", "አስገቢ", "ላኪ", "name", "i am", "እባላለሁ", "ይባላል"]


def _hit(text: str, stem: str) -> bool:
    if re.fullmatch(r"[a-z' ]+", stem):  # English: whole-word match
        return re.search(rf"(?<![a-z]){re.escape(stem.strip())}(?![a-z])", text) is not None
    if stem.endswith(" "):  # Amharic word that must stand alone (e.g. "አይ")
        return re.search(rf"(^| ){re.escape(stem.strip())}( |$)", text) is not None
    return stem in text


def _softmax(raw: dict[str, float], temperature: float = 0.9) -> dict[str, float]:
    m = max(raw.values())
    exps = {k: math.exp((v - m) / temperature) for k, v in raw.items()}
    z = sum(exps.values())
    return {k: round(v / z, 4) for k, v in exps.items()}


class DemoIntentClassifier:
    name = "demo-keyword-classifier (stand-in for fine-tuned rasyosef/bert-small-amharic)"

    def classify(self, text: str) -> ClassifierOutput:
        norm = normalize(text)
        tokens = norm.split()

        # --- head 1: transaction intent
        intent_raw = {k: 0.0 for k in INTENTS}
        for intent, stems in INTENT_STEMS.items():
            intent_raw[intent] = 2.4 * sum(_hit(norm, s) for s in stems)
        intent_raw["UNKNOWN"] = 1.2 if max(intent_raw.values()) == 0 else 0.0
        intent_scores = _softmax(intent_raw)
        intent = max(intent_scores, key=intent_scores.get)

        # --- head 2: dialogue act
        hits = {act: sum(_hit(norm, s) for s in stems) for act, stems in ACT_STEMS.items()}
        has_number = bool(find_numbers(tokens))
        short = len(tokens) <= 4
        provides = has_number or any(m in norm for m in NAME_MARKERS) or intent != "UNKNOWN" \
            or any(_hit(norm, s) for s in SKIP_WORDS)
        negated = hits["REJECT"] > 0

        raw = {a: 0.0 for a in DIALOGUE_ACTS}
        if hits["CANCEL"]:
            raw["CANCEL"] = 4.0
        if hits["REQUEST_ASSISTANCE"]:
            raw["REQUEST_ASSISTANCE"] = 3.6
        if hits["ASK_EXPLANATION"] or ("?" in text or "፧" in text) and not has_number:
            raw["ASK_EXPLANATION"] = 3.2
        if hits["CORRECT_INFORMATION"] and (has_number or provides):
            raw["CORRECT_INFORMATION"] = 3.0
        elif negated and has_number:
            raw["CORRECT_INFORMATION"] = 2.8
        if negated and not has_number:
            raw["REJECT"] = 2.9
        if hits["CONFIRM"] and short and not has_number and not negated:
            raw["CONFIRM"] = 3.1
        if provides:
            raw["PROVIDE_INFORMATION"] = 2.2 + (0.4 if has_number else 0)
        raw["OTHER"] = 0.9
        act_scores = _softmax(raw)
        act = max(act_scores, key=act_scores.get)

        return ClassifierOutput(
            intent=Label(intent, intent_scores[intent], intent_scores),
            dialogue_act=Label(act, act_scores[act], act_scores),
            model=self.name,
        )
