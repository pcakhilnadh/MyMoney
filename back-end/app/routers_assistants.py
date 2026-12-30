"""The AI assistants a user has connected, for the Personal page."""

import uuid
from datetime import datetime

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict
from sqlalchemy.orm import Session

from app.assistant import connections
from app.auth import get_current_user
from app.db import get_db
from app.models import Profile

router = APIRouter(prefix="/assistants", tags=["assistants"])


class ConnectionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    connected_at: datetime
    last_used_at: datetime


@router.get("", response_model=list[ConnectionOut])
def list_assistants(user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    return connections.connected(db, user)


@router.delete("/{connection_id}", status_code=204)
def disconnect_assistant(
    connection_id: uuid.UUID,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    connections.disconnect(db, user, connection_id)
