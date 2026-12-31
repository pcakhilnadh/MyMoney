"""Push/pull endpoints for the local-first client.

Records carry a client-generated uuid (used as the primary key) and a `version`.
A pushed record wins when its version is higher than the server's; otherwise the server
copy is returned as a conflict and the client adopts it.

Each app syncs on its own (`/sync/money/*`, `/sync/food/*`), so one app's backlog or failure
never holds up another. MyPlate pulls from `/sync/plate/pull` in `routers_plate.py`.
"""

import uuid
from datetime import date, datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import AliasChoices, BaseModel, Field
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.entitlements import require_feature
from app import suggestions
from app.account_defaults import clear_other_defaults, lock_account_defaults
from app.category_rules import transfer_category_account_error
from app.db import get_db
from app.models import (
    Account,
    Budget,
    Category,
    DuePayment,
    ExpenseGroup,
    GroupMember,
    Merchant,
    Profile,
    Transaction,
    TransactionSuggestion,
    UserMealLog,
)

router = APIRouter(prefix="/sync", tags=["sync"], dependencies=[Depends(get_current_user)])


class Rec(BaseModel):
    id: uuid.UUID
    version: int = Field(ge=1)
    status: str = "active"


class AccountRec(Rec):
    name: str
    account_type: str = "cash"
    currency: str = "INR"
    opening_balance: int = 0
    credit_limit: int | None = Field(default=None, ge=0)
    payment_due_day: int | None = Field(default=None, ge=1, le=31)
    is_default: bool = False


class DuePaymentRec(Rec):
    account_id: uuid.UUID
    amount_minor: int = Field(gt=0)
    interest_minor: int = Field(default=0, ge=0)
    due_date: date
    paid_on: date


class CategoryRec(Rec):
    name: str
    icon: str = "tag"
    color: str | None = None
    transaction_type: Literal["expense", "income", "transfer"] = "expense"
    is_system: bool = False
    is_hidden: bool = False


class TransactionRec(Rec):
    account_id: uuid.UUID | None = None
    transfer_to_account_id: uuid.UUID | None = None
    category_id: uuid.UUID | None = None
    context: str = "personal"
    transaction_type: str = "expense"
    title: str = Field(validation_alias=AliasChoices("title", "description"))
    long_description: str | None = None
    merchant: str | None = None
    amount_minor: int = Field(gt=0)
    currency: str = "INR"
    transaction_date: datetime
    notes: str | None = None


class BudgetRec(Rec):
    category_id: uuid.UUID | None = None
    name: str
    amount_minor: int = Field(gt=0)
    currency: str = "INR"
    period: str = "monthly"
    period_start: date
    period_end: date | None = None
    alert_threshold_percent: int = Field(default=80, ge=1, le=100)
    is_active: bool = True


class MerchantSyncRec(Rec):
    name: str


class MealLogRec(Rec):
    entry_date: date
    meal: Literal["breakfast", "lunch", "snacks", "dinner"]
    food_id: str = Field(min_length=1, max_length=200)
    food_name: str = Field(min_length=1, max_length=200)
    weight_g: float | None = Field(default=None, gt=0, le=1000000, allow_inf_nan=False)
    calories: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    protein: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    carbs: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    fat: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    calories_100g: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    protein_100g: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    carbs_100g: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    fat_100g: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    image: str | None = None


class MoneyPushIn(BaseModel):
    categories: list[CategoryRec] = []
    accounts: list[AccountRec] = []
    merchants: list[MerchantSyncRec] = []
    transactions: list[TransactionRec] = []
    budgets: list[BudgetRec] = []
    due_payments: list[DuePaymentRec] = []


class FoodPushIn(BaseModel):
    meal_logs: list[MealLogRec] = []


MONEY = ("categories", "accounts", "merchants", "transactions", "budgets", "due_payments")
FOOD = ("meal_logs",)


# entity name -> (model, owner column, fields copied from the record)
SPECS = {
    "categories": (
        Category,
        "user_id",
        ["name", "icon", "color", "transaction_type", "is_system", "is_hidden"],
    ),
    "accounts": (
        Account,
        "user_id",
        ["name", "account_type", "currency", "opening_balance", "credit_limit", "payment_due_day", "is_default"],
    ),
    "due_payments": (
        DuePayment,
        "user_id",
        ["account_id", "amount_minor", "interest_minor", "due_date", "paid_on"],
    ),
    "merchants": (Merchant, None, ["name", "normalized_name"]),
    "transactions": (
        Transaction,
        "owner_user_id",
        [
            "account_id",
            "transfer_to_account_id",
            "category_id",
            "transaction_type",
            "title",
            "long_description",
            "merchant",
            "amount_minor",
            "currency",
            "transaction_date",
            "notes",
        ],
    ),
    "budgets": (
        Budget,
        "owner_user_id",
        [
            "category_id",
            "name",
            "amount_minor",
            "currency",
            "period",
            "period_start",
            "period_end",
            "alert_threshold_percent",
            "is_active",
        ],
    ),
    "meal_logs": (
        UserMealLog,
        "user_id",
        [
            "entry_date",
            "meal",
            "food_id",
            "food_name",
            "weight_g",
            "calories",
            "protein",
            "carbs",
            "fat",
            "calories_100g",
            "protein_100g",
            "carbs_100g",
            "fat_100g",
            "image",
        ],
    ),
}


def _owned_ref(db: Session, model, owner_col: str, ref_id, user: Profile) -> bool:
    return ref_id is None or (
        (row := db.get(model, ref_id)) is not None and getattr(row, owner_col) == user.id
    )


def _owned_category_ref(db: Session, ref_id, user: Profile) -> bool:
    if ref_id is None:
        return True
    category = db.get(Category, ref_id)
    return category is not None and (
        category.user_id == user.id or (category.user_id is None and category.is_system)
    )


def _category_name_key(name: str) -> str:
    return " ".join(name.split()).casefold()


def _upsert(db: Session, user: Profile, name: str, rec: Rec, result: dict) -> None:
    model, owner_col, fields = SPECS[name]
    if name != "merchants":
        data = {f: getattr(rec, f) for f in fields}
    if name == "merchants":
        merchant_rec = rec
        normalized_name = " ".join(merchant_rec.name.split()).casefold()
        if not normalized_name:
            raise HTTPException(422, "Merchant name cannot be empty")
        existing = db.scalar(
            select(Merchant).where(Merchant.normalized_name == normalized_name)
        )
        if existing is not None:
            accepted = {"entity": name, "id": str(rec.id)}
            if existing.id != rec.id:
                accepted["canonical_id"] = str(existing.id)
            result["accepted"].append(accepted)
            return
        if db.get(Merchant, rec.id) is not None:
            result["accepted"].append({"entity": name, "id": str(rec.id)})
            return
        row = Merchant(
            id=rec.id,
            name=" ".join(merchant_rec.name.split()),
            normalized_name=normalized_name,
            status="active",
            version=rec.version,
        )
        try:
            with db.begin_nested():
                db.add(row)
                db.flush()
        except IntegrityError:
            existing = db.scalar(
                select(Merchant).where(Merchant.normalized_name == normalized_name)
            )
            if existing is None:
                raise
            result["accepted"].append(
                {"entity": name, "id": str(rec.id), "canonical_id": str(existing.id)}
            )
            return
        result["accepted"].append({"entity": name, "id": str(rec.id)})
        return

    existing = db.get(model, rec.id)
    if (
        existing is not None
        and getattr(existing, owner_col) != user.id
        and not (name == "categories" and existing.user_id is None and existing.is_system)
    ):
        raise HTTPException(404, "Record not found")
    if name == "categories" and existing is not None and existing.user_id is None:
        result["accepted"].append({"entity": name, "id": str(rec.id)})
        return

    if name == "categories" and rec.status != "deleted":
        category_rec = rec
        normalized_name = _category_name_key(category_rec.name)
        if not normalized_name:
            raise HTTPException(422, "Category name cannot be empty")
        matches = db.scalars(
            select(Category).where(
                or_(
                    Category.user_id == user.id,
                    (Category.user_id.is_(None) & Category.is_system.is_(True)),
                ),
                Category.transaction_type == category_rec.transaction_type,
                Category.status == "active",
            )
        ).all()
        duplicate = next(
            (
                category
                for category in matches
                if category.id != rec.id
                and _category_name_key(category.name) == normalized_name
            ),
            None,
        )
        if duplicate is not None:
            result["accepted"].append(
                {
                    "entity": name,
                    "id": str(rec.id),
                    "canonical_id": str(duplicate.id),
                }
            )
            return

    if name == "transactions":
        if rec.context != "personal":  # group data goes through /transactions
            raise HTTPException(422, "Only personal transactions can be synced")
        account = db.get(Account, rec.account_id) if rec.account_id else None
        destination = (
            db.get(Account, rec.transfer_to_account_id) if rec.transfer_to_account_id else None
        )
        if rec.transaction_type == "transfer":
            if rec.category_id is None:
                raise HTTPException(422, "A category is required for transfers")
            category = db.get(Category, rec.category_id)
            if category is None:
                raise HTTPException(422, "Unknown category")
            error = transfer_category_account_error(
                category.name, bool(rec.account_id), bool(rec.transfer_to_account_id)
            )
            if error:
                raise HTTPException(422, error)
            if rec.account_id == rec.transfer_to_account_id:
                raise HTTPException(422, "A transfer must use different accounts")
            for account_id, selected in (
                (rec.account_id, account),
                (rec.transfer_to_account_id, destination),
            ):
                if account_id is not None and (
                    selected is None
                    or selected.user_id != user.id
                    or selected.status != "active"
                ):
                    raise HTTPException(422, "Unknown account")
        else:
            if rec.account_id is None or account is None or account.user_id != user.id or account.status != "active":
                raise HTTPException(422, "Unknown account")
            if rec.transfer_to_account_id is not None:
                raise HTTPException(422, "Only transfers can have a destination account")
        if rec.transaction_type not in {"expense", "income", "refund", "transfer"}:
            raise HTTPException(422, "Unsupported transaction type")
        if not _owned_category_ref(db, rec.category_id, user):
            raise HTTPException(422, "Unknown account or category")
        if rec.category_id:
            category = db.get(Category, rec.category_id)
            expected_type = "expense" if rec.transaction_type == "refund" else rec.transaction_type
            if category.transaction_type != expected_type:
                raise HTTPException(422, "Category does not match the transaction type")
    elif name == "due_payments":
        account = db.get(Account, rec.account_id)
        if account is None or account.user_id != user.id:
            raise HTTPException(422, "Unknown account")
    elif name == "budgets" and not _owned_category_ref(db, rec.category_id, user):
        raise HTTPException(422, "Unknown category")
    if name == "accounts" and (existing is None or rec.version > existing.version):
        if rec.status != "active":
            data["is_default"] = False
        elif data["is_default"]:
            clear_other_defaults(db, user.id, rec.id)
    if existing is None:
        extra = {"created_by": user.id} if name in ("transactions", "budgets") else {}
        row = model(id=rec.id, **{owner_col: user.id}, **extra, **data)
        if name == "transactions":
            row.context = "personal"
        row.status = rec.status
        row.version = rec.version
        db.add(row)
        db.flush()
    elif rec.version > existing.version:
        for k, v in data.items():
            setattr(existing, k, v)
        existing.status = rec.status
        existing.version = rec.version
        if name == "transactions" and rec.status == "deleted":
            existing.deleted_at = datetime.now(timezone.utc)
    elif rec.version < existing.version:
        result["conflicts"].append({"entity": name, "id": str(rec.id)})
    result["accepted"].append({"entity": name, "id": str(rec.id)})


def _push(body: BaseModel, entities: tuple[str, ...], user: Profile, db: Session) -> dict:
    result: dict = {"accepted": [], "conflicts": []}
    if "accounts" in entities and body.accounts:
        lock_account_defaults(db, user.id)
    # parents before children so foreign keys resolve
    if "categories" in entities:
        for rec in body.categories:
            _upsert(db, user, "categories", rec, result)
    category_aliases = {
        uuid.UUID(accepted["id"]): uuid.UUID(accepted["canonical_id"])
        for accepted in result["accepted"]
        if accepted["entity"] == "categories" and "canonical_id" in accepted
    }
    for name in (
        "accounts",
        "merchants",
        "transactions",
        "budgets",
        "due_payments",
        "meal_logs",
    ):
        if name not in entities:
            continue
        records = getattr(body, name)
        if name == "accounts":
            records = sorted(records, key=lambda rec: rec.status == "active" and rec.is_default)
        for rec in records:
            if name in {"transactions", "budgets"} and rec.category_id in category_aliases:
                rec = rec.model_copy(
                    update={"category_id": category_aliases[rec.category_id]}
                )
            _upsert(db, user, name, rec, result)
        db.flush()
    db.commit()
    return result


def _out(row, fields: list[str]) -> dict:
    d = {f: getattr(row, f) for f in ["id", "version", "status", "created_at", "updated_at", *fields]}
    return d


def _tag_added_by(db: Session, user: Profile, records: list[dict]) -> None:
    """Names the AI assistant that suggested a transaction, once the user confirmed it."""
    if not records:
        return
    confirmed = db.scalars(
        select(TransactionSuggestion).where(
            TransactionSuggestion.user_id == user.id,
            TransactionSuggestion.action == "add",
            TransactionSuggestion.status == "confirmed",
        )
    )
    sources = {suggestion.transaction_id: suggestion.source for suggestion in confirmed}
    for record in records:
        if record["id"] in sources:
            record["added_by"] = sources[record["id"]]


def _pull(
    since: datetime | None,
    entities: tuple[str, ...],
    with_groups: bool,
    user: Profile,
    db: Session,
) -> dict:
    server_time = datetime.now(timezone.utc)
    out: dict = {"server_time": server_time}
    for name in entities:
        model, owner_col, fields = SPECS[name]
        q = select(model)
        if owner_col is not None and name != "categories":
            q = q.where(getattr(model, owner_col) == user.id)
        elif name == "categories":
            q = q.where(
                or_(
                    Category.user_id == user.id,
                    (Category.user_id.is_(None) & Category.is_system.is_(True)),
                )
            )
        if name == "transactions":
            q = q.where(Transaction.context == "personal")
        if since is not None:
            q = q.where(model.updated_at > since)
        # Who added a meal is only told, never taken from a device.
        told = [*fields, "added_by"] if name == "meal_logs" else fields
        out[name] = [_out(r, told) for r in db.scalars(q)]
        if name == "transactions":
            _tag_added_by(db, user, out[name])
    if not with_groups:
        return out
    out["suggestions"] = suggestions.pending(db, user)
    out["groups"] = [
        {
            "id": group.id,
            "name": group.name,
            "description": group.description,
            "group_type": group.group_type,
            "currency": group.currency,
            "created_by": group.created_by,
        }
        for group in db.scalars(
            select(ExpenseGroup)
            .join(GroupMember)
            .where(
                GroupMember.user_id == user.id,
                GroupMember.status == "active",
                ExpenseGroup.status == "active",
            )
            .distinct()
        )
    ]
    out["invitations"] = [
        {
            "id": group.id,
            "name": group.name,
            "description": group.description,
            "group_type": group.group_type,
            "currency": group.currency,
            "created_by": group.created_by,
        }
        for group in db.scalars(
            select(ExpenseGroup)
            .join(GroupMember)
            .where(
                GroupMember.email == user.email,
                GroupMember.status == "invited",
                ExpenseGroup.status == "active",
            )
            .distinct()
        )
    ]
    return out


# ─── My Money ────────────────────────────────────────────────────────────────────────────
# Also carries the money group list and the AI suggestions waiting for review, which the client
# keeps as snapshots.


@router.post("/money/push")
def push_money(
    body: MoneyPushIn, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)
):
    return _push(body, MONEY, user, db)


@router.get("/money/pull")
def pull_money(
    since: datetime | None = None,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _pull(since, MONEY, True, user, db)


# ─── My Food ─────────────────────────────────────────────────────────────────────────────


@router.post("/food/push", dependencies=[Depends(require_feature("food"))])
def push_food(
    body: FoodPushIn, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)
):
    return _push(body, FOOD, user, db)


@router.get("/food/pull", dependencies=[Depends(require_feature("food"))])
def pull_food(
    since: datetime | None = None,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _pull(since, FOOD, False, user, db)
