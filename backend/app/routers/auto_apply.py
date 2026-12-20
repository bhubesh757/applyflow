from __future__ import annotations

import json
import sqlite3
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field

from ..ai import generate_form_answers, get_ai_capabilities
from ..auth import require_auth
from ..db import normalize_question, now_iso, uid

router = APIRouter(prefix="/api/auto-apply", tags=["auto-apply"])

HistoryStatus = Literal[
    "pending", "extracting", "tailoring", "filling",
    "submitting", "submitted", "declared", "failed", "needs_review",
]


class PrefsPatch(BaseModel):
    fullName: str | None = Field(default=None, max_length=120)
    email: str | None = Field(default=None, max_length=180)
    phone: str | None = Field(default=None, max_length=50)
    currentCity: str | None = Field(default=None, max_length=120)
    country: str | None = Field(default=None, max_length=80)
    linkedinUrl: str | None = Field(default=None, max_length=260)
    githubUrl: str | None = Field(default=None, max_length=260)
    portfolioUrl: str | None = Field(default=None, max_length=260)
    currentRole: str | None = Field(default=None, max_length=120)
    currentCompany: str | None = Field(default=None, max_length=120)
    yearsOfExperience: str | None = Field(default=None, max_length=40)
    highestEducation: str | None = Field(default=None, max_length=120)
    degreeMajor: str | None = Field(default=None, max_length=140)
    university: str | None = Field(default=None, max_length=160)
    graduationYear: str | None = Field(default=None, max_length=20)
    workAuthorization: str | None = Field(default=None, max_length=160)
    requiresSponsorship: str | None = Field(default=None, max_length=40)
    noticePeriod: str | None = Field(default=None, max_length=80)
    earliestStartDate: str | None = Field(default=None, max_length=80)
    currentCtc: str | None = Field(default=None, max_length=80)
    expectedCtc: str | None = Field(default=None, max_length=80)
    salaryCurrency: str | None = Field(default=None, max_length=40)
    preferredWorkType: str | None = Field(default=None, max_length=40)
    willingToRelocate: str | None = Field(default=None, max_length=40)
    reviewBeforeSubmit: bool | None = None
    autoFillOnOpen: bool | None = None
    aiProvider: Literal["auto", "local", "gemini", "openai", "anthropic"] | None = None


class HistoryCreate(BaseModel):
    jobId: str | None = None
    resumeId: str | None = None
    jobTitle: str = Field(min_length=1, max_length=200)
    company: str = Field(min_length=1, max_length=160)
    site: str = Field(min_length=1, max_length=120)
    applyUrl: str = Field(min_length=1, max_length=1000)
    applyKind: str = Field(default="ats_form", max_length=60)
    status: HistoryStatus
    fieldsTotal: int = Field(default=0, ge=0)
    fieldsFilled: int = Field(default=0, ge=0)
    needsReviewCount: int = Field(default=0, ge=0)
    durationMs: int | None = Field(default=None, ge=0)
    note: str = Field(default="", max_length=1000)


class HistoryPatch(BaseModel):
    status: HistoryStatus | None = None
    note: str | None = Field(default=None, max_length=1000)
    fieldsFilled: int | None = Field(default=None, ge=0)
    needsReviewCount: int | None = Field(default=None, ge=0)


class SavedAnswerCreate(BaseModel):
    question: str = Field(min_length=2, max_length=400)
    value: str = Field(min_length=1, max_length=4000)
    category: str = Field(default="custom", max_length=60)
    confirmed: bool = False


class SavedAnswerPatch(BaseModel):
    value: str = Field(min_length=1, max_length=4000)


class AiFillFieldModel(BaseModel):
    id: str = Field(min_length=1)
    name: str | None = None
    label: str | None = None
    placeholder: str | None = None
    ariaLabel: str | None = None
    type: str | None = None
    required: bool | None = None
    options: list[str] | None = None


class AiFillBody(BaseModel):
    resumeId: str | None = None
    jobContext: dict[str, Any] = Field(default_factory=dict)
    fields: list[AiFillFieldModel] = Field(min_length=1, max_length=80)


COL_MAP = {
    "fullName": "full_name",
    "email": "email",
    "phone": "phone",
    "currentCity": "current_city",
    "country": "country",
    "linkedinUrl": "linkedin_url",
    "githubUrl": "github_url",
    "portfolioUrl": "portfolio_url",
    "currentRole": "current_role",
    "currentCompany": "current_company",
    "yearsOfExperience": "years_of_experience",
    "highestEducation": "highest_education",
    "degreeMajor": "degree_major",
    "university": "university",
    "graduationYear": "graduation_year",
    "workAuthorization": "work_authorization",
    "requiresSponsorship": "requires_sponsorship",
    "noticePeriod": "notice_period",
    "earliestStartDate": "earliest_start_date",
    "currentCtc": "current_ctc",
    "expectedCtc": "expected_ctc",
    "salaryCurrency": "salary_currency",
    "preferredWorkType": "preferred_work_type",
    "willingToRelocate": "willing_to_relocate",
    "reviewBeforeSubmit": "review_before_submit",
    "autoFillOnOpen": "auto_fill_on_open",
    "aiProvider": "ai_provider",
}


def _serialize_prefs(row: sqlite3.Row | None) -> dict[str, Any] | None:
    if not row:
        return None
    return {
        "fullName": row["full_name"],
        "email": row["email"],
        "phone": row["phone"],
        "currentCity": row["current_city"],
        "country": row["country"],
        "linkedinUrl": row["linkedin_url"],
        "githubUrl": row["github_url"],
        "portfolioUrl": row["portfolio_url"],
        "currentRole": row["current_role"],
        "currentCompany": row["current_company"],
        "yearsOfExperience": row["years_of_experience"],
        "highestEducation": row["highest_education"],
        "degreeMajor": row["degree_major"],
        "university": row["university"],
        "graduationYear": row["graduation_year"],
        "workAuthorization": row["work_authorization"],
        "requiresSponsorship": row["requires_sponsorship"],
        "noticePeriod": row["notice_period"],
        "earliestStartDate": row["earliest_start_date"],
        "currentCtc": row["current_ctc"],
        "expectedCtc": row["expected_ctc"],
        "salaryCurrency": row["salary_currency"],
        "preferredWorkType": row["preferred_work_type"],
        "willingToRelocate": row["willing_to_relocate"],
        "reviewBeforeSubmit": bool(row["review_before_submit"]),
        "autoFillOnOpen": bool(row["auto_fill_on_open"]),
        "aiProvider": row["ai_provider"] or "auto",
        "updatedAt": row["updated_at"],
    }


def _sync_profile_facts(conn: sqlite3.Connection, user_id: str, row: sqlite3.Row) -> None:
    mapping = [
        ("work_authorization", "Work authorization", row["work_authorization"], "work_rights"),
        ("requires_sponsorship", "Requires visa sponsorship", row["requires_sponsorship"], "work_rights"),
        ("notice_period", "Notice period", row["notice_period"], "availability"),
        ("expected_ctc", "Expected compensation", row["expected_ctc"], "availability"),
        ("years_of_experience", "Total experience", f"{row['years_of_experience']} years" if row["years_of_experience"] else "", "experience"),
        ("willing_to_relocate", "Willing to relocate", row["willing_to_relocate"], "availability"),
    ]
    ts = now_iso()
    for key, label, val, cat in mapping:
        if val:
            conn.execute(
                """
                INSERT INTO facts (id, user_id, key, label, value, category, source, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, 'profile', ?)
                ON CONFLICT (user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
                """,
                (uid("fact"), user_id, key, label, val, cat, ts),
            )
    conn.commit()


@router.get("/profile")
def get_profile(request: Request, resume: str | None = None, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    prefs = conn.execute("SELECT * FROM preferences WHERE user_id = ?", (user["id"],)).fetchone()
    if resume:
        res_row = conn.execute(
            "SELECT * FROM resumes WHERE id = ? AND user_id = ? AND archived_at IS NULL",
            (resume, user["id"]),
        ).fetchone()
    else:
        res_row = conn.execute(
            "SELECT * FROM resumes WHERE user_id = ? AND archived_at IS NULL ORDER BY is_primary DESC, updated_at DESC LIMIT 1",
            (user["id"],),
        ).fetchone()

    saved = conn.execute(
        "SELECT * FROM saved_answers WHERE user_id = ? ORDER BY confirmed DESC, uses DESC",
        (user["id"],),
    ).fetchall()
    facts = conn.execute(
        "SELECT key, label, value, category, source, updated_at FROM facts WHERE user_id = ? ORDER BY category, key",
        (user["id"],),
    ).fetchall()

    return {
        "user": {"id": user["id"], "email": user["email"], "displayName": user["displayName"]},
        "preferences": _serialize_prefs(prefs),
        "resume": (
            {
                "id": res_row["id"],
                "title": res_row["title"],
                "targetRole": res_row["target_role"],
                "fileName": res_row["file_name"],
                "parsed": json.loads(res_row["parsed_json"] or "{}"),
            }
            if res_row
            else None
        ),
        "facts": [dict(f) for f in facts],
        "savedAnswers": [
            {
                "id": a["id"],
                "question": a["question"],
                "value": a["value"],
                "category": a["category"],
                "confirmed": bool(a["confirmed"]),
                "uses": a["uses"],
                "lastUsedAt": a["last_used_at"],
                "updatedAt": a["updated_at"],
            }
            for a in saved
        ],
        "ai": get_ai_capabilities(),
    }


@router.get("/history")
def get_history(request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    rows = conn.execute(
        "SELECT * FROM auto_apply_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 100",
        (user["id"],),
    ).fetchall()
    return {
        "history": [
            {
                "id": r["id"],
                "jobId": r["job_id"],
                "resumeId": r["resume_id"],
                "jobTitle": r["job_title"],
                "company": r["company"],
                "site": r["site"],
                "applyUrl": r["apply_url"],
                "applyKind": r["apply_kind"],
                "status": r["status"],
                "fieldsTotal": r["fields_total"],
                "fieldsFilled": r["fields_filled"],
                "needsReviewCount": r["needs_review_count"],
                "durationMs": r["duration_ms"],
                "note": r["note"],
                "createdAt": r["created_at"],
                "updatedAt": r["updated_at"],
            }
            for r in rows
        ]
    }


@router.post("/history", status_code=status.HTTP_201_CREATED)
def add_history(body: HistoryCreate, request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    hist_id = uid("hist")
    ts = now_iso()
    conn.execute(
        """
        INSERT INTO auto_apply_history (
          id, user_id, job_id, resume_id, job_title, company, site, apply_url, apply_kind,
          status, fields_total, fields_filled, needs_review_count, duration_ms, note, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            hist_id, user["id"], body.jobId, body.resumeId, body.jobTitle, body.company,
            body.site, body.applyUrl, body.applyKind, body.status, body.fieldsTotal,
            body.fieldsFilled, body.needsReviewCount, body.durationMs, body.note, ts, ts,
        ),
    )
    conn.commit()
    return {"id": hist_id, "status": body.status, "createdAt": ts}


@router.patch("/history/{hist_id}")
def patch_history(hist_id: str, body: HistoryPatch, request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    row = conn.execute(
        "SELECT * FROM auto_apply_history WHERE id = ? AND user_id = ?", (hist_id, user["id"])
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="History item not found.")

    conn.execute(
        """
        UPDATE auto_apply_history
        SET status = ?, note = ?, fields_filled = ?, needs_review_count = ?, updated_at = ?
        WHERE id = ? AND user_id = ?
        """,
        (
            body.status if body.status is not None else row["status"],
            body.note if body.note is not None else row["note"],
            body.fieldsFilled if body.fieldsFilled is not None else row["fields_filled"],
            body.needsReviewCount if body.needsReviewCount is not None else row["needs_review_count"],
            now_iso(),
            hist_id,
            user["id"],
        ),
    )
    conn.commit()
    return {"ok": True}


@router.get("/facts")
def get_facts(request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    rows = conn.execute(
        "SELECT id, key, label, value, category, source, updated_at FROM facts WHERE user_id = ? ORDER BY category, key",
        (user["id"],),
    ).fetchall()
    return {"facts": [dict(r) for r in rows]}


@router.get("/preferences")
def get_preferences(request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    row = conn.execute("SELECT * FROM preferences WHERE user_id = ?", (user["id"],)).fetchone()
    return {"preferences": _serialize_prefs(row), "ai": get_ai_capabilities()}


@router.patch("/preferences")
def patch_preferences(body: PrefsPatch, request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    data = body.model_dump(exclude_unset=True)
    sets: list[str] = []
    vals: list[Any] = []
    for k, col in COL_MAP.items():
        if k in data and data[k] is not None:
            sets.append(f"{col} = ?")
            vals.append((1 if data[k] else 0) if isinstance(data[k], bool) else data[k])
    sets.append("updated_at = ?")
    vals.extend([now_iso(), user["id"]])

    conn.execute(f"UPDATE preferences SET {', '.join(sets)} WHERE user_id = ?", vals)
    conn.commit()
    updated = conn.execute("SELECT * FROM preferences WHERE user_id = ?", (user["id"],)).fetchone()
    _sync_profile_facts(conn, user["id"], updated)
    return {"preferences": _serialize_prefs(updated), "ai": get_ai_capabilities()}


@router.get("/saved-answers/all")
def list_saved_answers(request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    rows = conn.execute(
        "SELECT * FROM saved_answers WHERE user_id = ? ORDER BY updated_at DESC", (user["id"],)
    ).fetchall()
    return {
        "answers": [
            {
                "id": a["id"],
                "question": a["question"],
                "value": a["value"],
                "category": a["category"],
                "confirmed": bool(a["confirmed"]),
                "uses": a["uses"],
                "lastUsedAt": a["last_used_at"],
                "updatedAt": a["updated_at"],
            }
            for a in rows
        ]
    }


@router.post("/saved-answers", status_code=status.HTTP_201_CREATED)
def create_saved_answer(body: SavedAnswerCreate, request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    norm = normalize_question(body.question)
    existing = conn.execute(
        "SELECT id FROM saved_answers WHERE user_id = ? AND normalized_key = ?", (user["id"], norm)
    ).fetchone()
    ts = now_iso()
    if existing:
        conn.execute(
            "UPDATE saved_answers SET value = ?, confirmed = ?, updated_at = ? WHERE id = ?",
            (body.value.strip(), 1 if body.confirmed else 0, ts, existing["id"]),
        )
        conn.commit()
        return {"id": existing["id"], "updated": True}

    ans_id = uid("ans")
    conn.execute(
        """
        INSERT INTO saved_answers (
          id, user_id, question, normalized_key, value, category,
          confirmed, uses, last_used_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?)
        """,
        (ans_id, user["id"], body.question.strip(), norm, body.value.strip(), body.category, 1 if body.confirmed else 0, ts, ts),
    )
    conn.commit()
    return {"id": ans_id}


@router.patch("/saved-answers/{answer_id}")
def patch_saved_answer(answer_id: str, body: SavedAnswerPatch, request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    cur = conn.execute(
        "UPDATE saved_answers SET value = ?, updated_at = ? WHERE id = ? AND user_id = ?",
        (body.value.strip(), now_iso(), answer_id, user["id"]),
    )
    conn.commit()
    if cur.rowcount == 0:
        raise HTTPException(status_code=404, detail="Saved answer not found.")
    return {"ok": True}


@router.post("/saved-answers/{answer_id}/confirm")
def confirm_saved_answer(answer_id: str, request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    cur = conn.execute(
        "UPDATE saved_answers SET confirmed = 1, updated_at = ? WHERE id = ? AND user_id = ?",
        (now_iso(), answer_id, user["id"]),
    )
    conn.commit()
    if cur.rowcount == 0:
        raise HTTPException(status_code=404, detail="Saved answer not found.")
    return {"ok": True}


@router.delete("/saved-answers/{answer_id}")
def delete_saved_answer(answer_id: str, request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    cur = conn.execute("DELETE FROM saved_answers WHERE id = ? AND user_id = ?", (answer_id, user["id"]))
    conn.commit()
    if cur.rowcount == 0:
        raise HTTPException(status_code=404, detail="Saved answer not found.")
    return {"ok": True}


@router.get("/job-answers")
def list_job_answers(request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    rows = conn.execute(
        "SELECT * FROM job_answers WHERE user_id = ? ORDER BY created_at DESC", (user["id"],)
    ).fetchall()
    return {
        "answers": [
            {
                "id": r["id"], "jobId": r["job_id"], "company": r["company"],
                "jobTitle": r["job_title"], "site": r["site"], "question": r["question"],
                "value": r["value"], "createdAt": r["created_at"],
            }
            for r in rows
        ]
    }


@router.delete("/job-answers/{answer_id}")
def delete_job_answer(answer_id: str, request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    cur = conn.execute("DELETE FROM job_answers WHERE id = ? AND user_id = ?", (answer_id, user["id"]))
    conn.commit()
    if cur.rowcount == 0:
        raise HTTPException(status_code=404, detail="Job answer not found.")
    return {"ok": True}


@router.post("/job-answers/{answer_id}/promote")
def promote_job_answer(answer_id: str, request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    row = conn.execute("SELECT * FROM job_answers WHERE id = ? AND user_id = ?", (answer_id, user["id"])).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Job answer not found.")
    ts = now_iso()
    saved_id = uid("ans")
    conn.execute(
        """
        INSERT INTO saved_answers (
          id, user_id, question, normalized_key, value, category,
          confirmed, uses, last_used_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'promoted', 1, 1, ?, ?, ?)
        """,
        (saved_id, user["id"], row["question"], normalize_question(row["question"]), row["value"], ts, ts, ts),
    )
    conn.execute("DELETE FROM job_answers WHERE id = ?", (answer_id,))
    conn.commit()
    return {"ok": True, "savedAnswerId": saved_id}


@router.get("/stand-ins")
def list_stand_ins(request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    rows = conn.execute(
        "SELECT * FROM stand_ins WHERE user_id = ? ORDER BY last_used_at DESC", (user["id"],)
    ).fetchall()
    return {
        "standIns": [
            {
                "id": r["id"], "question": r["question"], "row": r["row"],
                "answer": r["answer"], "site": r["site"], "chosenBy": r["chosen_by"],
                "uses": r["uses"], "lastUsedAt": r["last_used_at"],
            }
            for r in rows
        ]
    }


@router.delete("/stand-ins/{stand_in_id}")
def delete_stand_in(stand_in_id: str, request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    cur = conn.execute("DELETE FROM stand_ins WHERE id = ? AND user_id = ?", (stand_in_id, user["id"]))
    conn.commit()
    if cur.rowcount == 0:
        raise HTTPException(status_code=404, detail="Stand-in not found.")
    return {"ok": True}


@router.post("/stand-ins/{stand_in_id}/promote")
def promote_stand_in(stand_in_id: str, request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    row = conn.execute("SELECT * FROM stand_ins WHERE id = ? AND user_id = ?", (stand_in_id, user["id"])).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Stand-in not found.")
    ts = now_iso()
    saved_id = uid("ans")
    conn.execute(
        """
        INSERT INTO saved_answers (
          id, user_id, question, normalized_key, value, category,
          confirmed, uses, last_used_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'promoted', 1, ?, ?, ?, ?)
        """,
        (saved_id, user["id"], row["question"], normalize_question(row["question"]), row["answer"], row["uses"], ts, ts, ts),
    )
    conn.execute("DELETE FROM stand_ins WHERE id = ?", (stand_in_id,))
    conn.commit()
    return {"ok": True, "savedAnswerId": saved_id}


@router.post("/ai-fill")
async def ai_fill(body: AiFillBody, request: Request, user: dict = Depends(require_auth)) -> dict:
    conn: sqlite3.Connection = request.app.state.db
    prefs_row = conn.execute("SELECT * FROM preferences WHERE user_id = ?", (user["id"],)).fetchone()
    prefs = dict(prefs_row) if prefs_row else {}

    if body.resumeId:
        res_row = conn.execute(
            "SELECT * FROM resumes WHERE id = ? AND user_id = ? AND archived_at IS NULL",
            (body.resumeId, user["id"]),
        ).fetchone()
    else:
        res_row = conn.execute(
            "SELECT * FROM resumes WHERE user_id = ? AND archived_at IS NULL ORDER BY is_primary DESC, updated_at DESC LIMIT 1",
            (user["id"],),
        ).fetchone()

    resume_parsed = json.loads(res_row["parsed_json"] or "{}") if res_row else {}
    saved_answers = [dict(r) for r in conn.execute("SELECT * FROM saved_answers WHERE user_id = ?", (user["id"],)).fetchall()]
    stand_ins = [dict(r) for r in conn.execute("SELECT * FROM stand_ins WHERE user_id = ?", (user["id"],)).fetchall()]

    output = await generate_form_answers(
        fields=[f.model_dump() for f in body.fields],
        prefs=prefs,
        resume_parsed=resume_parsed,
        saved_answers=saved_answers,
        stand_ins=stand_ins,
        job_context=body.jobContext,
    )
    output["resumeUsed"] = {"id": res_row["id"], "title": res_row["title"]} if res_row else None
    return output
