from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP


_UNIT_CONVERSIONS: dict[str, tuple[str, Decimal]] = {
    "kg": ("kg", Decimal("1")),
    "kilogram": ("kg", Decimal("1")),
    "kilograms": ("kg", Decimal("1")),
    "g": ("kg", Decimal("0.001")),
    "gm": ("kg", Decimal("0.001")),
    "gram": ("kg", Decimal("0.001")),
    "grams": ("kg", Decimal("0.001")),
    "l": ("litre", Decimal("1")),
    "lt": ("litre", Decimal("1")),
    "litre": ("litre", Decimal("1")),
    "litres": ("litre", Decimal("1")),
    "liter": ("litre", Decimal("1")),
    "liters": ("litre", Decimal("1")),
    "ml": ("litre", Decimal("0.001")),
    "dozen": ("pcs", Decimal("12")),
    "dz": ("pcs", Decimal("12")),
    "pcs": ("pcs", Decimal("1")),
    "pc": ("pcs", Decimal("1")),
    "piece": ("pcs", Decimal("1")),
    "pieces": ("pcs", Decimal("1")),
    "pack": ("pack", Decimal("1")),
    "packs": ("pack", Decimal("1")),
    "bar": ("bar", Decimal("1")),
    "bars": ("bar", Decimal("1")),
    "bottle": ("bottle", Decimal("1")),
    "bottles": ("bottle", Decimal("1")),
}


def normalize_unit_price(observed_price: Decimal, pack_quantity: Decimal, pack_unit: str) -> tuple[Decimal, str]:
    """Convert observed pack price to standard base unit price (e.g., per kg, per litre, per pcs)."""
    key = pack_unit.strip().lower()
    base_unit, multiplier = _UNIT_CONVERSIONS.get(key, (key or "unit", Decimal("1")))
    base_qty = pack_quantity * multiplier
    if base_qty <= 0:
        return observed_price, base_unit
    normalized = (observed_price / base_qty).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return normalized, base_unit


def normalize_product_base_unit(unit: str) -> str:
    key = unit.strip().lower()
    base_unit, _ = _UNIT_CONVERSIONS.get(key, (key or "unit", Decimal("1")))
    return base_unit


def build_pricing_recommendation(
    product_name: str,
    purchase_price: float,
    selling_price: float,
    product_unit: str,
    competitor_prices: list[dict],
    desired_margin_pct: float = 20.0,
    min_margin_pct: float = 8.0,
    sales_30d: int = 0,
) -> dict:
    """Transparent rule-based pricing recommendation engine respecting margin guardrails."""
    cost = float(purchase_price)
    current = float(selling_price)
    base_unit = normalize_product_base_unit(product_unit)
    comparable = [c for c in competitor_prices if c["normalized_base_unit"] == base_unit]
    if not comparable:
        comparable = competitor_prices

    current_margin_pct = round(((current - cost) / current) * 100, 2) if current > 0 else 0.0
    min_safe_price = round(cost / max(1.0 - (min_margin_pct / 100.0), 0.1), 2) if cost > 0 else current
    desired_target_price = round(cost / max(1.0 - (desired_margin_pct / 100.0), 0.1), 2) if cost > 0 else current

    if not comparable:
        return {
            "product_name": product_name,
            "current_selling_price": current,
            "purchase_cost": cost,
            "current_margin_pct": current_margin_pct,
            "min_safe_price": min_safe_price,
            "desired_target_price": desired_target_price,
            "competitor_avg": None,
            "competitor_min": None,
            "competitor_max": None,
            "recommended_price": max(current, min_safe_price),
            "status": "no_competitor_data",
            "warning": None,
            "explanation": (
                f"No comparable competitor observations found yet for {product_name} ({base_unit}). "
                f"With desired {desired_margin_pct:.1f}% margin over cost ₹{cost:.2f}, target price is ₹{desired_target_price:.2f}."
            ),
        }

    values = [float(c["normalized_unit_price"]) for c in comparable]
    comp_avg = round(sum(values) / len(values), 2)
    comp_min = round(min(values), 2)
    comp_max = round(max(values), 2)
    diff = round(current - comp_avg, 2)
    diff_pct = round((diff / comp_avg) * 100, 1) if comp_avg > 0 else 0.0
    has_outdated = any(c.get("is_outdated") for c in comparable)

    warning = None
    if current < min_safe_price:
        recommended = min_safe_price
        status = "below_min_margin"
        warning = (
            f"Current price ₹{current:.2f} yields {current_margin_pct:.1f}% margin, below your minimum "
            f"{min_margin_pct:.1f}% guardrail (₹{min_safe_price:.2f})."
        )
        explanation = (
            f"Purchase Cost: ₹{cost:.2f}. Current Selling Price: ₹{current:.2f}. Competitor Average: ₹{comp_avg:.2f}. "
            f"Raise price toward ₹{recommended:.2f} to protect minimum margin without going above market average if possible."
        )
    elif diff > max(1.0, comp_avg * 0.04):
        candidate = max(min_safe_price, round(min(desired_target_price, comp_avg), 2))
        if candidate < min_safe_price:
            candidate = min_safe_price
            warning = f"Matching market average (₹{comp_avg:.2f}) would breach your minimum {min_margin_pct:.1f}% margin (₹{min_safe_price:.2f})."
        recommended = candidate
        status = "above_market"
        explanation = (
            f"Purchase Cost: ₹{cost:.2f}. Current Selling Price: ₹{current:.2f}. Competitor Average: ₹{comp_avg:.2f} (+{diff_pct}%). "
            f"Your selling price is above the observed local market average. Consider reviewing toward ₹{recommended:.2f} while keeping at least {min_margin_pct:.1f}% margin."
        )
    elif diff < -max(1.0, comp_avg * 0.05) and current < desired_target_price:
        candidate = round(min(comp_avg, desired_target_price), 2)
        recommended = max(min_safe_price, candidate)
        status = "room_to_increase"
        explanation = (
            f"Purchase Cost: ₹{cost:.2f}. Current Selling Price: ₹{current:.2f}. Competitor Average: ₹{comp_avg:.2f} ({diff_pct}%). "
            f"Demand (30d): {sales_30d} {product_unit}. You are priced below local market average with room to lift margin toward ₹{recommended:.2f}."
        )
    else:
        recommended = current
        status = "competitive"
        explanation = (
            f"Purchase Cost: ₹{cost:.2f}. Current Selling Price: ₹{current:.2f}. Competitor Average: ₹{comp_avg:.2f}. "
            f"Your pricing is well-aligned with nearby stores and maintains a healthy {current_margin_pct:.1f}% margin."
        )

    if has_outdated:
        outdated_note = "Some competitor entries are older than 14 days — verify fresh local prices before adjusting."
        warning = f"{warning} {outdated_note}".strip() if warning else outdated_note

    return {
        "product_name": product_name,
        "current_selling_price": current,
        "purchase_cost": cost,
        "current_margin_pct": current_margin_pct,
        "min_safe_price": min_safe_price,
        "desired_target_price": desired_target_price,
        "competitor_avg": comp_avg,
        "competitor_min": comp_min,
        "competitor_max": comp_max,
        "price_difference": diff,
        "price_difference_pct": diff_pct,
        "recommended_price": recommended,
        "status": status,
        "warning": warning,
        "explanation": explanation,
    }


def is_observation_outdated(obs_date: date, max_age_days: int = 14) -> bool:
    return (date.today() - obs_date) > timedelta(days=max_age_days)
