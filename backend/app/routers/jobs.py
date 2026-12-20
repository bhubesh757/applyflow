from __future__ import annotations

import json
import sqlite3
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from ..auth import require_auth
from ..db import now_iso

router = APIRouter(prefix="/jobs", tags=["jobs"])


class ExtensionArrivalBody(BaseModel):
    version: str | None = Field(default=None, max_length=40)


class PendingApplyBody(BaseModel):
    jobId: str = Field(min_length=1, max_length=160)
    resumeId: str | None = Field(default=None, max_length=160)
    jobTitle: str | None = Field(default=None, max_length=200)
    company: str | None = Field(default=None, max_length=160)
    applyUrl: str | None = Field(default=None, max_length=1000)
    landingUrl: str | None = Field(default=None, max_length=1000)


def _serialize_job(row: sqlite3.Row, saved_set: set[str]) -> dict[str, Any]:
    return {
        "id": row["id"],
        "title": row["title"],
        "companyName": row["company_name"],
        "locations": row["locations"],
        "isRemote": bool(row["is_remote"]),
        "isHybrid": bool(row["is_hybrid"]),
        "seniority": row["seniority"],
        "roleFamily": row["role_family"],
        "applyKind": row["apply_kind"],
        "autofillTier": row["autofill_tier"],
        "salaryMin": row["salary_min"],
        "salaryMax": row["salary_max"],
        "salaryCurrency": row["salary_currency"],
        "salaryPeriod": row["salary_period"],
        "description": row["description"],
        "skills": json.loads(row["skills_json"] or "[]"),
        "applyUrl": row["apply_url"],
        "postedAt": row["posted_at"],
        "saved": row["id"] in saved_set,
    }


from pathlib import Path
from fastapi.responses import FileResponse

WEB_DIST_INDEX = Path(__file__).resolve().parent.parent.parent.parent / "web" / "dist" / "index.html"


@router.get("")
def list_jobs(
    request: Request,
    search: str | None = None,
    applyKind: str | None = None,
):
    accept = request.headers.get("accept", "")
    sec_fetch_mode = request.headers.get("sec-fetch-mode", "")
    if (sec_fetch_mode == "navigate" or ("text/html" in accept and "application/json" not in accept)) and WEB_DIST_INDEX.exists():
        return FileResponse(
            WEB_DIST_INDEX,
            headers={"Cache-Control": "no-store", "Vary": "Accept, Sec-Fetch-Mode"},
        )
    user = require_auth(request)
    conn: sqlite3.Connection = request.app.state.db
    rows = conn.execute("SELECT * FROM jobs ORDER BY posted_at DESC").fetchall()
    saved_rows = conn.execute(
        "SELECT job_id FROM saved_jobs WHERE user_id = ? AND hidden = 0", (user["id"],)
    ).fetchall()
    saved_set = {r["job_id"] for r in saved_rows}
    items = [_serialize_job(r, saved_set) for r in rows]

    if search and search.strip():
        needle = search.strip().lower()
        items = [
            j for j in items
            if needle in j["title"].lower()
            or needle in j["companyName"].lower()
            or any(needle in s.lower() for s in j["skills"])
        ]
    if applyKind and applyKind != "any":
        items = [j for j in items if j["applyKind"] == applyKind]
    from fastapi.responses import JSONResponse
    return JSONResponse(
        content={"jobs": items},
        headers={"Cache-Control": "no-store", "Vary": "Accept, Sec-Fetch-Mode"},
    )


@router.get("/extension-state")
def get_extension_state(request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    row = conn.execute("SELECT * FROM extension_state WHERE user_id = ?", (user["id"],)).fetchone()
    return {
        "installed": bool(row["installed"]) if row else False,
        "version": row["version"] if row else None,
        "lastSeenAt": row["last_seen_at"] if row else None,
        "lastArrivalAt": row["last_arrival_at"] if row else None,
    }


@router.post("/extension-arrival")
def post_extension_arrival(
    request: Request,
    body: ExtensionArrivalBody | None = None,
    user: dict = Depends(require_auth),
) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    ts = now_iso()
    version = body.version if body else None
    conn.execute(
        """
        INSERT INTO extension_state (user_id, installed, version, last_seen_at, last_arrival_at)
        VALUES (?, 1, ?, ?, ?)
        ON CONFLICT (user_id) DO UPDATE SET
          installed = 1,
          version = COALESCE(excluded.version, extension_state.version),
          last_seen_at = excluded.last_seen_at,
          last_arrival_at = excluded.last_arrival_at
        """,
        (user["id"], version, ts, ts),
    )
    conn.commit()
    return {"ok": True, "installed": True, "lastSeenAt": ts}


@router.get("/pending-apply")
def get_pending_apply(request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    row = conn.execute("SELECT * FROM pending_applies WHERE user_id = ?", (user["id"],)).fetchone()
    return {
        "pending": (
            {
                "jobId": row["job_id"],
                "resumeId": row["resume_id"],
                "jobTitle": row["job_title"],
                "company": row["company"],
                "applyUrl": row["apply_url"],
                "landingUrl": row["landing_url"],
                "createdAt": row["created_at"],
            }
            if row
            else None
        )
    }


@router.post("/pending-apply")
def set_pending_apply(body: PendingApplyBody, request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    ts = now_iso()
    conn.execute(
        """
        INSERT INTO pending_applies (user_id, job_id, resume_id, job_title, company, apply_url, landing_url, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (user_id) DO UPDATE SET
          job_id = excluded.job_id,
          resume_id = excluded.resume_id,
          job_title = excluded.job_title,
          company = excluded.company,
          apply_url = excluded.apply_url,
          landing_url = excluded.landing_url,
          created_at = excluded.created_at
        """,
        (user["id"], body.jobId, body.resumeId, body.jobTitle, body.company, body.applyUrl, body.landingUrl, ts),
    )
    conn.commit()
    return {"ok": True, "createdAt": ts}


@router.delete("/pending-apply")
def delete_pending_apply(request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    conn.execute("DELETE FROM pending_applies WHERE user_id = ?", (user["id"],))
    conn.commit()
    return {"ok": True}


@router.post("/{job_id}/save")
def save_job(job_id: str, request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    conn.execute(
        """
        INSERT INTO saved_jobs (user_id, job_id, hidden, created_at)
        VALUES (?, ?, 0, ?)
        ON CONFLICT (user_id, job_id) DO UPDATE SET hidden = 0
        """,
        (user["id"], job_id, now_iso()),
    )
    conn.commit()
    return {"ok": True}


@router.delete("/{job_id}/save")
def unsave_job(job_id: str, request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    conn.execute("DELETE FROM saved_jobs WHERE user_id = ? AND job_id = ?", (user["id"], job_id))
    conn.commit()
    return {"ok": True}


@router.get("/{job_id}")
def get_job(job_id: str, request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    row = conn.execute("SELECT * FROM jobs WHERE id = ?", (job_id,)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Job not found.")
    saved = conn.execute(
        "SELECT 1 FROM saved_jobs WHERE user_id = ? AND job_id = ? AND hidden = 0", (user["id"], job_id)
    ).fetchone()
    return {"job": _serialize_job(row, {job_id} if saved else set())}
