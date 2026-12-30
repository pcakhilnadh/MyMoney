"""Keeps assistant sign-ins in the app's own database.

The library's default is a folder on disk, which does not survive on a serverless host. Values
arrive here already encrypted (see `server.py`), so a copy of the table alone is no use.
"""

from datetime import datetime, timezone

import anyio.to_thread
from key_value.aio._utils.managed_entry import ManagedEntry
from key_value.aio.stores.base import BaseStore
from sqlalchemy import delete

from app import db as database
from app.models import AssistantSignIn


class DatabaseStore(BaseStore):
    def __init__(self) -> None:
        super().__init__(stable_api=True)

    async def _get_managed_entry(self, *, collection: str, key: str) -> ManagedEntry | None:
        def read() -> str | None:
            with database.AssistantSession() as session:
                row = session.get(AssistantSignIn, (collection, key))
                return row.value if row else None

        value = await anyio.to_thread.run_sync(read)
        return None if value is None else self._serialization_adapter.load_json(json_str=value)

    async def _put_managed_entry(
        self, *, key: str, collection: str, managed_entry: ManagedEntry
    ) -> None:
        value = self._serialization_adapter.dump_json(entry=managed_entry)

        def write() -> None:
            with database.AssistantSession() as session:
                # Expired sign-ins are never read again; clear them as new ones arrive.
                session.execute(
                    delete(AssistantSignIn).where(
                        AssistantSignIn.expires_at < datetime.now(timezone.utc)
                    )
                )
                session.merge(
                    AssistantSignIn(
                        collection=collection,
                        key=key,
                        value=value,
                        expires_at=managed_entry.expires_at,
                    )
                )
                session.commit()

        await anyio.to_thread.run_sync(write)

    async def _delete_managed_entry(self, *, key: str, collection: str) -> bool:
        def remove() -> bool:
            with database.AssistantSession() as session:
                removed = session.execute(
                    delete(AssistantSignIn).where(
                        AssistantSignIn.collection == collection, AssistantSignIn.key == key
                    )
                )
                session.commit()
                return removed.rowcount > 0

        return await anyio.to_thread.run_sync(remove)
