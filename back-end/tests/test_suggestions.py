import importlib
import uuid
from datetime import datetime, timedelta, timezone
from io import StringIO

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from fastapi import HTTPException
from sqlalchemy import create_engine, inspect

from app import suggestions
from app.db import Base
from app.models import Account, Category, Profile, Transaction, TransactionSuggestion
from tests.conftest import H

URL = "/api/v1/money/suggestions"
NOON = datetime(2026, 12, 10, 12, tzinfo=timezone.utc)
migration = importlib.import_module("migrations.versions.o6a7b8c9d0e1_transaction_suggestions")


class Books:
    """Alice's accounts and categories, and shortcuts to suggest and answer for her."""

    def __init__(self, client):
        self.client = client
        self.user_id = self.me("alice")
        with client.session_factory() as db:
            rows = {
                "bank": Account(user_id=self.user_id, name="Bank", account_type="bank"),
                "deposit": Account(user_id=self.user_id, name="FD", account_type="deposit"),
                "food": Category(user_id=self.user_id, name="Food"),
                "travel": Category(user_id=self.user_id, name="Travel"),
                "salary": Category(user_id=self.user_id, name="Salary", transaction_type="income"),
                "self": Category(
                    user_id=self.user_id, name="Self Transfer", transaction_type="transfer"
                ),
                "hidden": Category(user_id=self.user_id, name="Old", is_hidden=True),
                "theirs": Account(user_id=self.me("bob"), name="Bob's", account_type="bank"),
            }
            db.add_all(rows.values())
            db.commit()
            self.ids = {key: row.id for key, row in rows.items()}

    def me(self, name):
        return uuid.UUID(self.client.get("/api/v1/auth/me", headers=H(name)).json()["id"])

    def values(self, **changes):
        return {
            "transaction_type": "expense",
            "title": "Lunch",
            "amount_minor": 25_000,
            "account_id": self.ids["bank"],
            "category_id": self.ids["food"],
            "transaction_date": NOON,
            **changes,
        }

    def call(self, function, *args, **kwargs):
        with self.client.session_factory() as db:
            return function(db, db.get(Profile, self.user_id), "Claude", *args, **kwargs).id

    def add(self, external_ref=None, **changes):
        return self.call(suggestions.suggest_add, self.values(**changes), external_ref)

    def delete_from_before(self, tx_id):
        """Assistants could once suggest a delete, and some may still wait for an answer."""
        with self.client.session_factory() as db:
            suggestion = TransactionSuggestion(
                user_id=self.user_id,
                source="Claude",
                action="delete",
                transaction_id=tx_id,
                base_version=db.get(Transaction, tx_id).version,
            )
            db.add(suggestion)
            db.commit()
            return suggestion.id

    def record(self, **changes):
        """A transaction already in the books."""
        with self.client.session_factory() as db:
            tx = Transaction(
                created_by=self.user_id, owner_user_id=self.user_id, **self.values(**changes)
            )
            db.add(tx)
            db.commit()
            return tx.id

    def tx(self, tx_id):
        with self.client.session_factory() as db:
            return db.get(Transaction, tx_id)

    def waiting(self, user="alice"):
        return self.client.get(URL, headers=H(user)).json()

    def answer(self, suggestion_id, reply, user="alice"):
        return self.client.post(f"{URL}/{suggestion_id}/{reply}", headers=H(user))

    def recorded(self):
        return self.client.get("/api/v1/money/transactions", headers=H("alice")).json()


@pytest.fixture
def books(client):
    return Books(client)


def test_an_add_stays_out_of_the_books_until_confirmed(books):
    suggestion = books.add(title="  Lunch   with team ", merchant="Cafe")
    assert books.recorded() == []
    pulled = books.client.get("/api/v1/sync/money/pull", headers=H("alice")).json()
    assert pulled["transactions"] == []
    [shown] = books.waiting()
    assert (shown["action"], shown["source"], shown["outdated"]) == ("add", "Claude", False)
    assert shown["proposed"]["title"] == "Lunch with team"
    assert (shown["proposed"]["account"], shown["proposed"]["category"]) == ("Bank", "Food")

    assert books.answer(suggestion, "confirm").status_code == 204
    assert books.waiting() == []
    [tx] = books.recorded()
    assert (tx["title"], tx["amount_minor"], tx["merchant"]) == ("Lunch with team", 25_000, "Cafe")
    [synced] = books.client.get("/api/v1/sync/money/pull", headers=H("alice")).json()[
        "transactions"
    ]
    assert synced["id"] == tx["id"]


def test_only_what_the_assistant_added_is_marked_as_such(books):
    def synced(**params):
        found = books.client.get("/api/v1/sync/money/pull", params=params, headers=H("alice"))
        return {tx["title"]: tx for tx in found.json()["transactions"]}

    mine = books.record(title="Mine")
    added = books.add(title="Theirs")
    assert "Theirs" not in synced()
    before = datetime.now(timezone.utc).isoformat()
    books.answer(added, "confirm")
    books.answer(books.call(suggestions.suggest_edit, mine, {"amount_minor": 100}), "confirm")
    assert synced()["Theirs"]["added_by"] == "Claude"
    assert synced(since=before)["Theirs"]["added_by"] == "Claude"
    assert "added_by" not in synced()["Mine"]

    # Editing it in the app keeps the mark, and the app cannot set one itself.
    tx = synced()["Theirs"]
    pushed = {**tx, "title": "Edited", "version": tx["version"] + 1, "added_by": "Someone"}
    sent = books.client.post(
        "/api/v1/sync/money/push", json={"transactions": [pushed]}, headers=H("alice")
    )
    assert sent.status_code == 200, sent.text
    assert synced()["Edited"]["added_by"] == "Claude"


def test_the_sync_brings_what_waits_for_review(books):
    def synced(user="alice"):
        return books.client.get("/api/v1/sync/money/pull", headers=H(user)).json()

    lunch = books.record()
    added = books.add(title="Dinner")
    books.call(suggestions.suggest_edit, lunch, {"amount_minor": 100})
    found = {item["action"]: item for item in synced()["suggestions"]}
    assert found["add"]["transaction_id"] is None
    assert (found["edit"]["transaction_id"], found["edit"]["base_version"]) == (str(lunch), 1)
    assert synced("bob")["suggestions"] == []

    # The app shows its own copy at once, under the same id.
    books.answer(added, "confirm")
    after = synced()
    assert str(added) in {tx["id"] for tx in after["transactions"]}
    assert [item["action"] for item in after["suggestions"]] == ["edit"]


def test_confirming_twice_adds_once(books):
    suggestion = books.add()
    assert [books.answer(suggestion, "confirm").status_code for _ in range(2)] == [204, 204]
    assert len(books.recorded()) == 1
    assert books.answer(suggestion, "dismiss").status_code == 409


def test_a_dismissed_suggestion_is_gone_for_good(books):
    suggestion = books.add(external_ref="email-1")
    assert books.answer(suggestion, "dismiss").status_code == 204
    assert books.waiting() == books.recorded() == []
    assert books.answer(suggestion, "confirm").status_code == 409
    # The assistant reading the same email again does not bring it back.
    assert books.add(external_ref="email-1") == suggestion
    assert books.waiting() == []
    books.add(external_ref="email-2")
    assert len(books.waiting()) == 1


def test_the_user_can_correct_a_suggestion_before_confirming(books):
    suggestion = books.add()

    def revise(user="alice", **changes):
        return books.client.patch(f"{URL}/{suggestion}", json=changes, headers=H(user))

    revised = revise(title="Dinner", amount_minor=31_000, category_id=str(books.ids["travel"]))
    assert revised.status_code == 200
    assert revised.json()["proposed"]["category"] == "Travel"
    assert books.recorded() == []
    assert revise(account_id=str(books.ids["deposit"])).status_code == 422
    assert revise(amount_minor=None).status_code == 422
    assert revise(status="confirmed").status_code == 422
    assert revise("bob", title="Mine").status_code == 404
    assert books.answer(suggestion, "confirm").status_code == 204
    [tx] = books.recorded()
    assert (tx["title"], tx["amount_minor"]) == ("Dinner", 31_000)
    assert revise(title="Too late").status_code == 409


def test_a_suggested_edit_can_be_corrected_but_a_delete_cannot(books):
    tx_id = books.record()
    edit = books.call(suggestions.suggest_edit, tx_id, {"title": "Dinner"})
    url = f"{URL}/{edit}"
    assert books.client.patch(url, json={"title": "Supper"}, headers=H("alice")).status_code == 200
    assert books.answer(edit, "confirm").status_code == 204
    assert books.tx(tx_id).title == "Supper"
    url = f"{URL}/{books.delete_from_before(tx_id)}"
    assert books.client.patch(url, json={"title": "Supper"}, headers=H("alice")).status_code == 422


def test_an_edit_shows_both_sides_and_applies_when_confirmed(books):
    tx_id = books.record()
    suggestion = books.call(
        suggestions.suggest_edit, tx_id, {"amount_minor": 30_000, "category_id": books.ids["travel"]}
    )
    [shown] = books.waiting()
    assert (shown["current"]["amount_minor"], shown["proposed"]["amount_minor"]) == (25_000, 30_000)
    assert (shown["current"]["category"], shown["proposed"]["category"]) == ("Food", "Travel")
    assert books.tx(tx_id).amount_minor == 25_000

    assert books.answer(suggestion, "confirm").status_code == 204
    tx = books.tx(tx_id)
    assert (tx.amount_minor, tx.category_id, tx.version) == (30_000, books.ids["travel"], 2)
    assert tx.title == "Lunch"


def test_a_delete_applies_when_confirmed_and_can_still_be_recovered(books):
    tx_id = books.record()
    suggestion = books.delete_from_before(tx_id)
    assert books.waiting()[0]["current"]["title"] == "Lunch"
    assert books.tx(tx_id).status == "active"
    assert books.answer(suggestion, "confirm").status_code == 204
    tx = books.tx(tx_id)
    assert (tx.status, tx.version) == ("deleted", 2)
    assert tx.deleted_at is not None


@pytest.mark.parametrize("action", ["edit", "delete"])
def test_a_later_change_is_never_overwritten(books, action):
    tx_id = books.record()
    if action == "edit":
        suggestion = books.call(suggestions.suggest_edit, tx_id, {"title": "Dinner"})
    else:
        suggestion = books.delete_from_before(tx_id)
    with books.client.session_factory() as db:
        tx = db.get(Transaction, tx_id)
        tx.title, tx.version = "Changed on the phone", 2
        db.commit()
    assert books.waiting()[0]["outdated"] is True
    refused = books.answer(suggestion, "confirm")
    assert (refused.status_code, refused.json()["detail"]) == (409, suggestions.CHANGED)
    assert books.tx(tx_id).title == "Changed on the phone"
    assert books.answer(suggestion, "dismiss").status_code == 204


def test_only_the_latest_idea_for_a_transaction_waits(books):
    tx_id = books.record()
    books.call(suggestions.suggest_edit, tx_id, {"title": "Dinner"})
    books.call(suggestions.suggest_edit, tx_id, {"title": "Supper"})
    assert [item["proposed"]["title"] for item in books.waiting()] == ["Supper"]


def test_a_likely_duplicate_is_pointed_out(books):
    books.record(title="Cafe Coffee Day", transaction_date=NOON - timedelta(hours=20))
    books.add()
    books.add(amount_minor=25_001)
    books.add(transaction_date=NOON + timedelta(days=5))
    found = [item["possible_duplicate"] for item in books.waiting()]
    assert [item and item["title"] for item in found] == [None, None, "Cafe Coffee Day"]


def test_suggestions_are_private(books):
    suggestion = books.add()
    assert books.waiting("bob") == []
    assert books.answer(suggestion, "confirm", "bob").status_code == 404
    assert books.answer(suggestion, "dismiss", "bob").status_code == 404
    assert books.client.get(URL).status_code == 401


@pytest.mark.parametrize(
    ("changes", "message"),
    [
        ({"account_id": "theirs"}, "An active account owned"),
        ({"account_id": "deposit"}, "only take transfers"),
        ({"account_id": None}, "An active account owned"),
        ({"category_id": "salary"}, "does not match"),
        ({"category_id": "hidden"}, "Hidden categories"),
        ({"category_id": None}, "A category is required"),
        ({"category_id": uuid.uuid4()}, "Unknown category"),
        ({"transaction_type": "gift"}, "Unsupported"),
        ({"amount_minor": 0}, "amount_minor"),
        ({"title": "   "}, "A title"),
        ({"title": "x" * 121}, "A title"),
        ({"transaction_date": datetime(2026, 12, 10)}, "time zone"),
        ({"transaction_type": "transfer", "category_id": "self"}, "requires both"),
    ],
)
def test_an_assistant_is_held_to_the_apps_rules(books, changes, message):
    changes = {k: books.ids.get(v, v) if isinstance(v, str) else v for k, v in changes.items()}
    with pytest.raises(HTTPException) as refused:
        books.add(**changes)
    assert refused.value.status_code == 422
    assert message in refused.value.detail
    assert books.waiting() == []


def test_every_type_of_transaction_can_be_suggested(books):
    books.add(transaction_type="refund")
    books.add(transaction_type="income", category_id=books.ids["salary"])
    books.add(
        transaction_type="transfer",
        category_id=books.ids["self"],
        transfer_to_account_id=books.ids["deposit"],
    )
    for item in books.waiting():
        assert books.answer(item["id"], "confirm").status_code == 204
    assert {tx["transaction_type"] for tx in books.recorded()} == {"refund", "income", "transfer"}


def test_rules_are_checked_again_on_confirming(books):
    suggestion = books.add()
    with books.client.session_factory() as db:
        db.get(Account, books.ids["bank"]).status = "inactive"
        db.commit()
    assert books.answer(suggestion, "confirm").status_code == 422
    assert books.recorded() == []
    assert len(books.waiting()) == 1


def test_edits_need_a_real_change_to_an_own_personal_transaction(books):
    tx_id = books.record()
    group_tx = books.record(context="group")

    def refused(function, *args):
        with pytest.raises(HTTPException) as error:
            books.call(function, *args)
        return error.value.status_code

    assert refused(suggestions.suggest_edit, tx_id, {"title": "Lunch"}) == 422
    assert refused(suggestions.suggest_edit, tx_id, {"owner_user_id": uuid.uuid4()}) == 422
    assert refused(suggestions.suggest_edit, uuid.uuid4(), {"title": "Dinner"}) == 404
    assert refused(suggestions.suggest_edit, group_tx, {"title": "Dinner"}) == 422


def test_the_list_has_a_limit(books, monkeypatch):
    monkeypatch.setattr(suggestions, "MAX_PENDING", 2)
    books.add()
    books.add()
    with pytest.raises(HTTPException) as refused:
        books.add()
    assert refused.value.status_code == 429


def test_the_migration_matches_the_model():
    engine = create_engine("sqlite://")
    others = [t for t in Base.metadata.sorted_tables if t.name != "transaction_suggestions"]
    Base.metadata.create_all(engine, tables=others)
    with engine.begin() as connection:
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
            columns = {c["name"]: c["nullable"] for c in inspect(connection).get_columns("transaction_suggestions")}
            assert columns == {
                c.name: c.nullable for c in TransactionSuggestion.__table__.columns
            }
            migration.downgrade()
            assert "transaction_suggestions" not in inspect(connection).get_table_names()
    output = StringIO()
    postgres = MigrationContext.configure(
        dialect_name="postgresql", opts={"as_sql": True, "output_buffer": output}
    )
    with Operations.context(postgres):
        migration.upgrade()
    assert "CREATE TABLE transaction_suggestions" in output.getvalue()
