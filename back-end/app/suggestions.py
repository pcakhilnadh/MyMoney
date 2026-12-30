"""Transactions an AI assistant suggests, held until the user confirms or dismisses them.

A suggestion never touches the user's records: adds, edits and deletes all wait here, outside
every total and budget, and only `confirm` applies one. Everything is checked by the same rules
as a transaction added in the app, when it is suggested and again when it is confirmed.
"""

import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import schemas as s
from app.models import Account, Category, Profile, Transaction, TransactionSuggestion
from app.routers_money import validated_splits

FIELDS = (
    "transaction_type",
    "account_id",
    "transfer_to_account_id",
    "category_id",
    "title",
    "long_description",
    "merchant",
    "amount_minor",
    "transaction_date",
    "notes",
)
MAX_PENDING = 200
MAX_TITLE = 120
CHANGED = "This transaction has changed since it was suggested"


def utc(moment: datetime) -> datetime:
    """SQLite drops the zone; stored times are always UTC."""
    return moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)


def _parse(values: dict) -> s.TransactionIn:
    try:
        return s.TransactionIn(**values, context="personal")
    except ValidationError as exc:
        first = exc.errors()[0]
        raise HTTPException(422, f"{first['loc'][-1]}: {first['msg']}") from exc


def _checked(db: Session, user: Profile, values: dict) -> s.TransactionIn:
    body = _parse({**values, "title": " ".join(str(values.get("title") or "").split())})
    if not body.title or len(body.title) > MAX_TITLE:
        raise HTTPException(422, f"A title of up to {MAX_TITLE} characters is required")
    if body.category_id is None:
        raise HTTPException(422, "A category is required")
    if body.transaction_date.tzinfo is None:
        raise HTTPException(422, "The transaction date needs a time zone")
    validated_splits(db, body, user)
    return body


def _stored(body: s.TransactionIn) -> dict:
    return body.model_dump(mode="json", include=set(FIELDS))


def _values(tx: Transaction) -> dict:
    values = {field: getattr(tx, field) for field in FIELDS}
    values["transaction_date"] = utc(tx.transaction_date)
    return values


def _own_transaction(db: Session, user: Profile, transaction_id: uuid.UUID) -> Transaction:
    tx = db.get(Transaction, transaction_id)
    if tx is None or tx.owner_user_id != user.id or tx.status != "active":
        raise HTTPException(404, "Transaction not found")
    if tx.context != "personal":
        raise HTTPException(422, "Group expenses can only be changed in the app")
    return tx


def _save(db: Session, user: Profile, suggestion: TransactionSuggestion) -> TransactionSuggestion:
    waiting = db.scalar(
        select(func.count()).where(
            TransactionSuggestion.user_id == user.id, TransactionSuggestion.status == "pending"
        )
    )
    if waiting >= MAX_PENDING:
        raise HTTPException(429, "Too many suggestions are waiting for review")
    db.add(suggestion)
    db.commit()
    return suggestion


def _replace_earlier(db: Session, user: Profile, transaction_id: uuid.UUID) -> None:
    """Only the latest idea for a transaction waits for review."""
    for earlier in db.scalars(
        select(TransactionSuggestion).where(
            TransactionSuggestion.user_id == user.id,
            TransactionSuggestion.transaction_id == transaction_id,
            TransactionSuggestion.status == "pending",
        )
    ):
        earlier.status = "dismissed"
        earlier.resolved_at = datetime.now(timezone.utc)


def suggest_add(
    db: Session, user: Profile, source: str, values: dict, external_ref: str | None = None
) -> TransactionSuggestion:
    """`external_ref` names what it came from (say, an email). The same one is never suggested
    twice, even after it was dismissed."""
    if external_ref:
        existing = db.scalar(
            select(TransactionSuggestion).where(
                TransactionSuggestion.user_id == user.id,
                TransactionSuggestion.external_ref == external_ref,
            )
        )
        if existing:
            return existing
    body = _checked(db, user, values)
    return _save(
        db,
        user,
        TransactionSuggestion(
            user_id=user.id,
            source=source,
            action="add",
            proposed=_stored(body),
            external_ref=external_ref or None,
        ),
    )


def suggest_edit(
    db: Session, user: Profile, source: str, transaction_id: uuid.UUID, changes: dict
) -> TransactionSuggestion:
    tx = _own_transaction(db, user, transaction_id)
    if unknown := set(changes) - set(FIELDS):
        raise HTTPException(422, f"Cannot change {', '.join(sorted(unknown))}")
    current = _stored(_parse(_values(tx)))
    proposed = _stored(_checked(db, user, {**_values(tx), **changes}))
    if proposed == current:
        raise HTTPException(422, "Nothing would change")
    _replace_earlier(db, user, tx.id)
    return _save(
        db,
        user,
        TransactionSuggestion(
            user_id=user.id,
            source=source,
            action="edit",
            transaction_id=tx.id,
            base_version=tx.version,
            proposed=proposed,
        ),
    )


def suggest_delete(
    db: Session, user: Profile, source: str, transaction_id: uuid.UUID
) -> TransactionSuggestion:
    tx = _own_transaction(db, user, transaction_id)
    _replace_earlier(db, user, tx.id)
    return _save(
        db,
        user,
        TransactionSuggestion(
            user_id=user.id,
            source=source,
            action="delete",
            transaction_id=tx.id,
            base_version=tx.version,
        ),
    )


# ---------- review ----------
def _named(db: Session, values: dict) -> dict:
    """The transaction with the names of its accounts and category, ready to show."""

    def name(model, ref) -> str | None:
        row = db.get(model, uuid.UUID(str(ref))) if ref else None
        return row.name if row else None

    return {
        **{key: values[key] for key in FIELDS},
        "account": name(Account, values["account_id"]),
        "transfer_to_account": name(Account, values["transfer_to_account_id"]),
        "category": name(Category, values["category_id"]),
    }


def _possible_duplicate(db: Session, user: Profile, body: s.TransactionIn) -> dict | None:
    day = timedelta(days=1)
    moment = body.transaction_date.astimezone(timezone.utc)
    match = db.scalar(
        select(Transaction)
        .where(
            Transaction.owner_user_id == user.id,
            Transaction.context == "personal",
            Transaction.status == "active",
            Transaction.transaction_type == body.transaction_type,
            Transaction.amount_minor == body.amount_minor,
            Transaction.transaction_date >= moment - day,
            Transaction.transaction_date <= moment + day,
        )
        .order_by(Transaction.transaction_date.desc())
        .limit(1)
    )
    if match is None:
        return None
    return {"title": match.title, "transaction_date": utc(match.transaction_date)}


def _target(db: Session, user: Profile, suggestion: TransactionSuggestion) -> Transaction | None:
    """The transaction to change, or None if it has changed or gone since."""
    tx = db.get(Transaction, suggestion.transaction_id)
    if tx is None or tx.owner_user_id != user.id or tx.status != "active":
        return None
    return tx if tx.version == suggestion.base_version else None


def describe(db: Session, user: Profile, suggestion: TransactionSuggestion) -> dict:
    out = {
        "id": suggestion.id,
        "action": suggestion.action,
        "source": suggestion.source,
        "transaction_id": suggestion.transaction_id,
        "base_version": suggestion.base_version,
        "created_at": utc(suggestion.created_at),
        "current": None,
        "proposed": None,
        "possible_duplicate": None,
        "outdated": False,
    }
    if suggestion.proposed:
        out["proposed"] = _named(db, suggestion.proposed)
    if suggestion.action == "add":
        out["possible_duplicate"] = _possible_duplicate(db, user, _parse(suggestion.proposed))
    else:
        out["outdated"] = _target(db, user, suggestion) is None
        tx = db.get(Transaction, suggestion.transaction_id)
        out["current"] = _named(db, _values(tx))
    return out


def pending(db: Session, user: Profile) -> list[dict]:
    rows = db.scalars(
        select(TransactionSuggestion)
        .where(TransactionSuggestion.user_id == user.id, TransactionSuggestion.status == "pending")
        .order_by(TransactionSuggestion.created_at.desc())
    ).all()
    return [describe(db, user, row) for row in rows]


def _waiting(
    db: Session, user: Profile, suggestion_id: uuid.UUID, wanted: str
) -> TransactionSuggestion | None:
    """The suggestion if it still waits; None if it already has the `wanted` answer."""
    suggestion = db.scalar(
        select(TransactionSuggestion)
        .where(TransactionSuggestion.id == suggestion_id, TransactionSuggestion.user_id == user.id)
        .with_for_update()
    )
    if suggestion is None:
        raise HTTPException(404, "Suggestion not found")
    if suggestion.status == wanted:
        return None  # a repeated tap or a retried request
    if suggestion.status != "pending":
        raise HTTPException(409, "This suggestion was already answered")
    return suggestion


def revise(
    db: Session, user: Profile, suggestion_id: uuid.UUID, changes: dict
) -> TransactionSuggestion:
    """The user's own corrections, made before confirming. Still only a suggestion."""
    suggestion = _waiting(db, user, suggestion_id, "revised")
    if suggestion.action == "delete":
        raise HTTPException(422, "A suggested delete has nothing to edit")
    if suggestion.action == "edit" and _target(db, user, suggestion) is None:
        raise HTTPException(409, CHANGED)
    suggestion.proposed = _stored(_checked(db, user, {**suggestion.proposed, **changes}))
    db.commit()
    return suggestion


def confirm(db: Session, user: Profile, suggestion_id: uuid.UUID) -> None:
    suggestion = _waiting(db, user, suggestion_id, "confirmed")
    if suggestion is None:
        return
    now = datetime.now(timezone.utc)
    if suggestion.action == "add":
        body = _checked(db, user, suggestion.proposed)
        tx = Transaction(
            created_by=user.id,
            owner_user_id=user.id,
            context="personal",
            currency=user.preferred_currency,
            # The app already shows its own copy under this id.
            id=suggestion.id,
            client_id=suggestion.id,
            **{field: getattr(body, field) for field in FIELDS},
        )
        db.add(tx)
        db.flush()
        suggestion.transaction_id = tx.id
    else:
        target = _target(db, user, suggestion)
        if target is None:
            raise HTTPException(409, CHANGED)
        if suggestion.action == "edit":
            body = _checked(db, user, suggestion.proposed)
            for field in FIELDS:
                setattr(target, field, getattr(body, field))
        else:
            target.status = "deleted"
            target.deleted_at = now
        target.version += 1  # so every device takes this copy on its next sync
    suggestion.status = "confirmed"
    suggestion.resolved_at = now
    db.commit()


def dismiss(db: Session, user: Profile, suggestion_id: uuid.UUID) -> None:
    suggestion = _waiting(db, user, suggestion_id, "dismissed")
    if suggestion is None:
        return
    suggestion.status = "dismissed"
    suggestion.resolved_at = datetime.now(timezone.utc)
    db.commit()
