"""The MCP server AI assistants connect to, at /api/mcp in this same app.

A person adds that address to their assistant and allows it, as whoever is signed in to MyTracker in
that browser or by signing in with Google; the assistant then acts as that MyTracker user, within
app/assistant/tools.py. It exists only when both
GOOGLE_CLIENT_SECRET and MCP_SIGNING_KEY are set.
"""

import hashlib
import re
import secrets
import time
from contextlib import asynccontextmanager
from urllib.parse import urlencode, urlparse

from anyio import to_thread
from fastapi import FastAPI
from fastmcp import FastMCP
from fastmcp.server.auth import AccessToken
from fastmcp.server.auth.oauth_proxy.models import (
    DEFAULT_AUTH_CODE_EXPIRY_SECONDS,
    ClientCode,
    JTIMapping,
    ProxyDCRClient,
)
from fastmcp.server.auth.providers.google import GoogleProvider
from fastmcp.server.auth.redirect_validation import build_client_redirect
from fastmcp.utilities.ui import create_secure_html_response
from key_value.aio.wrappers.encryption import FernetEncryptionWrapper
from mcp.server.auth.provider import RefreshToken, TokenError
from mcp.shared.auth import OAuthClientInformationFull, OAuthToken
from starlette.requests import Request
from starlette.responses import RedirectResponse, Response

from app.assistant import connections
from app.assistant.consent import consent_page
from app.assistant.own_sign_in import (
    OwnOrGoogleClient,
    OwnOrGoogleVerifier,
    OwnTokens,
    is_ours,
    person_in_browser,
)
from app.assistant.storage import DatabaseStore
from app.assistant import food, tools, welcome
from app.auth import REFRESH_COOKIE, REFRESH_TOKEN_SECONDS, GoogleIdentity
from app.config import Settings

MOUNT = "/api"
PATH = "/mcp"
SCOPES = [
    "openid",
    "https://www.googleapis.com/auth/userinfo.email",
    "https://www.googleapis.com/auth/userinfo.profile",
]


# As long as the app's own sign-in. A long life is safe because every call checks that the
# connection still stands, so disconnecting ends it at once.
ACCESS_SECONDS = REFRESH_TOKEN_SECONDS
# How long a checked token is remembered: checking takes many reads, and a chat makes many calls.
REMEMBER_SECONDS = 300
REMEMBER_AT_MOST = 1000


class AssistantSignInProvider(GoogleProvider):
    def __init__(self, *, app_url: str, **options) -> None:
        super().__init__(**options)
        self._own = OwnTokens(options["jwt_signing_key"], options["required_scopes"])
        self._token_validator = OwnOrGoogleVerifier(self._own, self._token_validator)
        self._app_url = app_url.rstrip("/")
        self._checked: dict[str, tuple[float, str, AccessToken]] = {}

    @asynccontextmanager
    async def _upstream_oauth_client(self):
        async with super()._upstream_oauth_client() as google:
            yield OwnOrGoogleClient(self._own, google)

    async def _revoke_upstream(self, upstream_token: str) -> None:
        # Google knows nothing of our own tokens, and must not be sent them.
        if not is_ours(upstream_token):
            await super()._revoke_upstream(upstream_token)

    async def _person(self, request: Request) -> GoogleIdentity | None:
        return await to_thread.run_sync(person_in_browser, request.cookies.get(REFRESH_COOKIE))

    async def _show_consent_page(self, request: Request) -> Response:
        """The library's approval page with our wording: its checks, tokens and cookies are kept."""
        response = await super()._show_consent_page(request)
        csrf = re.search(rb'name="csrf_token" value="([\w-]+)"', response.body)
        txn_id = request.query_params.get("txn_id", "")
        txn = await self._transaction_store.get(key=txn_id) if csrf else None
        if response.status_code != 200 or csrf is None or txn is None:
            # An error, or a form we don't recognise after an update: show the library's own.
            return response
        client = await self.get_client(txn.client_id)
        # An assistant that publishes its details at its own address has proven that address.
        verified = isinstance(client, ProxyDCRClient) and client.cimd_document is not None
        # "Use another account" asks for this page again without the one signed in here.
        other = "other_account" in request.query_params
        person = None if other else await self._person(request)
        page = create_secure_html_response(
            consent_page(
                name=(client.client_name if client else None) or "",
                verified_domain=urlparse(txn.client_id).hostname if verified else None,
                client_id=txn.client_id,
                redirect_uri=txn.client_redirect_uri,
                txn_id=txn_id,
                csrf_token=csrf[1].decode(),
                app_url=self._app_url,
                person=person,
            )
        )
        for cookie in response.headers.getlist("set-cookie"):
            page.headers.append("set-cookie", cookie)
        return page

    async def _submit_consent(self, request: Request) -> Response:
        """Allow finishes at once for the account the page showed; otherwise Google comes next."""
        form = await request.form()
        shown = str(form.get("account", ""))
        if form.get("action") != "approve" or not shown:
            return await super()._submit_consent(request)
        txn_id = str(form.get("txn_id", ""))
        person = await self._person(request)
        if person is None or person.sub != shown:
            # Signed out or switched since the page was shown: ask again, naming who it is now.
            return RedirectResponse(
                f"{request.url.path}?{urlencode({'txn_id': txn_id})}", status_code=303
            )
        response = await super()._submit_consent(request)
        txn = await self._transaction_store.get(key=txn_id)
        # The library sends an approval on to Google; anything else is its refusal.
        if response.status_code != 302 or txn is None or not txn.consent_token:
            return response
        if not self._validate_client_redirect_uri(txn.client_redirect_uri):
            return create_secure_html_response(
                "<h1>Error</h1><p>Invalid redirect URI</p>", status_code=400
            )
        # What the library does once Google has answered, with our own token in place of Google's.
        code = secrets.token_urlsafe(32)
        now = time.time()
        await self._code_store.put(
            key=code,
            value=ClientCode(
                code=code,
                client_id=txn.client_id,
                redirect_uri=txn.client_redirect_uri,
                code_challenge=txn.code_challenge,
                code_challenge_method=txn.code_challenge_method,
                scopes=txn.scopes,
                idp_tokens=self._own.issue(person.sub),
                expires_at=int(now + DEFAULT_AUTH_CODE_EXPIRY_SECONDS),
                created_at=now,
            ),
            ttl=DEFAULT_AUTH_CODE_EXPIRY_SECONDS,
        )
        await self._transaction_store.delete(key=txn_id)
        response.headers["location"] = build_client_redirect(
            txn.client_redirect_uri,
            {"code": code, "state": txn.client_state},
            iss=str(self.issuer_url),
        )
        self._clear_consent_binding_cookie(response, txn_id)
        return response

    async def exchange_refresh_token(
        self,
        client: OAuthClientInformationFull,
        refresh_token: RefreshToken,
        scopes: list[str],
    ) -> OAuthToken:
        """Renews access and, like the app's own sign-in, leaves the refresh token as it is.

        The library replaces it each time. An assistant that renews several times at once, or
        never gets the answer, is then left with one that no longer works and has to be connected
        again. Google's own token, where there is one, is renewed when it is next needed.
        """
        try:
            payload = self.jwt_issuer.verify_token(
                refresh_token.token, expected_token_use="refresh"
            )
        except Exception as error:
            raise TokenError("invalid_grant", "Invalid refresh token") from error
        mapping = await self._jti_mapping_store.get(key=payload["jti"])
        grant_id = mapping.upstream_token_id if mapping else None
        if (
            grant_id is None
            or await self._upstream_token_store.get(key=grant_id) is None
            or await self._ended_grant_store.get(key=grant_id) is not None
        ):
            raise TokenError("invalid_grant", "The connection has ended")
        jti = secrets.token_urlsafe(32)
        await self._jti_mapping_store.put(
            key=jti,
            value=JTIMapping(jti=jti, upstream_token_id=grant_id, created_at=time.time()),
            ttl=ACCESS_SECONDS,
        )
        return OAuthToken(
            access_token=self.jwt_issuer.issue_access_token(
                client_id=client.client_id,
                scopes=scopes,
                jti=jti,
                expires_in=ACCESS_SECONDS,
                upstream_claims=payload.get("upstream_claims"),
            ),
            token_type="Bearer",
            expires_in=ACCESS_SECONDS,
            refresh_token=refresh_token.token,
            scope=" ".join(scopes),
        )

    async def _check(self, token: str) -> tuple[str, AccessToken] | None:
        """The sign-in a token belongs to and whose it is, or None if it is not valid."""
        key = hashlib.sha256(token.encode()).hexdigest()
        until, grant_id, access = self._checked.get(key, (0.0, "", None))
        if access is not None and time.time() < until:
            return grant_id, access
        self._checked.pop(key, None)
        access = await super().load_access_token(token)
        if access is None:
            return None
        payload = self.jwt_issuer.verify_token(token)
        mapping = await self._jti_mapping_store.get(key=payload["jti"])
        if mapping is None:
            return None
        if len(self._checked) >= REMEMBER_AT_MOST:
            self._checked.clear()
        until = min(
            time.time() + REMEMBER_SECONDS, payload["exp"], access.expires_at or float("inf")
        )
        self._checked[key] = (until, mapping.upstream_token_id, access)
        return mapping.upstream_token_id, access

    async def load_access_token(self, token: str) -> AccessToken | None:
        """Also notes which assistant is calling, and refuses one that was disconnected."""
        checked = await self._check(token)
        if checked is None:
            return None
        grant_id, access = checked
        # Asked every time, so disconnecting takes effect at once.
        connection = await to_thread.run_sync(connections.use, grant_id)
        if connection is None:
            payload = self.jwt_issuer.verify_token(token)
            client = await self.get_client(str(payload["client_id"]))
            name = " ".join((client.client_name or "").split())[:60] if client else ""
            connection = await to_thread.run_sync(
                connections.start, grant_id, access.claims["sub"], name
            )
        if not connection.connected:
            return None
        return access.model_copy(
            update={"claims": {**access.claims, "assistant": connection.name}}
        )


def sign_in(settings: Settings) -> AssistantSignInProvider:
    return AssistantSignInProvider(
        app_url=settings.app_url,
        client_id=settings.google_client_id,
        client_secret=settings.google_client_secret,
        base_url=f"{settings.public_origin}{MOUNT}",
        redirect_path=f"{PATH}/auth/callback",
        required_scopes=SCOPES,
        jwt_signing_key=settings.mcp_signing_key,
        fastmcp_access_token_expiry_seconds=ACCESS_SECONDS,
        # Offline access with consent is what makes Google return a refresh
        # token, so the connection can renew itself after the hour is up.
        extra_authorize_params={
            "prompt": "select_account consent",
            "access_type": "offline",
        },
        client_storage=FernetEncryptionWrapper(
            key_value=DatabaseStore(),
            source_material=settings.mcp_signing_key,
            salt="mytracker-assistant-sign-ins",
        ),
        # One tool call would otherwise ask Google twice; a conversation makes many.
        cache_ttl_seconds=300,
        max_cache_size=1000,
    )


def attach(app: FastAPI, settings: Settings) -> AssistantSignInProvider | None:
    """Adds the server to the app, after every other route. Does nothing until configured."""
    if not settings.assistants_enabled:
        return None
    provider = sign_in(settings)
    server = FastMCP("MyTracker", instructions=tools.INSTRUCTIONS, auth=provider)
    welcome.register(server)
    tools.register(server)
    food.register(server)
    # Stateless: on a serverless host the next request may reach another copy of the app.
    assistant = server.http_app(path=PATH, stateless_http=True, json_response=True)
    app.router.lifespan_context = assistant.lifespan
    # Assistants look for the sign-in details at the root of the site, whatever the mount.
    app.router.routes.extend(provider.get_well_known_routes(mcp_path=PATH))
    app.mount(MOUNT, assistant)
    return provider
