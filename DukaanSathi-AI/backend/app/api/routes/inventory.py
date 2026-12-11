from datetime import date, datetime
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.db.time_utils import utcnow_naive
from app.models import InventoryAlert, InventoryBatch, Product, StockMovement, User
from app.schemas.product import StockAdjustRequest
from app.api.deps import get_current_user
from app.services.inventory_service import (
    apply_stock_change,
    compute_demand_analysis,
    compute_restock_recommendations,
    sync_inventory_alerts,
)

router = APIRouter(prefix="/inventory", tags=["Inventory"])


@router.get("")
def get_inventory(
    search: str | None = Query(default=None, max_length=100),
    category: str | None = Query(default=None, max_length=80),
    include_discontinued: bool = Query(default=False),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    query = db.query(Product).filter(Product.shop_id == user.shop.id)
    if not include_discontinued:
        query = query.filter(Product.is_discontinued.is_(False))
    if category and category != "All":
        query = query.filter(Product.category == category)
    products = query.order_by(Product.name.asc()).all()
    if search:
        s = search.strip().lower()
        products = [p for p in products if s in p.name.lower() or s in p.category.lower() or (p.sku and s in p.sku.lower())]

    demand_map = {d["product_id"]: d for d in compute_demand_analysis(db, user.shop)}
    items = []
    for p in products:
        cost = float(p.purchase_price)
        sell = float(p.selling_price)
        stock_val = round(cost * p.quantity, 2)
        retail_val = round(sell * p.quantity, 2)
        profit_unit = round(sell - cost, 2)
        status = "out_of_stock" if p.quantity == 0 else ("low_stock" if p.quantity <= p.min_stock else "in_stock")
        d = demand_map.get(p.id)
        items.append({
            "id": p.id,
            "name": p.name,
            "category": p.category,
            "sku": p.sku,
            "purchase_price": cost,
            "selling_price": sell,
            "profit_per_unit": profit_unit,
            "quantity": p.quantity,
            "min_stock": p.min_stock,
            "safety_stock": p.safety_stock,
            "lead_time_days": p.lead_time_days,
            "unit": p.unit,
            "supplier_name": p.supplier_name,
            "description": p.description,
            "is_discontinued": p.is_discontinued,
            "stock_value": stock_val,
            "retail_value": retail_val,
            "status": status,
            "demand_level": d["demand_level"] if d else "low",
            "units_sold_7d": d["units_sold_7d"] if d else 0,
            "units_sold_30d": d["units_sold_30d"] if d else 0,
            "is_high_demand_low_stock": d["is_high_demand_low_stock"] if d else False,
            "suggested_restock_qty": d["suggested_restock_qty"] if d else 0,
            "restock_calculation": d["explanation"] if d else "",
            "is_demo": p.is_demo,
            "created_at": p.created_at,
        })

    return {
        "items": items,
        "summary": {
            "total_products": len(items),
            "total_units": sum(i["quantity"] for i in items),
            "total_stock_value": round(sum(i["stock_value"] for i in items), 2),
            "low_stock_count": sum(1 for i in items if i["status"] == "low_stock"),
            "out_of_stock_count": sum(1 for i in items if i["status"] == "out_of_stock"),
            "high_demand_low_stock_count": sum(1 for i in items if i["is_high_demand_low_stock"]),
        },
    }


@router.get("/demand-analysis")
def demand_analysis(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    items = compute_demand_analysis(db, user.shop)
    return {
        "items": items,
        "high_demand_low_stock": [i for i in items if i["is_high_demand_low_stock"]],
        "high_demand": [i for i in items if i["demand_level"] == "high"],
        "low_demand": [i for i in items if i["demand_level"] == "low"],
    }


@router.get("/low-stock")
def low_stock_products(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    items = compute_demand_analysis(db, user.shop)
    return {"items": [i for i in items if i["is_low_stock"] or i["is_out_of_stock"]]}


@router.get("/high-demand")
def high_demand_products(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    items = compute_demand_analysis(db, user.shop)
    return {"items": [i for i in items if i["demand_level"] == "high"]}


@router.get("/low-demand")
def low_demand_products(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    items = compute_demand_analysis(db, user.shop)
    return {"items": [i for i in items if i["demand_level"] == "low"]}


@router.post("/adjust")
def adjust_stock(payload: StockAdjustRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    product = db.query(Product).filter(Product.id == payload.product_id, Product.shop_id == user.shop.id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    inbound = payload.movement_type in ("purchase", "adjustment_in")
    delta = payload.quantity if inbound else -payload.quantity
    move_dt = datetime.combine(payload.movement_date, datetime.min.time()) if payload.movement_date else None

    try:
        batch_id = None
        if payload.movement_type == "purchase":
            if payload.unit_cost is not None:
                product.purchase_price = payload.unit_cost
            if payload.batch_number or payload.expiry_date:
                batch = InventoryBatch(
                    shop_id=user.shop.id,
                    product_id=product.id,
                    batch_number=(payload.batch_number or f"BATCH-{date.today().strftime('%Y%m%d')}-{product.id}"),
                    quantity=payload.quantity,
                    initial_quantity=payload.quantity,
                    purchase_date=payload.movement_date or date.today(),
                    expiry_date=payload.expiry_date,
                    purchase_price=payload.unit_cost if payload.unit_cost is not None else product.purchase_price,
                    is_demo=False,
                )
                db.add(batch)
                db.flush()
                batch_id = batch.id

        movement = apply_stock_change(
            db=db,
            product=product,
            quantity_delta=delta,
            movement_type=payload.movement_type,
            reason=payload.reason or payload.movement_type.replace("_", " ").title(),
            unit_cost=payload.unit_cost,
            movement_date=move_dt,
            batch_id=batch_id,
        )
        sync_inventory_alerts(db, user.shop)
        db.commit()
        db.refresh(product)
        return {
            "product_id": product.id,
            "new_quantity": product.quantity,
            "movement_id": movement.id,
            "movement_type": movement.movement_type,
            "quantity_change": movement.quantity_change,
        }
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Could not update stock. Please try again.")


@router.get("/alerts")
def inventory_alerts(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    alerts = sync_inventory_alerts(db, user.shop)
    db.commit()
    prod_map = {p.id: p for p in db.query(Product).filter(Product.shop_id == user.shop.id).all()}
    recs = compute_restock_recommendations(db, user.shop)
    low_or_out = [r for r in recs if r["current_stock"] <= r["min_stock"] or r["suggested_restock_qty"] > 0]
    return {
        "alerts": low_or_out,
        "notifications": [
            {
                "id": a.id,
                "product_id": a.product_id,
                "product_name": prod_map[a.product_id].name if a.product_id in prod_map else "Product",
                "unit": prod_map[a.product_id].unit if a.product_id in prod_map else "pcs",
                "alert_type": a.alert_type,
                "demand_level": a.demand_level,
                "current_quantity": a.current_quantity,
                "min_stock": a.min_stock,
                "suggested_restock_qty": a.suggested_restock_qty,
                "message": a.message,
                "is_read": a.is_read,
                "is_resolved": a.is_resolved,
                "created_at": a.created_at,
            }
            for a in alerts
        ],
    }


@router.post("/alerts/{alert_id}/resolve")
def resolve_inventory_alert(alert_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    alert = db.query(InventoryAlert).filter(InventoryAlert.id == alert_id, InventoryAlert.shop_id == user.shop.id).first()
    if not alert:
        raise HTTPException(status_code=404, detail="Inventory alert not found")
    alert.is_resolved = True
    alert.is_read = True
    alert.resolved_at = utcnow_naive()
    db.commit()
    return {"resolved": True, "id": alert_id}


@router.post("/alerts/{alert_id}/read")
def read_inventory_alert(alert_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    alert = db.query(InventoryAlert).filter(InventoryAlert.id == alert_id, InventoryAlert.shop_id == user.shop.id).first()
    if not alert:
        raise HTTPException(status_code=404, detail="Inventory alert not found")
    alert.is_read = True
    db.commit()
    return {"read": True, "id": alert_id}


@router.delete("/alerts/{alert_id}")
def dismiss_inventory_alert(alert_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    alert = db.query(InventoryAlert).filter(InventoryAlert.id == alert_id, InventoryAlert.shop_id == user.shop.id).first()
    if not alert:
        raise HTTPException(status_code=404, detail="Inventory alert not found")
    alert.is_dismissed = True
    db.commit()
    return {"dismissed": True, "id": alert_id}


@router.get("/movements")
def list_movements(
    product_id: int | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    query = (
        db.query(StockMovement, Product.name, Product.unit)
        .join(Product, Product.id == StockMovement.product_id)
        .filter(StockMovement.shop_id == user.shop.id)
    )
    if product_id is not None:
        query = query.filter(StockMovement.product_id == product_id)
    rows = query.order_by(StockMovement.movement_date.desc(), StockMovement.id.desc()).limit(limit).all()
    return [
        {
            "id": m.id,
            "product_id": m.product_id,
            "product_name": pname,
            "unit": punit,
            "movement_type": m.movement_type,
            "quantity_change": m.quantity_change,
            "previous_quantity": m.previous_quantity,
            "new_quantity": m.new_quantity,
            "unit_cost": float(m.unit_cost) if m.unit_cost is not None else None,
            "reason": m.reason,
            "reference_type": m.reference_type,
            "reference_id": m.reference_id,
            "movement_date": m.movement_date,
        }
        for m, pname, punit in rows
    ]
