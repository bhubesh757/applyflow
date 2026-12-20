from __future__ import annotations

import os
import sqlite3
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, EmailStr, Field

from ..ai import get_ai_capabilities
from ..auth import (
    clear_session_cookie,
    create_session,
    extract_token,
    get_session_user,
    hash_password,
    hash_token,
    require_auth,
    set_session_cookie,
    verify_password,
)
from ..db import now_iso, seed_demo_user_data, uid

router = APIRouter(prefix="/api/auth", tags=["auth"])


class RegisterBody(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)
    displayName: str = Field(min_length=1, max_length=100)


class LoginBody(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1)
    clientType: Literal["web", "extension"] | None = None


@router.get("/enabled-providers")
def enabled_providers() -> dict:
    return {
        "email": True,
        "demo": os.environ.get("ALLOW_DEMO_LOGIN") != "false",
        "oauth": [],
        "ai": get_ai_capabilities(),
    }


@router.get("/get-session")
def get_session(request: Request) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    user = get_session_user(conn, request)
    if not user:
        return {"session": None, "user": None}
    return {
        "session": {"id": user["sessionId"]},
        "user": {
            "id": user["id"],
            "email": user["email"],
            "displayName": user["displayName"],
            "isDemo": user["isDemo"],
        },
    }


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(body: RegisterBody, request: Request, response: Response) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    email = str(body.email).strip().lower()
    display_name = body.displayName.strip()

    if conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone():
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    user_id = uid("usr")
    ts = now_iso()
    conn.execute(
        "INSERT INTO users (id, email, display_name, password_hash, is_demo, created_at) VALUES (?, ?, ?, ?, 0, ?)",
        (user_id, email, display_name, hash_password(body.password), ts),
    )
    conn.execute(
        "INSERT INTO preferences (user_id, full_name, email, updated_at) VALUES (?, ?, ?, ?)",
        (user_id, display_name, email, ts),
    )
    conn.execute(
        "INSERT INTO extension_state (user_id, installed, version, last_seen_at, last_arrival_at) VALUES (?, 0, NULL, NULL, NULL)",
        (user_id,),
    )
    conn.commit()

    token, _ = create_session(conn, user_id, "web")
    set_session_cookie(response, token)
    return {"user": {"id": user_id, "email": email, "displayName": display_name, "isDemo": False}, "token": token}


@router.post("/login")
def login(body: LoginBody, request: Request, response: Response) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    email = str(body.email).strip().lower()
    row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    if not row or not verify_password(body.password, row["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    token, _ = create_session(conn, row["id"], body.clientType or "web")
    set_session_cookie(response, token)
    return {
        "user": {
            "id": row["id"],
            "email": row["email"],
            "displayName": row["display_name"],
            "isDemo": bool(row["is_demo"]),
        },
        "token": token,
    }


@router.post("/demo")
def demo_login(request: Request, response: Response) -> dict:
    if os.environ.get("ALLOW_DEMO_LOGIN") == "false":
        raise HTTPException(status_code=403, detail="Demo login is disabled.")
    conn: sqlite3.Connection = request.app.state.db
    email = "kavya.menon@applyflow.local"
    row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    if not row:
        user_id = uid("usr")
        ts = now_iso()
        conn.execute(
            "INSERT INTO users (id, email, display_name, password_hash, is_demo, created_at) VALUES (?, ?, ?, ?, 1, ?)",
            (user_id, email, "Kavya Menon", hash_password("ApplyFlowDemo!2026"), ts),
        )
        conn.commit()
        seed_demo_user_data(conn, user_id, email, "Kavya Menon")
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    else:
        seed_demo_user_data(conn, row["id"], row["email"], row["display_name"])

    token, _ = create_session(conn, row["id"], "web")
    set_session_cookie(response, token)
    return {
        "user": {"id": row["id"], "email": row["email"], "displayName": row["display_name"], "isDemo": True},
        "token": token,
    }


@router.post("/extension-token")
def issue_extension_token(request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    token, expires_at = create_session(conn, user["id"], "extension")
    return {
        "token": token,
        "expiresAt": expires_at,
        "user": {"id": user["id"], "email": user["email"], "displayName": user["displayName"]},
    }


@router.post("/logout")
def logout(request: Request, response: Response) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    token = extract_token(request)
    if token:
        conn.execute("DELETE FROM sessions WHERE token_hash = ?", (hash_token(token),))
        conn.commit()
    clear_session_cookie(response)
    return {"ok": True}
