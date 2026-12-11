from datetime import date
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.models import Expense, Invoice, Payment, Sale, User
from app.api.deps import get_current_user

router = APIRouter(prefix="/cashflow", tags=["Cash Flow"])


@router.get("/summary")
def cashflow_summary(
    start_date: date | None = None,
    end_date: date | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    sales_q = db.query(Sale).filter(Sale.shop_id == user.shop.id, Sale.status == "completed")
    exp_q = db.query(Expense).filter(Expense.shop_id == user.shop.id)
    pay_q = db.query(Payment).filter(Payment.shop_id == user.shop.id)
    if start_date:
        sales_q = sales_q.filter(Sale.sale_date >= start_date)
        exp_q = exp_q.filter(Expense.expense_date >= start_date)
        pay_q = pay_q.filter(Payment.payment_date >= start_date)
    if end_date:
        sales_q = sales_q.filter(Sale.sale_date <= end_date)
        exp_q = exp_q.filter(Expense.expense_date <= end_date)
        pay_q = pay_q.filter(Payment.payment_date <= end_date)

    sales = sales_q.all()
    expenses = exp_q.all()
    payments = pay_q.all()
    invoices = db.query(Invoice).filter(Invoice.shop_id == user.shop.id).all()

    total_revenue = round(sum(float(s.total_amount) for s in sales), 2)
    total_cogs = round(sum(float(s.total_cogs) for s in sales), 2)
    gross_profit = round(total_revenue - total_cogs, 2)
    operating_expenses = round(sum(float(e.amount) for e in expenses if e.is_paid and not e.is_cogs_excluded), 2)
    estimated_operating_profit = round(gross_profit - operating_expenses, 2)

    invoice_collections = round(sum(float(p.amount) for p in payments), 2)
    cash_inflows = round(total_revenue + invoice_collections, 2)
    cash_outflows = operating_expenses
    net_cash_flow = round(cash_inflows - cash_outflows, 2)

    pending_customer_payments = round(sum(max(0.0, float(i.total_amount) - float(i.amount_paid)) for i in invoices), 2)
    upcoming_bills = round(sum(float(e.amount) for e in expenses if not e.is_paid), 2)

    return {
        "total_revenue": total_revenue,
        "cost_of_goods_sold": total_cogs,
        "gross_profit": gross_profit,
        "operating_expenses": operating_expenses,
        "estimated_operating_profit": estimated_operating_profit,
        "pending_customer_payments": pending_customer_payments,
        "upcoming_bills": upcoming_bills,
        "cash_inflows": cash_inflows,
        "cash_outflows": cash_outflows,
        "net_cash_flow": net_cash_flow,
        "currency": user.shop.currency,
    }


@router.get("/analytics")
def cashflow_analytics(
    period: str = Query(default="daily", pattern="^(daily|weekly|monthly)$"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    sales = db.query(Sale).filter(Sale.shop_id == user.shop.id, Sale.status == "completed").all()
    payments = db.query(Payment).filter(Payment.shop_id == user.shop.id).all()
    expenses = db.query(Expense).filter(Expense.shop_id == user.shop.id, Expense.is_paid.is_(True)).all()

    def bucket_key(d: date) -> str:
        if period == "monthly":
            return d.strftime("%Y-%m")
        if period == "weekly":
            iso = d.isocalendar()
            return f"{iso.year}-W{iso.week:02d}"
        return d.isoformat()

    buckets: dict[str, dict] = {}
    for s in sales:
        k = bucket_key(s.sale_date)
        b = buckets.setdefault(k, {"period": k, "inflow": 0.0, "outflow": 0.0})
        b["inflow"] += float(s.total_amount)
    for p in payments:
        k = bucket_key(p.payment_date)
        b = buckets.setdefault(k, {"period": k, "inflow": 0.0, "outflow": 0.0})
        b["inflow"] += float(p.amount)
    for e in expenses:
        if e.is_cogs_excluded:
            continue
        k = bucket_key(e.expense_date)
        b = buckets.setdefault(k, {"period": k, "inflow": 0.0, "outflow": 0.0})
        b["outflow"] += float(e.amount)

    series = []
    running_balance = 0.0
    for k in sorted(buckets.keys()):
        inflow = round(buckets[k]["inflow"], 2)
        outflow = round(buckets[k]["outflow"], 2)
        net = round(inflow - outflow, 2)
        running_balance = round(running_balance + net, 2)
        series.append({"period": k, "inflow": inflow, "outflow": outflow, "net": net, "balance": running_balance})

    txs = []
    for s in sales:
        txs.append({"date": s.sale_date.isoformat(), "type": "inflow", "source": "Sale", "label": f"{s.sale_number} ({s.customer_name})", "amount": float(s.total_amount), "method": s.payment_method})
    for p in payments:
        txs.append({"date": p.payment_date.isoformat(), "type": "inflow", "source": "Invoice Payment", "label": f"Invoice #{p.invoice_id}", "amount": float(p.amount), "method": p.payment_method})
    for e in expenses:
        if e.is_paid and not e.is_cogs_excluded:
            txs.append({"date": e.expense_date.isoformat(), "type": "outflow", "source": "Expense", "label": f"{e.category}: {e.description}", "amount": float(e.amount), "method": e.payment_method})
    txs.sort(key=lambda x: x["date"], reverse=True)

    return {"period": period, "series": series, "transactions": txs[:50]}
