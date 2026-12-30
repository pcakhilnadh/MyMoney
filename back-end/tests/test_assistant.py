"""An AI assistant connecting to /api/mcp, the way Claude or ChatGPT does. Only Google is faked."""

import base64
import hashlib
import html
import importlib
import json
import re
from io import StringIO
from urllib.parse import parse_qs, urlparse

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from fastapi import FastAPI
from fastapi.testclient import TestClient
from fastmcp.server.auth import AccessToken
from sqlalchemy import create_engine, event, inspect, select

from app import db as database
from app.assistant.connections import GRANTS
from app.assistant.server import SCOPES, attach
from app.config import Settings
from app.models import AssistantConnection, AssistantSignIn, Transaction, TransactionSuggestion
from tests.conftest import H
from tests.test_suggestions import Books

ORIGIN = "https://example.test"
CALLBACK = "https://assistant.test/callback"
MCP = "/api/mcp"
IST = "Asia/Kolkata"
VERIFIER = "v" * 64


def config(**changes):
    values = {
        "database_url": "sqlite://",
        "app_url": ORIGIN,
        "google_client_id": "test-google-client",
        "google_client_secret": "test-google-secret",
        "mcp_signing_key": "a-signing-key-only-for-tests",
        **changes,
    }
    return Settings(_env_file=None, **values)


class FakeGoogle:
    """Stands in for Google's token exchange. The code is the person signing in."""

    async def fetch_token(self, *, code, **_):
        return {
            "access_token": f"google-{code}",
            "refresh_token": f"google-refresh-{code}",
            "expires_in": 3600,
            "scope": " ".join(SCOPES),
        }

    async def aclose(self):
        pass


class Assistant:
    def __init__(self, web, provider):
        self.web, self.provider, self.token = web, provider, None
        self.first_client = None

    def register(self, name="Claude"):
        made = self.web.post(
            "/api/register",
            json={
                "client_name": name,
                "redirect_uris": [CALLBACK],
                "token_endpoint_auth_method": "none",
                "application_type": "web",
            },
        )
        assert made.status_code == 201, made.text
        return made.json()["client_id"]

    def ask(self, client_id):
        """The page where the person allows or denies."""
        challenge = base64.urlsafe_b64encode(hashlib.sha256(VERIFIER.encode()).digest())
        return self.web.get(
            "/api/authorize",
            params={
                "client_id": client_id,
                "redirect_uri": CALLBACK,
                "response_type": "code",
                "state": "abc",
                "code_challenge": challenge.rstrip(b"=").decode(),
                "code_challenge_method": "S256",
                "resource": ORIGIN + MCP,
            },
        )

    @staticmethod
    def fields(page):
        return {
            field: html.unescape(re.search(rf'name="{field}" value="([^"]*)"', page.text)[1])
            for field in ("txn_id", "csrf_token")
        }

    def sign_in(self, person="alice", action="approve", name="Claude"):
        """Register, approve, sign in with Google and swap the code; the last response."""
        client_id = self.register(name)
        page = self.ask(client_id)
        assert page.status_code == 200, page.text
        assert name in page.text
        fields = self.fields(page)
        answered = self.web.post(
            "/api/consent", data={**fields, "action": action}, follow_redirects=False
        )
        assert answered.status_code == 302, answered.text
        google = urlparse(answered.headers["location"])
        if action != "approve":
            return google
        assert google.netloc == "accounts.google.com"
        asked = parse_qs(google.query)
        assert asked["redirect_uri"] == [f"{ORIGIN}/api/mcp/auth/callback"]
        back = self.web.get(
            "/api/mcp/auth/callback",
            params={"code": person, "state": asked["state"][0]},
            follow_redirects=False,
        )
        assert back.status_code == 302, back.text
        assert back.headers["location"].startswith(CALLBACK)
        code = parse_qs(urlparse(back.headers["location"]).query)["code"][0]
        tokens = self.web.post(
            "/api/token",
            data={
                "grant_type": "authorization_code",
                "code": code,
                "client_id": client_id,
                "redirect_uri": CALLBACK,
                "code_verifier": VERIFIER,
                "resource": ORIGIN + MCP,
            },
        )
        assert tokens.status_code == 200, tokens.text
        self.token = tokens.json()["access_token"]
        self.refresh = tokens.json()["refresh_token"]
        self.first_client = self.first_client or client_id
        return tokens.json()

    def send(self, method, params=None, token=None):
        return self.web.post(
            MCP,
            headers={
                "Accept": "application/json, text/event-stream",
                "Authorization": f"Bearer {token or self.token}",
            },
            json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}},
        )

    def use(self, tool, **arguments):
        answer = self.send("tools/call", {"name": tool, "arguments": arguments})
        assert answer.status_code == 200, answer.text
        return answer.json()["result"]

    def get(self, tool, **arguments):
        result = self.use(tool, **arguments)
        assert not result.get("isError"), result
        return json.loads(result["content"][0]["text"])

    def refused(self, tool, **arguments):
        result = self.use(tool, **arguments)
        assert result["isError"], result
        return result["content"][0]["text"]


@pytest.fixture
def assistant(client, monkeypatch):
    monkeypatch.setattr(database, "AssistantSession", client.session_factory)
    app = FastAPI()
    provider = attach(app, config())

    async def verify(token):
        person = token.removeprefix("google-")
        return AccessToken(
            token=token,
            client_id=f"sub-{person}",
            scopes=SCOPES,
            claims={"sub": f"sub-{person}", "email": f"{person}@gmail.com"},
        )

    monkeypatch.setattr(provider._token_validator, "verify_token", verify)
    monkeypatch.setattr(provider, "_create_upstream_oauth_client", FakeGoogle)
    with TestClient(app, base_url=ORIGIN) as web:
        yield Assistant(web, provider)


@pytest.fixture
def books(client):
    return Books(client)


@pytest.fixture
def connected(assistant, books):
    assistant.sign_in()
    return assistant


@pytest.mark.parametrize("missing", ["google_client_id", "google_client_secret", "mcp_signing_key"])
def test_stays_off_until_every_setting_is_there(missing):
    app = FastAPI()
    assert attach(app, config(**{missing: ""})) is None
    assert TestClient(app).post(MCP).status_code == 404


def test_assistant_finds_where_to_sign_in(assistant):
    refused = assistant.web.post(MCP, json={})
    assert refused.status_code == 401
    details = re.search(r'resource_metadata="([^"]+)"', refused.headers["www-authenticate"])[1]
    assert details == f"{ORIGIN}/.well-known/oauth-protected-resource/api/mcp"
    resource = assistant.web.get(urlparse(details).path).json()
    assert resource["resource"] == ORIGIN + MCP
    issuer = urlparse(resource["authorization_servers"][0])
    found = assistant.web.get(f"/.well-known/oauth-authorization-server{issuer.path.rstrip('/')}")
    assert found.status_code == 200
    assert found.json()["authorization_endpoint"] == f"{ORIGIN}/api/authorize"
    assert found.json()["token_endpoint"] == f"{ORIGIN}/api/token"
    assert found.json()["registration_endpoint"] == f"{ORIGIN}/api/register"


def test_live_site_sends_sign_in_details_to_the_backend():
    rewrites = json.load(open("../vercel.json"))["rewrites"]

    def service(path):
        for rule in rewrites:
            if re.fullmatch(rule["source"], path):
                return rule["destination"]["service"]

    for path in (
        MCP,
        "/api/token",
        "/.well-known/oauth-protected-resource/api/mcp",
        "/.well-known/oauth-authorization-server/api",
    ):
        assert service(path) == "backend", path
    assert service("/.well-known/assetlinks.json") == "frontend"


def test_wrong_token_is_refused(connected):
    assert connected.send("tools/list", token="nonsense").status_code == 401
    # Google's own token, or the app's sign-in, is not a pass for this.
    assert connected.send("tools/list", token="google-alice").status_code == 401


def test_saying_no_connects_nothing(assistant):
    sent_to = assistant.sign_in(action="deny")
    assert sent_to.netloc == "assistant.test"
    assert "access_denied" in sent_to.query


def test_approval_page_says_what_is_shared(assistant):
    page = assistant.ask(assistant.register())
    assert "Claude wants to connect to your MyTracker" in page.text
    for words in ("It can see", "It can suggest", "Nothing changes until you confirm"):
        assert words in " ".join(page.text.split())
    # Where access goes, and that the name alone proves nothing.
    assert "<b>assistant.test</b>" in page.text
    assert "could not verify" in page.text
    assert page.headers["x-frame-options"] == "DENY"
    assert "default-src &#x27;none&#x27;" in page.text


def test_approval_page_treats_the_assistants_name_as_text(assistant):
    page = assistant.ask(assistant.register("<script>alert(1)</script>"))
    assert "<script" not in page.text
    assert "&lt;script&gt;" in page.text


def test_forged_approvals_are_refused(assistant):
    fields = assistant.fields(assistant.ask(assistant.register()))
    allow = {**fields, "action": "approve"}
    wrong = assistant.web.post(
        "/api/consent", data={**allow, "csrf_token": "made-up"}, follow_redirects=False
    )
    assert wrong.status_code == 400
    # Another person's browser never saw the page, so it has no cookie for it.
    kept = dict(assistant.web.cookies)
    assistant.web.cookies.clear()
    assert (
        assistant.web.post("/api/consent", data=allow, follow_redirects=False).status_code == 403
    )
    assert kept


def test_an_unfamiliar_form_falls_back_to_the_librarys_page(assistant, monkeypatch):
    from fastmcp.server.auth.oauth_proxy import consent

    monkeypatch.setattr(consent, "create_consent_html", lambda **_: "<form>something new</form>")
    assert "something new" in assistant.ask(assistant.register()).text


def test_sign_ins_are_stored_encrypted(connected, client):
    with client.session_factory() as db:
        rows = db.scalars(select(AssistantSignIn)).all()
    assert rows
    for row in rows:
        assert "google-" not in row.value and "alice" not in row.value


def test_connected_assistants_are_listed_until_disconnected(connected, client):
    connected.send("tools/list")
    old, old_refresh = connected.token, connected.refresh
    connected.sign_in(name="ChatGPT")
    connected.send("tools/list")
    listed = client.get("/api/v1/assistants", headers=H("alice")).json()
    assert [c["name"] for c in listed] == ["ChatGPT", "Claude"]
    # Nobody else sees them or can end them.
    assert client.get("/api/v1/assistants", headers=H("bob")).json() == []
    url = f"/api/v1/assistants/{listed[1]['id']}"
    assert client.delete(url, headers=H("bob")).status_code == 404
    assert connected.send("tools/list", token=old).status_code == 200

    assert client.delete(url, headers=H("alice")).status_code == 204
    assert connected.send("tools/list", token=old).status_code == 401
    # Nor can it renew its way back in.
    renewed = connected.web.post(
        "/api/token",
        data={
            "grant_type": "refresh_token",
            "refresh_token": old_refresh,
            "client_id": connected.first_client,
        },
    )
    assert renewed.status_code in (400, 401), renewed.text
    assert connected.send("tools/list").status_code == 200
    listed = client.get("/api/v1/assistants", headers=H("alice")).json()
    assert [c["name"] for c in listed] == ["ChatGPT"]


def test_a_renewal_under_way_cannot_undo_a_disconnect(connected, client):
    connected.send("tools/list")
    with client.session_factory() as db:
        kept = db.scalar(select(AssistantSignIn).where(AssistantSignIn.collection == GRANTS))
        row = {c.key: getattr(kept, c.key) for c in AssistantSignIn.__table__.columns}
    [listed] = client.get("/api/v1/assistants", headers=H("alice")).json()
    client.delete(f"/api/v1/assistants/{listed['id']}", headers=H("alice"))
    with client.session_factory() as db:
        db.add(AssistantSignIn(**row))
        db.commit()
    assert connected.send("tools/list").status_code == 401


def test_later_calls_need_few_database_reads(connected, client):
    connected.send("tools/list")
    opened = []

    @event.listens_for(client.session_factory.kw["bind"], "before_cursor_execute")
    def count(*_):
        opened.append(1)

    connected.send("tools/list")
    # Far from the database each read is slow; assistants stop waiting if there are many.
    assert len(opened) == 1


def test_tools_say_whether_they_only_read(connected):
    tools = connected.send("tools/list").json()["result"]["tools"]
    reads = {t["name"] for t in tools if t["annotations"]["readOnlyHint"]}
    assert reads == {
        "list_accounts_and_categories",
        "list_transactions",
        "get_budget",
        "list_waiting_suggestions",
    }
    assert {t["name"] for t in tools} - reads == {
        "suggest_transaction",
        "suggest_transaction_change",
        "suggest_transaction_deletion",
    }


def test_someone_without_an_account_is_told_to_open_the_app(assistant, client):
    assistant.sign_in("stranger")
    assert "Open the app" in assistant.refused("list_accounts_and_categories")


def test_lists_only_own_accounts_and_categories(connected, books):
    found = connected.get("list_accounts_and_categories")
    names = {a["name"]: a for a in found["accounts"]}
    assert "Bob's" not in names
    assert names["FD"]["only_transfers"] and not names["Bank"]["only_transfers"]
    expense = {c["name"] for c in found["categories"]["expense"]}
    assert {"Food", "Travel"} <= expense and "Old" not in expense


def test_lists_transactions_by_the_users_own_days(connected, books):
    from datetime import datetime, timezone

    # 19:00 UTC on the 9th is already 00:30 on the 10th in India.
    books.record(title="Late", transaction_date=datetime(2026, 12, 9, 19, tzinfo=timezone.utc))
    books.record(title="Noon")
    day = {"start_date": "2026-12-10", "end_date": "2026-12-10"}
    found = connected.get("list_transactions", **day, timezone_name=IST)
    assert [t["title"] for t in found["transactions"]] == ["Noon", "Late"]
    assert found["totals"]["expense"] == 500
    assert found["transactions"][1]["date_time"] == "2026-12-10T00:30+05:30"
    found = connected.get("list_transactions", **day, timezone_name="UTC")
    assert [t["title"] for t in found["transactions"]] == ["Noon"]


def test_never_shows_someone_elses_transactions(assistant, books):
    books.record(title="Alice's")
    assistant.sign_in("bob")
    found = assistant.get(
        "list_transactions", start_date="2026-12-01", end_date="2026-12-31", timezone_name=IST
    )
    assert found["transactions"] == []


@pytest.mark.parametrize("period", ["day", "month", "year"])
def test_budget_for_each_period(connected, books, period):
    books.record()
    found = connected.get("get_budget", period=period, timezone_name=IST, on_date="2026-12-10")
    assert found["spent"] == 250
    assert found["from"] == {"day": "2026-12-10", "month": "2026-12-01", "year": "2026-01-01"}[period]


def test_suggestion_waits_for_review_and_changes_nothing(connected, books, client):
    lunch = {
        "transaction_type": "expense",
        "title": "Lunch",
        "amount": 249.5,
        "date_time": "2026-12-10T13:00:00",
        "timezone_name": IST,
        "category_id": str(books.ids["food"]),
        "account_id": str(books.ids["bank"]),
        "source_reference": "mail-1",
    }
    first = connected.get("suggest_transaction", **lunch)
    assert first["status"] == "pending"
    assert connected.get("suggest_transaction", **lunch)["suggestion_id"] == first["suggestion_id"]
    with client.session_factory() as db:
        assert db.scalars(select(Transaction)).all() == []
    [waiting] = client.get("/api/v1/money/suggestions", headers=H("alice")).json()
    assert waiting["source"] == "Claude"
    assert waiting["proposed"]["amount_minor"] == 24_950
    assert waiting["proposed"]["transaction_date"].startswith("2026-12-10T07:30")
    assert connected.get("list_waiting_suggestions")["suggestions"][0]["title"] == "Lunch"


def test_change_and_deletion_wait_too(connected, books, client):
    lunch, spare = str(books.record()), str(books.record(title="Spare"))
    connected.get(
        "suggest_transaction_change", transaction_id=lunch, timezone_name=IST, amount=300
    )
    connected.get("suggest_transaction_deletion", transaction_id=spare)
    with client.session_factory() as db:
        assert {t.amount_minor for t in db.scalars(select(Transaction))} == {25_000}
        assert {s.action for s in db.scalars(select(TransactionSuggestion))} == {"edit", "delete"}


def test_cannot_touch_what_is_not_theirs(assistant, books):
    lunch = str(books.record())
    assistant.sign_in("bob")
    assistant.refused("suggest_transaction_deletion", transaction_id=lunch)
    assistant.refused(
        "suggest_transaction",
        transaction_type="expense",
        title="Sneaky",
        amount=1,
        date_time="2026-12-10T13:00:00",
        timezone_name=IST,
        category_id=str(books.ids["food"]),
        account_id=str(books.ids["bank"]),
    )


def test_unclear_requests_get_a_message_not_a_crash(connected, books):
    period = {"start_date": "2026-12-01", "end_date": "2026-12-31"}
    assert "time zone" in connected.refused("list_transactions", **period, timezone_name="Mars/One")
    assert "one year" in connected.refused(
        "list_transactions", start_date="2020-01-01", end_date="2026-12-31", timezone_name=IST
    )
    assert "Unknown transaction" in connected.refused(
        "suggest_transaction_deletion", transaction_id="the lunch one"
    )


@pytest.mark.parametrize(
    ("name", "model"),
    [
        ("p7b8c9d0e1f2_assistant_sign_ins", AssistantSignIn),
        ("q8c9d0e1f2a3_assistant_connections", AssistantConnection),
    ],
)
def test_migration_matches_the_model(name, model):
    migration = importlib.import_module(f"migrations.versions.{name}")
    table = model.__tablename__
    engine = create_engine("sqlite://")
    with engine.begin() as connection:
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
            columns = {c["name"] for c in inspect(connection).get_columns(table)}
            assert columns == set(model.__table__.columns.keys())
            migration.downgrade()
            assert not inspect(connection).has_table(table)
    sql = StringIO()
    context = MigrationContext.configure(
        dialect_name="postgresql", opts={"as_sql": True, "output_buffer": sql}
    )
    with Operations.context(context):
        migration.upgrade()
    assert "TIMESTAMP WITH TIME ZONE" in sql.getvalue()
