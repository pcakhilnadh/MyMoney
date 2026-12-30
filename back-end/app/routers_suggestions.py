"""The review list: what AI assistants suggested, for the user to confirm or dismiss."""

import uuid
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict
from sqlalchemy.orm import Session

from app import suggestions
from app.auth import get_current_user
from app.db import get_db
from app.models import Profile

router = APIRouter(
    prefix="/money/suggestions", tags=["suggestions"], dependencies=[Depends(get_current_user)]
)


class SuggestedTransaction(BaseModel):
    transaction_type: str
    account_id: uuid.UUID | None
    transfer_to_account_id: uuid.UUID | None
    category_id: uuid.UUID | None
    title: str
    long_description: str | None
    merchant: str | None
    amount_minor: int
    transaction_date: datetime
    notes: str | None
    account: str | None
    transfer_to_account: str | None
    category: str | None


class PossibleDuplicate(BaseModel):
    title: str
    transaction_date: datetime


class SuggestionOut(BaseModel):
    id: uuid.UUID
    action: Literal["add", "edit", "delete"]
    source: str
    # What an edit or delete changes, and the version of it the assistant saw.
    transaction_id: uuid.UUID | None
    base_version: int | None
    created_at: datetime
    # The transaction as it is now, for edits and deletes.
    current: SuggestedTransaction | None
    proposed: SuggestedTransaction | None
    # One already recorded with the same amount within a day.
    possible_duplicate: PossibleDuplicate | None
    # The transaction changed since, so this can only be dismissed.
    outdated: bool


class SuggestionChanges(BaseModel):
    model_config = ConfigDict(extra="forbid")

    transaction_type: str | None = None
    account_id: uuid.UUID | None = None
    transfer_to_account_id: uuid.UUID | None = None
    category_id: uuid.UUID | None = None
    title: str | None = None
    long_description: str | None = None
    merchant: str | None = None
    amount_minor: int | None = None
    transaction_date: datetime | None = None
    notes: str | None = None


@router.get("", response_model=list[SuggestionOut])
def list_suggestions(user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    return suggestions.pending(db, user)


@router.patch("/{suggestion_id}", response_model=SuggestionOut)
def revise_suggestion(
    suggestion_id: uuid.UUID,
    body: SuggestionChanges,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    changes = body.model_dump(exclude_unset=True)
    return suggestions.describe(
        db, user, suggestions.revise(db, user, suggestion_id, changes)
    )


@router.post("/{suggestion_id}/confirm", status_code=204)
def confirm_suggestion(
    suggestion_id: uuid.UUID,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    suggestions.confirm(db, user, suggestion_id)


@router.post("/{suggestion_id}/dismiss", status_code=204)
def dismiss_suggestion(
    suggestion_id: uuid.UUID,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    suggestions.dismiss(db, user, suggestion_id)
