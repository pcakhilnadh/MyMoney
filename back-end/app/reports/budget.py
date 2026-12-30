"""The numbers behind the budget report: spending against budgets over a period.

Follows the app's Budgets page: spending is expenses minus refunds, days are the user's local
days, and budgets are monthly amounts (the current ones; earlier amounts are not kept).
"""

import calendar
import uuid
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta, timezone
from typing import Literal
from zoneinfo import ZoneInfo

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models import Budget, Category, Profile, Transaction

Period = Literal["year", "month", "quarter", "custom"]
Status = Literal["ok", "near", "over", "none"]

# The category-less Budget row that holds the overall monthly budget (front-end lib/budget.ts).
TOTAL_BUDGET_NAME = "Total monthly budget"
LARGEST = 6
# From this share a budget counts as nearly used (front-end lib/budget-periods.ts).
NEAR = 0.85
MONTHS = list(calendar.month_name)


@dataclass
class Bucket:
    """One column of the report: a month, or a week when the period is within one month."""

    start: date
    end: date
    label: str
    name: str
    # None for a bucket that has not started yet.
    spent: int | None = 0
    budget: int | None = None

    @property
    def over(self) -> bool:
        return self.budget is not None and (self.spent or 0) > self.budget


@dataclass
class Row:
    name: str
    budget: int | None
    spent: int = 0
    cells: list[int] = field(default_factory=list)
    # The budget for each cell, None throughout without one.
    cell_budgets: list[int | None] = field(default_factory=list)


@dataclass
class Expense:
    day: date
    title: str
    category: str
    amount: int


@dataclass
class BudgetReport:
    period: Period
    title: str
    start: date
    end: date
    unit: Literal["month", "week"]
    buckets: list[Bucket]
    rows: list[Row]
    spent: int
    budget: int | None
    monthly_budget: int | None
    average: int
    average_label: str
    largest: list[Expense]


def status_of(spent: int, budget: int | None) -> Status:
    if not budget:
        return "none"
    if spent > budget:
        return "over"
    return "near" if spent >= budget * NEAR else "ok"


def month_end(day: date) -> date:
    return day.replace(day=calendar.monthrange(day.year, day.month)[1])


def budget_between(monthly: int, start: date, end: date) -> int:
    """A monthly budget over some dates: whole months in full, part months by their days."""
    total = 0
    day = start
    while day <= end:
        last = min(month_end(day), end)
        total += round(monthly * ((last - day).days + 1) / month_end(day).day)
        day = last + timedelta(days=1)
    return total


def day_name(day: date, year: bool = True) -> str:
    return f"{day.day} {MONTHS[day.month]}" + (f" {day.year}" if year else "")


def _title(period: Period, start: date, end: date) -> str:
    if period == "year":
        return f"Calendar year {start.year}"
    if period == "month":
        return f"{MONTHS[start.month]} {start.year}"
    if period == "quarter":
        first = MONTHS[start.month] + (f" {start.year}" if start.year != end.year else "")
        return f"{first} to {MONTHS[end.month]} {end.year}"
    short = f"{start.day} {MONTHS[start.month][:3]}" + (
        f" {start.year}" if start.year != end.year else ""
    )
    return f"{short} to {end.day} {MONTHS[end.month][:3]} {end.year}"


def _buckets(start: date, end: date) -> tuple[Literal["month", "week"], list[Bucket]]:
    buckets = []
    day = start
    if (start.year, start.month) == (end.year, end.month):
        while day <= end:
            last = min(day + timedelta(days=6), end)
            span = f"{day.day}–{last.day}" if last != day else str(day.day)
            buckets.append(Bucket(day, last, span, f"{span} {MONTHS[day.month]}"))
            day = last + timedelta(days=1)
        return "week", buckets
    years = start.year != end.year
    while day <= end:
        last = min(month_end(day), end)
        label = MONTHS[day.month][:3]
        if years and (day == start or day.month == 1):
            label += f" {day.year % 100:02d}"
        name = MONTHS[day.month] + (f" {day.year}" if years else "")
        buckets.append(Bucket(day, last, label, name))
        day = last + timedelta(days=1)
    return "month", buckets


def _local_day(moment: datetime, tz: ZoneInfo) -> date:
    if moment.tzinfo is None:  # SQLite drops the zone; it is always UTC.
        moment = moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(tz).date()


def _first_spending_month(db: Session, user: Profile, tz: ZoneInfo) -> date | None:
    """The first day of the month the user first recorded an expense in."""
    first = db.scalar(
        select(func.min(Transaction.transaction_date)).where(
            Transaction.owner_user_id == user.id,
            Transaction.context == "personal",
            Transaction.status.in_(("active", "archived")),
            Transaction.transaction_type == "expense",
        )
    )
    return _local_day(first, tz).replace(day=1) if first else None


def build_budget_report(
    db: Session, user: Profile, period: Period, start: date, end: date, tz: ZoneInfo
) -> BudgetReport:
    """`end` is the last day counted. Named periods still in progress are judged against the
    whole period's budget, as on the Budgets page; chosen dates against just those dates."""
    full_end = end
    if period == "year":
        full_end = date(start.year, 12, 31)
    elif period in ("month", "quarter"):
        full_end = month_end(end)
    unit, buckets = _buckets(start, full_end)

    categories = {
        c.id: c
        for c in db.scalars(
            select(Category).where(or_(Category.user_id == user.id, Category.user_id.is_(None)))
        )
    }
    expense_ids = {
        c.name: c.id for c in categories.values() if c.transaction_type == "expense"
    }
    monthly_total: int | None = None
    monthly: dict[uuid.UUID | None, int] = {}
    names: dict[uuid.UUID | None, str] = {c.id: c.name for c in categories.values()}
    for budget in db.scalars(
        select(Budget)
        .where(Budget.owner_user_id == user.id, Budget.group_id.is_(None), Budget.status == "active")
        .order_by(Budget.created_at)
    ):
        if budget.category_id is None and budget.name == TOTAL_BUDGET_NAME:
            monthly_total = budget.amount_minor if monthly_total is None else monthly_total
            continue
        # Older category budgets were saved with only the category's name.
        key = budget.category_id or expense_ids.get(budget.name)
        monthly.setdefault(key, budget.amount_minor)
        names.setdefault(key, budget.name)

    after = end + timedelta(days=1)
    transactions = db.scalars(
        select(Transaction).where(
            Transaction.owner_user_id == user.id,
            Transaction.context == "personal",
            Transaction.status.in_(("active", "archived")),
            Transaction.transaction_type.in_(("expense", "refund")),
            Transaction.transaction_date
            >= datetime.combine(start, time.min, tz).astimezone(timezone.utc),
            Transaction.transaction_date
            < datetime.combine(after, time.min, tz).astimezone(timezone.utc),
        )
    )
    grid: dict[uuid.UUID | None, list[int]] = {key: [0] * len(buckets) for key in monthly}
    expenses: list[Expense] = []
    for tx in transactions:
        day = _local_day(tx.transaction_date, tz)
        index = next((i for i, b in enumerate(buckets) if b.start <= day <= b.end), None)
        if index is None:
            continue
        cells = grid.setdefault(tx.category_id, [0] * len(buckets))
        if tx.transaction_type == "expense":
            cells[index] += tx.amount_minor
            category = names.get(tx.category_id) or "Uncategorised"
            expenses.append(Expense(day, tx.title, category, tx.amount_minor))
        else:
            cells[index] -= tx.amount_minor

    for i, bucket in enumerate(buckets):
        if bucket.start > end:
            bucket.spent = None
        else:
            bucket.spent = max(sum(cells[i] for cells in grid.values()), 0)
        if monthly_total is not None:
            bucket.budget = budget_between(monthly_total, bucket.start, bucket.end)
    rows = [
        Row(
            name=names.get(key) or "Uncategorised",
            budget=budget_between(monthly[key], start, full_end) if key in monthly else None,
            spent=max(sum(cells), 0),
            cells=[max(cell, 0) for cell in cells],
            cell_budgets=[
                budget_between(monthly[key], b.start, b.end) if key in monthly else None
                for b in buckets
            ],
        )
        for key, cells in grid.items()
    ]
    rows = [row for row in rows if row.spent or row.budget]
    rows.sort(key=lambda row: (-row.spent, row.name))

    spent = sum(bucket.spent or 0 for bucket in buckets)
    if unit == "week":
        average, average_label = spent / ((end - start).days + 1), "Average a day"
    else:
        # Months before the first spending ever recorded would only drag the average down. Part
        # months count by their days when dates were chosen; a named period counts the months
        # that have started.
        since = max(start, _first_spending_month(db, user, tz) or start)
        months = (
            budget_between(1_000_000, since, end) / 1_000_000
            if period == "custom"
            else sum(b.spent is not None and b.end >= since for b in buckets)
        )
        months = months or 1  # nothing was spent until after this period
        average, average_label = spent / months, "Average a month"
    expenses.sort(key=lambda e: (-e.amount, e.day))
    return BudgetReport(
        period=period,
        title=_title(period, start, end),
        start=start,
        end=end,
        unit=unit,
        buckets=buckets,
        rows=rows,
        spent=spent,
        budget=(
            None if monthly_total is None else budget_between(monthly_total, start, full_end)
        ),
        monthly_budget=monthly_total,
        average=round(average),
        average_label=average_label,
        largest=expenses[:LARGEST],
    )
