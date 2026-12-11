import csv
import io
from decimal import Decimal, InvalidOperation
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import Response
from sqlalchemy.orm import Session
from sqlalchemy import or_
from app.db.session import get_db
from app.db.time_utils import utcnow_naive
from app.models import Product, StockMovement, User
from app.schemas.product import ProductCreate, ProductOut, ProductUpdate
from app.api.deps import get_current_user
from app.services.inventory_service import sync_inventory_alerts

router = APIRouter(prefix="/products", tags=["Products"])


@router.get("", response_model=list[ProductOut])
def list_products(
    search: str | None = Query(default=None, max_length=100),
    category: str | None = Query(default=None, max_length=80),
    include_discontinued: bool = Query(default=False),
    sort_by: str = Query(default="name", pattern="^(name|category|purchase_price|selling_price|quantity|created_at)$"),
    sort_dir: str = Query(default="asc", pattern="^(asc|desc)$"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    query = db.query(Product).filter(Product.shop_id == user.shop.id)
    if not include_discontinued:
        query = query.filter(Product.is_discontinued.is_(False))
    if search:
        term = f"%{search.strip()}%"
        query = query.filter(or_(Product.name.ilike(term), Product.category.ilike(term), Product.sku.ilike(term), Product.supplier_name.ilike(term)))
    if category and category != "All":
        query = query.filter(Product.category == category)

    sort_col = getattr(Product, sort_by, Product.name)
    query = query.order_by(sort_col.desc() if sort_dir == "desc" else sort_col.asc())
    return query.all()


@router.get("/csv-template")
def download_csv_template(user: User = Depends(get_current_user)):
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["name", "category", "sku", "purchase_price", "selling_price", "quantity", "min_stock", "unit", "supplier_name", "description"])
    writer.writerow(["Sample Basmati Rice", "Grains", "SAMPLE-001", "80.00", "96.00", "25", "10", "kg", "Sharma Wholesale", "Optional description"])
    return Response(
        content=output.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=dukaansathi_products_template.csv"},
    )


@router.get("/export-csv")
def export_products_csv(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    products = db.query(Product).filter(Product.shop_id == user.shop.id).order_by(Product.name.asc()).all()
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["id", "name", "category", "sku", "purchase_price", "selling_price", "quantity", "min_stock", "unit", "supplier_name", "description", "is_demo"])
    for p in products:
        writer.writerow([p.id, p.name, p.category, p.sku or "", str(p.purchase_price), str(p.selling_price), p.quantity, p.min_stock, p.unit, p.supplier_name, p.description, p.is_demo])
    return Response(
        content=output.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=dukaansathi_products.csv"},
    )


@router.post("/import-csv")
async def import_products_csv(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    raw = await file.read()
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(status_code=400, detail="CSV file must be UTF-8 encoded")

    reader = csv.DictReader(io.StringIO(text))
    required = {"name", "category", "purchase_price", "selling_price", "quantity"}
    if not reader.fieldnames or not required.issubset({f.strip() for f in reader.fieldnames}):
        raise HTTPException(status_code=400, detail="CSV must include columns: name, category, purchase_price, selling_price, quantity")

    created_count = 0
    errors = []
    for idx, row in enumerate(reader, start=2):
        name = (row.get("name") or "").strip()
        category = (row.get("category") or "").strip()
        sku = (row.get("sku") or "").strip() or None
        if len(name) < 2 or len(category) < 2:
            errors.append(f"Row {idx}: name and category are required (min 2 chars)")
            continue
        try:
            cost = Decimal((row.get("purchase_price") or "0").strip())
            price = Decimal((row.get("selling_price") or "0").strip())
            qty = int((row.get("quantity") or "0").strip())
            min_stock = int((row.get("min_stock") or "5").strip())
            if cost < 0 or price < 0 or qty < 0 or min_stock < 0:
                raise ValueError("Negative values not allowed")
        except (InvalidOperation, ValueError):
            errors.append(f"Row {idx}: invalid numeric value for price or quantity")
            continue

        if sku and db.query(Product).filter(Product.shop_id == user.shop.id, Product.sku == sku).first():
            errors.append(f"Row {idx}: SKU '{sku}' already exists")
            continue

        prod = Product(
            shop_id=user.shop.id,
            name=name,
            category=category,
            sku=sku,
            purchase_price=cost,
            selling_price=price,
            quantity=qty,
            min_stock=min_stock,
            unit=(row.get("unit") or "pcs").strip() or "pcs",
            supplier_name=(row.get("supplier_name") or "").strip(),
            description=(row.get("description") or "").strip(),
            safety_stock=user.shop.default_safety_stock,
            lead_time_days=user.shop.default_lead_time_days,
            is_demo=False,
        )
        db.add(prod)
        db.flush()
        if qty > 0:
            db.add(StockMovement(
                shop_id=user.shop.id,
                product_id=prod.id,
                movement_type="purchase",
                quantity_change=qty,
                previous_quantity=0,
                new_quantity=qty,
                unit_cost=cost,
                reason="Imported via CSV",
            ))
        created_count += 1

    db.commit()
    return {"imported_count": created_count, "errors": errors}


@router.post("", response_model=ProductOut, status_code=status.HTTP_201_CREATED)
def create_product(payload: ProductCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    sku_clean = payload.sku.strip() if payload.sku else None
    if sku_clean and db.query(Product).filter(Product.shop_id == user.shop.id, Product.sku == sku_clean).first():
        raise HTTPException(status_code=409, detail="A product with this SKU already exists in your shop")

    data = payload.model_dump()
    data["sku"] = sku_clean
    product = Product(**data, shop_id=user.shop.id, is_demo=False)
    try:
        db.add(product)
        db.flush()
        if product.quantity > 0:
            db.add(StockMovement(
                shop_id=user.shop.id,
                product_id=product.id,
                movement_type="purchase",
                quantity_change=product.quantity,
                previous_quantity=0,
                new_quantity=product.quantity,
                unit_cost=product.purchase_price,
                reason="Initial product stock",
            ))
        db.commit()
        db.refresh(product)
        return product
    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Could not save product. Please try again.")


@router.get("/{product_id}", response_model=ProductOut)
def get_product(product_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    product = db.query(Product).filter(Product.id == product_id, Product.shop_id == user.shop.id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    return product


@router.put("/{product_id}", response_model=ProductOut)
def update_product(product_id: int, payload: ProductUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    product = db.query(Product).filter(Product.id == product_id, Product.shop_id == user.shop.id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    sku_clean = payload.sku.strip() if payload.sku else None
    if sku_clean and db.query(Product).filter(Product.shop_id == user.shop.id, Product.sku == sku_clean, Product.id != product_id).first():
        raise HTTPException(status_code=409, detail="Another product with this SKU already exists in your shop")

    for field, value in payload.model_dump().items():
        setattr(product, field, sku_clean if field == "sku" else value)
    db.commit()
    db.refresh(product)
    return product


@router.delete("/{product_id}")
def delete_product(product_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    product = db.query(Product).filter(Product.id == product_id, Product.shop_id == user.shop.id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    db.delete(product)
    db.commit()
    return {"deleted": True, "id": product_id}


@router.post("/{product_id}/discontinue", response_model=ProductOut)
def discontinue_product(
    product_id: int,
    discontinued: bool = Query(default=True),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    product = db.query(Product).filter(Product.id == product_id, Product.shop_id == user.shop.id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    product.is_discontinued = discontinued
    product.discontinued_at = utcnow_naive() if discontinued else None
    sync_inventory_alerts(db, user.shop)
    db.commit()
    db.refresh(product)
    return product
