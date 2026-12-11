from datetime import date, datetime, timedelta
from decimal import Decimal
from fastapi import HTTPException
from sqlalchemy.orm import Session
from app.db.time_utils import utcnow_naive
from app.models import InventoryAlert, InventoryBatch, Product, Sale, SaleItem, Shop, StockMovement


def apply_stock_change(
    db: Session,
    product: Product,
    quantity_delta: int,
    movement_type: str,
    reason: str = "",
    unit_cost: Decimal | None = None,
    reference_type: str | None = None,
    reference_id: int | None = None,
    movement_date: datetime | None = None,
    batch_id: int | None = None,
) -> StockMovement:
    """Safely apply stock delta preventing negative inventory and logging audit movement."""
    prev_qty = product.quantity
    new_qty = prev_qty + quantity_delta
    if new_qty < 0:
        raise HTTPException(
            status_code=400,
            detail=f"Insufficient stock for {product.name}. Available: {prev_qty} {product.unit}, requested reduction: {abs(quantity_delta)}.",
        )
    product.quantity = new_qty

    if quantity_delta < 0 and movement_type == "sale":
        remaining_to_deduct = abs(quantity_delta)
        today = date.today()
        batches = (
            db.query(InventoryBatch)
            .filter(
                InventoryBatch.product_id == product.id,
                InventoryBatch.quantity > 0,
                (InventoryBatch.expiry_date.is_(None)) | (InventoryBatch.expiry_date >= today),
            )
            .order_by(InventoryBatch.expiry_date.asc().nullslast(), InventoryBatch.purchase_date.asc())
            .all()
        )
        for batch in batches:
            if remaining_to_deduct <= 0:
                break
            take = min(batch.quantity, remaining_to_deduct)
            batch.quantity -= take
            remaining_to_deduct -= take

    movement = StockMovement(
        shop_id=product.shop_id,
        product_id=product.id,
        batch_id=batch_id,
        movement_type=movement_type,
        quantity_change=quantity_delta,
        previous_quantity=prev_qty,
        new_quantity=new_qty,
        unit_cost=unit_cost if unit_cost is not None else product.purchase_price,
        reason=reason,
        reference_type=reference_type,
        reference_id=reference_id,
        movement_date=movement_date or utcnow_naive(),
    )
    db.add(movement)
    return movement


def compute_demand_analysis(db: Session, shop: Shop) -> list[dict]:
    """Classify each active product's demand from actual 7d/30d sales history and stock availability."""
    today = date.today()
    since_30d = today - timedelta(days=30)
    since_7d = today - timedelta(days=7)
    since_14d = today - timedelta(days=14)

    products = (
        db.query(Product)
        .filter(Product.shop_id == shop.id, Product.is_discontinued.is_(False))
        .order_by(Product.name.asc())
        .all()
    )

    rows = (
        db.query(SaleItem.product_id, SaleItem.quantity, Sale.sale_date)
        .join(Sale, Sale.id == SaleItem.sale_id)
        .filter(Sale.shop_id == shop.id, Sale.status == "completed", Sale.sale_date >= since_30d)
        .all()
    )

    stats: dict[int, dict] = {}
    for pid, qty, sdate in rows:
        if pid is None:
            continue
        entry = stats.setdefault(pid, {"sold_30d": 0, "sold_7d": 0, "prev_7d": 0, "tx_count": 0})
        q_int = int(qty)
        entry["sold_30d"] += q_int
        entry["tx_count"] += 1
        if sdate >= since_7d:
            entry["sold_7d"] += q_int
        elif since_14d <= sdate < since_7d:
            entry["prev_7d"] += q_int

    active_30d_values = [v["sold_30d"] for v in stats.values() if v["sold_30d"] > 0]
    avg_30d = (sum(active_30d_values) / len(active_30d_values)) if active_30d_values else 0.0
    high_threshold = max(6.0, avg_30d * 1.05)

    results = []
    for p in products:
        st = stats.get(p.id, {"sold_30d": 0, "sold_7d": 0, "prev_7d": 0, "tx_count": 0})
        s30 = st["sold_30d"]
        s7 = st["sold_7d"]
        p7 = st["prev_7d"]
        velocity = round(s30 / 30.0, 2)

        if s7 > p7:
            trend = "rising"
        elif s7 < p7 and p7 > 0:
            trend = "declining"
        elif s30 == 0:
            trend = "no_sales"
        else:
            trend = "stable"

        if s30 >= high_threshold or s7 >= max(3, int(high_threshold / 3)):
            demand_level = "high"
        elif s30 >= 2 or s7 >= 1:
            demand_level = "medium"
        else:
            demand_level = "low"

        lead_time = p.lead_time_days if p.lead_time_days is not None else shop.default_lead_time_days
        safety = p.safety_stock if p.safety_stock is not None else shop.default_safety_stock
        reorder_point = max(p.min_stock, round(velocity * lead_time + safety))
        target_stock = max(p.min_stock + safety, round(velocity * max(lead_time + 7, 10) + safety))
        suggested_restock = max(0, target_stock - p.quantity) if p.quantity <= reorder_point or p.quantity <= p.min_stock else 0

        is_low_stock = p.quantity <= p.min_stock or p.quantity == 0
        is_high_demand_low_stock = demand_level == "high" and is_low_stock

        if demand_level == "high":
            reason = f"High demand: {s7} {p.unit} sold in last 7 days and {s30} {p.unit} in 30 days ({velocity}/day)."
        elif demand_level == "medium":
            reason = f"Moderate demand: {s30} {p.unit} sold in 30 days ({s7} in last 7 days)."
        else:
            reason = f"Low demand: only {s30} {p.unit} sold in last 30 days ({s7} in last 7 days)."

        if is_high_demand_low_stock:
            reason += f" Warning: stock ({p.quantity} {p.unit}) is at or below minimum threshold ({p.min_stock} {p.unit})."

        results.append({
            "product_id": p.id,
            "product_name": p.name,
            "category": p.category,
            "sku": p.sku,
            "unit": p.unit,
            "current_stock": p.quantity,
            "min_stock": p.min_stock,
            "purchase_price": float(p.purchase_price),
            "selling_price": float(p.selling_price),
            "units_sold_7d": s7,
            "units_sold_30d": s30,
            "prev_7d_units": p7,
            "avg_daily_velocity": velocity,
            "sales_trend": trend,
            "demand_level": demand_level,
            "is_low_stock": is_low_stock,
            "is_out_of_stock": p.quantity == 0,
            "is_high_demand_low_stock": is_high_demand_low_stock,
            "reorder_point": reorder_point,
            "suggested_restock_qty": suggested_restock,
            "explanation": reason,
            "is_demo": p.is_demo,
        })

    return results


def sync_inventory_alerts(db: Session, shop: Shop) -> list[InventoryAlert]:
    """Automatically create or auto-resolve InventoryAlert records from live demand & stock state."""
    analysis = compute_demand_analysis(db, shop)
    existing = (
        db.query(InventoryAlert)
        .filter(InventoryAlert.shop_id == shop.id, InventoryAlert.is_resolved.is_(False))
        .all()
    )
    active_by_pid = {a.product_id: a for a in existing}

    for item in analysis:
        pid = item["product_id"]
        needs_alert = item["is_out_of_stock"] or item["is_high_demand_low_stock"] or item["is_low_stock"]
        existing_alert = active_by_pid.get(pid)

        if needs_alert:
            if item["is_out_of_stock"]:
                atype = "out_of_stock"
                msg = f"Out of stock: {item['product_name']} has 0 {item['unit']} remaining (Demand: {item['demand_level']})."
            elif item["is_high_demand_low_stock"]:
                atype = "high_demand_low_stock"
                msg = f"High Demand – Low Stock: {item['product_name']} has {item['current_stock']} {item['unit']} left (Min: {item['min_stock']}, 7d sold: {item['units_sold_7d']})."
            else:
                atype = "low_stock"
                msg = f"Low stock: {item['product_name']} has {item['current_stock']} {item['unit']} (Min: {item['min_stock']})."

            if existing_alert:
                existing_alert.alert_type = atype
                existing_alert.demand_level = item["demand_level"]
                existing_alert.current_quantity = item["current_stock"]
                existing_alert.min_stock = item["min_stock"]
                existing_alert.suggested_restock_qty = item["suggested_restock_qty"]
                existing_alert.message = msg
            else:
                db.add(InventoryAlert(
                    shop_id=shop.id,
                    product_id=pid,
                    alert_type=atype,
                    demand_level=item["demand_level"],
                    current_quantity=item["current_stock"],
                    min_stock=item["min_stock"],
                    suggested_restock_qty=item["suggested_restock_qty"],
                    message=msg,
                ))
        elif existing_alert:
            existing_alert.is_resolved = True
            existing_alert.resolved_at = utcnow_naive()

    db.flush()
    return (
        db.query(InventoryAlert)
        .filter(InventoryAlert.shop_id == shop.id, InventoryAlert.is_resolved.is_(False), InventoryAlert.is_dismissed.is_(False))
        .order_by(InventoryAlert.created_at.desc())
        .all()
    )


def compute_restock_recommendations(db: Session, shop: Shop) -> list[dict]:
    """Generate explainable restock recommendations from stock, sales velocity, lead time, and safety stock."""
    analysis = compute_demand_analysis(db, shop)
    recommendations = []
    for item in analysis:
        qty_needed = item["suggested_restock_qty"]
        if item["is_low_stock"] or qty_needed > 0:
            priority = "critical" if item["is_out_of_stock"] else ("high" if item["is_high_demand_low_stock"] or item["is_low_stock"] else "medium")
            recommendations.append({
                "product_id": item["product_id"],
                "product_name": item["product_name"],
                "category": item["category"],
                "unit": item["unit"],
                "current_stock": item["current_stock"],
                "min_stock": item["min_stock"],
                "sales_30d": item["units_sold_30d"],
                "sales_7d": item["units_sold_7d"],
                "avg_daily_velocity": item["avg_daily_velocity"],
                "demand_level": item["demand_level"],
                "reorder_point": item["reorder_point"],
                "suggested_restock_qty": qty_needed,
                "estimated_restock_cost": round(item["purchase_price"] * qty_needed, 2),
                "priority": priority,
                "calculation": item["explanation"],
                "is_demo": item["is_demo"],
            })

    priority_rank = {"critical": 0, "high": 1, "medium": 2}
    recommendations.sort(key=lambda r: (priority_rank.get(r["priority"], 9), -r["suggested_restock_qty"]))
    return recommendations
