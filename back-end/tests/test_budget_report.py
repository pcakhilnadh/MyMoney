import uuid
from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

import pytest

from app.models import Budget, Category, Profile, Transaction
from app.reports.budget import budget_between, build_budget_report, status_of
from app.reports.money import money, short
from tests.conftest import H

IST = ZoneInfo("Asia/Kolkata")
URL = "/api/v1/money/reports/budget"


def ask(c, user="alice", **changes):
    body = {
        "period": "year",
        "start": "2026-01-01",
        "end": "2026-12-31",
        "timezone": "Asia/Kolkata",
        **changes,
    }
    return c.post(URL, json=body, headers=H(user))


@pytest.fixture
def books(client):
    """Alice with a 1,000 monthly budget, 400 of it for food, and a few transactions."""
    ids = {
        name: uuid.UUID(client.get("/api/v1/auth/me", headers=H(name)).json()["id"])
        for name in ("alice", "bob")
    }
    with client.session_factory() as db:
        alice = db.get(Profile, ids["alice"])
        food = Category(user_id=alice.id, name="Food")
        travel = Category(user_id=alice.id, name="Travel")
        db.add_all([food, travel])
        db.flush()

        def budget(name, amount, category=None):
            db.add(
                Budget(
                    created_by=alice.id,
                    owner_user_id=alice.id,
                    category_id=category,
                    name=name,
                    amount_minor=amount,
                    period_start=date(2026, 1, 1),
                )
            )

        budget("Total monthly budget", 100_000)
        budget("Food", 40_000, food.id)

        def tx(day, amount, category, kind="expense", owner=alice.id, **extra):
            db.add(
                Transaction(
                    created_by=owner,
                    owner_user_id=owner,
                    category_id=category,
                    title=extra.pop("title", "Something"),
                    amount_minor=amount,
                    transaction_type=kind,
                    transaction_date=day,
                    **extra,
                )
            )

        def at(month, day, hour=9):
            return datetime(2026, month, day, hour, tzinfo=timezone.utc)

        tx(at(1, 5), 50_000, food.id, title="Groceries")
        tx(at(1, 9), 5_000, food.id, "refund")
        tx(at(2, 10), 120_000, travel.id, title="Flights")
        # 31 March 20:00 UTC is already 1 April in India.
        tx(at(3, 31, 20), 7_000, None, title="Late snack")
        # None of these count.
        tx(at(1, 6), 999_999, None, "income")
        tx(at(1, 6), 999_999, None, "transfer")
        tx(at(1, 6), 999_999, food.id, status="deleted")
        tx(at(1, 6), 999_999, None, owner=ids["bob"])
        tx(datetime(2025, 12, 31, 9, tzinfo=timezone.utc), 999_999, food.id)
        db.commit()
    return client, ids["alice"]


def report(books, period, start, end):
    client, alice = books
    with client.session_factory() as db:
        return build_budget_report(db, db.get(Profile, alice), period, start, end, IST)


def test_year_counts_net_spending_by_local_day(books):
    r = report(books, "year", date(2026, 1, 1), date(2026, 12, 31))
    assert [b.spent for b in r.buckets[:5]] == [45_000, 120_000, 0, 7_000, 0]
    assert (r.spent, r.budget, r.average) == (172_000, 1_200_000, round(172_000 / 12))
    assert [b.name for b in r.buckets if b.over] == ["February"]
    assert [(row.name, row.spent, row.budget) for row in r.rows] == [
        ("Travel", 120_000, None),
        ("Food", 45_000, 480_000),
        ("Uncategorised", 7_000, None),
    ]
    assert [(e.day, e.title) for e in r.largest][:2] == [
        (date(2026, 2, 10), "Flights"),
        (date(2026, 1, 5), "Groceries"),
    ]


def test_a_year_in_progress_keeps_its_full_budget_and_leaves_later_months_blank(books):
    r = report(books, "year", date(2026, 1, 1), date(2026, 2, 15))
    assert r.budget == 1_200_000
    assert [b.spent for b in r.buckets] == [45_000, 120_000, *[None] * 10]
    assert r.average == 82_500


@pytest.fixture
def newcomer(client):
    """Bob, who started in October: 300 then, nothing in November, 600 in December."""
    bob = uuid.UUID(client.get("/api/v1/auth/me", headers=H("bob")).json()["id"])
    with client.session_factory() as db:
        for month, amount in ((10, 30_000), (12, 60_000)):
            db.add(
                Transaction(
                    created_by=bob,
                    owner_user_id=bob,
                    title="Something",
                    amount_minor=amount,
                    transaction_date=datetime(2026, month, 20, 9, tzinfo=timezone.utc),
                )
            )
        db.commit()
    return client, bob


def test_the_average_starts_at_the_first_month_with_spending(newcomer):
    # October to December; the empty November counts, the months before October do not.
    year = report(newcomer, "year", date(2026, 1, 1), date(2026, 12, 31))
    assert (year.spent, year.average) == (90_000, 30_000)
    assert len(year.buckets) == 12
    chosen = report(newcomer, "custom", date(2026, 8, 1), date(2026, 11, 15))
    assert (chosen.spent, chosen.average) == (30_000, 20_000)


def test_the_average_counts_quiet_months_once_spending_has_started(newcomer):
    client, bob = newcomer
    with client.session_factory() as db:
        db.add(
            Transaction(
                created_by=bob,
                owner_user_id=bob,
                title="Last year",
                amount_minor=1_000,
                transaction_date=datetime(2025, 6, 1, 9, tzinfo=timezone.utc),
            )
        )
        db.commit()
    assert report(newcomer, "year", date(2026, 1, 1), date(2026, 12, 31)).average == 7_500


def test_a_period_before_any_spending_averages_zero(newcomer):
    assert report(newcomer, "year", date(2025, 1, 1), date(2025, 12, 31)).average == 0
    assert report(newcomer, "custom", date(2026, 2, 1), date(2026, 5, 9)).average == 0


def test_one_month_is_split_into_weeks(books):
    r = report(books, "month", date(2026, 1, 1), date(2026, 1, 31))
    assert (r.unit, [b.label for b in r.buckets]) == (
        "week",
        ["1–7", "8–14", "15–21", "22–28", "29–31"],
    )
    assert r.budget == 100_000
    # The refund is in the second week, so it cannot make that week negative.
    assert [b.spent for b in r.buckets] == [50_000, 0, 0, 0, 0]


def test_chosen_dates_get_the_budget_of_just_those_days(books):
    r = report(books, "custom", date(2026, 1, 17), date(2026, 2, 14))
    assert r.budget == round(100_000 * 15 / 31) + 50_000
    assert [b.budget for b in r.buckets] == [round(100_000 * 15 / 31), 50_000]


def test_status_uses_the_same_limits_as_the_app():
    limits = [status_of(n, 100) for n in (0, 84, 85, 100, 101)]
    assert limits == ["ok", "ok", "near", "near", "over"]
    assert status_of(50, None) == "none"


def test_each_grid_cell_is_judged_on_its_own_months_budget(books):
    r = report(books, "custom", date(2026, 1, 1), date(2026, 2, 14))
    food = next(row for row in r.rows if row.name == "Food")
    assert food.cell_budgets == [40_000, 20_000]
    assert [status_of(*pair) for pair in zip(food.cells, food.cell_budgets)] == ["over", "ok"]
    travel = next(row for row in r.rows if row.name == "Travel")
    assert travel.cell_budgets == [None, None]


def test_budget_between_counts_whole_months_exactly():
    assert budget_between(33_333, date(2026, 1, 1), date(2026, 12, 31)) == 33_333 * 12
    assert budget_between(30_000, date(2026, 4, 1), date(2026, 4, 15)) == 15_000


def test_amounts_follow_the_currency():
    assert money(86_459_400, "INR") == "₹8,64,594"
    assert money(99_900, "INR") == "₹999"
    assert money(86_459_400, "USD") == "$864,594"
    assert money(-120_000, "AED") == "−AED 1,200"
    assert [short(n, "INR") for n in (0, 1_000, 1_120_000, 10_019_700, 125_000_000)] == [
        "0",
        "<0.1K",
        "11.2K",
        "100.2K",
        "12.5L",
    ]


@pytest.mark.parametrize(
    "dates",
    [
        {},
        {"end": "2026-02-15"},
        {"period": "month", "start": "2026-01-01", "end": "2026-01-20"},
        {"period": "quarter", "start": "2026-01-01", "end": "2026-03-31"},
        {"period": "custom", "start": "2026-01-15", "end": "2027-01-14"},
        {"period": "custom", "start": "2026-01-05", "end": "2026-01-05"},
        {"period": "custom", "start": "2026-08-01", "end": "2026-08-31"},
    ],
)
def test_every_period_downloads_as_a_pdf(books, dates):
    response = ask(books[0], name="Alice 😀 A", **dates)
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert response.headers["cache-control"] == "no-store"
    assert response.content.startswith(b"%PDF-")
    assert b"https://mytracker.akhilnadhpc.in" in response.content


def test_someone_with_no_budget_or_spending_still_gets_a_report(client):
    assert ask(client, "carol").status_code == 200


def test_many_long_and_unprintable_names_still_fit(books):
    client, alice = books
    with client.session_factory() as db:
        for i in range(45):
            category = Category(user_id=alice, name=f"{'Very long name ' * 5}{i}" if i else "🍕🍕")
            db.add(category)
            db.flush()
            db.add(
                Transaction(
                    created_by=alice,
                    owner_user_id=alice,
                    category_id=category.id,
                    title="ചായ" if i % 2 else "W" * 200,
                    amount_minor=(i + 1) * 100_000_000,
                    transaction_date=datetime(2026, 5, 1, 9, tzinfo=timezone.utc),
                )
            )
        db.commit()
    assert ask(client).status_code == 200


@pytest.mark.parametrize(
    ("changes", "message"),
    [
        ({"start": "2026-12-31", "end": "2026-01-01"}, "before the To date"),
        ({"period": "custom", "start": "2025-01-01"}, "up to one year"),
        ({"start": "2026-02-01"}, "do not match"),
        ({"period": "month"}, "do not match"),
        ({"period": "quarter", "start": "2026-01-02", "end": "2026-03-31"}, "do not match"),
        ({"timezone": "Mars/Base"}, "Unknown time zone"),
        ({"timezone": "../../etc/passwd"}, "Unknown time zone"),
    ],
)
def test_bad_requests_are_explained(client, changes, message):
    response = ask(client, **changes)
    assert response.status_code == 422
    assert message in response.json()["detail"]


def test_huge_amounts_shrink_instead_of_being_cut_short(books, monkeypatch):
    from app.reports import pdf

    client, alice = books
    with client.session_factory() as db:
        profile = db.get(Profile, alice)
        for month in range(1, 13):
            db.add(
                Transaction(
                    created_by=alice,
                    owner_user_id=alice,
                    title="Land",
                    amount_minor=2_000_000_000,
                    transaction_date=datetime(2026, month, 2, tzinfo=timezone.utc),
                )
            )
        db.commit()
        drawn = []
        put = pdf._Document.text
        monkeypatch.setattr(
            pdf._Document, "text", lambda self, x, y, t: (drawn.append(t), put(self, x, y, t))[1]
        )
        r = build_budget_report(db, profile, "year", date(2026, 1, 1), date(2026, 12, 31), IST)
        pdf.render_budget_report(r, "INR", "A very long name " * 5, date(2026, 12, 31))
    assert money(r.spent, "INR") in drawn
    assert "Prepared on 31 December 2026" in drawn  # a long name never hides the date
    assert not [text for text in drawn if text.startswith("₹") and "…" in text]


def test_signing_in_is_required(client):
    assert client.post(URL, json={}).status_code == 401
