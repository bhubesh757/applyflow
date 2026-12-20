from __future__ import annotations

import json
import os
import re
from typing import Any

import httpx

from .db import normalize_question

KNOWN_SKILLS = [
    "JavaScript", "TypeScript", "React", "Next.js", "Vue", "Angular", "Node.js", "Express",
    "Python", "Django", "FastAPI", "Flask", "Go", "Rust", "Java", "Spring Boot", "C++", "C#",
    "SQL", "PostgreSQL", "MySQL", "SQLite", "MongoDB", "Redis", "Kafka", "GraphQL", "REST",
    "AWS", "GCP", "Azure", "Docker", "Kubernetes", "Terraform", "CI/CD", "Git", "Linux",
    "HTML", "HTML5", "CSS", "Vanilla CSS", "Tailwind", "Playwright", "Cypress", "Jest", "Vitest",
    "Chrome Extensions", "System Design", "Web Performance", "Accessibility", "WebSockets",
    "AI", "LLM", "Machine Learning", "PyTorch", "TensorFlow", "Figma", "Product Design",
]

STOP_WORDS = {
    "the", "is", "are", "a", "an", "of", "to", "in", "for", "your", "you",
    "what", "how", "do", "have", "this", "with", "please", "enter", "type",
    "select", "optional", "required",
}


def parse_resume_text(raw_text: str) -> dict[str, Any]:
    text = str(raw_text or "").replace("\r\n", "\n")
    lines = [line.strip() for line in text.split("\n") if line.strip()]

    email_match = re.search(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", text)
    phone_match = re.search(r"(?:\+\d{1,3}[\s-]?)?(?:\(?\d{3,5}\)?[\s-]?)\d{3,5}[\s-]?\d{3,5}", text)
    linkedin_match = re.search(r"(?:https?://)?(?:www\.)?linkedin\.com/in/[A-Za-z0-9_-]+", text, re.I)
    github_match = re.search(r"(?:https?://)?(?:www\.)?github\.com/[A-Za-z0-9_-]+", text, re.I)
    years_match = re.search(r"(\d+(?:\.\d+)?)\+?\s*years?\s+(?:of\s+)?(?:experience|exp)", text, re.I)

    lower = text.lower()
    found_skills: list[str] = []
    for skill in KNOWN_SKILLS:
        pattern = rf"(^|[^a-z0-9]){re.escape(skill.lower())}([^a-z0-9]|$)"
        if re.search(pattern, lower):
            found_skills.append(skill)

    bullets = [re.sub(r"^[-•*]\s+", "", line).strip() for line in lines if re.match(r"^[-•*]\s+", line)][:8]

    summary_idx = next(
        (i for i, line in enumerate(lines) if re.match(r"^(summary|about|profile|objective)$", line, re.I)),
        -1,
    )
    if summary_idx != -1:
        summary_lines = []
        for candidate in lines[summary_idx + 1 : summary_idx + 4]:
            if re.match(r"^[A-Z\s&]{4,}$", candidate):
                break
            summary_lines.append(candidate)
        summary = " ".join(summary_lines)
    else:
        summary = " ".join(lines[1:3])[:320]

    edu_line = next(
        (
            line
            for line in lines
            if re.search(r"(b\.?tech|b\.?e\.?|b\.?s\.?|m\.?tech|m\.?s\.?|mba|bachelor|master|university|institute|nit|iit)", line, re.I)
        ),
        "",
    )
    grad_year_match = re.search(r"\b(19|20)\d{2}\b", edu_line)

    li_val = ""
    if linkedin_match:
        raw_li = linkedin_match.group(0)
        li_val = raw_li if raw_li.startswith("http") else f"https://{raw_li}"

    gh_val = ""
    if github_match:
        raw_gh = github_match.group(0)
        gh_val = raw_gh if raw_gh.startswith("http") else f"https://{raw_gh}"

    return {
        "contact": {
            "name": lines[0] if lines and len(lines[0]) < 60 and "@" not in lines[0] else "",
            "email": email_match.group(0) if email_match else "",
            "phone": phone_match.group(0).strip() if phone_match else "",
            "linkedinUrl": li_val,
            "githubUrl": gh_val,
        },
        "yearsOfExperience": years_match.group(1) if years_match else "",
        "summary": summary,
        "skills": found_skills,
        "experience": (
            [{"company": "Parsed Experience", "title": "", "duration": "", "location": "", "highlights": bullets}]
            if bullets
            else []
        ),
        "education": (
            [{"school": edu_line, "degree": "", "year": grad_year_match.group(0) if grad_year_match else ""}]
            if edu_line
            else []
        ),
        "projects": [],
    }


def _token_set(text: str) -> set[str]:
    return {t for t in normalize_question(text).split(" ") if len(t) > 1 and t not in STOP_WORDS}


def _similarity(a: str, b: str) -> float:
    sa, sb = _token_set(a), _token_set(b)
    if not sa or not sb:
        return 0.0
    return len(sa & sb) / min(len(sa), len(sb))


def _fit_to_options(value: str, options: list[str] | None) -> str:
    if not options:
        return value
    target = normalize_question(value)
    for opt in options:
        if normalize_question(opt) == target:
            return opt
    for opt in options:
        no = normalize_question(opt)
        if no and (no in target or target in no):
            return opt
    best_opt = value
    best_score = 0.0
    for opt in options:
        sc = _similarity(value, opt)
        if sc > best_score:
            best_score = sc
            best_opt = opt
    return best_opt if best_score >= 0.45 else value


def _match_profile_field(label_text: str, prefs: dict[str, Any]) -> dict[str, Any] | None:
    q = normalize_question(label_text)
    if not q:
        return None
    full_name = str(prefs.get("full_name") or "")
    name_parts = full_name.split()
    first_name = name_parts[0] if name_parts else ""
    last_name = " ".join(name_parts[1:]) if len(name_parts) > 1 else ""

    rules = [
        ("full_name", r"\b(full name|your name|candidate name|applicant name|^name$)\b", full_name, 0.99),
        ("first_name", r"\b(first name|given name|fname)\b", first_name, 0.98),
        ("last_name", r"\b(last name|surname|family name|lname)\b", last_name, 0.98),
        ("email", r"\b(email|e mail|mail address)\b", prefs.get("email", ""), 0.99),
        ("phone", r"\b(phone|mobile|telephone|contact number|whatsapp)\b", prefs.get("phone", ""), 0.97),
        ("current_city", r"\b(current city|city|current location|^location$|address)\b", prefs.get("current_city", ""), 0.93),
        ("country", r"\b(country|nation)\b", prefs.get("country", ""), 0.95),
        ("linkedin_url", r"\b(linkedin|linked in)\b", prefs.get("linkedin_url", ""), 0.99),
        ("github_url", r"\b(github|git hub)\b", prefs.get("github_url", ""), 0.98),
        ("portfolio_url", r"\b(portfolio|website|personal site|blog|url)\b", prefs.get("portfolio_url", ""), 0.92),
        ("current_company", r"\b(current company|current employer|organization|present company)\b", prefs.get("current_company", ""), 0.94),
        ("current_role", r"\b(current role|current title|job title|designation|headline)\b", prefs.get("current_role", ""), 0.92),
        ("years_of_experience", r"\b(years of experience|total experience|overall experience|yoe|experience in years)\b", prefs.get("years_of_experience", ""), 0.95),
        ("highest_education", r"\b(highest education|degree|qualification)\b", prefs.get("highest_education", ""), 0.90),
        ("degree_major", r"\b(major|discipline|specialization|field of study|branch)\b", prefs.get("degree_major", ""), 0.88),
        ("university", r"\b(university|college|school|institute|alma mater)\b", prefs.get("university", ""), 0.93),
        ("graduation_year", r"\b(graduation year|year of graduation|passing year|grad year)\b", prefs.get("graduation_year", ""), 0.92),
        ("requires_sponsorship", r"\b(sponsor|sponsorship|visa sponsorship|require visa)\b", prefs.get("requires_sponsorship", ""), 0.94),
        ("work_authorization", r"\b(authorized to work|work authorization|legally authorized|right to work|work permit)\b", prefs.get("work_authorization", ""), 0.93),
        ("notice_period", r"\b(notice period|notice|serving notice)\b", prefs.get("notice_period", ""), 0.95),
        ("earliest_start_date", r"\b(start date|earliest start|when can you start|join date|availability|available to join)\b", prefs.get("earliest_start_date", ""), 0.90),
        ("current_ctc", r"\b(current ctc|current salary|current compensation|current package)\b", prefs.get("current_ctc", ""), 0.94),
        ("expected_ctc", r"\b(expected ctc|expected salary|salary expectation|desired salary|compensation expectation)\b", prefs.get("expected_ctc", ""), 0.94),
        ("willing_to_relocate", r"\b(relocate|relocation|willing to move)\b", prefs.get("willing_to_relocate", ""), 0.92),
        ("preferred_work_type", r"\b(work arrangement|work type|work mode|remote|hybrid|onsite|on site)\b", prefs.get("preferred_work_type", ""), 0.86),
    ]
    for key, pattern, value, conf in rules:
        if re.search(pattern, q) and value:
            return {"value": str(value), "confidence": conf, "source": f"profile:{key}", "needsReview": False}
    return None


def _draft_open_ended(
    label: str, resume_parsed: dict[str, Any], prefs: dict[str, Any], job_context: dict[str, Any]
) -> dict[str, Any] | None:
    q = normalize_question(label)
    company = job_context.get("company") or "your team"
    role = job_context.get("jobTitle") or prefs.get("current_role") or "this role"
    skills = resume_parsed.get("skills") or []
    skills_str = ", ".join(skills[:5])
    exp_list = resume_parsed.get("experience") or []
    highlights = exp_list[0].get("highlights", []) if exp_list else []
    top_highlight = highlights[0] if highlights else (resume_parsed.get("summary") or "")

    if re.search(r"\b(why|interest|excites|motivat|join|apply)\b", q):
        years = prefs.get("years_of_experience") or "recent"
        current_co = prefs.get("current_company") or "my team"
        return {
            "value": (
                f"I'm excited about the {role} opportunity at {company} because it directly aligns with my "
                f"{years} years of hands-on experience in {skills_str or 'software engineering'}. "
                f"In my current role at {current_co}, {top_highlight.rstrip('.')}. "
                f"I'd love to bring that focus on execution and quality to {company}."
            ),
            "confidence": 0.72,
            "source": "ai:grounded_draft",
            "needsReview": True,
            "rationale": "Drafted from your résumé summary, top skills, and target job context.",
        }

    if re.search(r"\b(about yourself|tell us|summary|cover letter|bio|pitch)\b", q):
        summary = resume_parsed.get("summary") or (
            f"I am a {prefs.get('current_role') or 'software engineer'} working with {skills_str}. {top_highlight}".strip()
        )
        return {
            "value": summary,
            "confidence": 0.74,
            "source": "ai:grounded_draft",
            "needsReview": True,
            "rationale": "Pulled from your résumé summary.",
        }

    if re.search(r"\b(project|proud|achievement|challenge|impact)\b", q):
        projects = resume_parsed.get("projects") or []
        body = f"{projects[0]['name']}: {projects[0]['description']} Previously, {top_highlight}" if projects else top_highlight
        return {
            "value": body,
            "confidence": 0.68,
            "source": "ai:grounded_draft",
            "needsReview": True,
            "rationale": "Built from your résumé highlights and projects.",
        }

    if re.search(r"\b(skill|tech stack|tools|languages|frameworks)\b", q) and skills:
        return {
            "value": ", ".join(skills),
            "confidence": 0.85,
            "source": "resume:skills",
            "needsReview": False,
            "rationale": "Extracted from your résumé skills list.",
        }
    return None


def get_available_ai_provider(preferred: str = "auto") -> str:
    has_gemini = bool(os.environ.get("GEMINI_API_KEY"))
    has_openai = bool(os.environ.get("OPENAI_API_KEY"))
    has_anthropic = bool(os.environ.get("ANTHROPIC_API_KEY"))

    if preferred == "gemini" and has_gemini:
        return "gemini"
    if preferred == "openai" and has_openai:
        return "openai"
    if preferred == "anthropic" and has_anthropic:
        return "anthropic"
    if preferred == "local":
        return "local"
    if has_gemini:
        return "gemini"
    if has_openai:
        return "openai"
    if has_anthropic:
        return "anthropic"
    return "local"


def get_ai_capabilities() -> dict[str, Any]:
    return {
        "configuredProviders": {
            "gemini": bool(os.environ.get("GEMINI_API_KEY")),
            "openai": bool(os.environ.get("OPENAI_API_KEY")),
            "anthropic": bool(os.environ.get("ANTHROPIC_API_KEY")),
            "local": True,
        },
        "activeDefault": get_available_ai_provider("auto"),
    }


async def _call_external_llm(
    provider: str,
    fields: list[dict[str, Any]],
    prefs: dict[str, Any],
    resume_parsed: dict[str, Any],
    saved_answers: list[dict[str, Any]],
    job_context: dict[str, Any],
) -> dict[str, Any]:
    system_prompt = (
        "You are ApplyFlow AI. Fill job application form fields ONLY from the provided candidate profile, "
        "résumé, and saved answers. NEVER invent facts, salaries, visas, dates, or degrees. Return strict JSON: "
        '{"answers": [{"id": "...", "value": "...", "confidence": 0.0-1.0, "needsReview": true|false, "rationale": "..."}]}. '
        "Mark open-ended answers or uncertain guesses with needsReview: true and leave value empty if unknown."
    )
    user_payload = json.dumps(
        {
            "job": job_context,
            "profile": prefs,
            "resume": resume_parsed,
            "savedAnswers": [{"question": a["question"], "answer": a["value"]} for a in saved_answers],
            "fields": fields,
        }
    )

    async with httpx.AsyncClient(timeout=25.0) as client:
        if provider == "gemini":
            model = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")
            resp = await client.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                params={"key": os.environ["GEMINI_API_KEY"]},
                json={
                    "systemInstruction": {"parts": [{"text": system_prompt}]},
                    "contents": [{"role": "user", "parts": [{"text": user_payload}]}],
                    "generationConfig": {"responseMimeType": "application/json", "temperature": 0.2},
                },
            )
            resp.raise_for_status()
            raw = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
            return json.loads(raw)

        if provider == "openai":
            model = os.environ.get("OPENAI_MODEL", "gpt-4o-mini")
            resp = await client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {os.environ['OPENAI_API_KEY']}"},
                json={
                    "model": model,
                    "temperature": 0.2,
                    "response_format": {"type": "json_object"},
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_payload},
                    ],
                },
            )
            resp.raise_for_status()
            return json.loads(resp.json()["choices"][0]["message"]["content"])

        if provider == "anthropic":
            model = os.environ.get("ANTHROPIC_MODEL", "claude-sonnet-4-20250514")
            resp = await client.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "x-api-key": os.environ["ANTHROPIC_API_KEY"],
                    "anthropic-version": "2023-06-01",
                },
                json={
                    "model": model,
                    "max_tokens": 2048,
                    "system": system_prompt,
                    "messages": [{"role": "user", "content": user_payload}],
                },
            )
            resp.raise_for_status()
            raw = resp.json()["content"][0]["text"]
            match = re.search(r"\{[\s\S]*\}", raw)
            return json.loads(match.group(0) if match else "{}")

    return {}


async def generate_form_answers(
    fields: list[dict[str, Any]],
    prefs: dict[str, Any],
    resume_parsed: dict[str, Any],
    saved_answers: list[dict[str, Any]],
    stand_ins: list[dict[str, Any]],
    job_context: dict[str, Any],
) -> dict[str, Any]:
    provider = get_available_ai_provider(str(prefs.get("ai_provider") or "auto"))
    results: list[dict[str, Any]] = []
    unresolved: list[dict[str, Any]] = []

    for field in fields:
        label = " ".join(
            part for part in [field.get("label"), field.get("name"), field.get("placeholder"), field.get("ariaLabel")] if part
        )
        display_label = field.get("label") or field.get("name") or field["id"]
        options = field.get("options") or None

        if field.get("type") == "file":
            results.append(
                {
                    "id": field["id"],
                    "label": display_label or "Resume upload",
                    "value": "",
                    "confidence": 1.0,
                    "source": "resume:file",
                    "needsReview": True,
                    "rationale": "Attach your selected résumé PDF directly (browsers restrict silent file-input writes).",
                }
            )
            continue

        best_saved = None
        best_saved_score = 0.0
        for ans in saved_answers:
            sc = _similarity(label, ans["question"])
            if sc > best_saved_score:
                best_saved_score = sc
                best_saved = ans
        if best_saved and best_saved_score >= 0.72:
            results.append(
                {
                    "id": field["id"],
                    "label": display_label,
                    "value": _fit_to_options(best_saved["value"], options),
                    "confidence": min(0.98, 0.75 + best_saved_score * 0.23),
                    "source": f"saved_answer:{best_saved['id']}",
                    "needsReview": (not bool(best_saved["confirmed"])) or best_saved_score < 0.85,
                    "rationale": f'Matched remembered answer "{best_saved["question"]}" ({round(best_saved_score * 100)}% overlap).',
                }
            )
            continue

        profile_hit = _match_profile_field(label, prefs)
        if profile_hit:
            results.append(
                {
                    "id": field["id"],
                    "label": display_label,
                    "value": _fit_to_options(profile_hit["value"], options),
                    "confidence": profile_hit["confidence"],
                    "source": profile_hit["source"],
                    "needsReview": profile_hit["needsReview"],
                    "rationale": f"Mapped from saved profile ({profile_hit['source'].replace('profile:', '')}).",
                }
            )
            continue

        best_stand_in = None
        best_stand_in_score = 0.0
        for st in stand_ins:
            sc = _similarity(label, st["question"])
            if sc > best_stand_in_score:
                best_stand_in_score = sc
                best_stand_in = st
        if best_stand_in and best_stand_in_score >= 0.55:
            results.append(
                {
                    "id": field["id"],
                    "label": display_label,
                    "value": _fit_to_options(best_stand_in["answer"], options),
                    "confidence": min(0.84, 0.5 + best_stand_in_score * 0.34),
                    "source": f"stand_in:{best_stand_in['id']}",
                    "needsReview": True,
                    "rationale": f"Closest answer from {best_stand_in['site']} — review or promote to your saved answers.",
                }
            )
            continue

        unresolved.append(field)

    used_provider = "local-grounded"
    if unresolved and provider != "local":
        try:
            llm_out = await _call_external_llm(provider, unresolved, prefs, resume_parsed, saved_answers, job_context)
            by_id = {a["id"]: a for a in llm_out.get("answers", []) if isinstance(a, dict) and "id" in a}
            for f in unresolved:
                hit = by_id.get(f["id"])
                display_label = f.get("label") or f.get("name") or f["id"]
                if hit and isinstance(hit.get("value"), str) and hit["value"].strip():
                    results.append(
                        {
                            "id": f["id"],
                            "label": display_label,
                            "value": _fit_to_options(hit["value"].strip(), f.get("options")),
                            "confidence": float(hit.get("confidence", 0.72)),
                            "source": f"ai:{provider}",
                            "needsReview": hit.get("needsReview", True) is not False,
                            "rationale": hit.get("rationale") or f"Generated by {provider} using your résumé and saved profile.",
                        }
                    )
                else:
                    results.append(
                        {
                            "id": f["id"],
                            "label": display_label,
                            "value": "",
                            "confidence": 0.0,
                            "source": "missing",
                            "needsReview": True,
                            "rationale": "Not found in your résumé or saved answers — fill manually and save for next time.",
                        }
                    )
            used_provider = provider
        except Exception:
            for f in unresolved:
                label = " ".join(p for p in [f.get("label"), f.get("name"), f.get("placeholder")] if p)
                display_label = f.get("label") or f.get("name") or f["id"]
                draft = _draft_open_ended(label, resume_parsed, prefs, job_context)
                results.append(
                    {"id": f["id"], "label": display_label, **draft}
                    if draft
                    else {
                        "id": f["id"],
                        "label": display_label,
                        "value": "",
                        "confidence": 0.0,
                        "source": "missing",
                        "needsReview": True,
                        "rationale": "No matching answer on file. Fill manually and save for future forms.",
                    }
                )
    else:
        for f in unresolved:
            label = " ".join(p for p in [f.get("label"), f.get("name"), f.get("placeholder")] if p)
            display_label = f.get("label") or f.get("name") or f["id"]
            draft = _draft_open_ended(label, resume_parsed, prefs, job_context)
            results.append(
                {"id": f["id"], "label": display_label, **draft}
                if draft
                else {
                    "id": f["id"],
                    "label": display_label,
                    "value": "",
                    "confidence": 0.0,
                    "source": "missing",
                    "needsReview": True,
                    "rationale": "No matching answer on file. Fill manually and save for future forms.",
                }
            )

    return {
        "provider": used_provider,
        "answers": results,
        "stats": {
            "total": len(fields),
            "filled": sum(1 for r in results if str(r.get("value", "")).strip()),
            "needsReview": sum(1 for r in results if r.get("needsReview")),
        },
    }
