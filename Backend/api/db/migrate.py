"""Tiny forward-only migration: add columns that exist in the models but not in the DB.

`create_all` makes missing tables but never alters existing ones, so a database
created before a new column was added would crash on the first query. This adds
any new *nullable* column with a plain ALTER TABLE. Anything bigger (renames,
type changes, NOT NULL columns) needs a real tool like Alembic.
"""
from sqlalchemy import inspect

from api.db.base import Base


def add_missing_columns(sync_conn) -> list[str]:
    insp = inspect(sync_conn)
    existing_tables = set(insp.get_table_names())
    added = []
    for table in Base.metadata.sorted_tables:
        if table.name not in existing_tables:
            continue  # create_all just made it, nothing to do
        have = {c["name"] for c in insp.get_columns(table.name)}
        for col in table.columns:
            if col.name in have or not col.nullable:
                continue
            col_type = col.type.compile(dialect=sync_conn.dialect)
            sync_conn.exec_driver_sql(f'ALTER TABLE "{table.name}" ADD COLUMN "{col.name}" {col_type}')
            added.append(f"{table.name}.{col.name}")
    return added
