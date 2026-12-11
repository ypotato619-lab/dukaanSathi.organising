from datetime import date, timedelta
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session, joinedload
from app.db.session import get_db
from app.models import CompetitorPrice, Expense, InventoryBatch, Invoice, Product, Sale, StockMovement, User
from app.api.deps import get_current_user
from app.services.inventory_service import compute_demand_analysis, compute_restock_recommendations, sync_inventory_alerts

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get("/summary")
def summary(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    shop = user.shop
    today = date.today()
    products = db.query(Product).filter(Product.shop_id == shop.id, Product.is_discontinued.is_(False)).all()
    sales = db.query(Sale).options(joinedload(Sale.items)).filter(Sale.shop_id == shop.id, Sale.status == "completed").all()
    expenses = db.query(Expense).filter(Expense.shop_id == shop.id).all()
    invoices = db.query(Invoice).filter(Invoice.shop_id == shop.id).all()
    batches = db.query(InventoryBatch).filter(InventoryBatch.shop_id == shop.id, InventoryBatch.quantity > 0, InventoryBatch.expiry_date.is_not(None)).all()
    comp_prices = db.query(CompetitorPrice).filter(CompetitorPrice.shop_id == shop.id).all()

    total_revenue = round(sum(float(s.total_amount) for s in sales), 2)
    total_cogs = round(sum(float(s.total_cogs) for s in sales), 2)
    gross_profit = round(total_revenue - total_cogs, 2)
    total_expenses = round(sum(float(e.amount) for e in expenses if e.is_paid and not e.is_cogs_excluded), 2)
    estimated_profit = round(gross_profit - total_expenses, 2)
    today_sales_total = round(sum(float(s.total_amount) for s in sales if s.sale_date == today), 2)
    today_sales_count = sum(1 for s in sales if s.sale_date == today)
    pending_payments = round(sum(max(0.0, float(i.total_amount) - float(i.amount_paid)) for i in invoices), 2)
    overdue_invoices_count = sum(1 for i in invoices if float(i.total_amount) > float(i.amount_paid) and i.due_date < today)
    upcoming_bills = round(sum(float(e.amount) for e in expenses if not e.is_paid), 2)

    expired_count = sum(1 for b in batches if b.expiry_date and b.expiry_date < today)
    expiring_soon_count = sum(1 for b in batches if b.expiry_date and 0 <= (b.expiry_date - today).days <= shop.expiry_alert_days)

    demand_items = compute_demand_analysis(db, shop)
    high_demand_count = sum(1 for d in demand_items if d["demand_level"] == "high")
    low_demand_count = sum(1 for d in demand_items if d["demand_level"] == "low")
    high_demand_low_stock_count = sum(1 for d in demand_items if d["is_high_demand_low_stock"])
    active_alerts = sync_inventory_alerts(db, shop)
    db.commit()

    # Price intelligence summary
    by_prod: dict[int, list[float]] = {}
    for cp in comp_prices:
        by_prod.setdefault(cp.product_id, []).append(float(cp.normalized_unit_price))
    above_comp_count = 0
    for p in products:
        vals = by_prod.get(p.id)
        if vals and float(p.selling_price) > (sum(vals) / len(vals)):
            above_comp_count += 1

    # Best-selling products
    sold_agg: dict[str, dict] = {}
    for s in sales:
        for it in s.items:
            row = sold_agg.setdefault(it.product_name, {"name": it.product_name, "unit": it.unit, "units": 0, "revenue": 0.0})
            row["units"] += it.quantity
            row["revenue"] = round(row["revenue"] + float(it.line_total), 2)
    best_sellers = sorted(sold_agg.values(), key=lambda x: (-x["units"], -x["revenue"]))[:5]

    # Top purchasing customers
    cust_agg: dict[str, dict] = {}
    for s in sales:
        c = cust_agg.setdefault(s.customer_name, {"customer_name": s.customer_name, "amount_paid": 0.0, "purchases": 0})
        c["amount_paid"] = round(c["amount_paid"] + float(s.total_amount), 2)
        c["purchases"] += 1
    top_customers_chart = sorted(cust_agg.values(), key=lambda x: -x["amount_paid"])[:5]

    outstanding_invoices_chart = [
        {"invoice": i.invoice_number, "customer": i.customer_name, "outstanding": round(max(0.0, float(i.total_amount) - float(i.amount_paid)), 2)}
        for i in invoices if float(i.total_amount) > float(i.amount_paid)
    ][:6]

    movements = (
        db.query(StockMovement, Product.name, Product.unit)
        .join(Product, Product.id == StockMovement.product_id)
        .filter(StockMovement.shop_id == shop.id)
        .order_by(StockMovement.movement_date.desc(), StockMovement.id.desc())
        .limit(6)
        .all()
    )
    recent_activity = [
        {
            "type": m.movement_type,
            "title": f"{pname} ({'+' if m.quantity_change > 0 else ''}{m.quantity_change} {punit})",
            "detail": m.reason or m.movement_type,
            "timestamp": m.movement_date.isoformat(),
        }
        for m, pname, punit in movements
    ]

    restock_recs = [r for r in compute_restock_recommendations(db, shop) if r["suggested_restock_qty"] > 0][:4]

    return {
        "total_products": len(products),
        "total_units": sum(p.quantity for p in products),
        "inventory_value": round(sum(float(p.purchase_price) * p.quantity for p in products), 2),
        "low_stock_count": sum(1 for p in products if 0 < p.quantity <= p.min_stock),
        "out_of_stock_count": sum(1 for p in products if p.quantity == 0),
        "data_label": "DEMO DATA" if any(p.is_demo for p in products) else "YOUR DATA",
        "currency": shop.currency,
        "total_revenue": total_revenue,
        "total_expenses": total_expenses,
        "gross_profit": gross_profit,
        "estimated_profit": estimated_profit,
        "today_sales_total": today_sales_total,
        "today_sales_count": today_sales_count,
        "pending_payments": pending_payments,
        "overdue_invoices_count": overdue_invoices_count,
        "upcoming_bills": upcoming_bills,
        "expired_batches_count": expired_count,
        "expiring_soon_count": expiring_soon_count,
        "high_demand_count": high_demand_count,
        "low_demand_count": low_demand_count,
        "high_demand_low_stock_count": high_demand_low_stock_count,
        "active_inventory_alerts_count": len(active_alerts),
        "highest_purchasing_customer": top_customers_chart[0] if top_customers_chart else None,
        "best_selling_product": best_sellers[0] if best_sellers else None,
        "inventory_demand_breakdown": [
            {"level": "High Demand", "count": high_demand_count},
            {"level": "Medium Demand", "count": sum(1 for d in demand_items if d["demand_level"] == "medium")},
            {"level": "Low Demand", "count": low_demand_count},
        ],
        "top_customers_chart": top_customers_chart,
        "outstanding_invoices_chart": outstanding_invoices_chart,
        "above_competitor_count": above_comp_count,
        "competitor_observations_count": len(comp_prices),
        "best_sellers": best_sellers,
        "recent_sales": [
            {"id": s.id, "sale_number": s.sale_number, "customer_name": s.customer_name, "sale_date": s.sale_date.isoformat(), "total_amount": float(s.total_amount), "payment_method": s.payment_method}
            for s in sorted(sales, key=lambda x: (x.sale_date, x.id), reverse=True)[:5]
        ],
        "recent_activity": recent_activity,
        "restock_recommendations": restock_recs,
    }


@router.get("/analytics")
def analytics(
    days: int = Query(default=30, ge=1, le=365),
    start_date: date | None = None,
    end_date: date | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    shop_id = user.shop.id
    end_d = end_date or date.today()
    start_d = start_date or (end_d - timedelta(days=days - 1))

    sales = db.query(Sale).options(joinedload(Sale.items)).filter(
        Sale.shop_id == shop_id, Sale.status == "completed", Sale.sale_date >= start_d, Sale.sale_date <= end_d
    ).all()
    expenses = db.query(Expense).filter(
        Expense.shop_id == shop_id, Expense.is_paid.is_(True), Expense.is_cogs_excluded.is_(False),
        Expense.expense_date >= start_d, Expense.expense_date <= end_d
    ).all()
    products = db.query(Product).filter(Product.shop_id == shop_id, Product.is_discontinued.is_(False)).all()
    invoices = db.query(Invoice).filter(Invoice.shop_id == shop_id).all()
    batches = db.query(InventoryBatch).filter(InventoryBatch.shop_id == shop_id, InventoryBatch.quantity > 0).all()

    rev = round(sum(float(s.total_amount) for s in sales), 2)
    cogs = round(sum(float(s.total_cogs) for s in sales), 2)
    gross = round(rev - cogs, 2)
    opex = round(sum(float(e.amount) for e in expenses), 2)
    op_profit = round(gross - opex, 2)
    inv_value = round(sum(float(p.purchase_price) * p.quantity for p in products), 2)
    outstanding = round(sum(max(0.0, float(i.total_amount) - float(i.amount_paid)) for i in invoices), 2)
    expiry_risk_value = round(sum(float(b.purchase_price) * b.quantity for b in batches if b.expiry_date and (b.expiry_date - date.today()).days <= 30), 2)

    timeline: dict[str, dict] = {}
    for s in sales:
        k = s.sale_date.isoformat()
        row = timeline.setdefault(k, {"date": k, "revenue": 0.0, "expenses": 0.0, "gross_profit": 0.0})
        row["revenue"] = round(row["revenue"] + float(s.total_amount), 2)
        row["gross_profit"] = round(row["gross_profit"] + float(s.gross_profit), 2)
    for e in expenses:
        k = e.expense_date.isoformat()
        row = timeline.setdefault(k, {"date": k, "revenue": 0.0, "expenses": 0.0, "gross_profit": 0.0})
        row["expenses"] = round(row["expenses"] + float(e.amount), 2)

    prod_cat = {p.id: p.category for p in products}
    by_prod: dict[str, dict] = {}
    by_cat: dict[str, float] = {}
    for s in sales:
        for it in s.items:
            pr = by_prod.setdefault(it.product_name, {"name": it.product_name, "units": 0, "revenue": 0.0})
            pr["units"] += it.quantity
            pr["revenue"] = round(pr["revenue"] + float(it.line_total), 2)
            cat = prod_cat.get(it.product_id, "Other") if it.product_id else "Other"
            by_cat[cat] = round(by_cat.get(cat, 0.0) + float(it.line_total), 2)

    inv_dist: dict[str, float] = {}
    for p in products:
        inv_dist[p.category] = round(inv_dist.get(p.category, 0.0) + float(p.purchase_price) * p.quantity, 2)

    today = date.today()
    exp_buckets = {"Expired": 0, "1-3 Days": 0, "4-7 Days": 0, "8-30 Days": 0, "Safe (30d+)": 0}
    for b in batches:
        if not b.expiry_date:
            continue
        d = (b.expiry_date - today).days
        if d < 0:
            exp_buckets["Expired"] += b.quantity
        elif d <= 3:
            exp_buckets["1-3 Days"] += b.quantity
        elif d <= 7:
            exp_buckets["4-7 Days"] += b.quantity
        elif d <= 30:
            exp_buckets["8-30 Days"] += b.quantity
        else:
            exp_buckets["Safe (30d+)"] += b.quantity

    return {
        "range": {"start_date": start_d.isoformat(), "end_date": end_d.isoformat()},
        "kpis": {
            "revenue": rev,
            "gross_profit": gross,
            "operating_expenses": opex,
            "estimated_operating_profit": op_profit,
            "inventory_value": inv_value,
            "outstanding_payments": outstanding,
            "expiry_risk_value": expiry_risk_value,
        },
        "revenue_vs_expenses": [timeline[k] for k in sorted(timeline.keys())],
        "sales_by_product": sorted(by_prod.values(), key=lambda x: -x["revenue"])[:8],
        "sales_by_category": [{"category": k, "revenue": v} for k, v in sorted(by_cat.items(), key=lambda x: -x[1])],
        "inventory_distribution": [{"category": k, "value": v} for k, v in sorted(inv_dist.items(), key=lambda x: -x[1])],
        "expiry_distribution": [{"bucket": k, "units": v} for k, v in exp_buckets.items()],
    }
