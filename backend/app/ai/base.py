"""Model adapter interfaces.

The application depends only on these interfaces. The demo implementations in
this package are deterministic stand-ins so the full workflow can be built and
demonstrated before the real models are trained. To plug in a trained model,
implement the same interface (e.g. a fine-tuned `rasyosef/bert-small-amharic`
classifier or a LoRA-adapted Qwen3.5-2B) and register it in `registry.py`.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Protocol

INTENTS = ("DEPOSIT", "WITHDRAWAL", "TRANSFER", "UNKNOWN")
DIALOGUE_ACTS = (
    "PROVIDE_INFORMATION", "CORRECT_INFORMATION", "CONFIRM", "REJECT",
    "ASK_EXPLANATION", "REQUEST_ASSISTANCE", "CANCEL", "OTHER",
)
# The only actions the conversational model may propose (allow-list).
ALLOWED_ACTIONS = (
    "SET_TRANSACTION", "UPDATE_FIELDS", "SKIP_FIELD", "EXPLAIN_FIELD", "CONFIRM_FORM",
    "ASK_WHICH_CHANGE", "REQUEST_ASSISTANCE", "CANCEL", "CLARIFY",
)


@dataclass
class Label:
    label: str
    confidence: float
    scores: dict[str, float]


@dataclass
class ClassifierOutput:
    intent: Label
    dialogue_act: Label
    model: str


@dataclass
class ProposedAction:
    action: str
    transaction_type: str | None = None
    updates: dict[str, str] = field(default_factory=dict)
    field: str | None = None  # field to explain / skip
    is_correction: bool = False
    rationale: str = ""
    model: str = ""


@dataclass
class OcrResult:
    id_number: str | None
    confidence: float
    quality: str  # GOOD | FAIR | POOR
    issues: list[str]
    metrics: dict[str, float]
    engine: str


class IntentClassifier(Protocol):
    name: str

    def classify(self, text: str) -> ClassifierOutput: ...


class ConversationalModel(Protocol):
    name: str

    def propose(self, text: str, state: dict, labels: ClassifierOutput) -> ProposedAction: ...


class IdOcr(Protocol):
    name: str

    def read(self, image_bytes: bytes) -> OcrResult: ...
