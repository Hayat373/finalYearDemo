"""Finalised, read-only signed-PDF snapshot of a processed form."""
from __future__ import annotations

import hashlib
import json
from datetime import datetime
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

from .amharic import amount_in_words, format_amount
from .forms import FORMS

FONT_DIR = Path("/usr/share/fonts/truetype/noto")
_REG, _BOLD = "Helvetica", "Helvetica-Bold"
_ETH = {_REG: _REG, _BOLD: _BOLD}
try:
    pdfmetrics.registerFont(TTFont("Latin", str(FONT_DIR / "NotoSans-Regular.ttf")))
    pdfmetrics.registerFont(TTFont("Latin-Bold", str(FONT_DIR / "NotoSans-Bold.ttf")))
    _REG, _BOLD = "Latin", "Latin-Bold"
    pdfmetrics.registerFont(TTFont("Ethiopic", str(FONT_DIR / "NotoSansEthiopic-Regular.ttf")))
    pdfmetrics.registerFont(TTFont("Ethiopic-Bold", str(FONT_DIR / "NotoSansEthiopic-Bold.ttf")))
    _ETH = {_REG: "Ethiopic", _BOLD: "Ethiopic-Bold"}
except Exception:  # pragma: no cover - fonts missing; Amharic text will not render
    _ETH = {_REG: _REG, _BOLD: _BOLD}


def _is_eth(ch: str) -> bool:
    return "\u1200" <= ch <= "\u139F" or "\u2D80" <= ch <= "\u2DDF"


def _runs(text: str, font: str) -> list[tuple[str, str]]:
    """Split text into (font, chunk) runs so Ethiopic and Latin glyphs both render."""
    runs: list[tuple[str, str]] = []
    for ch in text:
        f = _ETH[font] if _is_eth(ch) else (runs[-1][0] if runs and ch == " " else font)
        if runs and runs[-1][0] == f:
            runs[-1] = (f, runs[-1][1] + ch)
        else:
            runs.append((f, ch))
    return runs


def _width(text: str, font: str, size: float) -> float:
    return sum(pdfmetrics.stringWidth(chunk, f, size) for f, chunk in _runs(text, font))


class _Canvas(canvas.Canvas):
    """Canvas whose drawString handles mixed Amharic / Latin text."""

    def setFont(self, psfontname, size, leading=None):  # noqa: N802
        self._cur = (psfontname, size)
        super().setFont(psfontname, size, leading)

    def drawString(self, x, y, text, *a, **kw):  # noqa: N802
        font, size = self._cur
        for f, chunk in _runs(str(text), font):
            super().setFont(f, size)
            super().drawString(x, y, chunk)
            x += pdfmetrics.stringWidth(chunk, f, size)
        super().setFont(font, size)

    def drawRightString(self, x, y, text, *a, **kw):  # noqa: N802
        font, size = self._cur
        self.drawString(x - _width(str(text), font, size), y, text)

INK = colors.HexColor("#0E1B2C")
GOLD = colors.HexColor("#B7832A")
MUTED = colors.HexColor("#5B6676")
LINE = colors.HexColor("#D9D2C3")


def canonical_hash(payload: dict) -> str:
    return hashlib.sha256(json.dumps(payload, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def file_hash(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def build_pdf(out: Path, *, ticket_number: str, transaction_type: str, fields: dict, created_at: datetime,
              completed_at: datetime, teller: str, id_number: str | None, id_quality: dict,
              verification: dict, signature_png: Path | None, source: str) -> str:
    """Write the PDF and return the canonical data hash printed on it."""
    form = FORMS[transaction_type]
    payload = {"ticket": ticket_number, "type": transaction_type, "fields": fields,
               "id_number": id_number, "completed_at": completed_at.isoformat(), "teller": teller}
    data_hash = canonical_hash(payload)

    c = _Canvas(str(out), pagesize=A4)
    c.setTitle(f"{form.title_en} {ticket_number}")
    c.setAuthor("Conversational Banking System — academic prototype")
    w, h = A4
    x0, y = 18 * mm, h - 20 * mm

    # Header band
    c.setFillColor(INK)
    c.rect(0, h - 34 * mm, w, 34 * mm, fill=1, stroke=0)
    c.setFillColor(GOLD)
    c.rect(0, h - 35.5 * mm, w, 1.5 * mm, fill=1, stroke=0)
    c.setFillColor(colors.white)
    c.setFont(_BOLD, 17)
    c.drawString(x0, y + 1 * mm, form.title_am)
    c.setFont(_REG, 11)
    c.drawString(x0, y - 5 * mm, form.title_en)
    c.setFont(_REG, 8.5)
    c.drawString(x0, y - 10.5 * mm, "Demo Bank — Simulated Branch 001  ·  Conversational Banking System (AAiT academic prototype)")
    c.setFont(_BOLD, 22)
    c.drawRightString(w - x0, y - 2 * mm, ticket_number)

    y = h - 46 * mm
    c.setFillColor(MUTED)
    c.setFont(_REG, 9)
    meta = [
        ("ቀን / Date", completed_at.astimezone().strftime("%d %b %Y")),
        ("የተዘጋጀበት / Prepared", created_at.astimezone().strftime("%H:%M")),
        ("የተጠናቀቀበት / Processed", completed_at.astimezone().strftime("%H:%M")),
        ("ምንጭ / Source", "Kiosk (conversational)" if source == "kiosk" else "Teller-assisted"),
    ]
    col = (w - 2 * x0) / 4
    for i, (k, v) in enumerate(meta):
        c.setFillColor(MUTED)
        c.setFont(_REG, 8)
        c.drawString(x0 + i * col, y, k)
        c.setFillColor(INK)
        c.setFont(_BOLD, 10.5)
        c.drawString(x0 + i * col, y - 5 * mm, v)

    # Fields table
    y -= 16 * mm
    row_h = 12.5 * mm
    for fdef in form.fields:
        value = fields.get(fdef.key) or "—"
        if fdef.kind == "amount" and value != "—":
            value = f"ETB {format_amount(float(value))}"
        c.setStrokeColor(LINE)
        c.line(x0, y - 3.5 * mm, w - x0, y - 3.5 * mm)
        c.setFillColor(MUTED)
        c.setFont(_REG, 8.5)
        c.drawString(x0, y + 3 * mm, fdef.label_am)
        c.drawString(x0, y - 1.2 * mm, fdef.label_en)
        c.setFillColor(INK)
        c.setFont(_BOLD, 13)
        c.drawString(x0 + 62 * mm, y, value)
        y -= row_h

    if fields.get("amount"):
        words = amount_in_words(float(fields["amount"]))
        c.setFillColor(colors.HexColor("#F6F1E6"))
        c.roundRect(x0, y - 9 * mm, w - 2 * x0, 15 * mm, 2 * mm, fill=1, stroke=0)
        c.setFillColor(MUTED)
        c.setFont(_REG, 8)
        c.drawString(x0 + 4 * mm, y + 2 * mm, "የገንዘቡ መጠን በፊደል / Amount in words")
        c.setFillColor(INK)
        c.setFont(_BOLD, 10.5)
        c.drawString(x0 + 4 * mm, y - 3 * mm, words["am"])
        c.setFont(_REG, 9)
        c.drawString(x0 + 4 * mm, y - 7.2 * mm, words["en"])
        y -= 18 * mm

    # Verification + ID
    y -= 4 * mm
    c.setFillColor(INK)
    c.setFont(_BOLD, 10.5)
    c.drawString(x0, y, "የማረጋገጫ መረጃ / Verification")
    y -= 6 * mm
    c.setFont(_REG, 9)
    checks = [
        ("Customer identity checked by teller", verification.get("identity_checked")),
        ("Account details checked by teller", verification.get("account_checked")),
        ("Signature compared by teller", verification.get("signature_checked")),
    ]
    for label, ok in checks:
        c.setFillColor(colors.HexColor("#1F7A4D") if ok else colors.HexColor("#B42318"))
        c.drawString(x0, y, ("[x]" if ok else "[ ]") + "  " + label)
        y -= 5 * mm
    c.setFillColor(INK)
    q = id_quality.get("quality", "—") if id_quality else "—"
    c.drawString(x0, y, f"ID number (OCR-assisted, confirmed by teller): {id_number or 'not provided'}   ·   OCR image quality: {q}")
    y -= 5 * mm
    c.drawString(x0, y, f"Processed by: {teller}")
    if verification.get("notes"):
        y -= 5 * mm
        c.drawString(x0, y, f"Teller notes: {verification['notes'][:110]}")

    # Signature box
    sig_top = y - 8 * mm
    box_h = 32 * mm
    c.setStrokeColor(LINE)
    c.setDash(3, 2)
    c.roundRect(x0, sig_top - box_h, 95 * mm, box_h, 2 * mm, stroke=1, fill=0)
    c.setDash()
    if signature_png and signature_png.exists():
        c.drawImage(ImageReader(str(signature_png)), x0 + 4 * mm, sig_top - box_h + 4 * mm,
                    width=87 * mm, height=box_h - 8 * mm, preserveAspectRatio=True, mask="auto")
    c.setFillColor(MUTED)
    c.setFont(_REG, 8)
    c.drawString(x0, sig_top - box_h - 4.5 * mm, "የደንበኛ ፊርማ / Customer electronic signature (captured on the form)")

    # Footer
    c.setFillColor(MUTED)
    c.setFont(_REG, 7.5)
    c.drawString(x0, 18 * mm, f"Data integrity (SHA-256 of form data): {data_hash}")
    c.drawString(x0, 14 * mm, "Read-only snapshot generated after teller processing. Academic prototype — synthetic data only; "
                              "no money was moved by this system.")
    c.drawString(x0, 10 * mm, "OCR does not authenticate identity. Legal acceptance of the electronic signature must be "
                              "confirmed by the bank.")
    c.showPage()
    c.save()
    return data_hash
