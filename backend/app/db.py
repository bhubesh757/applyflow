from __future__ import annotations

import json
import os
import re
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

DEFAULT_DB_PATH = Path(__file__).resolve().parent.parent / "data" / "applyflow.sqlite"


def uid(prefix: str = "id") -> str:
    return f"{prefix}_{secrets.token_hex(10)}"


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def normalize_question(q: str) -> str:
    cleaned = re.sub(r"[^a-z0-9\s]", " ", str(q or "").lower())
    return re.sub(r"\s+", " ", cleaned).strip()


def connect_db(db_path: str | Path | None = None) -> sqlite3.Connection:
    target = str(db_path or os.environ.get("DB_PATH") or DEFAULT_DB_PATH)
    if target != ":memory:":
        Path(target).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(target, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    if target != ":memory:":
        conn.execute("PRAGMA journal_mode = WAL;")
    init_schema(conn)
    seed_jobs(conn)
    return conn


def init_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          email TEXT NOT NULL UNIQUE,
          display_name TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          is_demo INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sessions (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          token_hash TEXT NOT NULL UNIQUE,
          client_type TEXT NOT NULL DEFAULT 'web',
          expires_at TEXT NOT NULL,
          created_at TEXT NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS resumes (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          title TEXT NOT NULL,
          is_primary INTEGER NOT NULL DEFAULT 0,
          tailored_from TEXT,
          target_job_id TEXT,
          target_role TEXT,
          raw_text TEXT NOT NULL DEFAULT '',
          parsed_json TEXT NOT NULL,
          file_name TEXT,
          archived_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS preferences (
          user_id TEXT PRIMARY KEY,
          full_name TEXT NOT NULL DEFAULT '',
          email TEXT NOT NULL DEFAULT '',
          phone TEXT NOT NULL DEFAULT '',
          current_city TEXT NOT NULL DEFAULT '',
          country TEXT NOT NULL DEFAULT 'India',
          linkedin_url TEXT NOT NULL DEFAULT '',
          github_url TEXT NOT NULL DEFAULT '',
          portfolio_url TEXT NOT NULL DEFAULT '',
          current_role TEXT NOT NULL DEFAULT '',
          current_company TEXT NOT NULL DEFAULT '',
          years_of_experience TEXT NOT NULL DEFAULT '',
          highest_education TEXT NOT NULL DEFAULT '',
          degree_major TEXT NOT NULL DEFAULT '',
          university TEXT NOT NULL DEFAULT '',
          graduation_year TEXT NOT NULL DEFAULT '',
          work_authorization TEXT NOT NULL DEFAULT '',
          requires_sponsorship TEXT NOT NULL DEFAULT 'No',
          notice_period TEXT NOT NULL DEFAULT '',
          earliest_start_date TEXT NOT NULL DEFAULT '',
          current_ctc TEXT NOT NULL DEFAULT '',
          expected_ctc TEXT NOT NULL DEFAULT '',
          salary_currency TEXT NOT NULL DEFAULT 'INR (LPA)',
          preferred_work_type TEXT NOT NULL DEFAULT 'Hybrid',
          willing_to_relocate TEXT NOT NULL DEFAULT 'Yes',
          review_before_submit INTEGER NOT NULL DEFAULT 1,
          auto_fill_on_open INTEGER NOT NULL DEFAULT 0,
          ai_provider TEXT NOT NULL DEFAULT 'auto',
          updated_at TEXT NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS facts (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          key TEXT NOT NULL,
          label TEXT NOT NULL,
          value TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'general',
          source TEXT NOT NULL DEFAULT 'user',
          updated_at TEXT NOT NULL,
          UNIQUE (user_id, key),
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS saved_answers (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          question TEXT NOT NULL,
          normalized_key TEXT NOT NULL,
          value TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'custom',
          confirmed INTEGER NOT NULL DEFAULT 0,
          uses INTEGER NOT NULL DEFAULT 0,
          last_used_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS job_answers (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          job_id TEXT NOT NULL,
          company TEXT NOT NULL DEFAULT '',
          job_title TEXT NOT NULL DEFAULT '',
          site TEXT NOT NULL DEFAULT '',
          question TEXT NOT NULL,
          value TEXT NOT NULL,
          created_at TEXT NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS stand_ins (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          question TEXT NOT NULL,
          row TEXT NOT NULL,
          answer TEXT NOT NULL,
          site TEXT NOT NULL,
          chosen_by TEXT NOT NULL DEFAULT 'us',
          uses INTEGER NOT NULL DEFAULT 1,
          last_used_at TEXT NOT NULL,
          created_at TEXT NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS auto_apply_history (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          job_id TEXT,
          resume_id TEXT,
          job_title TEXT NOT NULL,
          company TEXT NOT NULL,
          site TEXT NOT NULL,
          apply_url TEXT NOT NULL,
          apply_kind TEXT NOT NULL DEFAULT 'ats_form',
          status TEXT NOT NULL,
          fields_total INTEGER NOT NULL DEFAULT 0,
          fields_filled INTEGER NOT NULL DEFAULT 0,
          needs_review_count INTEGER NOT NULL DEFAULT 0,
          duration_ms INTEGER,
          note TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS pending_applies (
          user_id TEXT PRIMARY KEY,
          job_id TEXT NOT NULL,
          resume_id TEXT,
          job_title TEXT,
          company TEXT,
          apply_url TEXT,
          landing_url TEXT,
          created_at TEXT NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS extension_state (
          user_id TEXT PRIMARY KEY,
          installed INTEGER NOT NULL DEFAULT 0,
          version TEXT,
          last_seen_at TEXT,
          last_arrival_at TEXT,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS jobs (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          company_name TEXT NOT NULL,
          locations TEXT NOT NULL,
          is_remote INTEGER NOT NULL DEFAULT 0,
          is_hybrid INTEGER NOT NULL DEFAULT 0,
          seniority TEXT NOT NULL,
          role_family TEXT NOT NULL,
          apply_kind TEXT NOT NULL,
          autofill_tier TEXT NOT NULL,
          salary_min INTEGER,
          salary_max INTEGER,
          salary_currency TEXT NOT NULL DEFAULT 'INR',
          salary_period TEXT NOT NULL DEFAULT 'year',
          description TEXT NOT NULL,
          skills_json TEXT NOT NULL,
          apply_url TEXT NOT NULL,
          posted_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS saved_jobs (
          user_id TEXT NOT NULL,
          job_id TEXT NOT NULL,
          hidden INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          PRIMARY KEY (user_id, job_id),
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE
        );
        """
    )
    conn.commit()


def seed_jobs(conn: sqlite3.Connection) -> None:
    count = conn.execute("SELECT COUNT(*) AS c FROM jobs").fetchone()["c"]
    if count > 0:
        return

    now = datetime.now(timezone.utc)
    sample_jobs = [
        (
            "job_demo_razorpay",
            "Senior Frontend Engineer — Checkout",
            "Razorpay",
            "Bengaluru, India",
            0, 1, "senior", "frontend", "ats_form", "full",
            2800000, 4200000, "INR", "year",
            "Own checkout performance, accessibility, and multi-currency experiences serving millions of Indian merchants. Work closely with design systems, React, TypeScript, and observability.",
            json.dumps(["React", "TypeScript", "Web Performance", "Accessibility", "CSS"]),
            "/demo-ats?job=job_demo_razorpay",
            (now - timedelta(hours=5)).isoformat().replace("+00:00", "Z"),
        ),
        (
            "job_demo_linear",
            "Product Engineer, Full-Stack",
            "Linear Studio",
            "Remote (Global)",
            1, 0, "senior", "fullstack", "ats_form", "full",
            110000, 155000, "USD", "year",
            "Build high-speed collaborative workflows across our React client and Python/FastAPI sync engine. You care deeply about keyboard-first UX, latency budgets, and crisp product engineering.",
            json.dumps(["TypeScript", "React", "Python", "FastAPI", "SQLite"]),
            "/demo-ats?job=job_demo_linear",
            (now - timedelta(hours=12)).isoformat().replace("+00:00", "Z"),
        ),
        (
            "job_demo_swiggy",
            "Software Engineer II — Platform",
            "Swiggy",
            "Bengaluru / Hyderabad",
            0, 1, "mid", "backend", "naukri_inline", "assisted",
            2200000, 3200000, "INR", "year",
            "Design resilient order-routing and real-time logistics APIs handling peak traffic spikes. Strong fundamentals in distributed systems, Python or Go, PostgreSQL, and caching.",
            json.dumps(["Python", "PostgreSQL", "Redis", "Kafka", "Docker"]),
            "/demo-ats?job=job_demo_swiggy",
            (now - timedelta(hours=24)).isoformat().replace("+00:00", "Z"),
        ),
        (
            "job_demo_vercel",
            "Developer Experience Engineer",
            "EdgeCraft",
            "Remote",
            1, 0, "mid", "fullstack", "linkedin_easy_apply", "full",
            95000, 130000, "USD", "year",
            "Help developers ship faster with SDK tooling, CLI diagnostics, documentation, and interactive browser extensions. Collaborate closely with open-source maintainers.",
            json.dumps(["TypeScript", "Vite", "Chrome Extensions", "REST APIs", "Testing"]),
            "/demo-ats?job=job_demo_vercel",
            (now - timedelta(hours=36)).isoformat().replace("+00:00", "Z"),
        ),
        (
            "job_demo_zerodha",
            "Frontend Systems Engineer",
            "Zerodha",
            "Bengaluru, India",
            0, 0, "senior", "frontend", "wellfound_inline", "assisted",
            2600000, 3800000, "INR", "year",
            "Craft ultra-lean, zero-bloat financial web interfaces for retail investors. Deep focus on browser rendering, DOM efficiency, WebSockets, and vanilla CSS.",
            json.dumps(["JavaScript", "CSS", "WebSockets", "HTML5", "Performance"]),
            "/demo-ats?job=job_demo_zerodha",
            (now - timedelta(hours=48)).isoformat().replace("+00:00", "Z"),
        ),
        (
            "job_demo_cred",
            "Staff Full-Stack Engineer — Growth",
            "CRED",
            "Bengaluru, India",
            0, 1, "staff", "fullstack", "indeed_quick_apply", "assisted",
            3800000, 5600000, "INR", "year",
            "Lead end-to-end growth experiments across web, API, and internal automation tooling with crisp engineering craft and fast iteration cycles.",
            json.dumps(["React", "TypeScript", "Python", "System Design", "AI APIs"]),
            "/demo-ats?job=job_demo_cred",
            (now - timedelta(hours=72)).isoformat().replace("+00:00", "Z"),
        ),
    ]

    conn.executemany(
        """
        INSERT INTO jobs (
          id, title, company_name, locations, is_remote, is_hybrid,
          seniority, role_family, apply_kind, autofill_tier,
          salary_min, salary_max, salary_currency, salary_period,
          description, skills_json, apply_url, posted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        sample_jobs,
    )
    conn.commit()


def seed_demo_user_data(conn: sqlite3.Connection, user_id: str, email: str, display_name: str) -> None:
    existing = conn.execute("SELECT COUNT(*) AS c FROM resumes WHERE user_id = ?", (user_id,)).fetchone()["c"]
    if existing > 0:
        return

    ts = now_iso()
    parsed_resume: dict[str, Any] = {
        "summary": (
            "Product-minded Full-Stack Engineer with 5 years of experience building fast "
            "React/TypeScript web apps, Python/FastAPI APIs, and Chrome extensions. "
            "Reduced checkout latency by 42% and led design-system adoption across 3 product squads."
        ),
        "skills": [
            "TypeScript", "React", "Python", "FastAPI", "Vanilla CSS", "SQLite",
            "PostgreSQL", "Chrome Extensions (MV3)", "REST APIs", "Playwright",
            "Docker", "System Design", "AI/LLM Integration",
        ],
        "experience": [
            {
                "company": "FinStack Technologies",
                "title": "Senior Software Engineer",
                "duration": "2023 – Present",
                "location": "Bengaluru",
                "highlights": [
                    "Architected a React + TypeScript checkout workspace serving 1.8M monthly users with sub-100ms interaction latency.",
                    "Built a Manifest V3 browser companion that automated repetitive QA & merchant onboarding forms, saving 6+ hrs/week per ops specialist.",
                    "Designed REST APIs on Python + FastAPI + PostgreSQL handling 3,500 req/s at p95 < 45ms.",
                ],
            },
            {
                "company": "CloudPulse Labs",
                "title": "Software Engineer",
                "duration": "2021 – 2023",
                "location": "Hyderabad",
                "highlights": [
                    "Shipped an analytics dashboard and self-serve billing flow improving activation by 19%.",
                    "Implemented automated Playwright E2E regression suites cutting release rollbacks by 60%.",
                ],
            },
        ],
        "education": [
            {
                "school": "NIT Surathkal",
                "degree": "B.Tech in Computer Science & Engineering",
                "year": "2021",
            }
        ],
        "projects": [
            {
                "name": "FormPilot",
                "description": "Open-source semantic form field detector with keyboard-first review overlay.",
            }
        ],
    }

    raw_lines = [
        display_name,
        f"{email} | +91 98765 43210 | Bengaluru, India",
        "LinkedIn: https://linkedin.com/in/kavyamenon | GitHub: https://github.com/kavyamenon",
        "",
        "SUMMARY",
        parsed_resume["summary"],
        "",
        "EXPERIENCE",
    ]
    for exp in parsed_resume["experience"]:
        raw_lines.append(f"{exp['title']} — {exp['company']} ({exp['duration']}, {exp['location']})")
        raw_lines.extend(f"- {h}" for h in exp["highlights"])
    raw_lines.extend([
        "",
        "EDUCATION",
        "B.Tech in Computer Science & Engineering — NIT Surathkal (2021)",
        "",
        "SKILLS",
        ", ".join(parsed_resume["skills"]),
    ])

    primary_resume_id = uid("res")
    conn.execute(
        """
        INSERT INTO resumes (
          id, user_id, title, is_primary, tailored_from, target_job_id,
          target_role, raw_text, parsed_json, file_name, created_at, updated_at
        ) VALUES (?, ?, ?, 1, NULL, NULL, ?, ?, ?, ?, ?, ?)
        """,
        (
            primary_resume_id,
            user_id,
            "Full-Stack & Frontend — 2026 Master",
            "Senior Software Engineer",
            "\n".join(raw_lines),
            json.dumps(parsed_resume),
            "kavya-menon-resume-2026.txt",
            ts,
            ts,
        ),
    )

    conn.execute(
        """
        INSERT OR REPLACE INTO preferences (
          user_id, full_name, email, phone, current_city, country,
          linkedin_url, github_url, portfolio_url,
          current_role, current_company, years_of_experience,
          highest_education, degree_major, university, graduation_year,
          work_authorization, requires_sponsorship, notice_period, earliest_start_date,
          current_ctc, expected_ctc, salary_currency,
          preferred_work_type, willing_to_relocate,
          review_before_submit, auto_fill_on_open, ai_provider, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, 'auto', ?)
        """,
        (
            user_id, display_name, email, "+91 98765 43210", "Bengaluru", "India",
            "https://linkedin.com/in/kavyamenon", "https://github.com/kavyamenon", "https://kavyamenon.dev",
            "Senior Software Engineer", "FinStack Technologies", "5",
            "B.Tech", "Computer Science & Engineering", "NIT Surathkal", "2021",
            "Authorized to work in India", "No", "30 days", "Within 30 days",
            "26 LPA", "34 LPA", "INR (LPA)", "Hybrid", "Yes", ts,
        ),
    )

    facts_seed = [
        ("work_authorization", "Work authorization", "Authorized to work in India", "work_rights"),
        ("requires_sponsorship", "Requires visa sponsorship", "No", "work_rights"),
        ("notice_period", "Notice period", "30 days", "availability"),
        ("expected_ctc", "Expected compensation", "34 LPA", "availability"),
        ("years_of_experience", "Total experience", "5 years", "experience"),
        ("willing_to_relocate", "Willing to relocate", "Yes", "availability"),
    ]
    conn.executemany(
        """
        INSERT OR IGNORE INTO facts (id, user_id, key, label, value, category, source, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'profile', ?)
        """,
        [(uid("fact"), user_id, k, l, v, c, ts) for k, l, v, c in facts_seed],
    )

    saved_seed = [
        ("What is your notice period?", "30 days (negotiable to 15 days for the right role)", "availability", 1, 7),
        ("Are you authorized to work in India without sponsorship?", "Yes", "work_rights", 1, 12),
        ("What are your salary expectations?", "34 LPA (open to discussing total compensation including equity)", "availability", 1, 5),
        ("How many years of React and TypeScript experience do you have?", "5 years building production React and TypeScript applications.", "experience", 1, 9),
    ]
    conn.executemany(
        """
        INSERT INTO saved_answers (
          id, user_id, question, normalized_key, value, category,
          confirmed, uses, last_used_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        [(uid("ans"), user_id, q, normalize_question(q), val, cat, conf, uses, ts, ts, ts) for q, val, cat, conf, uses in saved_seed],
    )

    stand_in_seed = [
        ("What is your preferred work arrangement?", "preferredWorkType", "Hybrid (2–3 days in office) or remote.", "greenhouse.io", "us", 3),
        ("How soon can you join if selected?", "earliestStartDate", "Within 30 days of offer acceptance; buyout negotiable.", "lever.co", "you", 2),
        (
            "Have you built browser extensions or internal automation tools?",
            "customExperience",
            "Yes — architected a Manifest V3 Chrome extension that automated merchant onboarding forms and saved 6+ hours per week.",
            "ashbyhq.com",
            "us",
            1,
        ),
    ]
    conn.executemany(
        """
        INSERT INTO stand_ins (
          id, user_id, question, row, answer, site, chosen_by, uses, last_used_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        [(uid("std"), user_id, q, r, ans, site, by, uses, ts, ts) for q, r, ans, site, by, uses in stand_in_seed],
    )

    now = datetime.now(timezone.utc)
    history_seed = [
        (
            "job_demo_razorpay", "Senior Frontend Engineer — Checkout", "Razorpay", "demo-ats (local)",
            "/demo-ats?job=job_demo_razorpay", "ats_form", "needs_review", 12, 10, 2, 3400,
            'Filled 10 of 12 fields. Please review "Why do you want to join Razorpay?" and portfolio upload before submitting.',
        ),
        (
            "job_demo_linear", "Product Engineer, Full-Stack", "Linear Studio", "ashbyhq.com",
            "/demo-ats?job=job_demo_linear", "ats_form", "submitted", 9, 9, 0, 2850,
            "All fields verified and submitted with Master résumé.",
        ),
        (
            "job_demo_swiggy", "Software Engineer II — Platform", "Swiggy", "naukri.com",
            "/demo-ats?job=job_demo_swiggy", "naukri_inline", "declared", 7, 7, 0, 1900,
            "Marked as submitted manually after inline quick-apply.",
        ),
    ]
    for idx, row in enumerate(history_seed):
        t = (now - timedelta(hours=(idx + 1) * 9)).isoformat().replace("+00:00", "Z")
        conn.execute(
            """
            INSERT INTO auto_apply_history (
              id, user_id, job_id, resume_id, job_title, company, site, apply_url, apply_kind,
              status, fields_total, fields_filled, needs_review_count, duration_ms, note, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (uid("hist"), user_id, row[0], primary_resume_id, *row[1:], t, t),
        )

    conn.execute(
        """
        INSERT OR IGNORE INTO extension_state (user_id, installed, version, last_seen_at, last_arrival_at)
        VALUES (?, 0, NULL, NULL, NULL)
        """,
        (user_id,),
    )
    conn.commit()
