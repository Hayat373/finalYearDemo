"""Form-field catalogue and deterministic validation rules.

Every value proposed by an AI component (or typed by a customer / teller)
passes through `validate_field` before it may update a form. Models never
write to the form directly.
"""
from __future__ import annotations

import re
from dataclasses import asdict, dataclass, field

from .amharic import amount_in_words, format_amount

TRANSACTION_TYPES = ("DEPOSIT", "WITHDRAWAL", "TRANSFER")

MIN_ACCOUNT_DIGITS = 10
MAX_ACCOUNT_DIGITS = 16
MAX_AMOUNT = 10_000_000


@dataclass(frozen=True)
class FieldDef:
    key: str
    kind: str  # account | name | amount | phone | text
    label_am: str
    label_en: str
    prompt_am: str
    prompt_en: str
    help_am: str
    help_en: str
    required: bool = True


@dataclass(frozen=True)
class FormDef:
    type: str
    title_am: str
    title_en: str
    fields: tuple[FieldDef, ...]
    id_required: bool
    summary_am: str = ""
    summary_en: str = ""
    extra: dict = field(default_factory=dict)

    def get(self, key: str) -> FieldDef | None:
        return next((f for f in self.fields if f.key == key), None)


_ACCOUNT_HELP_AM = "የሂሳብ ቁጥር በባንክ ደብተርዎ ወይም በሞባይል ባንኪንግ ላይ የሚገኝ ከ10 እስከ 16 አሃዝ ያለው ቁጥር ነው።"
_ACCOUNT_HELP_EN = "The account number (10–16 digits) is printed in your passbook or shown in mobile banking."
_NAME_HELP_AM = "ሙሉ ስም ማለት የራስ ስም እና የአባት ስም ነው፤ ለምሳሌ «አበበ ከበደ»።"
_NAME_HELP_EN = "A full name means your given name and father's name, e.g. “Abebe Kebede”."
_AMOUNT_HELP_AM = "የገንዘቡ መጠን በኢትዮጵያ ብር ነው። ቁጥሩን ወይም በቃል ለምሳሌ «አምስት ሺህ ብር» ማለት ይችላሉ።"
_AMOUNT_HELP_EN = "The amount is in Ethiopian Birr. Say the number or the words, e.g. “five thousand birr”."

FORMS: dict[str, FormDef] = {
    "DEPOSIT": FormDef(
        type="DEPOSIT",
        title_am="የገንዘብ ገቢ ቅጽ",
        title_en="Cash deposit slip",
        id_required=False,
        fields=(
            FieldDef("account_number", "account", "የሂሳብ ቁጥር", "Account number",
                     "ገንዘቡ የሚገባበትን የሂሳብ ቁጥር ይንገሩኝ።", "Which account number should the money go into?",
                     _ACCOUNT_HELP_AM, _ACCOUNT_HELP_EN),
            FieldDef("account_holder", "name", "የሂሳቡ ባለቤት ስም", "Account holder name",
                     "የሂሳቡ ባለቤት ሙሉ ስም ማን ነው?", "What is the full name of the account holder?",
                     _NAME_HELP_AM, _NAME_HELP_EN),
            FieldDef("amount", "amount", "የገንዘብ መጠን", "Amount",
                     "ምን ያህል ብር ማስገባት ይፈልጋሉ?", "How much would you like to deposit?",
                     _AMOUNT_HELP_AM, _AMOUNT_HELP_EN),
            FieldDef("depositor_name", "name", "የአስገቢው ስም", "Depositor name",
                     "ገንዘቡን የሚያስገቡት የእርስዎ ሙሉ ስም ማን ነው?", "What is your full name, as the person depositing?",
                     "ገንዘቡን ወደ ባንክ ይዞ የመጣው ሰው ስም ነው፤ የሂሳቡ ባለቤት ራሱ ሊሆን ይችላል።",
                     "The person bringing the cash. It can be the account holder.")
            ,
            FieldDef("depositor_phone", "phone", "የአስገቢው ስልክ", "Depositor phone",
                     "የስልክ ቁጥርዎን ይንገሩኝ።", "What is your phone number?",
                     "በ09 ወይም በ07 የሚጀምር 10 አሃዝ የሞባይል ቁጥር።",
                     "A 10-digit mobile number starting with 09 or 07."),
        ),
    ),
    "WITHDRAWAL": FormDef(
        type="WITHDRAWAL",
        title_am="የገንዘብ ወጪ ቅጽ",
        title_en="Cash withdrawal slip",
        id_required=True,
        fields=(
            FieldDef("account_number", "account", "የሂሳብ ቁጥር", "Account number",
                     "ገንዘብ የሚወጣበትን የሂሳብ ቁጥር ይንገሩኝ።", "Which account number are you withdrawing from?",
                     _ACCOUNT_HELP_AM, _ACCOUNT_HELP_EN),
            FieldDef("account_holder", "name", "የሂሳቡ ባለቤት ስም", "Account holder name",
                     "የሂሳቡ ባለቤት ሙሉ ስም ማን ነው?", "What is the full name of the account holder?",
                     _NAME_HELP_AM, _NAME_HELP_EN),
            FieldDef("amount", "amount", "የገንዘብ መጠን", "Amount",
                     "ምን ያህል ብር ማውጣት ይፈልጋሉ?", "How much would you like to withdraw?",
                     _AMOUNT_HELP_AM, _AMOUNT_HELP_EN),
        ),
    ),
    "TRANSFER": FormDef(
        type="TRANSFER",
        title_am="የሂሳብ ወደ ሂሳብ ማስተላለፊያ ቅጽ",
        title_en="Account-to-account transfer slip",
        id_required=True,
        fields=(
            FieldDef("account_number", "account", "የላኪ ሂሳብ ቁጥር", "From account",
                     "ገንዘቡ የሚተላለፍበትን የእርስዎን የሂሳብ ቁጥር ይንገሩኝ።", "Which of your accounts should the money come from?",
                     _ACCOUNT_HELP_AM, _ACCOUNT_HELP_EN),
            FieldDef("account_holder", "name", "የላኪው ስም", "Sender name",
                     "የላኪው ሙሉ ስም ማን ነው?", "What is the sender's full name?",
                     _NAME_HELP_AM, _NAME_HELP_EN),
            FieldDef("beneficiary_account", "account", "የተቀባይ ሂሳብ ቁጥር", "Beneficiary account",
                     "ገንዘቡ የሚተላለፍለትን የተቀባዩን ሂሳብ ቁጥር ይንገሩኝ።", "What is the beneficiary's account number?",
                     "ገንዘቡን የሚቀበለው ሰው የሂሳብ ቁጥር።", "The account number of the person receiving the money."),
            FieldDef("beneficiary_name", "name", "የተቀባይ ስም", "Beneficiary name",
                     "የተቀባዩ ሙሉ ስም ማን ነው?", "What is the beneficiary's full name?",
                     _NAME_HELP_AM, _NAME_HELP_EN),
            FieldDef("amount", "amount", "የገንዘብ መጠን", "Amount",
                     "ምን ያህል ብር ማስተላለፍ ይፈልጋሉ?", "How much would you like to transfer?",
                     _AMOUNT_HELP_AM, _AMOUNT_HELP_EN),
            FieldDef("purpose", "text", "የዝውውሩ ምክንያት", "Purpose",
                     "የዝውውሩ ምክንያት ምንድን ነው? መዝለል ከፈለጉ «እለፍ» ይበሉ።",
                     "What is the purpose of the transfer? Say “skip” to leave it blank.",
                     "ለምሳሌ «የቤት ኪራይ» ወይም «የትምህርት ቤት ክፍያ»። አማራጭ ነው።",
                     "For example “rent” or “school fees”. This is optional.", required=False),
        ),
    ),
}

TYPE_NAMES = {
    "DEPOSIT": {"am": "ገንዘብ ገቢ", "en": "Deposit"},
    "WITHDRAWAL": {"am": "ገንዘብ ወጪ", "en": "Withdrawal"},
    "TRANSFER": {"am": "ገንዘብ ማስተላለፍ", "en": "Transfer"},
}


@dataclass
class ValidationResult:
    ok: bool
    value: str | None = None
    reason_am: str = ""
    reason_en: str = ""


_NAME_RE = re.compile(r"^[ሀ-፿ᎀ-᎟ⶀ-⷟a-zA-Z][ሀ-፿ᎀ-᎟ⶀ-⷟a-zA-Z .'\-]*$")


def validate_field(form: FormDef, key: str, raw: object, current: dict[str, str] | None = None) -> ValidationResult:
    """Deterministic validation of a single proposed value."""
    fdef = form.get(key)
    if fdef is None:
        return ValidationResult(False, None, "ይህ መስክ በዚህ ቅጽ ላይ የለም።", "This field is not part of the form.")
    value = "" if raw is None else str(raw).strip()
    current = current or {}

    if fdef.kind == "account":
        digits = re.sub(r"[\s\-]", "", value)
        if not digits.isdigit():
            return ValidationResult(False, None, "የሂሳብ ቁጥር አሃዞችን ብቻ መያዝ አለበት።", "An account number may contain digits only.")
        if not MIN_ACCOUNT_DIGITS <= len(digits) <= MAX_ACCOUNT_DIGITS:
            return ValidationResult(
                False, None,
                f"የሂሳብ ቁጥሩ {len(digits)} አሃዝ ነው፤ ከ{MIN_ACCOUNT_DIGITS} እስከ {MAX_ACCOUNT_DIGITS} አሃዝ መሆን አለበት።",
                f"The account number has {len(digits)} digits; it must have {MIN_ACCOUNT_DIGITS}–{MAX_ACCOUNT_DIGITS}.",
            )
        other = "beneficiary_account" if key == "account_number" else "account_number"
        if form.type == "TRANSFER" and current.get(other) == digits:
            return ValidationResult(False, None, "የላኪ እና የተቀባይ ሂሳብ ቁጥር አንድ ሊሆኑ አይችሉም።",
                                    "The sender and beneficiary accounts cannot be the same.")
        return ValidationResult(True, digits)

    if fdef.kind == "amount":
        cleaned = value.replace(",", "").replace("ብር", "").replace("birr", "").strip()
        try:
            amount = round(float(cleaned), 2)
        except ValueError:
            return ValidationResult(False, None, "የገንዘብ መጠኑ ቁጥር መሆን አለበት።", "The amount must be a number.")
        if amount <= 0:
            return ValidationResult(False, None, "የገንዘብ መጠኑ ከዜሮ በላይ መሆን አለበት።", "The amount must be greater than zero.")
        if amount > MAX_AMOUNT:
            return ValidationResult(False, None, f"ከ{format_amount(MAX_AMOUNT)} ብር በላይ በዚህ ቅጽ ማስተናገድ አይቻልም።",
                                    f"Amounts above {format_amount(MAX_AMOUNT)} ETB cannot be handled on this form.")
        return ValidationResult(True, f"{amount:.2f}")

    if fdef.kind == "phone":
        digits = re.sub(r"[\s\-]", "", value)
        if digits.startswith("+251"):
            digits = "0" + digits[4:]
        elif digits.startswith("251") and len(digits) == 12:
            digits = "0" + digits[3:]
        if not re.fullmatch(r"0[79]\d{8}", digits):
            return ValidationResult(False, None, "የስልክ ቁጥሩ በ09 ወይም በ07 የሚጀምር 10 አሃዝ መሆን አለበት።",
                                    "The phone number must be 10 digits starting with 09 or 07.")
        return ValidationResult(True, digits)

    if fdef.kind == "name":
        name = re.sub(r"\s+", " ", value)
        if not name or any(ch.isdigit() for ch in name) or not _NAME_RE.match(name):
            return ValidationResult(False, None, "ስሙ ፊደላትን ብቻ መያዝ አለበት።", "A name may contain letters only.")
        if len(name) < 2 or len(name) > 60:
            return ValidationResult(False, None, "ስሙ ከ2 እስከ 60 ፊደላት መሆን አለበት።", "A name must be 2–60 characters.")
        return ValidationResult(True, name.title() if name.isascii() else name)

    # free text
    if len(value) > 100:
        return ValidationResult(False, None, "ከ100 ፊደላት መብለጥ የለበትም።", "Must not exceed 100 characters.")
    return ValidationResult(True, value)


def missing_fields(form: FormDef, fields: dict[str, str], skipped: list[str]) -> list[FieldDef]:
    return [f for f in form.fields if not fields.get(f.key) and not (not f.required and f.key in skipped)]


def display_value(fdef: FieldDef, value: str | None) -> str:
    if not value:
        return "—"
    if fdef.kind == "amount":
        return f"{format_amount(float(value))} ብር"
    return value


def derived_fields(form: FormDef, fields: dict[str, str]) -> dict[str, str]:
    out: dict[str, str] = {}
    if fields.get("amount"):
        words = amount_in_words(float(fields["amount"]))
        out["amount_words_am"] = words["am"]
        out["amount_words_en"] = words["en"]
    return out


def catalogue() -> dict:
    return {
        t: {
            "type": f.type,
            "title_am": f.title_am,
            "title_en": f.title_en,
            "id_required": f.id_required,
            "fields": [asdict(x) for x in f.fields],
            "name": TYPE_NAMES[t],
        }
        for t, f in FORMS.items()
    }
