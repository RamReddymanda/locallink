from alembic import context

from locallink import models  # noqa: F401
from locallink.config import Settings
from locallink.db import Base, make_engine


def run_migrations() -> None:
    connection = context.config.attributes.get("connection")
    if connection is not None:
        context.configure(
            connection=connection,
            target_metadata=Base.metadata,
            version_table_schema=context.config.attributes.get("version_table_schema"),
        )
        with context.begin_transaction():
            context.run_migrations()
        return
    database_url = Settings().database_url
    if context.is_offline_mode():
        context.configure(url=database_url, target_metadata=Base.metadata)
        with context.begin_transaction():
            context.run_migrations()
        return

    engine = make_engine(database_url)
    try:
        with engine.connect() as connection:
            context.configure(connection=connection, target_metadata=Base.metadata)
            with context.begin_transaction():
                context.run_migrations()
    finally:
        engine.dispose()


run_migrations()
