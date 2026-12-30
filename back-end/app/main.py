import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.config import settings
from app.db import engine
from app.versions import CURRENT, VERSIONS

__version__ = "1.3.2"

app = FastAPI(title="MyTracker API", version=__version__)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# /api/v1/... ; see app/versions.py for adding a version without breaking older apps.
for name, router in VERSIONS.items():
    app.include_router(router, prefix=f"/api/{name}")


@app.get("/health", response_model=None)
def health() -> dict[str, str] | JSONResponse:
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except SQLAlchemyError:
        return JSONResponse(
            status_code=503,
            content={"status": "unhealthy", "database": "disconnected"},
        )
    return {"status": "ok", "database": "connected", "version": __version__, "api": CURRENT}


@app.get("/api/version")
def version() -> dict[str, str | list[str] | None]:
    """What's deployed, for the app's profile to compare with its own build. Unversioned so
    every installed app can read it; no database call."""
    commit = os.environ.get("VERCEL_GIT_COMMIT_SHA") or os.environ.get("GIT_COMMIT") or ""
    return {
        "version": __version__,
        "api": CURRENT,
        "apis": list(VERSIONS),
        "commit": commit[:7] or None,
    }


# Last, as it answers whatever is left under /api. Imported only when switched on, because the
# library adds about two seconds to a cold start.
if settings.assistants_enabled:
    from app.assistant.server import attach

    attach(app, settings)
