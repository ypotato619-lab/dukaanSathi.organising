from sqlalchemy import inspect, text
from app.db.session import Base, engine


_SQLITE_MIGRATIONS: dict[str, list[tuple[str, str]]] = {
    "users": [
        ("phone", "VARCHAR(30) NOT NULL DEFAULT ''"),
        ("updated_at", "DATETIME NOT NULL DEFAULT '2026-01-01 00:00:00'"),
    ],
    "shops": [
        ("description", "TEXT NOT NULL DEFAULT ''"),
        ("logo_url", "VARCHAR(500) NOT NULL DEFAULT ''"),
        ("currency", "VARCHAR(10) NOT NULL DEFAULT 'INR'"),
        ("default_min_stock", "INTEGER NOT NULL DEFAULT 5"),
        ("desired_margin_pct", "NUMERIC(6,2) NOT NULL DEFAULT 20.00"),
        ("min_margin_pct", "NUMERIC(6,2) NOT NULL DEFAULT 8.00"),
        ("default_safety_stock", "INTEGER NOT NULL DEFAULT 5"),
        ("default_lead_time_days", "INTEGER NOT NULL DEFAULT 3"),
        ("expiry_alert_days", "INTEGER NOT NULL DEFAULT 7"),
        ("updated_at", "DATETIME NOT NULL DEFAULT '2026-01-01 00:00:00'"),
    ],
    "products": [
        ("description", "TEXT NOT NULL DEFAULT ''"),
        ("safety_stock", "INTEGER NOT NULL DEFAULT 5"),
        ("lead_time_days", "INTEGER NOT NULL DEFAULT 3"),
        ("is_discontinued", "BOOLEAN NOT NULL DEFAULT 0"),
        ("discontinued_at", "DATETIME"),
        ("updated_at", "DATETIME NOT NULL DEFAULT '2026-01-01 00:00:00'"),
    ],
    "inventory_batches": [
        ("alert_resolved", "BOOLEAN NOT NULL DEFAULT 0"),
        ("alert_resolved_at", "DATETIME"),
    ],
    "competitor_stores": [
        ("pincode", "VARCHAR(20) NOT NULL DEFAULT ''"),
    ],
}


def init_and_migrate_db() -> None:
    """Create missing tables (PostgreSQL/SQLite) and backfill new columns on existing SQLite tables."""
    Base.metadata.create_all(bind=engine)
    if engine.dialect.name != "sqlite":
        return

    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())
    with engine.begin() as conn:
        for table_name, columns in _SQLITE_MIGRATIONS.items():
            if table_name not in existing_tables:
                continue
            current_cols = {col["name"] for col in inspector.get_columns(table_name)}
            for col_name, ddl in columns:
                if col_name not in current_cols:
                    conn.execute(text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {ddl}"))
