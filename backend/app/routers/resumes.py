from __future__ import annotations

import json
import sqlite3
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field

from ..ai import parse_resume_text
from ..auth import require_auth
from ..db import now_iso, uid

router = APIRouter(prefix="/api/resumes", tags=["resumes"])


class CreateResumeBody(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    rawText: str = Field(min_length=1, max_length=80000)
    fileName: str | None = Field(default=None, max_length=180)
    targetRole: str | None = Field(default="", max_length=160)
    setPrimary: bool = False
    syncProfile: bool = True


class UpdateResumeBody(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=160)
    rawText: str | None = Field(default=None, min_length=1, max_length=80000)
    targetRole: str | None = Field(default=None, max_length=160)
    isPrimary: bool | None = None
    parsed: dict[str, Any] | None = None


class TailorBody(BaseModel):
    jobId: str | None = None


def _serialize_resume(row: sqlite3.Row) -> dict[str, Any]:
    try:
        parsed = json.loads(row["parsed_json"] or "{}")
    except json.JSONDecodeError:
        parsed = {}
    return {
        "id": row["id"],
        "title": row["title"],
        "isPrimary": bool(row["is_primary"]),
        "tailoredFrom": row["tailored_from"],
        "targetJobId": row["target_job_id"],
        "targetRole": row["target_role"],
        "rawText": row["raw_text"],
        "parsed": parsed,
        "fileName": row["file_name"],
        "archivedAt": row["archived_at"],
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


@router.get("")
def list_resumes(request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    rows = conn.execute(
        "SELECT * FROM resumes WHERE user_id = ? AND archived_at IS NULL ORDER BY is_primary DESC, updated_at DESC",
        (user["id"],),
    ).fetchall()
    return {"resumes": [_serialize_resume(r) for r in rows]}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_resume(body: CreateResumeBody, request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    extracted = parse_resume_text(body.rawText)
    res_id = uid("res")
    ts = now_iso()

    existing_count = conn.execute(
        "SELECT COUNT(*) AS c FROM resumes WHERE user_id = ? AND archived_at IS NULL",
        (user["id"],),
    ).fetchone()["c"]
    should_be_primary = body.setPrimary or existing_count == 0
    if should_be_primary:
        conn.execute("UPDATE resumes SET is_primary = 0 WHERE user_id = ?", (user["id"],))

    conn.execute(
        """
        INSERT INTO resumes (
          id, user_id, title, is_primary, tailored_from, target_job_id,
          target_role, raw_text, parsed_json, file_name, created_at, updated_at
        ) VALUES (?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?)
        """,
        (
            res_id, user["id"], body.title.strip(), 1 if should_be_primary else 0,
            body.targetRole or "", body.rawText, json.dumps(extracted), body.fileName, ts, ts,
        ),
    )

    if body.syncProfile:
        c = extracted["contact"]
        conn.execute(
            """
            UPDATE preferences SET
              full_name = CASE WHEN full_name = '' AND ? != '' THEN ? ELSE full_name END,
              phone = CASE WHEN phone = '' AND ? != '' THEN ? ELSE phone END,
              linkedin_url = CASE WHEN linkedin_url = '' AND ? != '' THEN ? ELSE linkedin_url END,
              github_url = CASE WHEN github_url = '' AND ? != '' THEN ? ELSE github_url END,
              years_of_experience = CASE WHEN years_of_experience = '' AND ? != '' THEN ? ELSE years_of_experience END,
              updated_at = ?
            WHERE user_id = ?
            """,
            (
                c["name"], c["name"],
                c["phone"], c["phone"],
                c["linkedinUrl"], c["linkedinUrl"],
                c["githubUrl"], c["githubUrl"],
                extracted["yearsOfExperience"], extracted["yearsOfExperience"],
                ts, user["id"],
            ),
        )
    conn.commit()
    row = conn.execute("SELECT * FROM resumes WHERE id = ?", (res_id,)).fetchone()
    return {"resume": _serialize_resume(row)}


@router.post("/{resume_id}/tailor", status_code=status.HTTP_201_CREATED)
def tailor_resume(resume_id: str, body: TailorBody, request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    source = conn.execute(
        "SELECT * FROM resumes WHERE id = ? AND user_id = ?", (resume_id, user["id"])
    ).fetchone()
    if not source:
        raise HTTPException(status_code=404, detail="Source résumé not found.")

    job = conn.execute("SELECT * FROM jobs WHERE id = ?", (body.jobId,)).fetchone() if body.jobId else None
    source_parsed = json.loads(source["parsed_json"] or "{}")
    job_skills = json.loads(job["skills_json"] or "[]") if job else []
    existing_lower = {s.lower() for s in (source_parsed.get("skills") or [])}
    matched = [s for s in job_skills if s.lower() in existing_lower]
    missing = [s for s in job_skills if s.lower() not in existing_lower]

    summary = source_parsed.get("summary") or ""
    if job:
        match_note = f" (strong match: {', '.join(matched)})" if matched else ""
        summary = f"{summary} Tailored for {job['title']} at {job['company_name']}{match_note}.".strip()

    tailored_parsed = {**source_parsed, "matchedJobSkills": matched, "missingJobSkills": missing, "summary": summary}
    new_id = uid("res")
    ts = now_iso()
    title = f"{job['company_name']} — {job['title']}" if job else f"{source['title']} (Tailored)"

    conn.execute(
        """
        INSERT INTO resumes (
          id, user_id, title, is_primary, tailored_from, target_job_id,
          target_role, raw_text, parsed_json, file_name, created_at, updated_at
        ) VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            new_id, user["id"], title, source["id"], job["id"] if job else None,
            job["title"] if job else source["target_role"], source["raw_text"],
            json.dumps(tailored_parsed), source["file_name"], ts, ts,
        ),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM resumes WHERE id = ?", (new_id,)).fetchone()
    return {"resume": _serialize_resume(row)}


@router.patch("/{resume_id}")
def update_resume(resume_id: str, body: UpdateResumeBody, request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    existing = conn.execute(
        "SELECT * FROM resumes WHERE id = ? AND user_id = ?", (resume_id, user["id"])
    ).fetchone()
    if not existing:
        raise HTTPException(status_code=404, detail="Résumé not found.")

    ts = now_iso()
    if body.isPrimary:
        conn.execute("UPDATE resumes SET is_primary = 0 WHERE user_id = ?", (user["id"],))
    raw_text = body.rawText if body.rawText is not None else existing["raw_text"]
    parsed_json = (
        json.dumps(body.parsed)
        if body.parsed is not None
        else json.dumps(parse_resume_text(body.rawText))
        if body.rawText is not None
        else existing["parsed_json"]
    )
    conn.execute(
        """
        UPDATE resumes SET title = ?, raw_text = ?, parsed_json = ?, target_role = ?, is_primary = ?, updated_at = ?
        WHERE id = ? AND user_id = ?
        """,
        (
            body.title if body.title is not None else existing["title"],
            raw_text,
            parsed_json,
            body.targetRole if body.targetRole is not None else existing["target_role"],
            1 if body.isPrimary else existing["is_primary"],
            ts,
            resume_id,
            user["id"],
        ),
    )
    conn.commit()
    updated = conn.execute("SELECT * FROM resumes WHERE id = ?", (resume_id,)).fetchone()
    return {"resume": _serialize_resume(updated)}


@router.delete("/{resume_id}")
def delete_resume(resume_id: str, request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    cur = conn.execute(
        "UPDATE resumes SET archived_at = ?, is_primary = 0 WHERE id = ? AND user_id = ?",
        (now_iso(), resume_id, user["id"]),
    )
    conn.commit()
    if cur.rowcount == 0:
        raise HTTPException(status_code=404, detail="Résumé not found.")
    return {"ok": True}
