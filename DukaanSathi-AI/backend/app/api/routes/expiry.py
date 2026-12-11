from datetime import date
from decimal import Decimal
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.db.time_utils import utcnow_naive
from app.models import InventoryBatch, Product, User
from app.schemas.expiry import InventoryBatchCreate, InventoryBatchOut
from app.api.deps import get_current_user
from app.services.ai_service import compute_expiry_risk

router = APIRouter(prefix="/expiry", tags=["Expiry Monitor"])


def _classify_batch(batch: InventoryBatch, prod: Product, alert_days: int = 7) -> dict:
    today = date.today()
    days_rem = (batch.expiry_date - today).days if batch.expiry_date else None
    if days_rem is None:
        level = "safe"
    elif days_rem < 0:
        level = "expired"
    elif days_rem <= 7:
        level = "expiring_soon"
    elif days_rem <= 30:
        level = "expiring_30d"
    else:
        level = "safe"

    at_risk_val = (Decimal(batch.quantity) * batch.purchase_price).quantize(Decimal("0.01")) if level in ("expired", "expiring_soon", "expiring_30d") else Decimal("0.00")
    out = InventoryBatchOut(
        id=batch.id,
        shop_id=batch.shop_id,
        product_id=batch.product_id,
        product_name=prod.name,
        product_unit=prod.unit,
        batch_number=batch.batch_number,
        quantity=batch.quantity,
        initial_quantity=batch.initial_quantity,
        manufacturing_date=batch.manufacturing_date,
        purchase_date=batch.purchase_date,
        expiry_date=batch.expiry_date,
        purchase_price=batch.purchase_price,
        days_remaining=days_rem,
        alert_level=level,
        at_risk_value=at_risk_val,
        is_demo=batch.is_demo,
        created_at=batch.created_at,
    )
    data = out.model_dump()
    data["alert_resolved"] = batch.alert_resolved
    data["alert_resolved_at"] = batch.alert_resolved_at
    return data


@router.get("")
def list_batches(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = (
        db.query(InventoryBatch, Product)
        .join(Product, Product.id == InventoryBatch.product_id)
        .filter(InventoryBatch.shop_id == user.shop.id)
        .order_by(InventoryBatch.expiry_date.asc().nullslast(), InventoryBatch.purchase_date.asc())
        .all()
    )
    batches = [_classify_batch(b, p, user.shop.expiry_alert_days) for b, p in rows]
    fefo_queue = [b for b in batches if b["quantity"] > 0 and b["days_remaining"] is not None and b["days_remaining"] >= 0]
    return {"batches": batches, "fefo_queue": fefo_queue}


@router.post("/batches", status_code=status.HTTP_201_CREATED)
def create_batch(payload: InventoryBatchCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    product = db.query(Product).filter(Product.id == payload.product_id, Product.shop_id == user.shop.id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    batch = InventoryBatch(
        shop_id=user.shop.id,
        product_id=product.id,
        batch_number=payload.batch_number.strip(),
        quantity=payload.quantity,
        initial_quantity=payload.quantity,
        manufacturing_date=payload.manufacturing_date,
        purchase_date=payload.purchase_date,
        expiry_date=payload.expiry_date,
        purchase_price=payload.purchase_price,
        is_demo=False,
    )
    db.add(batch)
    db.commit()
    db.refresh(batch)
    return _classify_batch(batch, product, user.shop.expiry_alert_days)


@router.delete("/batches/{batch_id}")
def delete_batch(batch_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    batch = db.query(InventoryBatch).filter(InventoryBatch.id == batch_id, InventoryBatch.shop_id == user.shop.id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")
    db.delete(batch)
    db.commit()
    return {"deleted": True, "id": batch_id}


@router.get("/alerts")
def expiry_alerts(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = (
        db.query(InventoryBatch, Product)
        .join(Product, Product.id == InventoryBatch.product_id)
        .filter(InventoryBatch.shop_id == user.shop.id, InventoryBatch.quantity > 0, InventoryBatch.expiry_date.is_not(None))
        .order_by(InventoryBatch.expiry_date.asc())
        .all()
    )
    classified = [_classify_batch(b, p, user.shop.expiry_alert_days) for b, p in rows]
    expired = [b for b in classified if b["days_remaining"] < 0]
    exp_3d = [b for b in classified if 0 <= b["days_remaining"] <= 3]
    exp_7d = [b for b in classified if 4 <= b["days_remaining"] <= 7]
    exp_30d = [b for b in classified if 8 <= b["days_remaining"] <= 30]
    safe = [b for b in classified if b["days_remaining"] > 30]
    expired_value = round(sum(float(b["purchase_price"]) * b["quantity"] for b in expired), 2)
    at_risk_value = round(sum(float(b["purchase_price"]) * b["quantity"] for b in (exp_3d + exp_7d + exp_30d)), 2)

    return {
        "summary": {
            "expired_count": len(expired),
            "expiring_3d_count": len(exp_3d),
            "expiring_7d_count": len(exp_3d) + len(exp_7d),
            "expiring_30d_count": len(exp_3d) + len(exp_7d) + len(exp_30d),
            "safe_count": len(safe),
            "expired_value": expired_value,
            "at_risk_value": at_risk_value,
        },
        "expired": expired,
        "expiring_3d": exp_3d,
        "expiring_7d": exp_7d,
        "expiring_30d": exp_30d,
        "safe": safe,
        "fefo_recommendations": [b for b in classified if b["days_remaining"] >= 0][:10],
        "risk_estimates": compute_expiry_risk(db, user.shop),
    }


@router.get("/upcoming")
def expiry_upcoming(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    alerts = expiry_alerts(db, user)
    upcoming = [b for b in (alerts["expired"] + alerts["expiring_3d"] + alerts["expiring_7d"] + alerts["expiring_30d"]) if not b["alert_resolved"]]
    return {"upcoming": upcoming, "summary": alerts["summary"]}


@router.post("/alerts/{batch_id}/resolve")
def resolve_expiry_alert(batch_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    batch = db.query(InventoryBatch).filter(InventoryBatch.id == batch_id, InventoryBatch.shop_id == user.shop.id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")
    batch.alert_resolved = True
    batch.alert_resolved_at = utcnow_naive()
    db.commit()
    return {"resolved": True, "id": batch_id}
