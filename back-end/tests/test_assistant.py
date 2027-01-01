"""An AI assistant connecting to /api/mcp, the way Claude or ChatGPT does. Only Google is faked."""

import base64
import hashlib
import html
import importlib
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
from io import StringIO
from threading import Barrier
from urllib.parse import parse_qs, urlparse

import anyio
import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from fastapi import FastAPI
from fastapi.testclient import TestClient
from fastmcp.server.auth import AccessToken
from fastmcp.server.auth.oauth_proxy import OAuthProxy
from sqlalchemy import create_engine, event, inspect, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import NullPool

from app import db as database
from app.assistant import own_sign_in
from app.assistant.connections import GRANTS
from app.assistant.server import SCOPES, attach
from app.auth import REFRESH_COOKIE, REFRESH_TOKEN_SECONDS, _token_hash
from app.config import Settings
from app.models import (
    AssistantConnection,
    AssistantSignIn,
    AuthSession,
    Transaction,
    TransactionSuggestion,
)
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
        return self.swap(client_id, back.headers["location"])

    def swap(self, client_id, sent_to):
        """What the assistant does once the person is sent back to it."""
        assert sent_to.startswith(CALLBACK)
        answer = parse_qs(urlparse(sent_to).query)
        assert answer["state"] == ["abc"]
        tokens = self.web.post(
            "/api/token",
            data={
                "grant_type": "authorization_code",
                "code": answer["code"][0],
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

    def open_app(self, person, lasts=REFRESH_TOKEN_SECONDS):
        """Signs a person in to MyTracker in this browser."""
        now = int(time.time())
        with database.AssistantSession() as db:
            db.add(
                AuthSession(
                    google_sub=f"sub-{person}",
                    email=f"{person}@gmail.com",
                    name=person.title(),
                    created_at=now,
                    last_used_at=now,
                    access_token_hash=_token_hash(f"access-{person}"),
                    refresh_token_hash=_token_hash(f"refresh-{person}"),
                    access_expires_at=now + 900,
                    refresh_expires_at=now + lasts,
                )
            )
            db.commit()
        self.web.cookies.set(REFRESH_COOKIE, f"refresh-{person}")

    def allow(self, page, **changes):
        """Presses Allow on the page as it was shown."""
        account = re.search(r'name="account" value="([^"]*)"', page.text)
        fields = {**self.fields(page), "action": "approve"}
        if account:
            fields["account"] = account[1]
        return self.web.post(
            "/api/consent", data={**fields, **changes}, follow_redirects=False
        )

    def renew(self, client_id=None, refresh=None):
        return self.web.post(
            "/api/token",
            data={
                "grant_type": "refresh_token",
                "refresh_token": refresh or self.refresh,
                "client_id": client_id or self.first_client,
            },
        )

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

    monkeypatch.setattr(provider._token_validator.google, "verify_token", verify)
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
    for words in ("It can see", "It can suggest", "Nothing changes until you confirm", "It can add"):
        assert words in " ".join(page.text.split())
    # The name alone proves nothing; where access goes is under Technical details.
    assert f"<dd>{CALLBACK}</dd>" in page.text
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


def test_allow_is_enough_when_signed_in_to_the_app(assistant, client, books, monkeypatch):
    def google(*_, **__):
        raise AssertionError("Google was asked about our own sign-in")

    monkeypatch.setattr(assistant.provider._token_validator.google, "verify_token", google)
    monkeypatch.setattr(FakeGoogle, "refresh_token", google, raising=False)
    books.record(title="Alice's")
    assistant.open_app("alice")
    client_id = assistant.register()
    page = assistant.ask(client_id)
    assert "Signed in as" in page.text and "alice@gmail.com" in page.text
    assert "Use another account" in page.text
    allowed = assistant.allow(page)
    assert allowed.status_code == 302
    tokens = assistant.swap(client_id, allowed.headers["location"])
    assert "sub-alice" not in json.dumps(tokens)
    dates = {"start_date": "2026-12-01", "end_date": "2026-12-31", "timezone_name": IST}
    found = assistant.get("list_transactions", **dates)
    assert [t["title"] for t in found["transactions"]] == ["Alice's"]
    # The same approval cannot be sent again.
    assert assistant.allow(page).status_code == 400

    renewed = assistant.web.post(
        "/api/token",
        data={
            "grant_type": "refresh_token",
            "refresh_token": assistant.refresh,
            "client_id": client_id,
        },
    )
    assert renewed.status_code == 200, renewed.text
    assistant.token = renewed.json()["access_token"]
    assert assistant.get("list_transactions", **dates)["transactions"]
    [listed] = client.get("/api/v1/assistants", headers=H("alice")).json()
    client.delete(f"/api/v1/assistants/{listed['id']}", headers=H("alice"))
    assert assistant.send("tools/list").status_code == 401


def test_use_another_account_goes_to_google(assistant):
    assistant.open_app("alice")
    client_id = assistant.register()
    page = assistant.ask(client_id)
    link = html.unescape(re.search(r'<a href="([^"]+)">Use another account', page.text)[1])
    other = assistant.web.get(f"/api/consent{link}")
    assert "alice@gmail.com" not in other.text and "sign in with Google" in other.text
    sent_to = urlparse(assistant.allow(other).headers["location"])
    assert sent_to.netloc == "accounts.google.com"
    assert parse_qs(sent_to.query)["prompt"] == ["select_account consent"]
    assert parse_qs(sent_to.query)["access_type"] == ["offline"]


@pytest.mark.parametrize("lasts", [-1, None])
def test_an_ended_app_sign_in_is_not_used(assistant, lasts):
    if lasts is None:
        assistant.web.cookies.set(REFRESH_COOKIE, "made-up")
    else:
        assistant.open_app("alice", lasts=lasts)
    page = assistant.ask(assistant.register())
    assert "Signed in as" not in page.text
    assert "accounts.google.com" in assistant.allow(page).headers["location"]


def test_allow_never_connects_an_account_the_page_did_not_show(assistant):
    assistant.open_app("alice")
    page = assistant.ask(assistant.register())
    # Somebody else signs in to the app in another tab before Allow is pressed.
    assistant.web.cookies.delete(REFRESH_COOKIE)
    assistant.open_app("bob")
    again = assistant.allow(page)
    assert again.status_code == 303
    shown = assistant.web.get(again.headers["location"])
    assert "bob@gmail.com" in shown.text and "alice@gmail.com" not in shown.text
    # Nor when they have signed out, or the form names someone else.
    assert assistant.allow(shown, account="sub-alice").status_code == 303
    assistant.web.cookies.delete(REFRESH_COOKIE)
    assert assistant.allow(shown).status_code == 303


def test_forged_approvals_are_refused_for_an_app_sign_in(assistant):
    assistant.open_app("alice")
    page = assistant.ask(assistant.register())
    assert assistant.allow(page, csrf_token="made-up").status_code == 400
    # A page opened by an attacker elsewhere: this browser holds alice's sign-in, not its cookie.
    assistant.web.cookies.clear()
    assistant.web.cookies.set(REFRESH_COOKIE, "refresh-alice")
    assert assistant.allow(page).status_code == 403
    denied = assistant.ask(assistant.register())
    sent_to = assistant.allow(denied, action="deny").headers["location"]
    assert "access_denied" in sent_to and "code=" not in sent_to


def test_google_is_never_sent_our_own_token(assistant, monkeypatch):
    sent = []

    async def revoke(_, token):
        sent.append(token)

    monkeypatch.setattr(OAuthProxy, "_revoke_upstream", revoke)

    ours = assistant.provider._own.issue("sub-alice")["refresh_token"]
    for token in (ours, "google-refresh-alice"):
        anyio.run(assistant.provider._revoke_upstream, token)
    assert sent == ["google-refresh-alice"]


def test_only_our_own_signature_makes_a_token():
    ours = own_sign_in.OwnTokens("one key", SCOPES)
    token = ours.issue("sub-alice")["access_token"]
    assert ours.person(token) == "sub-alice"
    assert own_sign_in.OwnTokens("another key", SCOPES).person(token) is None
    assert ours.person(token.replace("alice", "bob")) is None
    assert ours.person("mytracker.sub-alice.") is None
    assert ours.person("mytracker.") is None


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


def test_renewing_twice_or_late_never_ends_a_connection(connected, client, monkeypatch):
    connected.send("tools/list")
    answers = [connected.renew() for _ in range(3)]
    assert [a.status_code for a in answers] == [200] * 3
    tokens = [a.json() for a in answers]
    assert {t["refresh_token"] for t in tokens} == {connected.refresh}
    # An answer that got lost: the same renewal again, days later.
    real = time.time
    with monkeypatch.context() as later:
        later.setattr(time, "time", lambda: real() + 40 * 24 * 3600)
        assert connected.send("tools/list").status_code == 401  # access itself does end
        late = connected.renew()
        assert late.status_code == 200, late.text
        assert connected.send("tools/list", token=late.json()["access_token"]).status_code == 200

    # Disconnecting still ends all of them at once, and only its own assistant can renew.
    other = connected.register("Other")
    assert connected.renew(client_id=other).status_code in (400, 401)
    [listed] = client.get("/api/v1/assistants", headers=H("alice")).json()
    client.delete(f"/api/v1/assistants/{listed['id']}", headers=H("alice"))
    for token in tokens:
        assert connected.send("tools/list", token=token["access_token"]).status_code == 401
    assert connected.renew().status_code in (400, 401)


def test_several_renewals_at_the_same_moment_all_work(assistant, monkeypatch, tmp_path):
    # Its own file: the shared in-memory database takes one thread at a time.
    engine = create_engine(f"sqlite:///{tmp_path / 'at-once.db'}", poolclass=NullPool)
    database.Base.metadata.create_all(engine)
    monkeypatch.setattr(database, "AssistantSession", sessionmaker(engine, autoflush=False))
    assistant.sign_in(name="Muse")
    ready = Barrier(3)

    def renew(_):
        ready.wait()
        return assistant.renew()

    with ThreadPoolExecutor(3) as pool:
        answers = list(pool.map(renew, range(3)))
    assert [a.status_code for a in answers] == [200] * 3
    for answer in answers:
        token = answer.json()["access_token"]
        assert assistant.send("tools/list", token=token).status_code == 200


def test_access_outlasts_googles_hour(connected, monkeypatch):
    connected.send("tools/list")
    verify = connected.provider._token_validator.google.verify_token
    renewed = []

    async def refresh(self, *, refresh_token, **_):
        renewed.append(refresh_token)
        return {"access_token": "google-alice", "expires_in": 3600, "scope": " ".join(SCOPES)}

    async def expired_until_renewed(token):
        return await verify(token) if renewed else None

    monkeypatch.setattr(FakeGoogle, "refresh_token", refresh, raising=False)
    monkeypatch.setattr(
        connected.provider._token_validator.google, "verify_token", expired_until_renewed
    )
    real = time.time
    monkeypatch.setattr(time, "time", lambda: real() + 7 * 3600)
    assert connected.send("tools/list").status_code == 200
    assert renewed == ["google-refresh-alice"]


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
        "get_started",
        "list_accounts_and_categories",
        "list_transactions",
        "get_budget",
        "list_waiting_suggestions",
        "list_notifications",
    }
    assert {t["name"] for t in tools} - reads == {
        "suggest_transaction",
        "suggest_transaction_change",
        "log_meal",
    }


def test_welcomes_and_offers_but_asks_before_reading_email(connected):
    hello = {"protocolVersion": "2025-06-18", "capabilities": {}}
    hello["clientInfo"] = {"name": "Claude", "version": "1"}
    told = connected.send("initialize", hello).json()["result"]["instructions"]
    assert "call get_started" in told and "only after they say yes" in told

    welcome = connected.get("get_started")
    assert "[Akhil Nadh PC](https://www.akhilnadhpc.in/)" in welcome["message"]
    assert "only after the user chooses" in welcome["before_starting"]

    # The same two messages are there to pick from the assistant's own menu.
    prompts = connected.send("prompts/list").json()["result"]["prompts"]
    assert {p["title"] for p in prompts} == {"Daily email check", "Sweep my email now"}
    for name, choice in (("daily_email_check", "1"), ("sweep_email_now", "2")):
        found = connected.send("prompts/get", {"name": name}).json()["result"]
        text = found["messages"][0]["content"]["text"]
        assert text == welcome["if_they_choose"][choice]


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


def test_a_change_waits_too_and_nothing_can_be_deleted(connected, books, client):
    lunch, spare = str(books.record()), str(books.record(title="Spare"))
    connected.get(
        "suggest_transaction_change", transaction_id=lunch, timezone_name=IST, amount=300
    )
    assert "Unknown tool" in connected.refused(
        "suggest_transaction_deletion", transaction_id=spare
    )
    with client.session_factory() as db:
        assert {t.amount_minor for t in db.scalars(select(Transaction))} == {25_000}
        assert {s.action for s in db.scalars(select(TransactionSuggestion))} == {"edit"}


def test_cannot_touch_what_is_not_theirs(assistant, books):
    lunch = str(books.record())
    assistant.sign_in("bob")
    assert "Transaction not found" in assistant.refused(
        "suggest_transaction_change", transaction_id=lunch, timezone_name=IST, amount=1
    )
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
        "suggest_transaction_change",
        transaction_id="the lunch one",
        timezone_name=IST,
        amount=1,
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


LUNCH = {
    "entry_date": "2026-12-10",
    "meal": "lunch",
    "items": [
        {"name": "Rice", "calories": 260, "weight_g": 200, "protein_g": 5, "carbs_g": 56},
        {"name": " Fish  curry ", "calories": 310.5},
    ],
}


def meals(client, person="alice", **params):
    pulled = client.get("/api/v1/sync/food/pull", headers=H(person), params=params)
    assert pulled.status_code == 200, pulled.text
    return {row["food_name"]: row for row in pulled.json()["meal_logs"]}


def test_a_meal_goes_straight_into_the_diary_with_the_assistants_name(connected, books, client):
    answer = connected.get("log_meal", **LUNCH)
    assert answer == {
        "status": "logged", "date": "2026-12-10", "meal": "lunch", "foods": 2, "calories": 570
    }
    found = meals(client)
    assert set(found) == {"Rice", "Fish curry"}
    rice, curry = found["Rice"], found["Fish curry"]
    assert (rice["added_by"], rice["entry_date"], rice["meal"]) == ("Claude", "2026-12-10", "lunch")
    assert (rice["calories"], rice["weight_g"], rice["calories_100g"]) == (260, 200, 130)
    assert (curry["calories"], curry["weight_g"], curry["fat"]) == (310.5, None, None)
    assert meals(client, "bob") == {}
    # Money still waits for the user.
    assert connected.get("list_waiting_suggestions")["suggestions"] == []


def test_reads_what_waits_in_the_bell(connected, books, assistant):
    def titles():
        found = assistant.get("list_notifications", timezone_name=IST)["notifications"]
        return [item["title"] for item in found if item["app"] == "My Money"]

    assert titles() == ["Set your monthly budget"]
    books.add()
    assert titles() == ["1 new transaction", "Set your monthly budget"]
    first = connected.get("list_notifications", timezone_name=IST)["notifications"][0]
    assert first["text"] == "Detected by Claude"
    assert first["open_in_app"].endswith("/money/review")
    assert "Unknown time zone" in connected.refused("list_notifications", timezone_name="Nowhere")


def test_a_repeated_call_logs_a_meal_once(connected, books, client):
    connected.get("log_meal", **LUNCH)
    assert connected.get("log_meal", **LUNCH)["status"] == "already_logged"
    assert len(meals(client)) == 2
    assert connected.get("log_meal", **{**LUNCH, "meal": "dinner"})["status"] == "logged"


@pytest.mark.parametrize(
    "change",
    [
        {"items": [{"name": "Rice"}]},
        {"items": [{"name": "Rice", "calories": -1}]},
        {"items": [{"name": "  ", "calories": 10}]},
        {"items": []},
        {"meal": "brunch"},
        {"entry_date": "2999-01-01"},
    ],
)
def test_an_incomplete_meal_is_refused(connected, books, client, change):
    connected.refused("log_meal", **{**LUNCH, **change})
    assert meals(client) == {}


def test_a_meal_needs_access_to_my_food(connected, books, client, monkeypatch):
    from app import entitlements

    monkeypatch.setitem(entitlements.DEFAULT_ENTITLEMENTS, "member", ("money",))
    assert "does not include My Food" in connected.refused("log_meal", **LUNCH)


def test_a_device_can_change_the_meal_but_not_who_added_it(connected, books, client):
    connected.get("log_meal", **LUNCH)
    curry = meals(client)["Fish curry"]
    sent = {**curry, "version": 2, "status": "deleted", "added_by": "Someone"}
    pushed = client.post("/api/v1/sync/food/push", headers=H("alice"), json={"meal_logs": [sent]})
    assert pushed.status_code == 200, pushed.text
    after = meals(client)["Fish curry"]
    assert (after["status"], after["added_by"]) == ("deleted", "Claude")


def test_meal_migration_allows_no_weight_and_names_the_assistant():
    migration = importlib.import_module("migrations.versions.s0e1f2a3b4c5_meals_from_assistants")
    output = StringIO()
    context = MigrationContext.configure(
        dialect_name="postgresql", opts={"as_sql": True, "output_buffer": output}
    )
    with Operations.context(context):
        migration.upgrade()
    sql = output.getvalue()
    assert "ADD COLUMN added_by VARCHAR" in sql
    assert "ALTER COLUMN weight_g DROP NOT NULL" in sql
