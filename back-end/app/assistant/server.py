"""The MCP server AI assistants connect to, at /api/mcp in this same app.

A person adds that address to their assistant, signs in with Google and approves; the assistant
then acts as that MyTracker user, within app/assistant/tools.py. It exists only when both
GOOGLE_CLIENT_SECRET and MCP_SIGNING_KEY are set.
"""

import hashlib
import re
import time
from urllib.parse import urlparse

from anyio import to_thread
from fastapi import FastAPI
from fastmcp import FastMCP
from fastmcp.server.auth import AccessToken
from fastmcp.server.auth.oauth_proxy.models import ProxyDCRClient
from fastmcp.server.auth.providers.google import GoogleProvider
from fastmcp.utilities.ui import create_secure_html_response
from key_value.aio.wrappers.encryption import FernetEncryptionWrapper
from starlette.requests import Request
from starlette.responses import Response

from app.assistant import connections
from app.assistant.consent import consent_page
from app.assistant.storage import DatabaseStore
from app.assistant.tools import INSTRUCTIONS, register
from app.config import Settings

MOUNT = "/api"
PATH = "/mcp"
SCOPES = [
    "openid",
    "https://www.googleapis.com/auth/userinfo.email",
    "https://www.googleapis.com/auth/userinfo.profile",
]


# How long a checked token is remembered: checking takes many reads, and a chat makes many calls.
REMEMBER_SECONDS = 300
REMEMBER_AT_MOST = 1000


class AssistantSignInProvider(GoogleProvider):
    def __init__(self, *, app_url: str, **options) -> None:
        super().__init__(**options)
        self._app_url = app_url.rstrip("/")
        self._checked: dict[str, tuple[float, str, AccessToken]] = {}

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
        page = create_secure_html_response(
            consent_page(
                name=(client.client_name if client else None) or "",
                verified_domain=urlparse(txn.client_id).hostname if verified else None,
                client_id=txn.client_id,
                redirect_uri=txn.client_redirect_uri,
                txn_id=txn_id,
                csrf_token=csrf[1].decode(),
                app_url=self._app_url,
            )
        )
        for cookie in response.headers.getlist("set-cookie"):
            page.headers.append("set-cookie", cookie)
        return page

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
    server = FastMCP("MyTracker", instructions=INSTRUCTIONS, auth=provider)
    register(server)
    # Stateless: on a serverless host the next request may reach another copy of the app.
    assistant = server.http_app(path=PATH, stateless_http=True, json_response=True)
    app.router.lifespan_context = assistant.lifespan
    # Assistants look for the sign-in details at the root of the site, whatever the mount.
    app.router.routes.extend(provider.get_well_known_routes(mcp_path=PATH))
    app.mount(MOUNT, assistant)
    return provider
