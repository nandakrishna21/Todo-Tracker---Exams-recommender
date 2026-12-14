from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .config import settings
from .database import init_db
from .routers import (
    ai,
    analytics,
    auth,
    calendar,
    career,
    dashboard,
    exams,
    flashcards,
    goals,
    habits,
    notes,
    push,
    reviews,
    routines,
    settings as settings_router,
    tasks,
    timeline,
)

app = FastAPI(
    title="LifeOS API",
    description="Personal productivity, exam and career management API.",
    version="1.0.0",
    docs_url=None if settings.environment.lower() in {"production", "prod"} else "/docs",
    redoc_url=None if settings.environment.lower() in {"production", "prod"} else "/redoc",
    openapi_url=None if settings.environment.lower() in {"production", "prod"} else "/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DEFAULT_SECRET_KEY = "dev-only-change-me-please-32-characters"
IS_PRODUCTION = settings.environment.lower() in {"production", "prod"}

if IS_PRODUCTION and (settings.secret_key == DEFAULT_SECRET_KEY or len(settings.secret_key) < 32):
    raise RuntimeError("SECRET_KEY must be set to a long random value in production")


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("Permissions-Policy", "camera=(), geolocation=(), microphone=(self)")
    response.headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
    if IS_PRODUCTION:
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    return response

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}
CSRF_EXEMPT = {"/api/auth/login", "/api/auth/register"}


@app.middleware("http")
async def csrf_protection(request: Request, call_next):
    if request.method not in SAFE_METHODS and request.url.path.startswith("/api"):
        has_cookie_auth = settings.cookie_name in request.cookies
        uses_bearer = request.headers.get("authorization", "").lower().startswith("bearer ")
        if (
            has_cookie_auth
            and not uses_bearer
            and request.url.path not in CSRF_EXEMPT
        ):
            header = request.headers.get("x-csrf-token", "")
            cookie = request.cookies.get(settings.csrf_cookie_name, "")
            if not header or not cookie or header != cookie:
                return JSONResponse(status_code=403, content={"detail": "CSRF validation failed"})
    return await call_next(request)


@app.on_event("startup")
def startup() -> None:
    init_db()


@app.get("/api/health", tags=["system"])
def health():
    return {"status": "ok", "app": "LifeOS", "environment": settings.environment}


for router in [
    auth.router,
    dashboard.router,
    tasks.router,
    habits.router,
    routines.router,
    calendar.router,
    exams.router,
    flashcards.router,
    career.router,
    goals.router,
    notes.router,
    analytics.router,
    reviews.router,
    timeline.router,
    push.router,
    ai.router,
    settings_router.router,
]:
    app.include_router(router, prefix="/api")


FRONTEND_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"


def _safe_static_file(full_path: str) -> Path | None:
    """Resolve a file inside the built frontend bundle, rejecting traversal."""
    if not full_path:
        return None
    try:
        root = FRONTEND_DIST.resolve()
        candidate = (root / full_path.lstrip("/\\")).resolve()
    except (OSError, ValueError):
        return None
    if candidate.is_file() and candidate.is_relative_to(root):
        return candidate
    return None


if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa_fallback(full_path: str):
        if full_path.startswith("api/"):
            return JSONResponse(status_code=404, content={"detail": "Not found"})
        candidate = _safe_static_file(full_path)
        if candidate is not None:
            return FileResponse(candidate)
        return FileResponse(FRONTEND_DIST / "index.html")
