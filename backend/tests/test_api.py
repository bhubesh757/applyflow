from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import create_app


def test_applyflow_python_api_end_to_end():
    app = create_app(":memory:")
    with TestClient(app) as client:
        # Health
        health = client.get("/health")
        assert health.status_code == 200
        assert health.json()["ok"] is True
        assert health.json()["service"] == "applyflow-python-api"

        # Unauthenticated guard
        unauth = client.get("/api/auto-apply/history")
        assert unauth.status_code == 401
        assert "error" in unauth.json()

        # Register user
        reg = client.post(
            "/api/auth/register",
            json={"email": "aarav@example.com", "password": "Password123!", "displayName": "Aarav Sharma"},
        )
        assert reg.status_code == 201
        token = reg.json()["token"]
        headers = {"Authorization": f"Bearer {token}"}

        # Create résumé & verify parsing
        res_create = client.post(
            "/api/resumes",
            headers=headers,
            json={
                "title": "Backend Master",
                "rawText": (
                    "Aarav Sharma\n"
                    "aarav@example.com | +91 99887 76655\n"
                    "https://linkedin.com/in/aaravsharma\n"
                    "5 years of experience building React, TypeScript, Python, FastAPI, and PostgreSQL APIs.\n"
                    "- Scaled checkout API to 4,000 req/s\n"
                    "B.Tech Computer Science - IIT Delhi 2021"
                ),
                "setPrimary": True,
            },
        )
        assert res_create.status_code == 201
        skills = res_create.json()["resume"]["parsed"]["skills"]
        assert "Python" in skills
        assert "FastAPI" in skills
        assert "TypeScript" in skills

        # Preferences update + fact sync
        pref = client.patch(
            "/api/auto-apply/preferences",
            headers=headers,
            json={"currentCity": "Pune", "noticePeriod": "15 days", "expectedCtc": "30 LPA", "yearsOfExperience": "5"},
        )
        assert pref.status_code == 200
        assert pref.json()["preferences"]["noticePeriod"] == "15 days"

        # Extension arrival & state
        arr = client.post("/jobs/extension-arrival", headers=headers, json={"version": "1.0.0"})
        assert arr.status_code == 200
        ext_state = client.get("/jobs/extension-state", headers=headers)
        assert ext_state.json()["installed"] is True
        assert ext_state.json()["version"] == "1.0.0"

        # Pending-apply handoff
        pa = client.post(
            "/jobs/pending-apply",
            headers=headers,
            json={"jobId": "job_demo_razorpay", "resumeId": res_create.json()["resume"]["id"], "applyUrl": "/demo-ats"},
        )
        assert pa.status_code == 200
        assert client.get("/jobs/pending-apply", headers=headers).json()["pending"]["jobId"] == "job_demo_razorpay"

        # AI form-fill using grounded local engine
        fill = client.post(
            "/api/auto-apply/ai-fill",
            headers=headers,
            json={
                "resumeId": res_create.json()["resume"]["id"],
                "jobContext": {"company": "Razorpay", "jobTitle": "Senior Frontend Engineer"},
                "fields": [
                    {"id": "f_name", "label": "Full name", "type": "text", "required": True},
                    {"id": "f_email", "label": "Email address", "type": "email", "required": True},
                    {"id": "f_notice", "label": "Notice period", "type": "text", "required": True},
                    {"id": "f_ctc", "label": "Expected CTC (in LPA)", "type": "text", "required": False},
                    {"id": "f_why", "label": "Why do you want to join Razorpay?", "type": "textarea", "required": True},
                    {"id": "f_resume", "label": "Upload Resume", "type": "file", "required": True},
                ],
            },
        )
        assert fill.status_code == 200
        by_id = {a["id"]: a for a in fill.json()["answers"]}
        assert by_id["f_name"]["value"] == "Aarav Sharma"
        assert by_id["f_notice"]["value"] == "15 days"
        assert by_id["f_ctc"]["value"] == "30 LPA"
        assert "Razorpay" in by_id["f_why"]["value"]
        assert by_id["f_why"]["needsReview"] is True
        assert by_id["f_resume"]["needsReview"] is True

        # Demo login + stand-in promotion
        demo = client.post("/api/auth/demo")
        assert demo.status_code == 200
        demo_headers = {"Authorization": f"Bearer {demo.json()['token']}"}
        stand_ins = client.get("/api/auto-apply/stand-ins", headers=demo_headers).json()["standIns"]
        assert len(stand_ins) >= 1
        promote = client.post(f"/api/auto-apply/stand-ins/{stand_ins[0]['id']}/promote", headers=demo_headers)
        assert promote.status_code == 200
        assert "savedAnswerId" in promote.json()

        # OpenAPI docs endpoint available
        assert client.get("/openapi.json").status_code == 200
