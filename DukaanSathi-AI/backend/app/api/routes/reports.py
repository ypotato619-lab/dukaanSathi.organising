import csv
import io
from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session, joinedload
from app.db.session import get_db
from app.models import CompetitorPrice, CompetitorStore, Customer, Expense, InventoryBatch, Invoice, Product, Sale, User
from app.api.deps import get_current_user

router = APIRouter(prefix="/reports", tags=["Reports"])


def _to_csv_response(filename: str, headers: list[str], rows: list[list]) -> Response:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(headers)
    writer.writerows(rows)
    return Response(content=buf.getvalue(), media_type="text/csv", headers={"Content-Disposition": f"attachment; filename={filename}"})


@router.get("/{report_type}")
def generate_report(
    report_type: str,
    start_date: date | None = None,
    end_date: date | None = None,
    format: str = Query(default="json", pattern="^(json|csv)$"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    shop_id = user.shop.id

    if report_type == "sales":
        q = db.query(Sale).options(joinedload(Sale.items)).filter(Sale.shop_id == shop_id)
        if start_date:
            q = q.filter(Sale.sale_date >= start_date)
        if end_date:
            q = q.filter(Sale.sale_date <= end_date)
        sales = q.order_by(Sale.sale_date.desc()).all()
        rows = [
            {
                "sale_number": s.sale_number,
                "date": s.sale_date.isoformat(),
                "customer": s.customer_name,
                "items_count": len(s.items),
                "subtotal": float(s.subtotal),
                "discount": float(s.discount),
                "total_amount": float(s.total_amount),
                "cogs": float(s.total_cogs),
                "gross_profit": float(s.gross_profit),
                "payment_method": s.payment_method,
                "status": s.status,
            }
            for s in sales
        ]
        if format == "csv":
            return _to_csv_response("sales_report.csv", list(rows[0].keys()) if rows else ["sale_number", "date", "total_amount"], [list(r.values()) for r in rows])
        return {"report_type": "sales", "rows": rows}

    if report_type == "expenses":
        q = db.query(Expense).filter(Expense.shop_id == shop_id)
        if start_date:
            q = q.filter(Expense.expense_date >= start_date)
        if end_date:
            q = q.filter(Expense.expense_date <= end_date)
        exps = q.order_by(Expense.expense_date.desc()).all()
        rows = [
            {
                "date": e.expense_date.isoformat(),
                "category": e.category,
                "description": e.description,
                "amount": float(e.amount),
                "payment_method": e.payment_method,
                "is_paid": e.is_paid,
                "notes": e.notes,
            }
            for e in exps
        ]
        if format == "csv":
            return _to_csv_response("expenses_report.csv", list(rows[0].keys()) if rows else ["date", "category", "amount"], [list(r.values()) for r in rows])
        return {"report_type": "expenses", "rows": rows}

    if report_type == "inventory":
        prods = db.query(Product).filter(Product.shop_id == shop_id).order_by(Product.name.asc()).all()
        rows = [
            {
                "name": p.name,
                "category": p.category,
                "sku": p.sku or "",
                "quantity": p.quantity,
                "unit": p.unit,
                "min_stock": p.min_stock,
                "purchase_price": float(p.purchase_price),
                "selling_price": float(p.selling_price),
                "stock_value": round(float(p.purchase_price) * p.quantity, 2),
                "status": "Out of Stock" if p.quantity == 0 else ("Low Stock" if p.quantity <= p.min_stock else "In Stock"),
            }
            for p in prods
        ]
        if format == "csv":
            return _to_csv_response("inventory_report.csv", list(rows[0].keys()) if rows else ["name", "quantity"], [list(r.values()) for r in rows])
        return {"report_type": "inventory", "rows": rows}

    if report_type == "profit":
        sq = db.query(Sale).filter(Sale.shop_id == shop_id, Sale.status == "completed")
        eq = db.query(Expense).filter(Expense.shop_id == shop_id, Expense.is_paid.is_(True), Expense.is_cogs_excluded.is_(False))
        if start_date:
            sq = sq.filter(Sale.sale_date >= start_date)
            eq = eq.filter(Expense.expense_date >= start_date)
        if end_date:
            sq = sq.filter(Sale.sale_date <= end_date)
            eq = eq.filter(Expense.expense_date <= end_date)
        sales = sq.all()
        exps = eq.all()
        rev = round(sum(float(s.total_amount) for s in sales), 2)
        cogs = round(sum(float(s.total_cogs) for s in sales), 2)
        gross = round(rev - cogs, 2)
        opex = round(sum(float(e.amount) for e in exps), 2)
        op_profit = round(gross - opex, 2)
        rows = [
            {"metric": "Total Revenue", "amount": rev},
            {"metric": "Cost of Goods Sold (COGS)", "amount": cogs},
            {"metric": "Gross Profit (Revenue - COGS)", "amount": gross},
            {"metric": "Operating Expenses", "amount": opex},
            {"metric": "Estimated Operating Profit", "amount": op_profit},
        ]
        if format == "csv":
            return _to_csv_response("profit_report.csv", ["metric", "amount"], [[r["metric"], r["amount"]] for r in rows])
        return {"report_type": "profit", "rows": rows}

    if report_type == "prices":
        data = (
            db.query(CompetitorPrice, Product, CompetitorStore)
            .join(Product, Product.id == CompetitorPrice.product_id)
            .join(CompetitorStore, CompetitorStore.id == CompetitorPrice.competitor_id)
            .filter(CompetitorPrice.shop_id == shop_id)
            .all()
        )
        rows = [
            {
                "product": p.name,
                "your_selling_price": float(p.selling_price),
                "competitor": st.name,
                "brand": cp.brand,
                "pack": f"{float(cp.pack_quantity):g} {cp.pack_unit}",
                "observed_price": float(cp.observed_price),
                "normalized_price": float(cp.normalized_unit_price),
                "base_unit": cp.normalized_base_unit,
                "observation_date": cp.observation_date.isoformat(),
                "verified": cp.is_verified,
            }
            for cp, p, st in data
        ]
        if format == "csv":
            return _to_csv_response("price_comparison_report.csv", list(rows[0].keys()) if rows else ["product", "competitor"], [list(r.values()) for r in rows])
        return {"report_type": "prices", "rows": rows}

    if report_type == "expiry":
        data = (
            db.query(InventoryBatch, Product)
            .join(Product, Product.id == InventoryBatch.product_id)
            .filter(InventoryBatch.shop_id == shop_id)
            .order_by(InventoryBatch.expiry_date.asc().nullslast())
            .all()
        )
        today = date.today()
        rows = [
            {
                "product": p.name,
                "batch_number": b.batch_number,
                "quantity": b.quantity,
                "unit": p.unit,
                "purchase_date": b.purchase_date.isoformat(),
                "expiry_date": b.expiry_date.isoformat() if b.expiry_date else "",
                "days_remaining": (b.expiry_date - today).days if b.expiry_date else None,
                "stock_value": round(float(b.purchase_price) * b.quantity, 2),
            }
            for b, p in data
        ]
        if format == "csv":
            return _to_csv_response("expiry_report.csv", list(rows[0].keys()) if rows else ["product", "batch_number"], [list(r.values()) for r in rows])
        return {"report_type": "expiry", "rows": rows}

    if report_type == "customers":
        customers = db.query(Customer).filter(Customer.shop_id == shop_id).order_by(Customer.name.asc()).all()
        invoices = db.query(Invoice).filter(Invoice.shop_id == shop_id).all()
        rows = []
        for c in customers:
            c_invs = [i for i in invoices if i.customer_id == c.id]
            billed = round(sum(float(i.total_amount) for i in c_invs), 2)
            paid = round(sum(float(i.amount_paid) for i in c_invs), 2)
            rows.append({
                "customer": c.name,
                "phone": c.phone,
                "address": c.address,
                "invoices_count": len(c_invs),
                "total_billed": billed,
                "total_paid": paid,
                "outstanding_balance": round(max(0.0, billed - paid), 2),
            })
        if format == "csv":
            return _to_csv_response("customer_payment_report.csv", list(rows[0].keys()) if rows else ["customer", "outstanding_balance"], [list(r.values()) for r in rows])
        return {"report_type": "customers", "rows": rows}

    raise HTTPException(status_code=404, detail="Unknown report type")
