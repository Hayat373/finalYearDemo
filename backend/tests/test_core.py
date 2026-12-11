import base64
import io
import os
import tempfile

os.environ.setdefault("STORAGE_DIR", tempfile.mkdtemp())
os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")
os.environ.setdefault("SEED_DEMO", "0")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402

from app.amharic import amount_in_words, find_numbers, normalize  # noqa: E402
from app.dialogue import new_state, process_turn  # noqa: E402
from app.forms import FORMS, validate_field  # noqa: E402
from app.main import app  # noqa: E402


# ---------------------------------------------------------------- number handling
@pytest.mark.parametrize("text,expected", [
    ("አምስት ሺህ ብር", "5000"),
    ("ሁለት ሺህ አምስት መቶ", "2500"),
    ("ሶስት መቶ ሃምሳ", "350"),
    ("5,000 ብር", "5000"),
    ("two thousand five hundred", "2500"),
    ("አንድ ዜሮ ዜሮ ዜሮ ሁለት", "10002"),
    ("1000 2345 6789", "100023456789"),
])
def test_number_parsing(text, expected):
    spans = find_numbers(normalize(text).split())
    assert spans and spans[0].text == expected


def test_amount_in_words():
    assert amount_in_words(2500)["am"] == "ሁለት ሺህ አምስት መቶ ብር"
    assert amount_in_words(1250.5)["en"] == "One thousand two hundred fifty birr and fifty cents"


def test_spelling_variants_normalised():
    assert normalize("ሦስት ሺሕ") == normalize("ሶስት ሺህ")


# ---------------------------------------------------------------- validation
def test_validation_rules():
    f = FORMS["TRANSFER"]
    assert validate_field(f, "account_number", "1000 2345 6789").value == "100023456789"
    assert not validate_field(f, "account_number", "123").ok
    assert not validate_field(f, "beneficiary_account", "1000234567891", {"account_number": "1000234567891"}).ok
    assert not validate_field(f, "amount", "-5").ok
    assert validate_field(f, "amount", "1,500").value == "1500.00"
    assert not validate_field(f, "account_holder", "Abebe 2").ok
    d = FORMS["DEPOSIT"]
    assert validate_field(d, "depositor_phone", "+251911234567").value == "0911234567"
    assert not validate_field(d, "depositor_phone", "0811234567").ok


# ---------------------------------------------------------------- dialogue
def run(lines):
    s = new_state()
    traces = []
    for line in lines:
        _, t = process_turn(s, line)
        traces.append(t)
    return s, traces


def test_multi_field_and_correction():
    s, _ = run(["ገንዘብ ማስገባት እፈልጋለሁ", "የሂሳብ ቁጥሬ 1000234567891 ነው አምስት ሺህ ብር", "5000 ሳይሆን 3000 ነው"])
    assert s["fields"]["account_number"] == "1000234567891"
    assert s["fields"]["amount"] == "3000.00"
    assert s["corrections"] == 1


def test_transfer_one_utterance():
    s, _ = run(["ወደ 1000987654321 ሂሳብ ለአልማዝ ታደሰ 2500 ብር ማስተላለፍ እፈልጋለሁ"])
    assert s["transaction_type"] == "TRANSFER"
    assert s["fields"] == {"beneficiary_account": "1000987654321", "amount": "2500.00", "beneficiary_name": "አልማዝ ታደሰ"}


def test_invalid_value_is_rejected_not_applied():
    s, traces = run(["I want to withdraw", "account number 123"])
    assert "account_number" not in s["fields"]
    assert traces[-1]["validation"]["rejected"]


def test_confirm_only_when_complete():
    s, traces = run(["withdraw money", "yes"])
    assert s["phase"] == "collect"
    s, _ = run(["withdraw money", "1000222333445", "Hayat Ahmed", "2000 birr", "yes"])
    assert s["phase"] == "id"


def test_cancel_and_assistance_acts():
    s, t = run(["ገንዘብ ማውጣት እፈልጋለሁ", "ሰራተኛ እርዱኝ"])
    assert t[-1]["llm"]["proposal"]["action"] == "REQUEST_ASSISTANCE"
    s, t = run(["deposit", "cancel"])
    assert s["phase"] == "cancelled"


# ---------------------------------------------------------------- API lifecycle
def _png() -> str:
    im = Image.new("RGBA", (300, 100), (255, 255, 255, 0))
    ImageDraw.Draw(im).line([(10, 50), (290, 60)], fill="black", width=4)
    buf = io.BytesIO()
    im.save(buf, "PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


def _id_image() -> bytes:
    im = Image.new("RGB", (800, 500), "#ddd5c0")
    d = ImageDraw.Draw(im)
    for i in range(0, 800, 9):
        d.line([(i, 0), (i, 500)], fill="#a89f88")
    buf = io.BytesIO()
    im.save(buf, "JPEG")
    return buf.getvalue()


def test_full_lifecycle():
    with TestClient(app) as c:
        sid = c.post("/api/kiosk/sessions", json={"language": "am"}).json()["session_id"]
        for text in ["ገንዘብ ማውጣት እፈልጋለሁ", "1000234567891", "አበበ ከበደ", "ሁለት ሺህ ብር", "አዎ"]:
            r = c.post(f"/api/kiosk/sessions/{sid}/turn", json={"text": text, "source": "typed"})
        assert r.json()["state"]["phase"] == "id"
        assert c.post(f"/api/kiosk/sessions/{sid}/id-confirm", json={"skip": True}).status_code == 422  # ID required
        ocr = c.post(f"/api/kiosk/sessions/{sid}/id-document", files={"image": ("id.jpg", _id_image(), "image/jpeg")})
        assert ocr.json()["ocr"]["quality"] in ("GOOD", "FAIR", "POOR")
        c.post(f"/api/kiosk/sessions/{sid}/id-confirm", json={"id_number": "123456789012"})
        ticket = c.post(f"/api/kiosk/sessions/{sid}/submit", json={"signature": _png()}).json()["ticket"]
        assert ticket["number"].startswith("W-")

        assert c.get("/api/staff/queue").status_code == 401
        tok = c.post("/api/auth/login", json={"username": "teller", "password": "teller123"}).json()["token"]
        h = {"Authorization": f"Bearer {tok}"}
        assert c.get("/api/manager/summary", headers=h).status_code == 403
        tid = ticket["id"]
        c.post(f"/api/staff/tickets/{tid}/call", headers=h)
        assert c.post(f"/api/staff/tickets/{tid}/complete", headers=h).status_code == 409  # not verified
        c.post(f"/api/staff/tickets/{tid}/verify", headers=h,
               json={"identity_checked": True, "account_checked": True, "signature_checked": True})
        done = c.post(f"/api/staff/tickets/{tid}/complete", headers=h).json()
        assert done["processing_status"] == "completed" and done["pdf_sha256"]
        assert c.get(f"/api/staff/records/{tid}/verify", headers=h).json()["ok"] is True
        assert c.patch(f"/api/staff/tickets/{tid}/fields", headers=h,
                       json={"field": "amount", "value": "1"}).status_code == 409  # closed records are read-only


def test_english_transfer_with_names_and_purpose():
    s, _ = run(["Transfer 2500 birr to account 1000987654321", "My account number is 1000234567891",
                "The beneficiary is Almaz Tadesse", "My name is Abebe Kebede", "House rent", "yes"])
    assert s["fields"]["beneficiary_name"] == "Almaz Tadesse"
    assert s["fields"]["account_holder"] == "Abebe Kebede"
    assert s["fields"]["purpose"] == "House rent"
    assert s["phase"] == "id"


def test_own_account_is_not_a_name():
    s, _ = run(["deposit", "1000234567891", "አበበ ከበደ", "5000 ብር", "የራሴ ሂሳብ ነው"])
    assert s["fields"]["depositor_name"] == "አበበ ከበደ"


def test_assistance_staff_form_flow():
    with TestClient(app) as c:
        sid = c.post("/api/kiosk/sessions", json={"language": "am"}).json()["session_id"]
        c.post(f"/api/kiosk/sessions/{sid}/turn", json={"text": "ገንዘብ ማስገባት እፈልጋለሁ", "source": "typed"})
        r = c.post(f"/api/kiosk/sessions/{sid}/turn", json={"text": "እርዳታ እፈልጋለሁ", "source": "typed"}).json()
        tid = r["ticket"]["id"]
        assert r["ticket"]["kind"] == "assistance"
        tok = c.post("/api/auth/login", json={"username": "teller2", "password": "teller123"}).json()["token"]
        h = {"Authorization": f"Bearer {tok}"}
        bad = c.post(f"/api/staff/tickets/{tid}/staff-form", headers=h,
                     json={"transaction_type": "DEPOSIT", "fields": {"account_number": "12"}})
        assert bad.status_code == 422
        ok = c.post(f"/api/staff/tickets/{tid}/staff-form", headers=h, json={"transaction_type": "DEPOSIT", "fields": {
            "account_number": "1000234567891", "account_holder": "Abebe Kebede", "amount": "100",
            "depositor_name": "Abebe Kebede", "depositor_phone": "0911234567"}}).json()
        assert ok["source"] == "staff" and ok["reference_draft"]["transaction_type"] == "DEPOSIT"
        c.post(f"/api/staff/tickets/{tid}/signature", headers=h, json={"signature": _png()})
        c.post(f"/api/staff/tickets/{tid}/verify", headers=h,
               json={"identity_checked": True, "account_checked": True, "signature_checked": True})
        assert c.post(f"/api/staff/tickets/{tid}/complete", headers=h).json()["processing_status"] == "completed"
