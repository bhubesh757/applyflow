from __future__ import annotations

import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .db import connect_db, now_iso
from .routers import auth, auto_apply, jobs, resumes

WEB_DIST = Path(__file__).resolve().parent.parent.parent / "web" / "dist"


def create_app(db_path: str | Path | None = None) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.db = connect_db(db_path)
        try:
            yield
        finally:
            app.state.db.close()

    app = FastAPI(
        title="ApplyFlow API",
        version="1.0.0",
        description="Python FastAPI backend for ApplyFlow web app and Manifest V3 Chrome extension.",
        lifespan=lifespan,
    )

    # Consistent { error: "..." } response shape matching our frontend API client
    @app.exception_handler(HTTPException)
    async def http_exception_handler(_request: Request, exc: HTTPException):
        return JSONResponse(status_code=exc.status_code, content={"error": str(exc.detail)})

    allowed_origins = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4100",
        "http://127.0.0.1:4100",
        "https://bhubesh757.github.io",
    ]
    if os.environ.get("CORS_ORIGINS"):
        allowed_origins.extend(s.strip() for s in os.environ["CORS_ORIGINS"].split(",") if s.strip())

    app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_origin_regex=r"^chrome-extension://.*$",
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/health", tags=["system"])
    def health() -> dict:
        return {"ok": True, "service": "applyflow-python-api", "time": now_iso()}

    app.include_router(auth.router)
    app.include_router(resumes.router)
    app.include_router(auto_apply.router)
    app.include_router(jobs.router)

    if WEB_DIST.exists():
        assets_dir = WEB_DIST / "assets"
        if assets_dir.exists():
            app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

        @app.get("/{full_path:path}", include_in_schema=False)
        def serve_spa(full_path: str):
            if full_path.startswith(("api/", "jobs/", "docs", "openapi.json", "redoc")):
                raise HTTPException(status_code=404, detail="Not found")
            candidate = (WEB_DIST / full_path).resolve()
            if full_path and str(candidate).startswith(str(WEB_DIST.resolve())) and candidate.is_file():
                return FileResponse(candidate)
            return FileResponse(WEB_DIST / "index.html")

    return app


app = create_app()
