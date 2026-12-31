"""Test-only API server for browser e2e: SQLite DB and fake Google token verification.
Run from back-end/:  uv run python -m tests.e2e_server
Never used in production."""

import base64
import json
import os

os.environ["DATABASE_URL"] = "sqlite:///./e2e.db"
os.environ["CORS_ORIGINS"] = os.environ.get("E2E_CORS_ORIGINS", '["http://localhost:5174"]')
# Switches the assistant connection on, with values that reach nothing real.
os.environ["GOOGLE_CLIENT_ID"] = "e2e-client"
os.environ["GOOGLE_CLIENT_SECRET"] = "e2e-secret"
os.environ["MCP_SIGNING_KEY"] = "e2e-signing-key-only-for-tests"
if os.path.exists("e2e.db"):
    os.remove("e2e.db")

import uuid  # noqa: E402
from datetime import datetime, timezone  # noqa: E402

import uvicorn  # noqa: E402
from fastapi import Depends  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app import auth, entitlements, suggestions  # noqa: E402
from app.assistant.connections import GRANTS  # noqa: E402
from app.db import Base, engine, get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import (  # noqa: E402
    AssistantConnection,
    AssistantSignIn,
    Profile,
    Transaction,
    TransactionSuggestion,
)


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
        # From before deleting was left to the app alone; it can still be answered.
        tx = db.get(Transaction, uuid.UUID(body["transaction_id"]))
        db.add(
            TransactionSuggestion(
                user_id=user.id,
                source="Claude",
                action="delete",
                transaction_id=tx.id,
                base_version=tx.version,
            )
        )
        db.commit()


@app.post("/api/test/assistant")
def connect_assistant(
    user: Profile = Depends(auth.get_current_user), db: Session = Depends(get_db)
) -> None:
    """Stands in for an AI assistant signing in."""
    grant = uuid.uuid4().hex
    now = datetime.now(timezone.utc)
    db.add(AssistantSignIn(collection=GRANTS, key=grant, value="{}"))
    db.add(
        AssistantConnection(
            user_id=user.id, grant_id=grant, name="Claude", connected_at=now, last_used_at=now
        )
    )
    db.commit()


# The assistant mount answers whatever is left under /api, so it has to stay last.
assistant = next(r for r in app.router.routes if getattr(r, "path", "") == "/api")
app.router.routes.remove(assistant)
app.router.routes.append(assistant)


if __name__ == "__main__":
    uvicorn.run(app, port=8001)
