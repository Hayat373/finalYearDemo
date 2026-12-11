"""Synthetic demo data so the teller and manager views are populated on first run.

All names, account numbers and ID numbers are fictional. Disable with SEED_DEMO=0.
"""
from __future__ import annotations

import json
import math
import os
import random
from datetime import timedelta

from PIL import Image, ImageDraw
from sqlalchemy.orm import Session

from .db import STORAGE_DIR, AiTurn, AuditEvent, Ticket, User, now
from .pdf import build_pdf, file_hash

DEMO = [
    # minutes ago, type, fields, status
    (290, "DEPOSIT", {"account_number": "1000234567891", "account_holder": "አበበ ከበደ", "amount": "5000.00",
                      "depositor_name": "አበበ ከበደ", "depositor_phone": "0911234567"}, "completed"),
    (262, "WITHDRAWAL", {"account_number": "1000556677881", "account_holder": "ሰላማዊት ገብሩ", "amount": "12000.00"}, "completed"),
    (240, "TRANSFER", {"account_number": "1000112233445", "account_holder": "ዮሐንስ ታደሰ",
                       "beneficiary_account": "1000998877665", "beneficiary_name": "ሄለን መኮንን", "amount": "3500.00",
                       "purpose": "የቤት ኪራይ"}, "completed"),
    (205, "DEPOSIT", {"account_number": "1000443322110", "account_holder": "Hana Girma", "amount": "750.00",
                      "depositor_name": "Kebede Ayele", "depositor_phone": "0922334455"}, "completed"),
    (180, "WITHDRAWAL", {"account_number": "1000778899001", "account_holder": "ትዕግስት ሙሉጌታ", "amount": "2000.00"}, "rejected"),
    (150, "DEPOSIT", {"account_number": "1000667788990", "account_holder": "ብርሃኑ ነጋ", "amount": "25000.00",
                      "depositor_name": "ብርሃኑ ነጋ", "depositor_phone": "0933445566"}, "completed"),
    (118, "TRANSFER", {"account_number": "1000221100998", "account_holder": "መሰረት ደስታ",
                       "beneficiary_account": "1000335577991", "beneficiary_name": "ፍሬሕይወት ሀይሉ", "amount": "1200.00"},
     "completed"),
    (75, "WITHDRAWAL", {"account_number": "1000889900112", "account_holder": "Samuel Bekele", "amount": "4500.00"}, "completed"),
    (22, "DEPOSIT", {"account_number": "1000123123123", "account_holder": "ማርታ ሀብቴ", "amount": "1500.00",
                     "depositor_name": "ማርታ ሀብቴ", "depositor_phone": "0944556677"}, "waiting"),
    (14, "TRANSFER", {"account_number": "1000456456456", "account_holder": "ዳንኤል ወልዴ",
                      "beneficiary_account": "1000789789789", "beneficiary_name": "ሊዲያ አለሙ", "amount": "8000.00"},
     "waiting"),
    (9, None, {}, "assistance"),
    (5, "WITHDRAWAL", {"account_number": "1000321321321", "account_holder": "ኤልሳቤጥ ካሳ", "amount": "600.00"}, "waiting"),
]


def _signature(path, seed: int) -> None:
    rnd = random.Random(seed)
    img = Image.new("RGBA", (600, 200), (255, 255, 255, 0))
    d = ImageDraw.Draw(img)
    pts = []
    x = 40
    for i in range(70):
        x += rnd.uniform(4, 9)
        y = 100 + 45 * math.sin(i / rnd.uniform(2.5, 4)) * rnd.uniform(0.5, 1) + rnd.uniform(-8, 8)
        pts.append((x, y))
    d.line(pts, fill=(14, 27, 44, 255), width=4, joint="curve")
    d.line([(60, 150), (x - 30, 140)], fill=(14, 27, 44, 255), width=3)
    img.save(path)


def seed_demo_tickets(db: Session) -> None:
    if os.environ.get("SEED_DEMO", "1") == "0" or db.query(Ticket).count():
        return
    teller = db.query(User).filter(User.username == "teller").first()
    t_now = now()
    counters: dict[str, int] = {}
    for i, (ago, ttype, fields, status) in enumerate(DEMO):
        prefix = "A" if status == "assistance" else ttype[0]
        counters[prefix] = counters.get(prefix, 0) + 1
        created = t_now - timedelta(minutes=ago)
        t = Ticket(number=f"{prefix}-{counters[prefix]:03d}", kind="assistance" if status == "assistance" else "normal",
                   source="kiosk", transaction_type=ttype, created_at=created,
                   correction_count=random.Random(i).choice([0, 0, 1, 1, 2]), turn_count=random.Random(i).randint(4, 9))
        t.fields = fields
        db.add(t)
        db.flush()
        db.add(AuditEvent(at=created, actor="kiosk", action="kiosk.submitted" if status != "assistance"
                          else "kiosk.assistance_requested", ticket_id=t.id, details_json=json.dumps({"number": t.number})))
        for k in range(t.turn_count):
            db.add(AiTurn(at=created - timedelta(seconds=20 * (t.turn_count - k)), session_id=f"seed{i}",
                          source="voice" if k % 3 else "typed", intent=ttype or "UNKNOWN",
                          dialogue_act="PROVIDE_INFORMATION" if k else "OTHER",
                          action="UPDATE_FIELDS" if k else "SET_TRANSACTION", accepted=1 if k else 0,
                          rejected=1 if k == 2 and i % 3 == 0 else 0, latency_ms=random.Random(i * 10 + k).uniform(2, 9)))
        if status == "assistance":
            continue
        sig = STORAGE_DIR / "signatures" / f"{t.id}.png"
        _signature(sig, i)
        t.signature_path = str(sig.relative_to(STORAGE_DIR))
        if ttype != "DEPOSIT":
            t.id_number = "".join(str((i * 7 + k * 3) % 10) for k in range(12))
            t.id_quality = {"quality": "GOOD" if i % 4 else "FAIR", "issues": [] if i % 4 else ["low_contrast"],
                            "confidence": 0.93, "engine": "seed"}
        if status in ("completed", "rejected"):
            t.teller_id = teller.id
            t.called_at = created + timedelta(minutes=random.Random(i).randint(3, 11))
            t.completed_at = t.called_at + timedelta(minutes=random.Random(i + 1).randint(2, 6))
            t.queue_status = "done"
            db.add(AuditEvent(at=t.called_at, actor="teller", action="ticket.called", ticket_id=t.id,
                              details_json=json.dumps({"number": t.number})))
        if status == "rejected":
            t.processing_status = "rejected"
            t.reject_reason = "Account holder name did not match bank records."
            db.add(AuditEvent(at=t.completed_at, actor="teller", action="ticket.rejected", ticket_id=t.id,
                              details_json=json.dumps({"reason": t.reject_reason})))
        if status == "completed":
            t.verification = {"identity_checked": True, "account_checked": True, "signature_checked": True,
                              "by": "teller"}
            pdf = STORAGE_DIR / "records" / f"{t.number}_{t.id[:8]}.pdf"
            t.data_sha256 = build_pdf(pdf, ticket_number=t.number, transaction_type=ttype, fields=fields,
                                      created_at=created, completed_at=t.completed_at,
                                      teller=f"{teller.full_name} ({teller.counter})", id_number=t.id_number,
                                      id_quality=t.id_quality, verification=t.verification, signature_png=sig,
                                      source="kiosk")
            pdf.chmod(0o444)
            t.pdf_path = str(pdf.relative_to(STORAGE_DIR))
            t.pdf_sha256 = file_hash(pdf)
            t.processing_status = "completed"
            if i == 3:
                db.add(AuditEvent(at=t.called_at, actor="teller", action="ticket.field_edited", ticket_id=t.id,
                                  details_json=json.dumps({"field": "depositor_phone", "reason": "customer corrected"})))
            db.add(AuditEvent(at=t.completed_at, actor="teller", action="ticket.completed", ticket_id=t.id,
                              details_json=json.dumps({"number": t.number})))
    db.commit()
