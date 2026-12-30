"""Test-only API server for browser e2e: SQLite DB and fake Google token verification.
Run from back-end/:  uv run python -m tests.e2e_server
Never used in production."""

import base64
import json
import os

os.environ["DATABASE_URL"] = "sqlite:///./e2e.db"
os.environ["CORS_ORIGINS"] = os.environ.get("E2E_CORS_ORIGINS", '["http://localhost:5174"]')
if os.path.exists("e2e.db"):
    os.remove("e2e.db")

import uuid  # noqa: E402

import uvicorn  # noqa: E402
from fastapi import Depends  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app import auth, entitlements, suggestions  # noqa: E402
from app.db import Base, engine, get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Profile  # noqa: E402


def fake_verify(token: str) -> auth.GoogleIdentity:
    payload = token.split(".")[1]
    claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    return auth.GoogleIdentity(sub=claims["sub"], email=claims["email"], name=claims.get("name"))


auth.verify_google_token = fake_verify
# Browser tests sign in as plain members; let them open every app, MyPlate included.
entitlements.DEFAULT_ENTITLEMENTS["member"] = entitlements.FEATURES
Base.metadata.create_all(engine)


@app.post("/api/test/suggest")
def suggest(
    body: dict, user: Profile = Depends(auth.get_current_user), db: Session = Depends(get_db)
) -> None:
    """Stands in for an AI assistant."""
    if body["action"] == "add":
        suggestions.suggest_add(db, user, "Claude", body["values"])
    elif body["action"] == "edit":
        suggestions.suggest_edit(
            db, user, "Claude", uuid.UUID(body["transaction_id"]), body["values"]
        )
    else:
        suggestions.suggest_delete(db, user, "Claude", uuid.UUID(body["transaction_id"]))


if __name__ == "__main__":
    uvicorn.run(app, port=8001)
