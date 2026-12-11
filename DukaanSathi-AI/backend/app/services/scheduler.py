import asyncio
import logging
from datetime import date
from sqlalchemy.orm import Session
from app.db.session import SessionLocal
from app.models import InventoryBatch, Invoice, Notification, Product, Shop
from app.services.inventory_service import sync_inventory_alerts

logger = logging.getLogger("dukaansathi.scheduler")


def _upsert_notification(db: Session, shop_id: int, category: str, severity: str, title: str, message: str, link_path: str) -> None:
    """Create notification only if an identical title/category notification does not already exist."""
    exists = (
        db.query(Notification)
        .filter(Notification.shop_id == shop_id, Notification.category == category, Notification.title == title)
        .first()
    )
    if not exists:
        db.add(Notification(
            shop_id=shop_id,
            category=category,
            severity=severity,
            title=title,
            message=message,
            link_path=link_path,
        ))


def run_scheduled_reminders() -> None:
    """Scan all shops for low-stock, expiry, and due/overdue invoice reminders without duplicates."""
    db = SessionLocal()
    try:
        today = date.today()
        shops = db.query(Shop).all()
        for shop in shops:
            sync_inventory_alerts(db, shop)

            # Expiry reminders
            batches = (
                db.query(InventoryBatch, Product)
                .join(Product, Product.id == InventoryBatch.product_id)
                .filter(
                    InventoryBatch.shop_id == shop.id,
                    InventoryBatch.quantity > 0,
                    InventoryBatch.alert_resolved.is_(False),
                    InventoryBatch.expiry_date.is_not(None),
                )
                .all()
            )
            for batch, prod in batches:
                days_rem = (batch.expiry_date - today).days
                if days_rem < 0:
                    _upsert_notification(
                        db,
                        shop.id,
                        "expiry",
                        "critical",
                        f"Expired: {prod.name} ({batch.batch_number})",
                        f"Batch {batch.batch_number} expired on {batch.expiry_date.isoformat()} ({batch.quantity} {prod.unit}).",
                        "/expiry-monitor",
                    )
                elif days_rem <= shop.expiry_alert_days:
                    _upsert_notification(
                        db,
                        shop.id,
                        "expiry",
                        "warning",
                        f"Expiring Soon: {prod.name} ({batch.batch_number})",
                        f"Batch {batch.batch_number} expires in {days_rem} day(s) on {batch.expiry_date.isoformat()}.",
                        "/expiry-monitor",
                    )

            # Invoice due-date reminders (stops automatically once paid)
            invoices = db.query(Invoice).filter(Invoice.shop_id == shop.id).all()
            for inv in invoices:
                outstanding = float(inv.total_amount) - float(inv.amount_paid)
                if outstanding <= 0:
                    continue
                days_diff = (today - inv.due_date).days
                if days_diff >= 7:
                    stage = "7_days_after"
                elif days_diff >= 3:
                    stage = "3_days_after"
                elif days_diff >= 0:
                    stage = "on_due_date"
                elif days_diff >= -3:
                    stage = "3_days_before"
                else:
                    continue

                _upsert_notification(
                    db,
                    shop.id,
                    "invoice_reminder",
                    "warning" if days_diff >= 0 else "info",
                    f"Invoice {inv.invoice_number} ({stage.replace('_', ' ')})",
                    f"{inv.customer_name} has ₹{outstanding:,.2f} pending (due {inv.due_date.isoformat()}). Open Invoices to copy a follow-up.",
                    "/invoices",
                )

        db.commit()
    except Exception as exc:
        db.rollback()
        logger.warning("Scheduled reminder run failed: %s", exc)
    finally:
        db.close()


async def reminder_worker(interval_minutes: int) -> None:
    """Periodic asyncio background worker for production notifications & reminders."""
    interval_seconds = max(60, interval_minutes * 60)
    while True:
        await asyncio.to_thread(run_scheduled_reminders)
        await asyncio.sleep(interval_seconds)
