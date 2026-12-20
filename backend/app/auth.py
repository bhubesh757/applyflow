from __future__ import annotations

import hashlib
import hmac
import os
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException, Request, Response, status

from .db import now_iso, uid

SESSION_COOKIE = "applyflow_session"
SESSION_TTL_DAYS = 30
SESSION_TTL_SECONDS = SESSION_TTL_DAYS * 24 * 60 * 60


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=64)
    return f"{salt.hex()}:{derived.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    parts = str(stored_hash or "").split(":")
    if len(parts) != 2:
        return False
    try:
        salt = bytes.fromhex(parts[0])
        expected = bytes.fromhex(parts[1])
    except ValueError:
        return False
    derived = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=64)
    return hmac.compare_digest(derived, expected)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_session(conn: sqlite3.Connection, user_id: str, client_type: str = "web") -> tuple[str, str]:
    raw_token = secrets.token_urlsafe(32)
    token_hash = hash_token(raw_token)
    created_at = now_iso()
    expires_at = (datetime.now(timezone.utc) + timedelta(days=SESSION_TTL_DAYS)).isoformat().replace("+00:00", "Z")
    conn.execute(
        """
        INSERT INTO sessions (id, user_id, token_hash, client_type, expires_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (uid("sess"), user_id, token_hash, client_type, expires_at, created_at),
    )
    conn.commit()
    return raw_token, expires_at


def set_session_cookie(response: Response, token: str) -> None:
    is_secure = os.environ.get("SECURE_COOKIES") == "true"
    response.set_cookie(
        key=SESSION_COOKIE,
        value=token,
        httponly=True,
        samesite="none" if is_secure else "lax",
        secure=is_secure,
        path="/",
        max_age=SESSION_TTL_SECONDS,
    )


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(key=SESSION_COOKIE, path="/")


def extract_token(request: Request) -> str | None:
    auth_header = request.headers.get("authorization")
    if auth_header and auth_header.startswith("Bearer "):
        token = auth_header[7:].strip()
        if token:
            return token
    cookie_token = request.cookies.get(SESSION_COOKIE)
    if cookie_token and cookie_token.strip():
        return cookie_token.strip()
    return None


def get_session_user(conn: sqlite3.Connection, request: Request) -> dict[str, Any] | None:
    token = extract_token(request)
    if not token:
        return None
    row = conn.execute(
        """
        SELECT u.id, u.email, u.display_name, u.is_demo, u.created_at,
               s.id AS session_id, s.expires_at
        FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ?
        """,
        (hash_token(token),),
    ).fetchone()
    if not row:
        return None

    expires = datetime.fromisoformat(row["expires_at"].replace("Z", "+00:00"))
    if expires <= datetime.now(timezone.utc):
        conn.execute("DELETE FROM sessions WHERE id = ?", (row["session_id"],))
        conn.commit()
        return None

    return {
        "id": row["id"],
        "email": row["email"],
        "displayName": row["display_name"],
        "isDemo": bool(row["is_demo"]),
        "createdAt": row["created_at"],
        "sessionId": row["session_id"],
    }


def require_auth(request: Request) -> dict[str, Any]:
    conn: sqlite3.Connection = request.app.state.db
    user = get_session_user(conn, request)
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    return user
