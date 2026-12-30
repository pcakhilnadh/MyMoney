"""Lets the MyTracker sign-in already in a browser stand in for Google when connecting an assistant.

The library expects an outside service that issues, checks and renews a token for each person. For
someone signed in to MyTracker we are that service: our token names them and is signed. It is kept
only in the encrypted store and is never sent to an assistant, or to Google.
"""

import hashlib
import hmac
import time

from fastmcp.server.auth import AccessToken
from fastmcp.server.auth.auth import TokenVerifier
from sqlalchemy import select

from app import db as database
from app.auth import GoogleIdentity, _token_hash
from app.models import AuthSession

PREFIX = "mytracker."


def person_in_browser(refresh_token: str | None) -> GoogleIdentity | None:
    """Who the app's own sign-in cookie belongs to, if that sign-in is still active."""
    if not refresh_token:
        return None
    with database.AssistantSession() as db:
        session = db.scalar(
            select(AuthSession).where(AuthSession.refresh_token_hash == _token_hash(refresh_token))
        )
        if session is None or session.refresh_expires_at <= int(time.time()):
            return None
        return GoogleIdentity(sub=session.google_sub, email=session.email, name=session.name)


def is_ours(token: str) -> bool:
    return token.startswith(PREFIX)


class OwnTokens:
    def __init__(self, signing_key: str, scopes: list[str]) -> None:
        self._key = hashlib.sha256(b"mytracker-own-sign-in:" + signing_key.encode()).digest()
        self._scopes = scopes

    def _token(self, sub: str) -> str:
        signature = hmac.new(self._key, sub.encode(), hashlib.sha256).hexdigest()
        return f"{PREFIX}{sub}.{signature}"

    def issue(self, sub: str) -> dict:
        """In the shape of Google's answer when it signs someone in."""
        token = self._token(sub)
        return {
            "access_token": token,
            "refresh_token": token,
            "token_type": "Bearer",
            "expires_in": 3600,
            "scope": " ".join(self._scopes),
        }

    def person(self, token: str) -> str | None:
        """Whose token this is, or None if we did not sign it."""
        sub = token.removeprefix(PREFIX).rpartition(".")[0]
        good = bool(sub) and hmac.compare_digest(token.encode(), self._token(sub).encode())
        return sub if good else None

    def renew(self, token: str) -> dict:
        sub = self.person(token)
        if sub is None:
            raise ValueError("Not a MyTracker token")
        return self.issue(sub)


class OwnOrGoogleVerifier(TokenVerifier):
    """Checks our own tokens here, and asks Google about its own."""

    def __init__(self, own: OwnTokens, google: TokenVerifier) -> None:
        super().__init__(required_scopes=google.required_scopes)
        self.own, self.google = own, google

    async def verify_token(self, token: str) -> AccessToken | None:
        if not is_ours(token):
            return await self.google.verify_token(token)
        sub = self.own.person(token)
        if sub is None:
            return None
        return AccessToken(
            token=token,
            client_id=sub,
            scopes=self.required_scopes,
            subject=sub,
            claims={"sub": sub},
        )


class OwnOrGoogleClient:
    """Renews our own tokens here, and passes everything else to Google."""

    def __init__(self, own: OwnTokens, google) -> None:
        self._own, self._google = own, google

    async def refresh_token(self, *, refresh_token: str, **options) -> dict:
        if is_ours(refresh_token):
            return self._own.renew(refresh_token)
        return await self._google.refresh_token(refresh_token=refresh_token, **options)

    def __getattr__(self, name: str):
        return getattr(self._google, name)
