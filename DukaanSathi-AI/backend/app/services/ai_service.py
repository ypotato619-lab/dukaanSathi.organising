from datetime import date, timedelta
import numpy as np
from sqlalchemy.orm import Session
from app.models import (
    CompetitorPrice,
    CompetitorStore,
    Expense,
    InventoryBatch,
    Invoice,
    Payment,
    Product,
    Sale,
    SaleItem,
    Shop,
)
from app.services.inventory_service import compute_restock_recommendations

try:
    from sklearn.ensemble import RandomForestRegressor  # type: ignore
    _HAS_SKLEARN = True
except (ImportError, OSError):
    RandomForestRegressor = None
    _HAS_SKLEARN = False


def _fit_and_predict_regression(X_train: np.ndarray, y_train: np.ndarray, X_test: np.ndarray) -> tuple[np.ndarray, str]:
    """Use RandomForestRegressor when available, otherwise regularized NumPy Ridge regression."""
    if _HAS_SKLEARN and RandomForestRegressor is not None:
        model = RandomForestRegressor(n_estimators=80, max_depth=5, random_state=42)
        model.fit(X_train, y_train)
        return np.clip(model.predict(X_test), 0.0, None), "RandomForestRegressor"

    # Regularized Ridge Regression in pure NumPy (safe fallback when WDAC blocks sklearn DLLs)
    ones_tr = np.ones((X_train.shape[0], 1))
    ones_te = np.ones((X_test.shape[0], 1))
    Xa = np.hstack([ones_tr, X_train])
    Xb = np.hstack([ones_te, X_test])
    reg = np.eye(Xa.shape[1]) * 1.5
    reg[0, 0] = 0.0
    weights = np.linalg.solve(Xa.T @ Xa + reg, Xa.T @ y_train)
    return np.clip(Xb @ weights, 0.0, None), "NumPy Ridge Regression"


def forecast_product_demand(db: Session, shop: Shop, product: Product, horizon_days: int = 7) -> dict:
    """Forecast product demand using moving-average baseline vs ML regression with chronological MAE."""
    rows = (
        db.query(Sale.sale_date, SaleItem.quantity)
        .join(SaleItem, SaleItem.sale_id == Sale.id)
        .filter(Sale.shop_id == shop.id, Sale.status == "completed", SaleItem.product_id == product.id)
        .order_by(Sale.sale_date.asc())
        .all()
    )
    if not rows:
        return {
            "product_id": product.id,
            "product_name": product.name,
            "unit": product.unit,
            "model_used": "None",
            "sufficient_data": False,
            "message": "Insufficient data for reliable prediction.",
            "history_days": 0,
            "predicted_next_7d_units": None,
            "recommended_restock_qty": max(0, product.min_stock - product.quantity),
            "baseline_mae": None,
            "rf_mae": None,
            "confidence": "Insufficient data",
            "assumptions": ["No completed sales recorded for this product yet."],
            "daily_forecast": [],
        }

    qty_by_day: dict[date, float] = {}
    for sdate, qty in rows:
        qty_by_day[sdate] = qty_by_day.get(sdate, 0.0) + float(qty)

    start_d = min(qty_by_day.keys())
    end_d = max(max(qty_by_day.keys()), date.today())
    total_days = (end_d - start_d).days + 1
    dates_list = [start_d + timedelta(days=i) for i in range(total_days)]
    series = np.array([qty_by_day.get(d, 0.0) for d in dates_list], dtype=float)
    history_days = int(np.sum(series > 0))

    if len(series) < 7 or history_days < 3:
        return {
            "product_id": product.id,
            "product_name": product.name,
            "unit": product.unit,
            "model_used": "None",
            "sufficient_data": False,
            "message": "Insufficient data for reliable prediction.",
            "history_days": history_days,
            "predicted_next_7d_units": None,
            "recommended_restock_qty": max(0, product.min_stock + product.safety_stock - product.quantity),
            "baseline_mae": None,
            "rf_mae": None,
            "confidence": "Insufficient data (need at least 3 active sale days across 7+ days)",
            "assumptions": [f"Only {history_days} active sales day(s) recorded."],
            "daily_forecast": [],
        }

    # Build chronological supervised features
    X_all, y_all, roll7_all = [], [], []
    overall_mean = float(np.mean(series))
    for i, d in enumerate(dates_list):
        r3 = float(np.mean(series[max(0, i - 3):i])) if i > 0 else overall_mean
        r7 = float(np.mean(series[max(0, i - 7):i])) if i > 0 else overall_mean
        X_all.append([float(d.weekday()), 1.0 if d.weekday() >= 5 else 0.0, float(d.day), r3, r7])
        y_all.append(series[i])
        roll7_all.append(r7)

    X_arr = np.array(X_all, dtype=float)
    y_arr = np.array(y_all, dtype=float)
    roll7_arr = np.array(roll7_all, dtype=float)

    ma_avg = float(np.mean(series[-7:]))
    baseline_mae = None
    ml_mae = None
    use_ml = False
    ml_label = "7-day Moving Average baseline"

    if len(series) >= 14 and history_days >= 6:
        split = max(7, int(len(series) * 0.8))
        if split < len(series):
            preds, algo_name = _fit_and_predict_regression(X_arr[:split], y_arr[:split], X_arr[split:])
            ml_mae = round(float(np.mean(np.abs(y_arr[split:] - preds))), 2)
            baseline_mae = round(float(np.mean(np.abs(y_arr[split:] - roll7_arr[split:]))), 2)
            if ml_mae <= baseline_mae:
                use_ml = True
                ml_label = f"{algo_name} (MAE {ml_mae} vs Baseline MAE {baseline_mae})"
            else:
                ml_label = f"7-day Moving Average (MAE {baseline_mae} outperformed {algo_name} MAE {ml_mae})"

    recent_vals = list(series[-7:])
    future_forecast = []
    for offset in range(1, horizon_days + 1):
        target_day = date.today() + timedelta(days=offset)
        if use_ml:
            r3 = float(np.mean(recent_vals[-3:]))
            r7 = float(np.mean(recent_vals[-7:]))
            x_row = np.array([[float(target_day.weekday()), 1.0 if target_day.weekday() >= 5 else 0.0, float(target_day.day), r3, r7]])
            pred_arr, _ = _fit_and_predict_regression(X_arr, y_arr, x_row)
            pred_val = float(pred_arr[0])
        else:
            pred_val = max(0.0, ma_avg)
        recent_vals.append(pred_val)
        future_forecast.append({"date": target_day.isoformat(), "predicted_units": round(pred_val, 2)})

    total_pred = round(sum(d["predicted_units"] for d in future_forecast), 1)
    safety = product.safety_stock if product.safety_stock is not None else shop.default_safety_stock
    recommended_restock = max(0, round(total_pred + safety - product.quantity))

    return {
        "product_id": product.id,
        "product_name": product.name,
        "unit": product.unit,
        "model_used": ml_label,
        "sufficient_data": True,
        "message": f"Estimated {total_pred} {product.unit} demand over next {horizon_days} days.",
        "history_days": history_days,
        "predicted_next_7d_units": total_pred,
        "recommended_restock_qty": recommended_restock,
        "baseline_mae": baseline_mae,
        "rf_mae": ml_mae,
        "confidence": "Evaluated on chronological split" if ml_mae is not None else "Baseline estimate (limited history)",
        "assumptions": [
            "Assumes recent demand patterns and day-of-week effects continue.",
            f"Safety stock buffer of {safety} {product.unit} included in restock suggestion.",
            "Forecasts are statistical estimates, not guaranteed future sales.",
        ],
        "daily_forecast": future_forecast,
    }


def forecast_cashflow(db: Session, shop: Shop, horizon_days: int = 14) -> dict:
    """Estimate upcoming cash inflows, outflows, and projected net cash balance."""
    sales = db.query(Sale).filter(Sale.shop_id == shop.id, Sale.status == "completed").all()
    payments = db.query(Payment).filter(Payment.shop_id == shop.id).all()
    expenses = db.query(Expense).filter(Expense.shop_id == shop.id, Expense.is_paid.is_(True)).all()

    inflow_by_day: dict[date, float] = {}
    for s in sales:
        inflow_by_day[s.sale_date] = inflow_by_day.get(s.sale_date, 0.0) + float(s.total_amount)
    for p in payments:
        inflow_by_day[p.payment_date] = inflow_by_day.get(p.payment_date, 0.0) + float(p.amount)

    outflow_by_day: dict[date, float] = {}
    for e in expenses:
        outflow_by_day[e.expense_date] = outflow_by_day.get(e.expense_date, 0.0) + float(e.amount)

    all_days = sorted(set(inflow_by_day.keys()) | set(outflow_by_day.keys()))
    if len(all_days) < 3:
        return {
            "is_estimate": True,
            "sufficient_data": False,
            "model_used": "Insufficient history",
            "message": "Insufficient data for reliable prediction.",
            "projected_inflows": 0.0,
            "projected_outflows": 0.0,
            "projected_net_change": 0.0,
            "daily_forecast": [],
            "assumptions": ["Need at least 3 days of recorded sales/payments/expenses to build a cash-flow baseline."],
        }

    start_d = min(all_days)
    end_d = max(max(all_days), date.today())
    total_days = (end_d - start_d).days + 1
    dates_list = [start_d + timedelta(days=i) for i in range(total_days)]
    in_series = np.array([inflow_by_day.get(d, 0.0) for d in dates_list], dtype=float)
    out_series = np.array([outflow_by_day.get(d, 0.0) for d in dates_list], dtype=float)

    avg_in = float(np.mean(in_series[-14:]))
    avg_out = float(np.mean(out_series[-14:]))
    model_used = "14-day Moving Average Baseline"
    use_ml = len(dates_list) >= 14 and int(np.sum(in_series > 0)) >= 6

    X_in = None
    if use_ml:
        X_rows = []
        for i, d in enumerate(dates_list):
            r7 = float(np.mean(in_series[max(0, i - 7):i])) if i > 0 else avg_in
            X_rows.append([float(d.weekday()), 1.0 if d.weekday() >= 5 else 0.0, r7])
        X_in = np.array(X_rows, dtype=float)
        model_used = f"{'RandomForestRegressor' if _HAS_SKLEARN else 'NumPy Ridge'} (Inflows) + Moving Average (Outflows)"

    upcoming_bills = (
        db.query(Expense)
        .filter(Expense.shop_id == shop.id, Expense.is_paid.is_(False), Expense.due_date.is_not(None))
        .all()
    )
    bills_by_day: dict[date, float] = {}
    for b in upcoming_bills:
        if b.due_date:
            bills_by_day[b.due_date] = bills_by_day.get(b.due_date, 0.0) + float(b.amount)

    current_net_balance = round(float(np.sum(in_series) - np.sum(out_series)), 2)
    running_balance = current_net_balance
    forecast_rows = []
    recent_in = list(in_series[-7:])

    for offset in range(1, horizon_days + 1):
        d = date.today() + timedelta(days=offset)
        if use_ml and X_in is not None:
            x_row = np.array([[float(d.weekday()), 1.0 if d.weekday() >= 5 else 0.0, float(np.mean(recent_in[-7:]))]])
            pred_arr, _ = _fit_and_predict_regression(X_in, in_series, x_row)
            est_in = float(pred_arr[0])
        else:
            est_in = avg_in
        recent_in.append(est_in)
        est_out = avg_out + bills_by_day.get(d, 0.0)
        running_balance = round(running_balance + est_in - est_out, 2)
        forecast_rows.append({
            "date": d.isoformat(),
            "estimated_inflow": round(est_in, 2),
            "estimated_outflow": round(est_out, 2),
            "estimated_balance": running_balance,
        })

    proj_in = round(sum(r["estimated_inflow"] for r in forecast_rows), 2)
    proj_out = round(sum(r["estimated_outflow"] for r in forecast_rows), 2)
    return {
        "is_estimate": True,
        "sufficient_data": True,
        "model_used": model_used,
        "current_cumulative_cash_balance": current_net_balance,
        "projected_inflows": proj_in,
        "projected_outflows": proj_out,
        "projected_net_change": round(proj_in - proj_out, 2),
        "projected_ending_balance": running_balance,
        "daily_forecast": forecast_rows,
        "assumptions": [
            f"Based on {len(all_days)} active transaction day(s) in your database.",
            "Includes scheduled unpaid bills on their configured due dates.",
            "Forecasted inflows/outflows are estimates and exclude unexpected supplier or capital expenses.",
        ],
    }


def compute_expiry_risk(db: Session, shop: Shop) -> list[dict]:
    """Estimate unsold stock risk before batch expiry using recent sales velocity."""
    today = date.today()
    since = today - timedelta(days=30)
    sold_rows = (
        db.query(SaleItem.product_id, SaleItem.quantity)
        .join(Sale, Sale.id == SaleItem.sale_id)
        .filter(Sale.shop_id == shop.id, Sale.status == "completed", Sale.sale_date >= since)
        .all()
    )
    qty_by_product: dict[int, int] = {}
    for pid, qty in sold_rows:
        if pid is not None:
            qty_by_product[pid] = qty_by_product.get(pid, 0) + int(qty)

    batches = (
        db.query(InventoryBatch, Product)
        .join(Product, Product.id == InventoryBatch.product_id)
        .filter(InventoryBatch.shop_id == shop.id, InventoryBatch.quantity > 0, InventoryBatch.expiry_date.is_not(None))
        .order_by(InventoryBatch.expiry_date.asc())
        .all()
    )
    risks = []
    for batch, prod in batches:
        days_left = (batch.expiry_date - today).days if batch.expiry_date else 999
        velocity = round(qty_by_product.get(prod.id, 0) / 30.0, 2)
        if days_left < 0:
            est_unsold = batch.quantity
            status = "expired"
        else:
            est_sellable = round(velocity * days_left)
            est_unsold = max(0, batch.quantity - est_sellable)
            status = "high_risk" if (days_left <= 7 and est_unsold > 0) else ("watch" if days_left <= 30 else "safe")

        risks.append({
            "batch_id": batch.id,
            "product_id": prod.id,
            "product_name": prod.name,
            "batch_number": batch.batch_number,
            "quantity": batch.quantity,
            "unit": prod.unit,
            "expiry_date": batch.expiry_date.isoformat() if batch.expiry_date else None,
            "days_remaining": days_left,
            "daily_sales_velocity": velocity,
            "estimated_unsold_units": est_unsold,
            "estimated_at_risk_value": round(est_unsold * float(batch.purchase_price), 2),
            "risk_status": status,
            "note": "Estimate based on past 30-day sales velocity; not a guarantee.",
        })
    return risks


def answer_business_question(db: Session, shop: Shop, question: str) -> dict:
    """Deterministic business assistant answering strictly from authenticated shop database records."""
    q = question.lower().strip()
    today = date.today()
    month_start = today.replace(day=1)

    products = db.query(Product).filter(Product.shop_id == shop.id).all()
    sales = db.query(Sale).filter(Sale.shop_id == shop.id, Sale.status == "completed").all()
    expenses = db.query(Expense).filter(Expense.shop_id == shop.id).all()
    invoices = db.query(Invoice).filter(Invoice.shop_id == shop.id).all()

    if any(k in q for k in ["low", "running out", "out of stock", "shortage"]):
        low = [p for p in products if p.quantity <= p.min_stock]
        low.sort(key=lambda p: p.quantity)
        records = [{"product": p.name, "stock": f"{p.quantity} {p.unit}", "min_stock": p.min_stock} for p in low[:10]]
        if not low:
            return {
                "intent": "low_stock",
                "answer": "All products in your catalogue are currently above their minimum stock thresholds.",
                "calculation": f"Checked {len(products)} product(s) where quantity <= min_stock.",
                "supporting_records": [],
            }
        names = ", ".join(f"{p.name} ({p.quantity} {p.unit})" for p in low[:5])
        return {
            "intent": "low_stock",
            "answer": f"You have {len(low)} product(s) at or below minimum stock: {names}.",
            "calculation": f"Filtered {len(products)} products where current quantity <= configured min_stock.",
            "supporting_records": records,
        }

    if any(k in q for k in ["restock", "reorder", "order tomorrow", "buy next"]):
        recs = [r for r in compute_restock_recommendations(db, shop) if r["suggested_restock_qty"] > 0]
        if not recs:
            return {
                "intent": "restock",
                "answer": "No urgent restocking is needed right now based on your current stock and 30-day sales velocity.",
                "calculation": "Evaluated reorder point = (daily velocity × lead time) + safety stock for all products.",
                "supporting_records": [],
            }
        top = recs[:5]
        summary = "; ".join(f"{r['product_name']}: +{r['suggested_restock_qty']} {r['unit']}" for r in top)
        total_cost = round(sum(r["estimated_restock_cost"] for r in top), 2)
        return {
            "intent": "restock",
            "answer": f"Recommended items to restock next: {summary}. Estimated purchase cost for top {len(top)} items is ₹{total_cost:,.2f}.",
            "calculation": top[0]["calculation"],
            "is_estimate": True,
            "supporting_records": top,
        }

    if any(k in q for k in ["best-selling", "best selling", "top selling", "popular", "most sold"]):
        since = today - timedelta(days=30)
        items = (
            db.query(SaleItem.product_name, SaleItem.unit, SaleItem.quantity, SaleItem.line_total)
            .join(Sale, Sale.id == SaleItem.sale_id)
            .filter(Sale.shop_id == shop.id, Sale.status == "completed", Sale.sale_date >= since)
            .all()
        )
        if not items:
            return {
                "intent": "best_selling",
                "answer": "No completed sales were recorded in the last 30 days, so best-selling products cannot be ranked yet.",
                "calculation": "Checked completed sales since " + since.isoformat(),
                "supporting_records": [],
            }
        agg: dict[str, dict] = {}
        for name, unit, qty, rev in items:
            entry = agg.setdefault(name, {"product": name, "unit": unit, "units_sold": 0, "revenue": 0.0})
            entry["units_sold"] += int(qty)
            entry["revenue"] += float(rev)
        ranked = sorted(agg.values(), key=lambda x: (-x["units_sold"], -x["revenue"]))[:5]
        top_text = ", ".join(f"{r['product']} ({r['units_sold']} {r['unit']}, ₹{r['revenue']:,.0f})" for r in ranked[:3])
        return {
            "intent": "best_selling",
            "answer": f"Top-selling products in the last 30 days: {top_text}.",
            "calculation": f"Aggregated {len(items)} sold line items from {since.isoformat()} to {today.isoformat()}.",
            "supporting_records": ranked,
        }

    if any(k in q for k in ["not sold", "slow", "unsold", "dead stock"]):
        since = today - timedelta(days=14)
        sold_ids = {
            pid for (pid,) in db.query(SaleItem.product_id)
            .join(Sale, Sale.id == SaleItem.sale_id)
            .filter(Sale.shop_id == shop.id, Sale.status == "completed", Sale.sale_date >= since, SaleItem.product_id.is_not(None))
            .all()
        }
        unsold = [p for p in products if p.id not in sold_ids and p.quantity > 0]
        if not unsold:
            return {
                "intent": "slow_moving",
                "answer": "Every in-stock product had at least one sale in the last 14 days.",
                "calculation": f"Checked products with stock > 0 and zero completed sales since {since.isoformat()}.",
                "supporting_records": [],
            }
        records = [{"product": p.name, "stock": f"{p.quantity} {p.unit}", "stock_value": round(float(p.purchase_price) * p.quantity, 2)} for p in unsold[:10]]
        names = ", ".join(p.name for p in unsold[:5])
        return {
            "intent": "slow_moving",
            "answer": f"{len(unsold)} stocked product(s) had no recorded sales in the last 14 days: {names}.",
            "calculation": f"Compared {len(products)} products against sales recorded since {since.isoformat()}.",
            "supporting_records": records,
        }

    if any(k in q for k in ["expir", "shelf life", "spoil", "batch"]):
        batches = (
            db.query(InventoryBatch, Product)
            .join(Product, Product.id == InventoryBatch.product_id)
            .filter(InventoryBatch.shop_id == shop.id, InventoryBatch.quantity > 0, InventoryBatch.expiry_date.is_not(None))
            .order_by(InventoryBatch.expiry_date.asc())
            .all()
        )
        urgent = [(b, p, (b.expiry_date - today).days) for b, p in batches if b.expiry_date and (b.expiry_date - today).days <= shop.expiry_alert_days]
        if not urgent:
            return {
                "intent": "expiry",
                "answer": f"No active batches are expired or expiring within your {shop.expiry_alert_days}-day alert window.",
                "calculation": f"Checked {len(batches)} active batch(es) against expiry_alert_days={shop.expiry_alert_days}.",
                "supporting_records": [],
            }
        records = [
            {"product": p.name, "batch": b.batch_number, "qty": f"{b.quantity} {p.unit}", "expiry_date": b.expiry_date.isoformat(), "days_remaining": days}
            for b, p, days in urgent[:8]
        ]
        summary = "; ".join(f"{p.name} (Batch {b.batch_number}, {'expired' if d < 0 else f'{d}d left'})" for b, p, d in urgent[:4])
        return {
            "intent": "expiry",
            "answer": f"Found {len(urgent)} batch(es) expired or expiring within {shop.expiry_alert_days} days: {summary}. Follow FEFO rotation for non-expired batches and write off expired items.",
            "calculation": f"Evaluated {len(batches)} active batches as of {today.isoformat()}.",
            "supporting_records": records,
        }

    if any(k in q for k in ["competitor", "expensive", "market price", "cheaper", "price"]):
        obs = (
            db.query(CompetitorPrice, Product, CompetitorStore)
            .join(Product, Product.id == CompetitorPrice.product_id)
            .join(CompetitorStore, CompetitorStore.id == CompetitorPrice.competitor_id)
            .filter(CompetitorPrice.shop_id == shop.id)
            .all()
        )
        if not obs:
            return {
                "intent": "competitor_prices",
                "answer": "No competitor price observations have been recorded yet.",
                "calculation": "Checked competitor_prices table for this shop.",
                "supporting_records": [],
            }
        by_prod: dict[int, dict] = {}
        for cp, prod, store in obs:
            entry = by_prod.setdefault(prod.id, {"product": prod.name, "your_price": float(prod.selling_price), "prices": []})
            entry["prices"].append(float(cp.normalized_unit_price))
        above = []
        for entry in by_prod.values():
            avg = round(sum(entry["prices"]) / len(entry["prices"]), 2)
            diff = round(entry["your_price"] - avg, 2)
            if diff > 0:
                above.append({"product": entry["product"], "your_price": entry["your_price"], "competitor_avg": avg, "difference": diff})
        above.sort(key=lambda x: -x["difference"])
        if not above:
            return {
                "intent": "competitor_prices",
                "answer": "None of your tracked products are priced above the observed local competitor average.",
                "calculation": f"Compared selling prices across {len(by_prod)} product(s) with competitor observations.",
                "supporting_records": [],
            }
        summary = "; ".join(f"{r['product']} (Yours ₹{r['your_price']:.0f} vs Market ₹{r['competitor_avg']:.0f})" for r in above[:4])
        return {
            "intent": "competitor_prices",
            "answer": f"{len(above)} product(s) are priced above observed competitor averages: {summary}.",
            "calculation": f"Averaged normalized unit prices across {len(obs)} competitor observations.",
            "supporting_records": above[:8],
        }

    if any(k in q for k in ["pending", "receivable", "owe", "due", "unpaid", "customer"]):
        pending = [inv for inv in invoices if float(inv.total_amount) > float(inv.amount_paid)]
        total_pending = round(sum(float(inv.total_amount) - float(inv.amount_paid) for inv in pending), 2)
        if not pending:
            return {
                "intent": "pending_payments",
                "answer": "All customer invoices are fully paid — ₹0 pending.",
                "calculation": f"Checked {len(invoices)} invoice(s) for outstanding balances.",
                "supporting_records": [],
            }
        records = [
            {
                "invoice": inv.invoice_number,
                "customer": inv.customer_name,
                "outstanding": round(float(inv.total_amount) - float(inv.amount_paid), 2),
                "due_date": inv.due_date.isoformat(),
                "status": inv.status,
            }
            for inv in pending[:8]
        ]
        return {
            "intent": "pending_payments",
            "answer": f"₹{total_pending:,.2f} is pending across {len(pending)} unpaid/partially paid invoice(s).",
            "calculation": "Sum of (total_amount - amount_paid) across unpaid, partial, and overdue invoices.",
            "supporting_records": records,
        }

    if any(k in q for k in ["margin", "profit margin", "highest margin"]):
        scored = []
        for p in products:
            sp = float(p.selling_price)
            cp = float(p.purchase_price)
            if sp > 0:
                margin_pct = round(((sp - cp) / sp) * 100, 1)
                scored.append({"product": p.name, "purchase_price": cp, "selling_price": sp, "profit_per_unit": round(sp - cp, 2), "margin_pct": margin_pct})
        scored.sort(key=lambda x: -x["margin_pct"])
        if not scored:
            return {"intent": "profit_margin", "answer": "No products found to evaluate profit margins.", "calculation": "", "supporting_records": []}
        top_text = ", ".join(f"{r['product']} ({r['margin_pct']}%, ₹{r['profit_per_unit']:.0f}/unit)" for r in scored[:3])
        return {
            "intent": "profit_margin",
            "answer": f"Products with highest profit margins: {top_text}.",
            "calculation": "Margin % = ((Selling Price - Purchase Price) / Selling Price) × 100.",
            "supporting_records": scored[:6],
        }

    if any(k in q for k in ["expense", "spending", "cost"]):
        month_exp = [e for e in expenses if e.expense_date >= month_start and not e.is_cogs_excluded]
        total_month = round(sum(float(e.amount) for e in month_exp), 2)
        total_all = round(sum(float(e.amount) for e in expenses if not e.is_cogs_excluded), 2)
        by_cat: dict[str, float] = {}
        for e in expenses:
            if not e.is_cogs_excluded:
                by_cat[e.category] = round(by_cat.get(e.category, 0.0) + float(e.amount), 2)
        records = [{"category": k, "total": v} for k, v in sorted(by_cat.items(), key=lambda x: -x[1])]
        return {
            "intent": "expenses",
            "answer": f"Operating expenses this month total ₹{total_month:,.2f} (all-time recorded operating expenses: ₹{total_all:,.2f}).",
            "calculation": "Excluded COGS-linked supplier restock duplicates where marked to prevent double-counting.",
            "supporting_records": records,
        }

    if any(k in q for k in ["revenue", "sales", "earn", "month", "profit"]):
        month_sales = [s for s in sales if s.sale_date >= month_start]
        month_rev = round(sum(float(s.total_amount) for s in month_sales), 2)
        month_cogs = round(sum(float(s.total_cogs) for s in month_sales), 2)
        month_gross = round(month_rev - month_cogs, 2)
        month_exp = round(sum(float(e.amount) for e in expenses if e.expense_date >= month_start and not e.is_cogs_excluded), 2)
        est_op_profit = round(month_gross - month_exp, 2)
        return {
            "intent": "revenue",
            "answer": (
                f"This month ({month_start.strftime('%B %Y')}) you recorded {len(month_sales)} sale(s) totaling ₹{month_rev:,.2f} in revenue. "
                f"Gross profit is ₹{month_gross:,.2f} (after ₹{month_cogs:,.2f} COGS), and estimated operating profit is ₹{est_op_profit:,.2f} (after ₹{month_exp:,.2f} operating expenses)."
            ),
            "calculation": "Gross Profit = Revenue - COGS; Estimated Operating Profit = Gross Profit - Operating Expenses.",
            "supporting_records": [
                {"metric": "Monthly Revenue", "value": month_rev},
                {"metric": "COGS", "value": month_cogs},
                {"metric": "Gross Profit", "value": month_gross},
                {"metric": "Operating Expenses", "value": month_exp},
                {"metric": "Estimated Operating Profit", "value": est_op_profit},
            ],
        }

    total_rev = round(sum(float(s.total_amount) for s in sales), 2)
    inv_val = round(sum(float(p.purchase_price) * p.quantity for p in products), 2)
    low_cnt = sum(1 for p in products if p.quantity <= p.min_stock)
    pending_amt = round(sum(max(0.0, float(i.total_amount) - float(i.amount_paid)) for i in invoices), 2)
    return {
        "intent": "summary",
        "answer": (
            f"Shop snapshot for {shop.name}: {len(products)} products (inventory value ₹{inv_val:,.2f}), "
            f"{low_cnt} low/out-of-stock item(s), ₹{total_rev:,.2f} recorded sales revenue, and ₹{pending_amt:,.2f} pending from customer invoices."
        ),
        "calculation": "Live summary aggregated from products, sales, expenses, and invoices tables.",
        "supporting_records": [
            {"metric": "Products", "value": len(products)},
            {"metric": "Inventory Value (INR)", "value": inv_val},
            {"metric": "Low/Out Stock Items", "value": low_cnt},
            {"metric": "Total Sales Revenue (INR)", "value": total_rev},
            {"metric": "Pending Receivables (INR)", "value": pending_amt},
        ],
    }
