"""Database models (SQLAlchemy). SQLite by default; set DATABASE_URL for PostgreSQL."""
from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text, create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

BASE_DIR = Path(__file__).resolve().parent.parent
STORAGE_DIR = Path(os.environ.get("STORAGE_DIR", BASE_DIR / "storage"))
for _sub in ("ids", "signatures", "records"):
    (STORAGE_DIR / _sub).mkdir(parents=True, exist_ok=True)
DATABASE_URL = os.environ.get("DATABASE_URL", f"sqlite:///{BASE_DIR / 'banking.db'}")

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {},
)
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


def now() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return uuid.uuid4().hex


class Base(DeclarativeBase):
    pass


class JsonMixin:
    @staticmethod
    def _load(raw: str | None, default):
        return json.loads(raw) if raw else default


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    username: Mapped[str] = mapped_column(String(50), unique=True)
    full_name: Mapped[str] = mapped_column(String(100))
    role: Mapped[str] = mapped_column(String(20))  # teller | manager
    counter: Mapped[str | None] = mapped_column(String(20), nullable=True)
    password_hash: Mapped[str] = mapped_column(String(200))


class AuthToken(Base):
    __tablename__ = "auth_tokens"
    token: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class KioskSession(Base, JsonMixin):
    __tablename__ = "kiosk_sessions"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    status: Mapped[str] = mapped_column(String(20), default="active")  # active|submitted|cancelled|expired
    state_json: Mapped[str] = mapped_column(Text, default="{}")

    @property
    def state(self) -> dict:
        return self._load(self.state_json, {})

    @state.setter
    def state(self, value: dict) -> None:
        self.state_json = json.dumps(value, ensure_ascii=False)


class Ticket(Base, JsonMixin):
    __tablename__ = "tickets"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    number: Mapped[str] = mapped_column(String(10), index=True)
    kind: Mapped[str] = mapped_column(String(12))  # normal | assistance
    source: Mapped[str] = mapped_column(String(12), default="kiosk")  # kiosk | staff
    transaction_type: Mapped[str | None] = mapped_column(String(12), nullable=True)
    session_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    # Queue status and processing status are deliberately separate.
    queue_status: Mapped[str] = mapped_column(String(12), default="waiting")  # waiting|called|serving|done
    processing_status: Mapped[str] = mapped_column(String(16), default="pending_review")
    # pending_review | verified | completed | rejected | cancelled
    fields_json: Mapped[str] = mapped_column(Text, default="{}")
    verification_json: Mapped[str] = mapped_column(Text, default="{}")
    id_number: Mapped[str | None] = mapped_column(String(40), nullable=True)
    id_quality_json: Mapped[str] = mapped_column(Text, default="{}")
    id_image_path: Mapped[str | None] = mapped_column(String(200), nullable=True)
    signature_path: Mapped[str | None] = mapped_column(String(200), nullable=True)
    pdf_path: Mapped[str | None] = mapped_column(String(200), nullable=True)
    pdf_sha256: Mapped[str | None] = mapped_column(String(64), nullable=True)
    data_sha256: Mapped[str | None] = mapped_column(String(64), nullable=True)
    correction_count: Mapped[int] = mapped_column(Integer, default=0)
    turn_count: Mapped[int] = mapped_column(Integer, default=0)
    teller_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    reject_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    called_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    @property
    def fields(self) -> dict:
        return self._load(self.fields_json, {})

    @fields.setter
    def fields(self, value: dict) -> None:
        self.fields_json = json.dumps(value, ensure_ascii=False)

    @property
    def verification(self) -> dict:
        return self._load(self.verification_json, {})

    @verification.setter
    def verification(self, value: dict) -> None:
        self.verification_json = json.dumps(value, ensure_ascii=False)

    @property
    def id_quality(self) -> dict:
        return self._load(self.id_quality_json, {})

    @id_quality.setter
    def id_quality(self, value: dict) -> None:
        self.id_quality_json = json.dumps(value, ensure_ascii=False)


class AuditEvent(Base):
    __tablename__ = "audit_events"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    actor: Mapped[str] = mapped_column(String(60))
    action: Mapped[str] = mapped_column(String(60))
    ticket_id: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)
    details_json: Mapped[str] = mapped_column(Text, default="{}")


class AiTurn(Base):
    """One conversational turn, kept for research metrics (no raw audio is ever stored)."""
    __tablename__ = "ai_turns"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    session_id: Mapped[str] = mapped_column(String(32), index=True)
    source: Mapped[str] = mapped_column(String(10))  # voice | typed | chip
    intent: Mapped[str] = mapped_column(String(16))
    dialogue_act: Mapped[str] = mapped_column(String(32))
    action: Mapped[str] = mapped_column(String(32))
    accepted: Mapped[int] = mapped_column(Integer, default=0)
    rejected: Mapped[int] = mapped_column(Integer, default=0)
    latency_ms: Mapped[float] = mapped_column(Float, default=0)


def init_db() -> None:
    Base.metadata.create_all(engine)
