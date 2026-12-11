"""Amharic text utilities: normalisation, number-word parsing and amount-in-words.

These are deterministic helpers used by the demo extractor and by backend
validation. They are kept separate from the AI adapters so that the real
models (ASR / LLM) can be swapped in while number normalisation stays
rule-based, as described in the proposal's risk plan.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

# Common spelling variants are normalised to a single form before matching.
_VARIANTS = {
    "ሥ": "ስ", "ሦ": "ሶ", "ሠ": "ሰ", "ሡ": "ሱ", "ሢ": "ሲ", "ሣ": "ሳ", "ሤ": "ሴ", "ሧ": "ሷ",
    "ዐ": "አ", "ዑ": "ኡ", "ዒ": "ኢ", "ዓ": "ኣ", "ዔ": "ኤ", "ዕ": "እ", "ዖ": "ኦ",
    "ኀ": "ሀ", "ኃ": "ሃ", "ሐ": "ሀ", "ሓ": "ሃ", "ኅ": "ህ", "ሕ": "ህ", "ሒ": "ሂ",
    "ጸ": "ፀ", "ጹ": "ፁ", "ጺ": "ፂ", "ጻ": "ፃ", "ጼ": "ፄ", "ጽ": "ፅ", "ጾ": "ፆ",
}
_VARIANT_RE = re.compile("|".join(map(re.escape, _VARIANTS)))

_ETHIOPIC_DIGITS = {"፩": 1, "፪": 2, "፫": 3, "፬": 4, "፭": 5, "፮": 6, "፯": 7, "፰": 8, "፱": 9}

PUNCT_RE = re.compile(r"[።፣፤፥፦፧፨,;:!?¿\"“”'‘’()\[\]{}]")


def normalize(text: str) -> str:
    """Lower-case, unify Ethiopic spelling variants and strip punctuation."""
    text = _VARIANT_RE.sub(lambda m: _VARIANTS[m.group(0)], text.strip())
    for k, v in _ETHIOPIC_DIGITS.items():
        text = text.replace(k, str(v))
    text = PUNCT_RE.sub(" ", text)
    text = re.sub(r"(?<!\d)\.|\.(?!\d)", " ", text)  # sentence dots, keep decimals
    # "5,000" was split by the comma above; re-join thousands groups like "5 000".
    text = re.sub(r"(?<=\d)[ ](?=\d{3}\b)", "", text)
    return re.sub(r"\s+", " ", text).strip().lower()


# --- number words -----------------------------------------------------------
UNITS = {
    "ዜሮ": 0, "zero": 0,
    "አንድ": 1, "one": 1, "ሁለት": 2, "two": 2, "ሶስት": 3, "three": 3, "አራት": 4, "four": 4,
    "አምስት": 5, "five": 5, "ስድስት": 6, "six": 6, "ሰባት": 7, "seven": 7, "ስምንት": 8,
    "eight": 8, "ዘጠኝ": 9, "nine": 9,
}
TENS = {
    "አስር": 10, "ten": 10, "ሃያ": 20, "ሀያ": 20, "twenty": 20, "ሰላሳ": 30, "thirty": 30,
    "አርባ": 40, "forty": 40, "ሃምሳ": 50, "ሀምሳ": 50, "fifty": 50, "ስልሳ": 60, "ስድሳ": 60,
    "sixty": 60, "ሰባ": 70, "seventy": 70, "ሰማንያ": 80, "eighty": 80, "ዘጠና": 90, "ninety": 90,
    "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15, "sixteen": 16,
    "seventeen": 17, "eighteen": 18, "nineteen": 19,
}
HUNDRED = {"መቶ": 100, "hundred": 100}
SCALES = {"ሺህ": 1_000, "ሺ": 1_000, "thousand": 1_000, "ሚሊዮን": 1_000_000, "million": 1_000_000}
CONNECTORS = {"ከ", "and", "እና"}

NUMBER_WORDS = set(UNITS) | set(TENS) | set(HUNDRED) | set(SCALES)


def is_number_token(tok: str) -> bool:
    return tok in NUMBER_WORDS or bool(re.fullmatch(r"\d+(\.\d+)?", tok))


@dataclass
class NumberSpan:
    start: int          # token index (inclusive)
    end: int            # token index (exclusive)
    text: str           # digits as a string, e.g. "1000234567891" or "5000"
    value: float        # numeric value
    digit_string: bool  # True when spoken digit-by-digit or typed as a long digit run


def _words_to_value(words: list[str]) -> tuple[str, float, bool]:
    # Digit-by-digit dictation ("አንድ ዜሮ ዜሮ ...") → concatenate.
    if len(words) >= 4 and all(w in UNITS or re.fullmatch(r"\d", w) for w in words):
        s = "".join(str(UNITS.get(w, w)) for w in words)
        return s, float(s), True
    # Mixed typed digit groups ("1000 2345 6789") → concatenate.
    if all(re.fullmatch(r"\d+", w) for w in words):
        s = "".join(words)
        return s, float(s), len(s) >= 7

    total, current = 0.0, 0.0
    for w in words:
        if re.fullmatch(r"\d+(\.\d+)?", w):
            current += float(w)
        elif w in UNITS:
            current += UNITS[w]
        elif w in TENS:
            current += TENS[w]
        elif w in HUNDRED:
            current = (current or 1) * 100
        elif w in SCALES:
            total += (current or 1) * SCALES[w]
            current = 0
    value = total + current
    text = str(int(value)) if value == int(value) else f"{value:.2f}"
    return text, value, False


def find_numbers(tokens: list[str]) -> list[NumberSpan]:
    """Find runs of numeric tokens (digits or number words) in a token list."""
    spans: list[NumberSpan] = []
    i = 0
    while i < len(tokens):
        if not is_number_token(tokens[i]):
            i += 1
            continue
        j = i
        words: list[str] = []
        while j < len(tokens):
            t = tokens[j]
            if is_number_token(t):
                words.append(t)
                j += 1
            elif t in CONNECTORS and j + 1 < len(tokens) and is_number_token(tokens[j + 1]) and words:
                j += 1  # skip connector inside a number ("አምስት ሺህ ከ አምስት መቶ")
            else:
                break
        text, value, digit_string = _words_to_value(words)
        spans.append(NumberSpan(i, j, text, value, digit_string))
        i = j
    return spans


# --- amount in words --------------------------------------------------------
_AM_UNITS = ["", "አንድ", "ሁለት", "ሶስት", "አራት", "አምስት", "ስድስት", "ሰባት", "ስምንት", "ዘጠኝ"]
_AM_TENS = ["", "አስር", "ሃያ", "ሰላሳ", "አርባ", "ሃምሳ", "ስልሳ", "ሰባ", "ሰማንያ", "ዘጠና"]
_EN_UNITS = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
             "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen",
             "eighteen", "nineteen"]
_EN_TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"]


def _am_below_1000(n: int) -> list[str]:
    out: list[str] = []
    h, rest = divmod(n, 100)
    if h:
        out += ([_AM_UNITS[h]] if h > 1 else []) + ["መቶ"]
    t, u = divmod(rest, 10)
    if t:
        out.append(_AM_TENS[t])
    if u:
        out.append(_AM_UNITS[u])
    return out


def amharic_words(n: int) -> str:
    if n == 0:
        return "ዜሮ"
    parts: list[str] = []
    millions, rest = divmod(n, 1_000_000)
    thousands, rest = divmod(rest, 1000)
    if millions:
        parts += _am_below_1000(millions) + ["ሚሊዮን"]
    if thousands:
        parts += (_am_below_1000(thousands) if thousands > 1 else ["አንድ"]) + ["ሺህ"]
    parts += _am_below_1000(rest)
    return " ".join(parts)


def _en_below_1000(n: int) -> list[str]:
    out: list[str] = []
    h, rest = divmod(n, 100)
    if h:
        out += [_EN_UNITS[h], "hundred"]
    if rest < 20:
        if rest:
            out.append(_EN_UNITS[rest])
    else:
        t, u = divmod(rest, 10)
        out.append(_EN_TENS[t] + (f"-{_EN_UNITS[u]}" if u else ""))
    return out


def english_words(n: int) -> str:
    if n == 0:
        return "zero"
    parts: list[str] = []
    millions, rest = divmod(n, 1_000_000)
    thousands, rest = divmod(rest, 1000)
    if millions:
        parts += _en_below_1000(millions) + ["million"]
    if thousands:
        parts += _en_below_1000(thousands) + ["thousand"]
    parts += _en_below_1000(rest)
    return " ".join(parts)


def amount_in_words(amount: float) -> dict[str, str]:
    birr = int(amount)
    cents = int(round((amount - birr) * 100))
    am = f"{amharic_words(birr)} ብር"
    en = f"{english_words(birr)} birr"
    if cents:
        am += f" ከ {amharic_words(cents)} ሳንቲም"
        en += f" and {english_words(cents)} cents"
    return {"am": am, "en": en.capitalize()}


def format_amount(amount: float) -> str:
    return f"{amount:,.2f}"
