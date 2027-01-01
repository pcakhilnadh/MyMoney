"""What waits for someone in the app's bell, for an AI assistant to remind them of.

The app works this out on the device (front-end/src/notifications/sources.ts); keep the rules and
words the same. Two things differ. Meals an assistant logged are left out, as it already knows
them. And tapping the streak reminder hides it only on that device.
"""

import calendar
import uuid
from dataclasses import dataclass
from datetime import date, datetime, timedelta

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app import memberships
from app.entitlements import entitlements_for
from app.models import (
    Account,
    Budget,
    DuePayment,
    ExpenseGroup,
    GroupMember,
    PlateKitchen,
    PlateKitchenMember,
    PlateMeal,
    PlateMealAttendee,
    PlatePrepTask,
    PlateSettings,
    Profile,
    Transaction,
    TransactionSuggestion,
    UserMealLog,
)
from app.reports.budget import TOTAL_BUDGET_NAME
from app.reports.money import money

DUE_WITHIN_DAYS = 7
STREAK_FROM_HOUR = 18
# Credit cards and loans: the opening balance is what is owed.
WITH_DUE_DATE = ("credit_card", "loan", "loan_payable")


@dataclass(frozen=True)
class Notification:
    app: str
    title: str
    text: str
    # The screen where it is dealt with.
    path: str


def waiting(db: Session, user: Profile, now: datetime) -> list[Notification]:
    """Everything in the user's bell at `now`, which is in their own time zone."""
    features = entitlements_for(db, user.role)
    found: list[Notification] = []
    if "money" in features:
        found += _money(db, user, now.date())
    if "food" in features:
        found += _food(db, user, now)
    if "plate" in features:
        found += _plate(db, user, now)
    return found


def _counted(count: int, thing: str) -> str:
    return f"{count} {thing}{'' if count == 1 else 's'}"


# ---------- My Money ----------
def _money(db: Session, user: Profile, today: date) -> list[Notification]:
    found = _suggestions(db, user) + _dues(db, user, today)
    groups = db.scalars(
        select(ExpenseGroup)
        .join(GroupMember)
        .where(memberships.invites_for(db, GroupMember, user.email).whereclause)
        .order_by(ExpenseGroup.name)
    )
    found += [
        Notification("My Money", f"Join {g.name}?", "You’re invited to this group", "/money/groups")
        for g in groups
    ]
    return found + _budget_step(db, user)


def _suggestions(db: Session, user: Profile) -> list[Notification]:
    rows = db.execute(
        select(TransactionSuggestion.action, TransactionSuggestion.source).where(
            TransactionSuggestion.user_id == user.id, TransactionSuggestion.status == "pending"
        )
    ).all()
    if not rows:
        return []
    sources = {source for _, source in rows}
    who = sources.pop() if len(sources) == 1 else "your AI assistants"
    if all(action == "add" for action, _ in rows):
        title, text = _counted(len(rows), "new transaction"), f"Detected by {who}"
    else:
        title, text = _counted(len(rows), "new suggestion"), f"From {who}"
    return [Notification("My Money", title, text, "/money/review")]


def next_due_date(day: int, today: date) -> date:
    """The next date, today included, a payment falls due; short months use their last day."""

    def due_in(year: int, month: int) -> date:
        return date(year, month, min(day, calendar.monthrange(year, month)[1]))

    this_month = due_in(today.year, today.month)
    if this_month >= today:
        return this_month
    return due_in(today.year + today.month // 12, today.month % 12 + 1)


def _owed(db: Session, user: Profile, account: Account) -> int:
    def total(*conditions) -> int:
        return db.scalar(
            select(func.coalesce(func.sum(Transaction.amount_minor), 0)).where(
                Transaction.owner_user_id == user.id,
                Transaction.status != "deleted",
                *conditions,
            )
        )

    spent = total(
        Transaction.account_id == account.id,
        Transaction.transaction_type.in_(("expense", "transfer")),
    )
    paid = total(
        or_(
            (Transaction.account_id == account.id)
            & Transaction.transaction_type.in_(("income", "refund")),
            (Transaction.transfer_to_account_id == account.id)
            & (Transaction.transaction_type == "transfer"),
        )
    )
    return account.opening_balance + spent - paid


def _amount(minor: int, currency: str) -> str:
    whole, rest = divmod(minor, 100)
    return money(whole * 100, currency) + (f".{rest:02d}" if rest else "")


def _dues(db: Session, user: Profile, today: date) -> list[Notification]:
    accounts = db.scalars(
        select(Account).where(
            Account.user_id == user.id,
            Account.status == "active",
            Account.account_type.in_(WITH_DUE_DATE),
            Account.payment_due_day.is_not(None),
        )
    )
    dues = []
    for account in accounts:
        due = next_due_date(account.payment_due_day, today)
        days_left = (due - today).days
        if days_left > DUE_WITHIN_DAYS:
            continue
        paid = db.scalar(
            select(DuePayment.id).where(
                DuePayment.user_id == user.id,
                DuePayment.account_id == account.id,
                DuePayment.due_date == due,
                DuePayment.status != "deleted",
            )
        )
        owed = _owed(db, user, account)
        if paid is None and owed > 0:
            dues.append((days_left, account.name, owed))
    return [
        Notification(
            "My Money",
            f"{name} payment due",
            f"{_amount(owed, user.preferred_currency)} · "
            + (f"in {_counted(days_left, 'day')}" if days_left else "today"),
            "/money/home#payments",
        )
        for days_left, name, owed in sorted(dues)
    ]


def _budget_step(db: Session, user: Profile) -> list[Notification]:
    """A monthly budget first, then its share for one category."""
    budgets = db.execute(
        select(Budget.category_id, Budget.name).where(
            Budget.owner_user_id == user.id, Budget.group_id.is_(None), Budget.status == "active"
        )
    ).all()
    totals = [b for b in budgets if b.category_id is None and b.name == TOTAL_BUDGET_NAME]
    if not totals:
        return [
            Notification(
                "My Money",
                "Set your monthly budget",
                "See what is safe to spend each day",
                "/money/budgets/edit?total=1",
            )
        ]
    if len(totals) == len(budgets):
        return [
            Notification(
                "My Money",
                "Allocate your budget",
                "Give at least one category its share",
                "/money/budgets/allocate",
            )
        ]
    return []


# ---------- My Food ----------
def _food(db: Session, user: Profile, now: datetime) -> list[Notification]:
    """In the evening, a streak that ends today without a meal."""
    if now.hour < STREAK_FROM_HOUR:
        return []
    today = now.date()
    days = set(
        db.scalars(
            select(UserMealLog.entry_date)
            .where(
                UserMealLog.user_id == user.id,
                UserMealLog.status != "deleted",
                UserMealLog.entry_date <= today,
            )
            .distinct()
        )
    )
    if today in days:
        return []
    streak = 0
    while today - timedelta(days=streak + 1) in days:
        streak += 1
    if not streak:
        return []
    return [
        Notification(
            "My Food", f"Keep your {streak} day streak", "No meal logged today yet", "/food/add"
        )
    ]


# ---------- My Plate ----------
def _plate(db: Session, user: Profile, now: datetime) -> list[Notification]:
    kitchens = db.scalars(
        select(PlateKitchen)
        .join(PlateKitchenMember, PlateKitchenMember.kitchen_id == PlateKitchen.id)
        .where(memberships.invites_for(db, PlateKitchenMember, user.email).whereclause)
        .order_by(PlateKitchen.name)
    )
    found = [
        Notification(
            "My Plate",
            f"Join {k.emoji} {k.name}?",
            "You’re invited to this kitchen",
            "/plate/kitchens",
        )
        for k in kitchens
    ]
    settings = db.get(PlateSettings, user.id)
    enabled = settings.reminder_enabled if settings else True
    reminder_time = settings.reminder_time if settings else "20:00"
    if enabled and now.strftime("%H:%M") >= reminder_time:
        left = _open_prep(db, user.id, now.date() + timedelta(days=1))
        if left:
            text = f"{_counted(left, 'thing')} still to do"
            found.append(Notification("My Plate", "Prep for tomorrow", text, "/plate/today"))
    return found


def _open_prep(db: Session, user_id: uuid.UUID, day: date) -> int:
    """What is left to prepare for the meals this person cooks, alone or together."""
    my_kitchens = select(PlateKitchenMember.kitchen_id).where(
        PlateKitchenMember.user_id == user_id, PlateKitchenMember.status == "active"
    )
    eating = select(PlateMealAttendee.meal_id).where(PlateMealAttendee.user_id == user_id)
    return db.scalar(
        select(func.count(PlatePrepTask.id))
        .join(PlateMeal, PlateMeal.id == PlatePrepTask.meal_id)
        .where(
            PlateMeal.kitchen_id.in_(my_kitchens),
            PlateMeal.meal_date == day,
            PlatePrepTask.done_at.is_(None),
            or_(
                (PlateMeal.chef_type == "MEMBER") & (PlateMeal.chef_user_id == user_id),
                (PlateMeal.chef_type == "TOGETHER") & PlateMeal.id.in_(eating),
            ),
        )
    )
