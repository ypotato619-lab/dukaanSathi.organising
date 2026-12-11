from datetime import date
from sqlalchemy.orm import Session
from app.models import Product, Sale, SaleItem, Shop
from app.services.inventory_service import compute_demand_analysis, compute_restock_recommendations

REFUSAL_MESSAGE = "I can only help with your shop's products, inventory, sales, and demand-related information."

_ALLOWED_KEYWORDS = {
    "product", "products", "item", "items", "stock", "inventory", "restock", "reorder",
    "demand", "sell", "sells", "selling", "sold", "sales", "low", "out of stock", "running out",
    "quantity", "units", "month", "popular", "top", "best", "catalogue", "catalog",
}

_BLOCKED_KEYWORDS = {
    "joke", "jokes", "gossip", "movie", "song", "music", "weather", "politics", "cricket",
    "girlfriend", "boyfriend", "love", "game", "story", "poem", "recipe", "homework",
    "python", "javascript", "president", "prime minister", "capital of", "who are you",
}


def answer_product_question(db: Session, shop: Shop, question: str) -> dict:
    """Strictly restricted Product Assistant answering only shop product, inventory, sales & demand queries."""
    q = question.lower().strip()
    products = db.query(Product).filter(Product.shop_id == shop.id).all()
    matched_product = next((p for p in products if p.name.lower() in q), None)

    is_blocked = any(bk in q for bk in _BLOCKED_KEYWORDS)
    has_allowed = any(ak in q for ak in _ALLOWED_KEYWORDS) or matched_product is not None

    if is_blocked or not has_allowed:
        return {
            "intent": "restricted_refusal",
            "answer": REFUSAL_MESSAGE,
            "calculation": "Scope guard: Product Assistant only answers shop product, inventory, sales, and demand questions.",
            "data_label": "SCOPE GUARD",
            "is_estimate": False,
            "supporting_records": [],
        }

    # Specific product monthly sales or current stock
    if matched_product is not None:
        if any(k in q for k in ["sold", "sell", "month", "sales"]):
            month_start = date.today().replace(day=1)
            rows = (
                db.query(SaleItem.quantity, SaleItem.line_total, Sale.sale_date)
                .join(Sale, Sale.id == SaleItem.sale_id)
                .filter(
                    Sale.shop_id == shop.id,
                    Sale.status == "completed",
                    SaleItem.product_id == matched_product.id,
                    Sale.sale_date >= month_start,
                )
                .all()
            )
            units_month = sum(int(r[0]) for r in rows)
            rev_month = round(sum(float(r[1]) for r in rows), 2)
            return {
                "intent": "product_monthly_sales",
                "answer": f"{units_month} {matched_product.unit} of {matched_product.name} were sold this month ({month_start.strftime('%B %Y')}), generating ₹{rev_month:,.2f} across {len(rows)} sale line(s).",
                "calculation": f"Summed completed sale_items for {matched_product.name} since {month_start.isoformat()}.",
                "data_label": "ACTUAL DATABASE",
                "is_estimate": False,
                "supporting_records": [{
                    "product": matched_product.name,
                    "units_sold_this_month": units_month,
                    "revenue_inr": rev_month,
                    "current_stock": f"{matched_product.quantity} {matched_product.unit}",
                }],
            }

        if any(k in q for k in ["stock", "available", "quantity", "left", "how much", "how many"]):
            status_txt = "Out of stock" if matched_product.quantity == 0 else ("Low stock" if matched_product.quantity <= matched_product.min_stock else "In stock")
            return {
                "intent": "product_stock",
                "answer": f"Current stock of {matched_product.name} is {matched_product.quantity} {matched_product.unit} (Minimum threshold: {matched_product.min_stock} {matched_product.unit}, Status: {status_txt}).",
                "calculation": f"Read directly from products table for {matched_product.name}.",
                "data_label": "ACTUAL DATABASE",
                "is_estimate": False,
                "supporting_records": [{
                    "product": matched_product.name,
                    "current_stock": f"{matched_product.quantity} {matched_product.unit}",
                    "min_stock": matched_product.min_stock,
                    "selling_price": float(matched_product.selling_price),
                }],
            }

    analysis = compute_demand_analysis(db, shop)

    if any(k in q for k in ["highest demand", "high demand", "most demand", "in demand"]):
        ranked = sorted(analysis, key=lambda x: (-x["units_sold_7d"], -x["units_sold_30d"]))
        if not ranked or ranked[0]["units_sold_30d"] == 0:
            return {
                "intent": "highest_demand",
                "answer": "No completed sales have been recorded in the last 30 days to determine highest-demand products.",
                "calculation": "Evaluated 7-day and 30-day sales history across active products.",
                "data_label": "ACTUAL DATABASE",
                "is_estimate": False,
                "supporting_records": [],
            }
        top = ranked[:5]
        return {
            "intent": "highest_demand",
            "answer": f"Highest-demand product right now is {top[0]['product_name']} ({top[0]['units_sold_7d']} {top[0]['unit']} sold in 7d, {top[0]['units_sold_30d']} in 30d; current stock: {top[0]['current_stock']} {top[0]['unit']}).",
            "calculation": "Ranked active products by 7-day and 30-day completed sales units.",
            "data_label": "ACTUAL DATABASE",
            "is_estimate": False,
            "supporting_records": [
                {"product": r["product_name"], "sold_7d": r["units_sold_7d"], "sold_30d": r["units_sold_30d"], "stock": f"{r['current_stock']} {r['unit']}", "demand": r["demand_level"]}
                for r in top
            ],
        }

    if any(k in q for k in ["low demand", "slow", "least", "not selling"]):
        low_d = [r for r in analysis if r["demand_level"] == "low"]
        if not low_d:
            return {
                "intent": "low_demand",
                "answer": "All active products currently have medium or high demand based on recent 30-day sales.",
                "calculation": f"Checked {len(analysis)} active products.",
                "data_label": "ACTUAL DATABASE",
                "is_estimate": False,
                "supporting_records": [],
            }
        names = ", ".join(f"{r['product_name']} ({r['units_sold_30d']} sold/30d)" for r in low_d[:5])
        return {
            "intent": "low_demand",
            "answer": f"Found {len(low_d)} low-demand product(s): {names}.",
            "calculation": "Filtered active products with <=1 unit sold in the last 30 days.",
            "data_label": "ACTUAL DATABASE",
            "is_estimate": False,
            "supporting_records": [
                {"product": r["product_name"], "sold_30d": r["units_sold_30d"], "stock": f"{r['current_stock']} {r['unit']}"}
                for r in low_d[:8]
            ],
        }

    if any(k in q for k in ["sells the most", "best selling", "best-selling", "most sold", "top selling", "popular"]):
        ranked = sorted(analysis, key=lambda x: (-x["units_sold_30d"], -x["units_sold_7d"]))[:5]
        if not ranked or ranked[0]["units_sold_30d"] == 0:
            return {
                "intent": "best_selling",
                "answer": "No completed sales recorded in the last 30 days.",
                "calculation": "Checked completed sales over past 30 days.",
                "data_label": "ACTUAL DATABASE",
                "is_estimate": False,
                "supporting_records": [],
            }
        return {
            "intent": "best_selling",
            "answer": f"Best-selling product over the last 30 days is {ranked[0]['product_name']} with {ranked[0]['units_sold_30d']} {ranked[0]['unit']} sold.",
            "calculation": "Summed completed sale_items quantities over the past 30 days.",
            "data_label": "ACTUAL DATABASE",
            "is_estimate": False,
            "supporting_records": [
                {"product": r["product_name"], "sold_30d": f"{r['units_sold_30d']} {r['unit']}", "sold_7d": r["units_sold_7d"], "stock": r["current_stock"]}
                for r in ranked
            ],
        }

    if any(k in q for k in ["restock", "reorder", "suitable for restocking"]):
        recs = [r for r in compute_restock_recommendations(db, shop) if r["suggested_restock_qty"] > 0]
        if not recs:
            return {
                "intent": "restock",
                "answer": "No products urgently need restocking right now.",
                "calculation": "Checked reorder point = (daily velocity × lead time) + safety stock.",
                "data_label": "ACTUAL DATABASE",
                "is_estimate": False,
                "supporting_records": [],
            }
        summary = "; ".join(f"{r['product_name']}: +{r['suggested_restock_qty']} {r['unit']}" for r in recs[:5])
        return {
            "intent": "restock",
            "answer": f"Products suitable for restocking: {summary}.",
            "calculation": recs[0]["calculation"],
            "data_label": "ACTUAL DATABASE",
            "is_estimate": True,
            "supporting_records": [
                {"product": r["product_name"], "current": r["current_stock"], "suggested": f"+{r['suggested_restock_qty']} {r['unit']}", "demand": r["demand_level"]}
                for r in recs[:6]
            ],
        }

    if any(k in q for k in ["low", "out of stock", "running out", "insufficient"]):
        low = [r for r in analysis if r["is_low_stock"] or r["is_out_of_stock"]]
        low.sort(key=lambda r: (0 if r["is_high_demand_low_stock"] else 1, r["current_stock"]))
        if not low:
            return {
                "intent": "low_stock",
                "answer": "All active products are currently above their minimum stock thresholds.",
                "calculation": f"Checked {len(analysis)} active products.",
                "data_label": "ACTUAL DATABASE",
                "is_estimate": False,
                "supporting_records": [],
            }
        names = ", ".join(f"{r['product_name']} ({r['current_stock']} {r['unit']})" for r in low[:5])
        return {
            "intent": "low_stock",
            "answer": f"{len(low)} product(s) have low or zero stock: {names}.",
            "calculation": "Filtered active products where current_stock <= min_stock.",
            "data_label": "ACTUAL DATABASE",
            "is_estimate": False,
            "supporting_records": [
                {"product": r["product_name"], "stock": f"{r['current_stock']} {r['unit']}", "min_stock": r["min_stock"], "demand": r["demand_level"]}
                for r in low[:8]
            ],
        }

    # General product/inventory snapshot
    low_cnt = sum(1 for r in analysis if r["is_low_stock"])
    hi_cnt = sum(1 for r in analysis if r["demand_level"] == "high")
    return {
        "intent": "inventory_summary",
        "answer": f"Your active catalogue has {len(analysis)} products: {hi_cnt} high-demand item(s) and {low_cnt} low/out-of-stock item(s). Ask about specific products, restocking, or best-sellers for details.",
        "calculation": "Aggregated live product, stock, and 30-day demand records.",
        "data_label": "ACTUAL DATABASE",
        "is_estimate": False,
        "supporting_records": [
            {"product": r["product_name"], "stock": f"{r['current_stock']} {r['unit']}", "sold_30d": r["units_sold_30d"], "demand": r["demand_level"]}
            for r in analysis[:6]
        ],
    }
