"""The bell as an assistant reads it: the same rules as front-end/src/notifications/sources.ts."""

from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from app import entitlements, notifications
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
    UserMealLog,
)
from tests.test_suggestions import Books

IST = ZoneInfo("Asia/Kolkata")
TODAY = date(2026, 12, 10)


def at(hour, minute=0):
    return datetime(2026, 12, 10, hour, minute, tzinfo=IST)


@pytest.fixture
def books(client, monkeypatch):
    monkeypatch.setitem(
        entitlements.DEFAULT_ENTITLEMENTS, "member", ("money", "food", "plate")
    )
    return Books(client)


@pytest.fixture
def db(client):
    with client.session_factory() as session:
        yield session


def bell(db, books, now=None, app=None):
    """Titles and texts, without the budget step unless asked for."""
    db.commit()
    found = notifications.waiting(db, db.get(Profile, books.user_id), now or at(12))
    return [
        (n.title, n.text)
        for n in found
        if (app is None and "budget" not in n.title) or n.app == app
    ]


@pytest.mark.parametrize(
    "day, today, due",
    [
        (10, TODAY, TODAY),
        (9, TODAY, date(2027, 1, 9)),
        (31, date(2027, 2, 3), date(2027, 2, 28)),
        (31, date(2027, 4, 30), date(2027, 4, 30)),
        (5, date(2026, 11, 6), date(2026, 12, 5)),
    ],
)
def test_next_due_date(day, today, due):
    assert notifications.next_due_date(day, today) == due


def test_a_payment_due_shows_until_paid_or_nothing_is_owed(db, books):
    me = books.user_id
    card = Account(
        user_id=me, name="Card", account_type="credit_card", opening_balance=1_000_000,
        payment_due_day=13,
    )
    later = Account(
        user_id=me, name="Loan", account_type="loan", opening_balance=5_000, payment_due_day=18
    )
    theirs = Account(
        user_id=books.me("bob"), name="Bob's card", account_type="credit_card",
        opening_balance=5_000, payment_due_day=13,
    )
    db.add_all([card, later, theirs])
    db.flush()

    def move(kind, amount, **accounts):
        db.add(
            Transaction(
                created_by=me, owner_user_id=me, title="x", transaction_type=kind,
                amount_minor=amount, transaction_date=at(9), **accounts,
            )
        )

    move("expense", 300_050, account_id=card.id)
    move("refund", 50_000, account_id=card.id)
    assert bell(db, books) == [("Card payment due", "₹12,500.50 · in 3 days")]
    assert bell(db, books, at(12) + timedelta(days=3))[0][1] == "₹12,500.50 · today"

    payment = DuePayment(
        user_id=me, account_id=card.id, amount_minor=1, due_date=date(2026, 12, 13), paid_on=TODAY
    )
    db.add(payment)
    assert bell(db, books) == []
    db.delete(payment)
    move("transfer", 1_250_050, account_id=books.ids["bank"], transfer_to_account_id=card.id)
    assert bell(db, books) == []


def test_asks_for_a_budget_then_for_an_allocation(db, books):
    def add(name, category=None):
        db.add(
            Budget(
                created_by=books.user_id, owner_user_id=books.user_id, category_id=category,
                name=name, amount_minor=100, period_start=TODAY,
            )
        )

    def step():
        return [title for title, _ in bell(db, books, app="My Money")]

    assert step() == ["Set your monthly budget"]
    add("Total monthly budget")
    assert step() == ["Allocate your budget"]
    add("Food", books.ids["food"])
    assert step() == []


def test_invitations_to_groups_and_kitchens(db, books):
    bob = books.me("bob")
    email = db.get(Profile, books.user_id).email
    group = ExpenseGroup(name="Goa Trip", created_by=bob)
    kitchen = PlateKitchen(
        name="Family", emoji="🏡", group_type="family", owner_id=bob, color="#ffffff"
    )
    db.add_all([group, kitchen])
    db.flush()
    db.add_all(
        [
            GroupMember(group_id=group.id, email=email, status="invited"),
            PlateKitchenMember(kitchen_id=kitchen.id, email=email, status="invited"),
        ]
    )
    assert bell(db, books) == [
        ("Join Goa Trip?", "You’re invited to this group"),
        ("Join 🏡 Family?", "You’re invited to this kitchen"),
    ]


def test_a_streak_is_only_mentioned_in_an_evening_without_a_meal(db, books):
    def ate(days_ago, **more):
        db.add(
            UserMealLog(
                user_id=books.user_id, entry_date=TODAY - timedelta(days=days_ago), meal="lunch",
                food_id="x", food_name="Rice", **more,
            )
        )

    ate(0, status="deleted")
    for days_ago in (1, 2, 4):
        ate(days_ago)
    assert bell(db, books, at(17, 59)) == []
    assert bell(db, books, at(18)) == [("Keep your 2 day streak", "No meal logged today yet")]
    ate(0)
    assert bell(db, books, at(18)) == []


def test_prep_waits_for_the_reminder_time_and_only_my_own_cooking(db, books):
    me, bob = books.user_id, books.me("bob")
    kitchen = PlateKitchen(
        name="Home", emoji="🏡", group_type="family", owner_id=me, color="#ffffff"
    )
    db.add(kitchen)
    db.flush()
    db.add(PlateKitchenMember(kitchen_id=kitchen.id, user_id=me, status="active"))

    def cook(chef_type, chef=None, eats=(), days=1):
        meal = PlateMeal(
            kitchen_id=kitchen.id, meal_date=TODAY + timedelta(days=days), meal_slot="D",
            title="Rajma", chef_type=chef_type, chef_user_id=chef, created_by=me,
        )
        db.add(meal)
        db.flush()
        db.add_all(PlateMealAttendee(meal_id=meal.id, user_id=person) for person in eats)
        db.add(PlatePrepTask(meal_id=meal.id, title="Soak"))
        db.add(PlatePrepTask(meal_id=meal.id, title="Chop", done_by=me, done_at=at(9)))

    cook("MEMBER", bob)
    cook("MEMBER", me, days=2)
    assert bell(db, books, at(21)) == []
    cook("MEMBER", me)
    cook("TOGETHER", eats=[me, bob])
    assert bell(db, books, at(19, 59)) == []
    assert bell(db, books, at(20)) == [("Prep for tomorrow", "2 things still to do")]
    db.add(PlateSettings(user_id=me, reminder_enabled=False))
    assert bell(db, books, at(21)) == []


def test_apps_the_user_cannot_open_say_nothing(db, books, monkeypatch):
    db.add(
        UserMealLog(
            user_id=books.user_id, entry_date=TODAY - timedelta(days=1), meal="lunch",
            food_id="x", food_name="Rice",
        )
    )
    assert bell(db, books, at(20))
    monkeypatch.setitem(entitlements.DEFAULT_ENTITLEMENTS, "member", ("money",))
    assert bell(db, books, at(20)) == []
