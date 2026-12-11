# ቃል Kal — Conversational Banking System

A working prototype of the Group 6 AAiT final-year project. It is built for a single simulated branch. At a kiosk, customers prepare **deposit**, **withdrawal** and **account-to-account transfer** slips by speaking Amharic, typing, or tapping. Tellers then verify each form and finalise it as a signed PDF with an integrity hash. Managers see branch and AI metrics.

> **AI status:** the full pipeline (ASR → intent/dialogue-act classifier → conversational model → deterministic validator) runs end to end. The **classifier and the conversational model are demo stand-ins** built from rules. They use the same input/output contract that the fine-tuned Amharic BERT and the LoRA-adapted LLM will use, so you can swap in the trained models later without changing the app. See [Plugging in the real models](#plugging-in-the-real-models).

---

## Run it

Requirements: Python 3.11+, Node 20+, and Google Chrome (needed for Amharic speech recognition).

```bash
./run.sh            # first run installs everything, then starts API :8000 + web :5173
```

Or start the two parts separately:

```bash
# backend
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn app.main:app --port 8000

# frontend (new terminal)
cd frontend
npm install
npm run dev          # http://localhost:5173
```

To run the backend tests, from `backend/`:

```bash
env -u PYTHONPATH .venv/bin/python -m pytest -q
```

The `env -u PYTHONPATH` part keeps the system ROS packages out of the test run.

| Page | URL | Login |
|---|---|---|
| Overview | http://localhost:5173/ | — |
| Customer kiosk | http://localhost:5173/kiosk | — |
| Teller console | http://localhost:5173/staff/queue | `teller` / `teller123` (Counter 1), `teller2` / `teller123` (Counter 2) |
| Branch manager | http://localhost:5173/staff/manager | `manager` / `manager123` |
| API docs | http://localhost:8000/docs | — |

On first start, the database is filled with synthetic demo tickets. Set `SEED_DEMO=0` to start empty. To reset everything, delete `backend/banking.db` and `backend/storage/`.

## Demo walkthrough

1. Open **/kiosk** and tap **ገንዘብ ገቢ** (Deposit), or tap the mic and say «ገንዘብ ማስገባት እፈልጋለሁ».
2. Speak or type several details at once:
   «የሂሳብ ቁጥሬ 1000234567891 ነው አምስት ሺህ ብር». Both fields fill in at the same time.
3. Make a correction: «5000 ሳይሆን 3000 ነው». The amount changes and the change is counted as a correction.
4. Say «የራሴ ሂሳብ ነው». The depositor is copied from the account holder.
5. Ask a question: «ይህ ምን ማለት ነው?». The assistant explains the current field.
6. Check the read-back, then press **ትክክል ነው፣ ቀጥል** (Correct — continue). At the ID step, press **የማሳያ ካርድ ተጠቀም** (Use specimen card). This generates a fictional card, which the OCR reads exactly.
7. Sign on the form and submit. You receive a queue ticket.
8. In the **teller console**, press **Call next**, tick the three verification checks, save them, then **Complete & generate signed PDF**. Open the PDF and press **Verify integrity**.
9. Open the **AI trace** button (brain icon) on the kiosk at any time. For each turn it shows the classifier labels and scores, the proposed JSON action, what the validator accepted or rejected, and how long each stage took.

The "Try saying" chips under the chat contain sample phrases for the field being asked. Use them when Amharic speech recognition isn't available.

## What is implemented (mapped to the proposal)

| Proposal item | Where |
|---|---|
| Amharic voice + touch/typed input, push-to-talk | `frontend/src/kiosk/Conversation.tsx`, `lib/speech.ts` |
| Intent (DEPOSIT/WITHDRAWAL/TRANSFER/UNKNOWN) + dialogue act (8 labels) | `backend/app/ai/demo_classifier.py` |
| Context-aware extraction, multi-field input, corrections, one allowed structured action | `backend/app/ai/demo_llm.py` |
| Deterministic validation; models never write to the form | `backend/app/forms.py`, `backend/app/dialogue.py` |
| Amharic number words, digit-by-digit dictation, spelling variants, amount in words | `backend/app/amharic.py` |
| ID-number OCR with real image-quality flags (brightness, contrast, blur) | `backend/app/ai/demo_ocr.py` |
| Customer review, spoken read-back, electronic signature captured on the form | `FormSlip.tsx`, `SignStep.tsx`, `SignaturePad.tsx` |
| One queue for normal and assistance requests; queue status kept separate from processing status | `backend/app/main.py` (`Ticket`) |
| Assistance → teller starts a fresh staff form; the AI draft is reference only | `TicketPanel.tsx` → `StaffForm` |
| Teller review, logged corrections, verification checklist, reject with reason | `TicketPanel.tsx` |
| Read-only signed-PDF snapshot, SHA-256 integrity check, protected files | `backend/app/pdf.py`, `/api/staff/records/{id}/verify` |
| Staff auth, server-side roles (teller/manager), audit events, kiosk idle reset | `auth.py`, `Kiosk.tsx` |
| Manager summary: counts, wait/service time, assistance and correction rates, AI metrics | `Manager.tsx`, `/api/manager/summary` |
| Tests: number parsing, validation, dialogue scenarios, full API lifecycle | `backend/tests/test_core.py` |

**Privacy by design:** raw audio is never sent to the backend or stored; only the transcript is. Kiosk sessions expire after 20 minutes of inactivity, and the screen clears itself after 90 seconds idle. All data is synthetic.

## Architecture

```
 Kiosk (React)          ── text turns ──►  FastAPI
  ├ Web Speech ASR (am-ET)                  ├ dialogue.py   (orchestrates one turn)
  ├ speechSynthesis TTS                     │   ├ ai.registry.classifier            → intent + dialogue act
  ├ camera / specimen ID ── image ──►       │   ├ ai.registry.conversational_model  → ProposedAction (JSON)
  └ signature canvas     ── PNG   ──►       │   └ forms.validate_field              → accept / reject
                                            ├ ai.registry.id_ocr → ID number + quality flag
 Teller / Manager (React) ◄── REST ──►      ├ pdf.py  → signed PDF + SHA-256
                                            └ SQLite (or PostgreSQL via DATABASE_URL) + private storage/
```

## Plugging in the real models

All model access goes through `backend/app/ai/registry.py`. Each model implements a small interface defined in `backend/app/ai/base.py`:

```python
class IntentClassifier(Protocol):          # fine-tuned rasyosef/bert-small-amharic (two heads)
    def classify(self, text: str) -> ClassifierOutput: ...

class ConversationalModel(Protocol):       # LoRA-adapted Qwen3.5-2B (or the chosen checkpoint)
    def propose(self, text: str, state: dict, labels: ClassifierOutput) -> ProposedAction: ...

class IdOcr(Protocol):                     # OpenCV + Tesseract
    def read(self, image_bytes: bytes) -> OcrResult: ...
```

1. Create, for example, `ai/bert_classifier.py`. Load the checkpoint and return `Label(label, confidence, scores)` for each head.
2. Create `ai/lora_llm.py`. Build the prompt from the utterance, `state["fields"]`, `state["last_asked"]` and the classifier labels. Ask for JSON that matches `ProposedAction` (an action from `ALLOWED_ACTIONS` plus updates), then parse it. You don't need to change anything else: the validator, the responses, the UI and the trace already handle the output.
3. Change the three lines in `registry.py`.
4. For real OCR, install `tesseract-ocr` and `pytesseract`. `DemoIdOcr` detects them and uses them automatically.
5. For the backend ASR/TTS models (hohe-asr, AmhTTS), add an `/api/asr` endpoint and replace the browser adapter in `frontend/src/lib/speech.ts`. The rest of the UI only uses `start()`, `onFinal(text)` and `speak(text)`.

The demo classifier also works as the **rule/keyword baseline** that the proposal's evaluation compares the fine-tuned model against.

## Limitations (honest)

- The classifier and conversational model are rule-based stand-ins, so they understand a limited set of phrasings.
- Amharic speech recognition depends on the browser (Chrome sends audio to Google's service). Most browsers have no Amharic TTS voice; when that happens the kiosk shows the text and marks the speaker button.
- Without Tesseract, OCR numbers for real photos are synthetic. The quality flags are real, and the specimen cards are read exactly.
- The system does not move money, has no core-banking integration, and makes no claim about the legal acceptance of the electronic signature.
