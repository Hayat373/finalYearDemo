"""Staff authentication (token based) and role checks."""
from __future__ import annotations

import hashlib
import hmac
import os
import secrets
from datetime import timedelta

from fastapi import Depends, Header, HTTPException
from sqlalchemy.orm import Session

from .db import AuthToken, SessionLocal, User, now

TOKEN_TTL = timedelta(hours=10)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def hash_password(password: str, salt: bytes | None = None) -> str:
    salt = salt or os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 200_000)
    return f"{salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    salt_hex, digest_hex = stored.split("$")
    return hmac.compare_digest(hash_password(password, bytes.fromhex(salt_hex)), stored)


def issue_token(db: Session, user: User) -> str:
    token = secrets.token_urlsafe(32)
    db.add(AuthToken(token=token, user_id=user.id, expires_at=now() + TOKEN_TTL))
    db.commit()
    return token


def current_user(authorization: str | None = Header(default=None), token: str | None = None,
                 db: Session = Depends(get_db)) -> User:
    raw = token
    if authorization and authorization.lower().startswith("bearer "):
        raw = authorization[7:]
    if not raw:
        raise HTTPException(401, "Not authenticated")
    row = db.get(AuthToken, raw)
    if not row or row.expires_at.replace(tzinfo=now().tzinfo) < now():
        raise HTTPException(401, "Session expired")
    user = db.get(User, row.user_id)
    if not user:
        raise HTTPException(401, "Unknown user")
    return user


def require_role(*roles: str):
    def dep(user: User = Depends(current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(403, "Not permitted for your role")
        return user

    return dep


def seed_users(db: Session) -> None:
    if db.query(User).count():
        return
    db.add_all([
        User(username="teller", full_name="Selam Tesfaye", role="teller", counter="Counter 1",
             password_hash=hash_password("teller123")),
        User(username="teller2", full_name="Dawit Bekele", role="teller", counter="Counter 2",
             password_hash=hash_password("teller123")),
        User(username="manager", full_name="Meron Alemu", role="manager", counter=None,
             password_hash=hash_password("manager123")),
    ])
    db.commit()
