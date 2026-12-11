from datetime import date, datetime, timedelta
from decimal import Decimal
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload
from app.db.session import get_db
from app.models import Customer, Invoice, Payment, Product, Sale, SaleItem, User
from app.schemas.sales import SaleCreate, SaleOut
from app.api.deps import get_current_user
from app.services.inventory_service import apply_stock_change, compute_demand_analysis, sync_inventory_alerts

router = APIRouter(prefix="/sales", tags=["Sales"])


def _resolve_date_range(period: str, start_date: date | None, end_date: date | None) -> tuple[date | None, date]:
    today = date.today()
    if period == "today":
        return today, today
    if period == "7d":
        return today - timedelta(days=6), today
    if period == "30d":
        return today - timedelta(days=29), today
    if period == "90d":
        return today - timedelta(days=89), today
    return start_date, end_date or today


@router.get("", response_model=list[SaleOut])
def list_sales(
    search: str | None = Query(default=None, max_length=100),
    start_date: date | None = None,
    end_date: date | None = None,
    payment_method: str | None = None,
    status_filter: str | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    query = db.query(Sale).options(joinedload(Sale.items)).filter(Sale.shop_id == user.shop.id)
    if start_date:
        query = query.filter(Sale.sale_date >= start_date)
    if end_date:
        query = query.filter(Sale.sale_date <= end_date)
    if payment_method and payment_method != "All":
        query = query.filter(Sale.payment_method == payment_method)
    if status_filter and status_filter != "All":
        query = query.filter(Sale.status == status_filter)
    sales = query.order_by(Sale.sale_date.desc(), Sale.id.desc()).all()
    if search:
        s = search.strip().lower()
        sales = [
            sale for sale in sales
            if s in sale.sale_number.lower()
            or s in sale.customer_name.lower()
            or any(s in item.product_name.lower() for item in sale.items)
        ]
    return sales


@router.get("/top-customers")
def top_customers(
    period: str = Query(default="30d", pattern="^(today|7d|30d|90d|all|custom)$"),
    start_date: date | None = None,
    end_date: date | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    s_date, e_date = _resolve_date_range(period, start_date, end_date)
    sq = db.query(Sale).options(joinedload(Sale.items)).filter(Sale.shop_id == user.shop.id, Sale.status == "completed")
    if s_date:
        sq = sq.filter(Sale.sale_date >= s_date)
    if e_date:
        sq = sq.filter(Sale.sale_date <= e_date)
    sales = sq.all()

    invoices = db.query(Invoice).filter(Invoice.shop_id == user.shop.id).all()
    if s_date:
        invoices = [i for i in invoices if i.invoice_date >= s_date]
    if e_date:
        invoices = [i for i in invoices if i.invoice_date <= e_date]

    agg: dict[str, dict] = {}
    for s in sales:
        key = f"cid:{s.customer_id}" if s.customer_id else f"name:{s.customer_name.lower()}"
        entry = agg.setdefault(key, {
            "customer_id": s.customer_id,
            "customer_name": s.customer_name,
            "total_billed_amount": 0.0,
            "total_amount_paid": 0.0,
            "purchase_count": 0,
            "total_products_purchased": 0,
            "last_purchase_date": None,
            "purchase_history": [],
        })
        amt = float(s.total_amount)
        entry["total_billed_amount"] = round(entry["total_billed_amount"] + amt, 2)
        entry["total_amount_paid"] = round(entry["total_amount_paid"] + amt, 2)
        entry["purchase_count"] += 1
        entry["total_products_purchased"] += sum(it.quantity for it in s.items)
        s_iso = s.sale_date.isoformat()
        if not entry["last_purchase_date"] or s_iso > entry["last_purchase_date"]:
            entry["last_purchase_date"] = s_iso
        entry["purchase_history"].append({
            "reference": s.sale_number,
            "type": "Direct Sale",
            "date": s_iso,
            "billed": amt,
            "paid": amt,
            "items": len(s.items),
        })

    for inv in invoices:
        key = f"cid:{inv.customer_id}" if inv.customer_id else f"name:{inv.customer_name.lower()}"
        entry = agg.setdefault(key, {
            "customer_id": inv.customer_id,
            "customer_name": inv.customer_name,
            "total_billed_amount": 0.0,
            "total_amount_paid": 0.0,
            "purchase_count": 0,
            "total_products_purchased": 0,
            "last_purchase_date": None,
            "purchase_history": [],
        })
        entry["total_billed_amount"] = round(entry["total_billed_amount"] + float(inv.total_amount), 2)
        entry["total_amount_paid"] = round(entry["total_amount_paid"] + float(inv.amount_paid), 2)
        entry["purchase_count"] += 1
        i_iso = inv.invoice_date.isoformat()
        if not entry["last_purchase_date"] or i_iso > entry["last_purchase_date"]:
            entry["last_purchase_date"] = i_iso
        entry["purchase_history"].append({
            "reference": inv.invoice_number,
            "type": "Invoice",
            "date": i_iso,
            "billed": float(inv.total_amount),
            "paid": float(inv.amount_paid),
            "items": len(inv.items),
        })

    ranked = sorted(agg.values(), key=lambda x: (-x["total_amount_paid"], -x["total_billed_amount"], -x["purchase_count"]))
    for r in ranked:
        r["purchase_history"].sort(key=lambda h: h["date"], reverse=True)
        r["purchase_history"] = r["purchase_history"][:10]

    return {
        "period": period,
        "highest_purchasing_customer": ranked[0] if ranked else None,
        "customers": ranked,
    }


@router.get("/best-selling-products")
def best_selling_products(
    period: str = Query(default="30d", pattern="^(today|7d|30d|90d|all|custom)$"),
    start_date: date | None = None,
    end_date: date | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    s_date, e_date = _resolve_date_range(period, start_date, end_date)
    sq = db.query(Sale).options(joinedload(Sale.items)).filter(Sale.shop_id == user.shop.id, Sale.status == "completed")
    if s_date:
        sq = sq.filter(Sale.sale_date >= s_date)
    if e_date:
        sq = sq.filter(Sale.sale_date <= e_date)
    sales = sq.all()

    demand_map = {d["product_id"]: d for d in compute_demand_analysis(db, user.shop)}
    agg: dict[str, dict] = {}
    for s in sales:
        for it in s.items:
            key = str(it.product_id) if it.product_id else it.product_name
            d = demand_map.get(it.product_id) if it.product_id else None
            entry = agg.setdefault(key, {
                "product_id": it.product_id,
                "product_name": it.product_name,
                "unit": it.unit,
                "total_units_sold": 0,
                "total_revenue": 0.0,
                "transaction_count": 0,
                "demand_level": d["demand_level"] if d else "medium",
                "sales_trend": d["sales_trend"] if d else "stable",
            })
            entry["total_units_sold"] += it.quantity
            entry["total_revenue"] = round(entry["total_revenue"] + float(it.line_total), 2)
            entry["transaction_count"] += 1

    ranked = sorted(agg.values(), key=lambda x: (-x["total_units_sold"], -x["total_revenue"]))
    return {
        "period": period,
        "most_popular_product": ranked[0] if ranked else None,
        "top_5": ranked[:5],
        "products": ranked,
    }


@router.get("/product-trends")
def product_trends(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    analysis = compute_demand_analysis(db, user.shop)
    declining = [a for a in analysis if a["sales_trend"] == "declining"]
    rising = [a for a in analysis if a["sales_trend"] == "rising"]
    return {
        "rising": sorted(rising, key=lambda x: -(x["units_sold_7d"] - x["prev_7d_units"])),
        "declining": sorted(declining, key=lambda x: (x["units_sold_7d"] - x["prev_7d_units"])),
        "all": analysis,
    }


@router.post("", response_model=SaleOut, status_code=status.HTTP_201_CREATED)
def create_sale(payload: SaleCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    customer_name = payload.customer_name.strip() or "Walk-in Customer"
    if payload.customer_id:
        customer = db.query(Customer).filter(Customer.id == payload.customer_id, Customer.shop_id == user.shop.id).first()
        if not customer:
            raise HTTPException(status_code=404, detail="Selected customer not found")
        customer_name = customer.name

    try:
        subtotal = Decimal("0.00")
        total_cogs = Decimal("0.00")
        sale_items: list[SaleItem] = []
        pending_adjustments: list[tuple[Product, int]] = []

        for item_in in payload.items:
            product = db.query(Product).filter(Product.id == item_in.product_id, Product.shop_id == user.shop.id).first()
            if not product:
                raise HTTPException(status_code=404, detail=f"Product ID {item_in.product_id} not found")

            unit_price = item_in.unit_price if item_in.unit_price is not None else product.selling_price
            line_total = (unit_price * item_in.quantity).quantize(Decimal("0.01"))
            line_cogs = (product.purchase_price * item_in.quantity).quantize(Decimal("0.01"))
            subtotal += line_total
            total_cogs += line_cogs
            pending_adjustments.append((product, item_in.quantity))
            sale_items.append(SaleItem(
                product_id=product.id,
                product_name=product.name,
                unit=product.unit,
                quantity=item_in.quantity,
                unit_price=unit_price,
                unit_cost=product.purchase_price,
                line_total=line_total,
                line_cogs=line_cogs,
            ))

        if payload.discount > subtotal:
            raise HTTPException(status_code=400, detail="Discount cannot exceed sale subtotal")

        total_amount = (subtotal - payload.discount + payload.tax_amount).quantize(Decimal("0.01"))
        gross_profit = (total_amount - total_cogs).quantize(Decimal("0.01"))
        count = db.query(Sale).filter(Sale.shop_id == user.shop.id).count()
        sale_number = f"SAL-{payload.sale_date.strftime('%Y%m%d')}-{count + 1:04d}"

        sale = Sale(
            shop_id=user.shop.id,
            customer_id=payload.customer_id,
            customer_name=customer_name,
            sale_number=sale_number,
            sale_date=payload.sale_date,
            subtotal=subtotal,
            discount=payload.discount,
            tax_amount=payload.tax_amount,
            total_amount=total_amount,
            total_cogs=total_cogs,
            gross_profit=gross_profit,
            payment_method=payload.payment_method,
            status="completed",
            notes=payload.notes,
            is_demo=False,
        )
        sale.items = sale_items
        db.add(sale)
        db.flush()

        move_dt = datetime.combine(payload.sale_date, datetime.min.time())
        for product, qty in pending_adjustments:
            apply_stock_change(
                db=db,
                product=product,
                quantity_delta=-qty,
                movement_type="sale",
                reason=f"Sale {sale.sale_number}",
                unit_cost=product.purchase_price,
                reference_type="sale",
                reference_id=sale.id,
                movement_date=move_dt,
            )

        sync_inventory_alerts(db, user.shop)
        db.commit()
        db.refresh(sale)
        return sale
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Could not record sale. Please try again.")


@router.get("/{sale_id}", response_model=SaleOut)
def get_sale(sale_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    sale = db.query(Sale).options(joinedload(Sale.items)).filter(Sale.id == sale_id, Sale.shop_id == user.shop.id).first()
    if not sale:
        raise HTTPException(status_code=404, detail="Sale not found")
    return sale


@router.post("/{sale_id}/cancel", response_model=SaleOut)
def cancel_sale(sale_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    sale = db.query(Sale).options(joinedload(Sale.items)).filter(Sale.id == sale_id, Sale.shop_id == user.shop.id).first()
    if not sale:
        raise HTTPException(status_code=404, detail="Sale not found")
    if sale.status == "cancelled":
        raise HTTPException(status_code=400, detail="This sale is already cancelled")

    try:
        for item in sale.items:
            if item.product_id is None:
                continue
            product = db.query(Product).filter(Product.id == item.product_id, Product.shop_id == user.shop.id).first()
            if product:
                apply_stock_change(
                    db=db,
                    product=product,
                    quantity_delta=item.quantity,
                    movement_type="sale_cancel",
                    reason=f"Reversed cancelled sale {sale.sale_number}",
                    unit_cost=item.unit_cost,
                    reference_type="sale",
                    reference_id=sale.id,
                )
        sale.status = "cancelled"
        sync_inventory_alerts(db, user.shop)
        db.commit()
        db.refresh(sale)
        return sale
    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Could not cancel sale")
