"""Which AI assistants are connected to whom, and ending a connection.

Kept free of the MCP library, so the app's own API can list and disconnect without loading it.
"""

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import delete, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import db as database
from app.models import AssistantConnection, AssistantSignIn, Profile
from app.suggestions import utc

# Where the library keeps the record that every token of one sign-in depends on.
GRANTS = "mcp-upstream-tokens"
UNNAMED = "AI assistant"
# "Last used" is only shown to people, so it need not be written on every call.
NOTE_USE_EVERY = timedelta(minutes=5)

_SIGNED_IN = (AssistantSignIn.collection == GRANTS) & (
    AssistantSignIn.key == AssistantConnection.grant_id
)


def _not_expired(now: datetime):
    return or_(AssistantSignIn.expires_at.is_(None), AssistantSignIn.expires_at > now)


@dataclass
class Use:
    name: str
    connected: bool


def use(grant_id: str) -> Use | None:
    """Notes that a connection is being used. None if it has not been seen before."""
    now = datetime.now(timezone.utc)
    with database.AssistantSession() as db:
        found_row = db.execute(
            select(AssistantConnection, AssistantSignIn.key)
            .outerjoin(AssistantSignIn, _SIGNED_IN & _not_expired(now))
            .where(AssistantConnection.grant_id == grant_id)
        ).first()
        if found_row is None:
            return None
        row, signed_in = found_row
        found = Use(row.name, row.disconnected_at is None and signed_in is not None)
        if found.connected and now - utc(row.last_used_at) > NOTE_USE_EVERY:
            row.last_used_at = now
            db.commit()
        return found


def start(grant_id: str, google_sub: str, name: str) -> Use:
    """Records a new connection, once its person has a MyTracker account."""
    name = name or UNNAMED
    now = datetime.now(timezone.utc)
    with database.AssistantSession() as db:
        user_id = db.scalar(select(Profile.id).where(Profile.google_sub == google_sub))
        if user_id is not None:
            db.add(
                AssistantConnection(
                    user_id=user_id,
                    grant_id=grant_id,
                    name=name,
                    connected_at=now,
                    last_used_at=now,
                )
            )
            try:
                db.commit()
            except IntegrityError:
                # Two first calls at once: the other one recorded it.
                db.rollback()
                return use(grant_id) or Use(name, True)
    return Use(name, True)


def connected(db: Session, user: Profile) -> list[AssistantConnection]:
    """Connections that still work: not ended here or by the assistant, and not expired."""
    return list(
        db.scalars(
            select(AssistantConnection)
            .join(
                AssistantSignIn, _SIGNED_IN & _not_expired(datetime.now(timezone.utc))
            )
            .where(
                AssistantConnection.user_id == user.id,
                AssistantConnection.disconnected_at.is_(None),
            )
            .order_by(AssistantConnection.connected_at.desc())
        )
    )


def disconnect(db: Session, user: Profile, connection_id: uuid.UUID) -> None:
    """Ends a connection at once: without its sign-in, none of the assistant's tokens work.

    The row stays, marked, so a renewal already under way cannot bring the connection back.
    """
    row = db.scalar(
        select(AssistantConnection).where(
            AssistantConnection.id == connection_id, AssistantConnection.user_id == user.id
        )
    )
    if row is None:
        raise HTTPException(404, "Connection not found")
    row.disconnected_at = row.disconnected_at or datetime.now(timezone.utc)
    db.execute(
        delete(AssistantSignIn).where(
            AssistantSignIn.collection == GRANTS, AssistantSignIn.key == row.grant_id
        )
    )
    db.commit()
