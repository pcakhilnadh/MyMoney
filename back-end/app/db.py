from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker
from sqlalchemy.pool import NullPool

from app.config import settings

engine = create_engine(
    settings.database_url,
    pool_pre_ping=True,
    poolclass=NullPool,
)
SessionLocal = sessionmaker(engine, autoflush=False)


def _assistant_engine():
    """For AI assistants: one message from them takes several short reads in a row, and opening a
    connection for each (up to a second, far from the database) made them give up waiting."""
    if engine.dialect.name != "postgresql":
        return engine
    return create_engine(
        settings.database_url,
        pool_pre_ping=True,
        pool_size=2,
        pool_recycle=300,
        # A shared pooler (Supabase, port 6543) can't keep prepared statements between queries.
        connect_args={"prepare_threshold": None},
    )


AssistantSession = sessionmaker(_assistant_engine(), autoflush=False)


class Base(DeclarativeBase):
    pass


def get_db():
    with SessionLocal() as db:
        yield db
