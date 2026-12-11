from datetime import date, timedelta
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.models import CompetitorPrice, CompetitorStore, PriceObservation, Product, Sale, SaleItem, User
from app.schemas.pricing import (
    CompetitorPriceOut,
    CompetitorStoreCreate,
    CompetitorStoreOut,
    CompetitorStoreUpdate,
    PriceObservationCreate,
    PriceObservationUpdate,
)
from app.api.deps import get_current_user
from app.services.pricing_service import build_pricing_recommendation, is_observation_outdated, normalize_unit_price

router = APIRouter(tags=["Competitors & Price Intelligence"])


@router.get("/competitors", response_model=list[CompetitorStoreOut])
def list_competitors(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return db.query(CompetitorStore).filter(CompetitorStore.shop_id == user.shop.id).order_by(CompetitorStore.name.asc()).all()


@router.post("/competitors", response_model=CompetitorStoreOut, status_code=status.HTTP_201_CREATED)
def create_competitor(payload: CompetitorStoreCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    store = CompetitorStore(**payload.model_dump(), shop_id=user.shop.id, is_demo=False)
    db.add(store)
    db.commit()
    db.refresh(store)
    return store


@router.put("/competitors/{competitor_id}", response_model=CompetitorStoreOut)
def update_competitor(competitor_id: int, payload: CompetitorStoreUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    store = db.query(CompetitorStore).filter(CompetitorStore.id == competitor_id, CompetitorStore.shop_id == user.shop.id).first()
    if not store:
        raise HTTPException(status_code=404, detail="Competitor store not found")
    for k, v in payload.model_dump().items():
        setattr(store, k, v)
    db.commit()
    db.refresh(store)
    return store


@router.delete("/competitors/{competitor_id}")
def delete_competitor(competitor_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    store = db.query(CompetitorStore).filter(CompetitorStore.id == competitor_id, CompetitorStore.shop_id == user.shop.id).first()
    if not store:
        raise HTTPException(status_code=404, detail="Competitor store not found")
    db.delete(store)
    db.commit()
    return {"deleted": True, "id": competitor_id}


def _serialize_comp_price(cp: CompetitorPrice, store: CompetitorStore) -> dict:
    out = CompetitorPriceOut(
        id=cp.id,
        product_id=cp.product_id,
        competitor_id=cp.competitor_id,
        competitor_name=store.name,
        competitor_location=f"{store.location}, {store.city}".strip(", "),
        brand=cp.brand,
        quality_grade=cp.quality_grade,
        pack_quantity=cp.pack_quantity,
        pack_unit=cp.pack_unit,
        observed_price=cp.observed_price,
        normalized_unit_price=cp.normalized_unit_price,
        normalized_base_unit=cp.normalized_base_unit,
        observation_date=cp.observation_date,
        source=cp.source,
        is_verified=cp.is_verified,
        is_outdated=is_observation_outdated(cp.observation_date),
        notes=cp.notes,
        is_demo=cp.is_demo,
    )
    data = out.model_dump()
    data["city"] = store.city
    data["area"] = store.location
    data["pincode"] = store.pincode
    return data


@router.get("/prices/locations")
def list_locations(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    stores = db.query(CompetitorStore).filter(CompetitorStore.shop_id == user.shop.id).all()
    cities = sorted({s.city.strip() for s in stores if s.city.strip()})
    areas = sorted({s.location.strip() for s in stores if s.location.strip()})
    pincodes = sorted({s.pincode.strip() for s in stores if s.pincode.strip()})
    return {"cities": cities, "areas": areas, "pincodes": pincodes}


@router.get("/prices/search")
def search_products_for_comparison(q: str = Query(default="", max_length=100), db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    query = db.query(Product).filter(Product.shop_id == user.shop.id, Product.is_discontinued.is_(False))
    products = query.order_by(Product.name.asc()).all()
    if q.strip():
        term = q.strip().lower()
        products = [p for p in products if term in p.name.lower() or term in p.category.lower() or (p.sku and term in p.sku.lower())]

    obs_counts: dict[int, int] = {}
    for (pid,) in db.query(CompetitorPrice.product_id).filter(CompetitorPrice.shop_id == user.shop.id).all():
        obs_counts[pid] = obs_counts.get(pid, 0) + 1

    return [
        {
            "id": p.id,
            "name": p.name,
            "category": p.category,
            "unit": p.unit,
            "purchase_price": float(p.purchase_price),
            "selling_price": float(p.selling_price),
            "observation_count": obs_counts.get(p.id, 0),
        }
        for p in products
    ]


@router.get("/prices/overview")
def prices_overview(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    products = db.query(Product).filter(Product.shop_id == user.shop.id, Product.is_discontinued.is_(False)).order_by(Product.name.asc()).all()
    rows = (
        db.query(CompetitorPrice, CompetitorStore)
        .join(CompetitorStore, CompetitorStore.id == CompetitorPrice.competitor_id)
        .filter(CompetitorPrice.shop_id == user.shop.id)
        .all()
    )
    by_prod: dict[int, list[dict]] = {}
    for cp, st in rows:
        by_prod.setdefault(cp.product_id, []).append(_serialize_comp_price(cp, st))

    overview = []
    for p in products:
        obs_list = by_prod.get(p.id, [])
        if not obs_list:
            continue
        vals = [float(o["normalized_unit_price"]) for o in obs_list]
        avg = round(sum(vals) / len(vals), 2)
        overview.append({
            "product_id": p.id,
            "product_name": p.name,
            "unit": p.unit,
            "purchase_price": float(p.purchase_price),
            "selling_price": float(p.selling_price),
            "competitor_avg": avg,
            "competitor_min": round(min(vals), 2),
            "competitor_max": round(max(vals), 2),
            "price_difference": round(float(p.selling_price) - avg, 2),
            "observation_count": len(obs_list),
            "has_outdated": any(o["is_outdated"] for o in obs_list),
        })
    return {"products_compared": overview, "total_observations": len(rows)}


def _compare_product_logic(
    product_id: int,
    db: Session,
    user: User,
    city: str | None = None,
    location: str | None = None,
    pincode: str | None = None,
) -> dict:
    product = db.query(Product).filter(Product.id == product_id, Product.shop_id == user.shop.id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    rows = (
        db.query(CompetitorPrice, CompetitorStore)
        .join(CompetitorStore, CompetitorStore.id == CompetitorPrice.competitor_id)
        .filter(CompetitorPrice.shop_id == user.shop.id, CompetitorPrice.product_id == product.id)
        .order_by(CompetitorPrice.normalized_unit_price.asc())
        .all()
    )
    if city and city.strip():
        c_term = city.strip().lower()
        rows = [(cp, st) for cp, st in rows if c_term in st.city.lower()]
    if location and location.strip():
        l_term = location.strip().lower()
        rows = [(cp, st) for cp, st in rows if l_term in st.location.lower()]
    if pincode and pincode.strip():
        p_term = pincode.strip().lower()
        rows = [(cp, st) for cp, st in rows if p_term in st.pincode.lower()]

    observations = [_serialize_comp_price(cp, st) for cp, st in rows]

    since = date.today() - timedelta(days=30)
    sales_30d = sum(
        int(qty) for (qty,) in db.query(SaleItem.quantity)
        .join(Sale, Sale.id == SaleItem.sale_id)
        .filter(Sale.shop_id == user.shop.id, Sale.status == "completed", SaleItem.product_id == product.id, Sale.sale_date >= since)
        .all()
    )
    rec = build_pricing_recommendation(
        product_name=product.name,
        purchase_price=float(product.purchase_price),
        selling_price=float(product.selling_price),
        product_unit=product.unit,
        competitor_prices=observations,
        desired_margin_pct=float(user.shop.desired_margin_pct),
        min_margin_pct=float(user.shop.min_margin_pct),
        sales_30d=sales_30d,
    )
    return {
        "product": {
            "id": product.id,
            "name": product.name,
            "category": product.category,
            "unit": product.unit,
            "purchase_price": float(product.purchase_price),
            "selling_price": float(product.selling_price),
        },
        "filters": {"city": city or "", "location": location or "", "pincode": pincode or ""},
        "observations": observations,
        "recommendation": rec,
        "empty_location_message": "No verified prices available for this location." if (not observations and (city or location or pincode)) else "",
    }


@router.get("/prices/compare")
def compare_product_prices_query(
    product_id: int,
    city: str | None = None,
    location: str | None = None,
    pincode: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return _compare_product_logic(product_id, db, user, city=city, location=location, pincode=pincode)


@router.get("/prices/compare/{product_id}")
def compare_product_prices(
    product_id: int,
    city: str | None = None,
    location: str | None = None,
    pincode: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return _compare_product_logic(product_id, db, user, city=city, location=location, pincode=pincode)


@router.post("/prices/observations", status_code=status.HTTP_201_CREATED)
def create_price_observation(payload: PriceObservationCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    product = db.query(Product).filter(Product.id == payload.product_id, Product.shop_id == user.shop.id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    store = db.query(CompetitorStore).filter(CompetitorStore.id == payload.competitor_id, CompetitorStore.shop_id == user.shop.id).first()
    if not store:
        raise HTTPException(status_code=404, detail="Competitor store not found")

    norm_price, norm_unit = normalize_unit_price(payload.observed_price, payload.pack_quantity, payload.pack_unit)
    cp = CompetitorPrice(
        shop_id=user.shop.id,
        product_id=product.id,
        competitor_id=store.id,
        brand=payload.brand.strip(),
        quality_grade=payload.quality_grade.strip(),
        pack_quantity=payload.pack_quantity,
        pack_unit=payload.pack_unit.strip(),
        observed_price=payload.observed_price,
        normalized_unit_price=norm_price,
        normalized_base_unit=norm_unit,
        observation_date=payload.observation_date,
        source=payload.source.strip() or "Manually observed",
        is_verified=payload.is_verified,
        notes=payload.notes,
        is_demo=False,
    )
    db.add(cp)
    db.flush()
    db.add(PriceObservation(
        shop_id=user.shop.id,
        product_id=product.id,
        competitor_id=store.id,
        competitor_price_id=cp.id,
        brand=cp.brand,
        quality_grade=cp.quality_grade,
        pack_quantity=cp.pack_quantity,
        pack_unit=cp.pack_unit,
        observed_price=cp.observed_price,
        normalized_unit_price=norm_price,
        normalized_base_unit=norm_unit,
        observation_date=cp.observation_date,
        source=cp.source,
        is_verified=cp.is_verified,
        is_demo=False,
    ))
    db.commit()
    db.refresh(cp)
    return _serialize_comp_price(cp, store)


@router.put("/prices/observations/{obs_id}")
def update_price_observation(obs_id: int, payload: PriceObservationUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    cp = db.query(CompetitorPrice).filter(CompetitorPrice.id == obs_id, CompetitorPrice.shop_id == user.shop.id).first()
    if not cp:
        raise HTTPException(status_code=404, detail="Observation not found")
    store = db.query(CompetitorStore).filter(CompetitorStore.id == cp.competitor_id).first()
    norm_price, norm_unit = normalize_unit_price(payload.observed_price, payload.pack_quantity, payload.pack_unit)

    cp.brand = payload.brand.strip()
    cp.quality_grade = payload.quality_grade.strip()
    cp.pack_quantity = payload.pack_quantity
    cp.pack_unit = payload.pack_unit.strip()
    cp.observed_price = payload.observed_price
    cp.normalized_unit_price = norm_price
    cp.normalized_base_unit = norm_unit
    cp.observation_date = payload.observation_date
    cp.source = payload.source.strip() or "Manually observed"
    cp.is_verified = payload.is_verified
    cp.notes = payload.notes

    db.add(PriceObservation(
        shop_id=user.shop.id,
        product_id=cp.product_id,
        competitor_id=cp.competitor_id,
        competitor_price_id=cp.id,
        brand=cp.brand,
        quality_grade=cp.quality_grade,
        pack_quantity=cp.pack_quantity,
        pack_unit=cp.pack_unit,
        observed_price=cp.observed_price,
        normalized_unit_price=norm_price,
        normalized_base_unit=norm_unit,
        observation_date=cp.observation_date,
        source=cp.source,
        is_verified=cp.is_verified,
        is_demo=False,
    ))
    db.commit()
    db.refresh(cp)
    return _serialize_comp_price(cp, store)


@router.delete("/prices/observations/{obs_id}")
def delete_price_observation(obs_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    cp = db.query(CompetitorPrice).filter(CompetitorPrice.id == obs_id, CompetitorPrice.shop_id == user.shop.id).first()
    if not cp:
        raise HTTPException(status_code=404, detail="Observation not found")
    db.delete(cp)
    db.commit()
    return {"deleted": True, "id": obs_id}


@router.get("/prices/history/{product_id}")
def get_price_history(product_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    product = db.query(Product).filter(Product.id == product_id, Product.shop_id == user.shop.id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    rows = (
        db.query(PriceObservation, CompetitorStore.name)
        .join(CompetitorStore, CompetitorStore.id == PriceObservation.competitor_id)
        .filter(PriceObservation.shop_id == user.shop.id, PriceObservation.product_id == product_id)
        .order_by(PriceObservation.observation_date.asc(), PriceObservation.id.asc())
        .all()
    )
    return [
        {
            "id": obs.id,
            "competitor_name": sname,
            "brand": obs.brand,
            "quality_grade": obs.quality_grade,
            "observed_price": float(obs.observed_price),
            "pack": f"{float(obs.pack_quantity):g} {obs.pack_unit}",
            "normalized_unit_price": float(obs.normalized_unit_price),
            "normalized_base_unit": obs.normalized_base_unit,
            "observation_date": obs.observation_date,
            "is_verified": obs.is_verified,
        }
        for obs, sname in rows
    ]


@router.post("/prices/recommendation/{product_id}")
def recommend_price(product_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return _compare_product_logic(product_id, db, user)["recommendation"]
