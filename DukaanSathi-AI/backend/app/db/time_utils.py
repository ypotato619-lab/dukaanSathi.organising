from datetime import datetime, timezone


def utcnow_naive() -> datetime:
    """Return current UTC datetime without tzinfo for portable SQLite/PostgreSQL storage."""
    return datetime.now(timezone.utc).replace(tzinfo=None)
