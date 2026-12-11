from datetime import date, timedelta
from decimal import Decimal
from app.db.session import SessionLocal
from app.models import (
    CompetitorPrice,
    CompetitorStore,
    Customer,
    Expense,
    InventoryBatch,
    Invoice,
    InvoiceItem,
    Notification,
    Payment,
    PriceObservation,
    Product,
    Sale,
    SaleItem,
    Shop,
    StockMovement,
    Supplier,
    User,
)
from app.core.security import hash_password
from app.services.pricing_service import normalize_unit_price


DEMO_PRODUCTS = [
    ("Basmati Rice", "Grains", "RICE-001", 82, 98, 34, 10, "kg", "Sharma Wholesale", "Aged long-grain basmati rice"),
    ("Wheat Flour (Atta)", "Grains", "ATTA-001", 34, 42, 58, 15, "kg", "Annapurna Mills", "Whole wheat chakki atta"),
    ("Full Cream Milk", "Dairy", "MILK-001", 28, 32, 8, 12, "litre", "Saras Dairy", "Fresh pasteurized full cream milk"),
    ("White Bread", "Bakery", "BRD-001", 30, 38, 4, 8, "pack", "Jaipur Bakers", "Daily sliced sandwich bread"),
    ("Sunflower Oil", "Essentials", "OIL-001", 112, 132, 22, 8, "litre", "Kisan Agro", "Refined sunflower cooking oil"),
    ("Sugar", "Essentials", "SUG-001", 39, 46, 40, 10, "kg", "Sharma Wholesale", "Refined crystal white sugar"),
    ("Tata Tea Gold", "Beverages", "TEA-001", 245, 279, 13, 5, "pack", "Metro Distributors", "Rich aroma Assam tea leaves 500g"),
    ("Glucose Biscuits", "Snacks", "BIS-001", 8, 10, 76, 20, "pack", "Metro Distributors", "Classic tea-time glucose biscuits"),
    ("Toor Dal", "Pulses", "DAL-001", 118, 139, 19, 8, "kg", "Annapurna Mills", "Unpolished split pigeon peas"),
    ("Bathing Soap", "Personal Care", "SOAP-001", 28, 35, 31, 10, "bar", "Metro Distributors", "Moisturizing herbal bathing bar"),
    ("Detergent Powder", "Home Care", "DET-001", 92, 110, 3, 8, "kg", "Metro Distributors", "High-foam laundry detergent"),
    ("Groundnut Oil", "Essentials", "OIL-002", 145, 169, 16, 6, "litre", "Kisan Agro", "Cold-pressed groundnut oil"),
    ("Mustard Oil", "Essentials", "OIL-003", 132, 155, 18, 6, "litre", "Kisan Agro", "Pure kachi ghani mustard oil"),
    ("Moong Dal", "Pulses", "DAL-002", 104, 124, 24, 8, "kg", "Annapurna Mills", "Yellow split moong lentils"),
    ("Poha (Flattened Rice)", "Grains", "POHA-001", 44, 56, 20, 8, "kg", "Sharma Wholesale", "Thick Indori poha"),
    ("Curd (Dahi)", "Dairy", "CURD-001", 32, 40, 6, 10, "pack", "Saras Dairy", "Fresh set curd 400g cup"),
    ("Fresh Paneer", "Dairy", "PAN-001", 72, 92, 0, 6, "pack", "Saras Dairy", "Soft malai paneer 200g pack"),
    ("Desi Ghee", "Dairy", "GHEE-001", 520, 595, 9, 4, "litre", "Saras Dairy", "Pure cow desi ghee"),
    ("Turmeric Powder", "Spices", "SPICE-001", 48, 64, 22, 8, "pack", "Jaipur Spice Co", "Haldi powder 200g pack"),
    ("Red Chilli Powder", "Spices", "SPICE-002", 56, 72, 14, 8, "pack", "Jaipur Spice Co", "Kashmiri mirch 200g pack"),
    ("Rock Salt (Sendha)", "Essentials", "SALT-001", 22, 30, 28, 10, "kg", "Sharma Wholesale", "Natural pink rock salt"),
    ("Instant Noodles", "Snacks", "NOOD-001", 11, 14, 48, 15, "pack", "Metro Distributors", "Masala instant noodles single pack"),
]

DEMO_COMPETITORS = [
    ("Gupta General Store", "Grocery & Kirana", "Malviya Nagar", "Jaipur", "302017", "9829011101", True),
    ("Mahalaxmi Supermart", "Supermarket", "Vaishali Nagar", "Jaipur", "302021", "9829011102", True),
    ("Bansal Kirana Kendra", "Grocery & Kirana", "Mansarovar", "Jaipur", "302020", "9829011103", True),
    ("Jaipur Fresh Mart", "Grocery & Dairy", "C-Scheme", "Jaipur", "302001", "9829011104", False),
    ("Saini Provision Store", "General Store", "Tonk Road", "Jaipur", "302018", "9829011105", True),
]

DEMO_CUSTOMERS = [
    ("Amit Kumar", "9876543210", "amit@example.com", "Sector 4, Malviya Nagar, Jaipur", "Regular monthly grocery buyer"),
    ("Priya Verma", "9876543211", "priya@example.com", "18 Tonk Road, Jaipur", "Prefers UPI payments"),
    ("Rajesh Sharma", "9876543212", "", "Mansarovar Extension, Jaipur", "Bulk grain orders"),
    ("Sunita Devi", "9876543213", "", "Bapu Nagar, Jaipur", "Weekly dairy and staples"),
    ("Vikram Singh", "9876543214", "vikram@example.com", "Raja Park, Jaipur", "Tea stall supplier account"),
]


def seed_demo_data():
    db = SessionLocal()
    try:
        email = "demo@dukaansathi.ai"
        user = db.query(User).filter(User.email == email).first()
        if not user:
            user = User(
                owner_name="Demo Shopkeeper",
                email=email,
                hashed_password=hash_password("Demo@123"),
                phone="9000000000",
            )
            user.shop = Shop(
                name="Sharma General Store (Demo)",
                category="Grocery & Kirana",
                address="12 Market Road",
                city="Jaipur",
                phone="9000000000",
                description="Neighbourhood kirana & daily essentials store (Demo Workspace).",
                currency="INR",
            )
            db.add(user)
            db.flush()

        shop = user.shop
        existing_products = {p.name: p for p in db.query(Product).filter(Product.shop_id == shop.id).all()}
        for name, category, sku, cost, price, qty, minimum, unit, supplier, desc in DEMO_PRODUCTS:
            if name not in existing_products:
                prod = Product(
                    shop_id=shop.id,
                    name=name,
                    category=category,
                    sku=sku,
                    purchase_price=Decimal(str(cost)),
                    selling_price=Decimal(str(price)),
                    quantity=qty,
                    min_stock=minimum,
                    unit=unit,
                    supplier_name=supplier,
                    description=desc,
                    safety_stock=max(3, minimum // 2),
                    lead_time_days=3,
                    is_demo=True,
                )
                db.add(prod)
                db.flush()
                existing_products[name] = prod

        # Suppliers
        if db.query(Supplier).filter(Supplier.shop_id == shop.id).count() == 0:
            for sname, lead in [("Sharma Wholesale", 2), ("Saras Dairy", 1), ("Annapurna Mills", 3), ("Kisan Agro", 4), ("Metro Distributors", 3)]:
                db.add(Supplier(shop_id=shop.id, name=sname, lead_time_days=lead, is_demo=True))

        # Customers
        customers = db.query(Customer).filter(Customer.shop_id == shop.id).all()
        if not customers:
            for cname, phone, cemail, addr, notes in DEMO_CUSTOMERS:
                c = Customer(shop_id=shop.id, name=cname, phone=phone, email=cemail, address=addr, notes=notes, is_demo=True)
                db.add(c)
                customers.append(c)
            db.flush()

        today = date.today()

        # Competitor stores & observations
        stores = db.query(CompetitorStore).filter(CompetitorStore.shop_id == shop.id).all()
        if not stores:
            for sname, cat, loc, city, pincode, contact, verified in DEMO_COMPETITORS:
                st = CompetitorStore(shop_id=shop.id, name=sname, category=cat, location=loc, city=city, pincode=pincode, contact=contact, is_verified=verified, is_demo=True)
                db.add(st)
                stores.append(st)
            db.flush()
        else:
            pin_map = {s[0]: s[4] for s in DEMO_COMPETITORS}
            for st in stores:
                if not st.pincode and st.name in pin_map:
                    st.pincode = pin_map[st.name]

        if db.query(CompetitorPrice).filter(CompetitorPrice.shop_id == shop.id).count() == 0 and stores:
            obs_specs = [
                ("Basmati Rice", 0, "India Gate", "Classic", 1, "kg", 92, 2, True),
                ("Basmati Rice", 1, "India Gate", "Classic", 500, "g", 48, 3, True),
                ("Basmati Rice", 2, "India Gate", "Classic", 1, "kg", 95, 5, True),
                ("Wheat Flour (Atta)", 0, "Aashirvaad", "Whole Wheat", 1, "kg", 41, 1, True),
                ("Wheat Flour (Atta)", 1, "Aashirvaad", "Whole Wheat", 5, "kg", 200, 4, True),
                ("Sunflower Oil", 0, "Fortune", "Refined", 1, "litre", 128, 2, True),
                ("Sunflower Oil", 2, "Fortune", "Refined", 500, "ml", 65, 6, False),
                ("Sunflower Oil", 3, "Fortune", "Refined", 1, "litre", 126, 18, False),
                ("Sugar", 0, "Local", "Standard", 1, "kg", 44, 2, True),
                ("Sugar", 4, "Local", "Standard", 500, "g", 23, 3, True),
                ("Toor Dal", 1, "Tata Sampann", "Unpolished", 1, "kg", 142, 4, True),
                ("Toor Dal", 2, "Tata Sampann", "Unpolished", 1, "kg", 136, 7, True),
                ("Full Cream Milk", 0, "Saras", "Fresh", 500, "ml", 16, 1, True),
                ("Full Cream Milk", 3, "Saras", "Fresh", 1, "litre", 31, 2, True),
            ]
            for pname, s_idx, brand, grade, pqty, punit, oprice, days_ago, verified in obs_specs:
                prod = existing_products.get(pname)
                store = stores[s_idx % len(stores)]
                if not prod:
                    continue
                norm_p, norm_u = normalize_unit_price(Decimal(str(oprice)), Decimal(str(pqty)), punit)
                odate = today - timedelta(days=days_ago)
                cp = CompetitorPrice(
                    shop_id=shop.id,
                    product_id=prod.id,
                    competitor_id=store.id,
                    brand=brand,
                    quality_grade=grade,
                    pack_quantity=Decimal(str(pqty)),
                    pack_unit=punit,
                    observed_price=Decimal(str(oprice)),
                    normalized_unit_price=norm_p,
                    normalized_base_unit=norm_u,
                    observation_date=odate,
                    source="Manually observed",
                    is_verified=verified,
                    is_demo=True,
                )
                db.add(cp)
                db.flush()
                db.add(PriceObservation(
                    shop_id=shop.id,
                    product_id=prod.id,
                    competitor_id=store.id,
                    competitor_price_id=cp.id,
                    brand=brand,
                    quality_grade=grade,
                    pack_quantity=Decimal(str(pqty)),
                    pack_unit=punit,
                    observed_price=Decimal(str(oprice)),
                    normalized_unit_price=norm_p,
                    normalized_base_unit=norm_u,
                    observation_date=odate,
                    source="Manually observed",
                    is_verified=verified,
                    is_demo=True,
                ))

        # Inventory batches for expiry monitor
        if db.query(InventoryBatch).filter(InventoryBatch.shop_id == shop.id).count() == 0:
            batch_specs = [
                ("White Bread", "BRD-B01", 2, -1, 4),
                ("Full Cream Milk", "MLK-B11", 5, 2, 3),
                ("Curd (Dahi)", "CRD-B04", 6, 3, 5),
                ("White Bread", "BRD-B02", 2, 5, 2),
                ("Full Cream Milk", "MLK-B12", 3, 6, 3),
                ("Glucose Biscuits", "BIS-B09", 36, 22, 15),
                ("Instant Noodles", "NOD-B03", 24, 28, 12),
                ("Basmati Rice", "RCE-B01", 20, 120, 30),
                ("Toor Dal", "DAL-B01", 19, 150, 25),
                ("Desi Ghee", "GHE-B02", 9, 95, 20),
            ]
            for pname, bnum, qty, exp_offset, pur_offset in batch_specs:
                prod = existing_products.get(pname)
                if not prod:
                    continue
                db.add(InventoryBatch(
                    shop_id=shop.id,
                    product_id=prod.id,
                    batch_number=bnum,
                    quantity=qty,
                    initial_quantity=qty,
                    manufacturing_date=today - timedelta(days=pur_offset + 5),
                    purchase_date=today - timedelta(days=pur_offset),
                    expiry_date=today + timedelta(days=exp_offset),
                    purchase_price=prod.purchase_price,
                    is_demo=True,
                ))

        # Historical Sales (18 days of realistic demo sales for ML forecasting & analytics)
        if db.query(Sale).filter(Sale.shop_id == shop.id).count() == 0:
            sale_schedule = [
                (17, 0, "UPI", [("Basmati Rice", 3), ("Toor Dal", 2), ("Sugar", 2)]),
                (16, 1, "Cash", [("Wheat Flour (Atta)", 5), ("Full Cream Milk", 4), ("Glucose Biscuits", 6)]),
                (15, 2, "UPI", [("Sunflower Oil", 2), ("White Bread", 3), ("Tata Tea Gold", 1)]),
                (14, 0, "Card", [("Basmati Rice", 4), ("Bathing Soap", 4), ("Detergent Powder", 2)]),
                (13, 3, "Cash", [("Full Cream Milk", 5), ("Curd (Dahi)", 3), ("Sugar", 3)]),
                (12, 4, "UPI", [("Tata Tea Gold", 3), ("Sugar", 5), ("Full Cream Milk", 6)]),
                (11, 1, "UPI", [("Wheat Flour (Atta)", 4), ("Groundnut Oil", 2), ("Turmeric Powder", 2)]),
                (10, 2, "Cash", [("Basmati Rice", 2), ("Moong Dal", 2), ("Instant Noodles", 5)]),
                (9, 0, "UPI", [("Sunflower Oil", 3), ("Toor Dal", 3), ("Rock Salt (Sendha)", 2)]),
                (8, 3, "Cash", [("Full Cream Milk", 4), ("White Bread", 4), ("Glucose Biscuits", 8)]),
                (7, 4, "Bank transfer", [("Tata Tea Gold", 2), ("Sugar", 4), ("Basmati Rice", 5)]),
                (6, 1, "UPI", [("Wheat Flour (Atta)", 6), ("Mustard Oil", 2), ("Red Chilli Powder", 2)]),
                (5, 2, "Cash", [("Poha (Flattened Rice)", 3), ("Full Cream Milk", 5), ("Bathing Soap", 3)]),
                (4, 0, "UPI", [("Basmati Rice", 3), ("Sunflower Oil", 2), ("Desi Ghee", 1)]),
                (3, 3, "Cash", [("Full Cream Milk", 4), ("Curd (Dahi)", 4), ("Glucose Biscuits", 5)]),
                (2, 1, "UPI", [("Wheat Flour (Atta)", 5), ("Toor Dal", 2), ("Instant Noodles", 6)]),
                (1, 4, "UPI", [("Basmati Rice", 4), ("Tata Tea Gold", 2), ("Sugar", 3)]),
                (0, 0, "UPI", [("Full Cream Milk", 3), ("White Bread", 2), ("Sunflower Oil", 1)]),
            ]
            for idx, (days_ago, cust_idx, pmethod, items) in enumerate(sale_schedule, start=1):
                sdate = today - timedelta(days=days_ago)
                cust = customers[cust_idx % len(customers)] if customers else None
                subtotal = Decimal("0.00")
                total_cogs = Decimal("0.00")
                sale_items = []
                for pname, qty in items:
                    prod = existing_products.get(pname)
                    if not prod:
                        continue
                    ltotal = (prod.selling_price * qty).quantize(Decimal("0.01"))
                    lcogs = (prod.purchase_price * qty).quantize(Decimal("0.01"))
                    subtotal += ltotal
                    total_cogs += lcogs
                    sale_items.append(SaleItem(
                        product_id=prod.id,
                        product_name=prod.name,
                        unit=prod.unit,
                        quantity=qty,
                        unit_price=prod.selling_price,
                        unit_cost=prod.purchase_price,
                        line_total=ltotal,
                        line_cogs=lcogs,
                    ))
                discount = Decimal("10.00") if idx % 4 == 0 else Decimal("0.00")
                total_amt = max(Decimal("0.00"), subtotal - discount)
                sale = Sale(
                    shop_id=shop.id,
                    customer_id=cust.id if cust else None,
                    customer_name=cust.name if cust else "Walk-in Customer",
                    sale_number=f"SAL-DEMO-{idx:03d}",
                    sale_date=sdate,
                    subtotal=subtotal,
                    discount=discount,
                    tax_amount=Decimal("0.00"),
                    total_amount=total_amt,
                    total_cogs=total_cogs,
                    gross_profit=total_amt - total_cogs,
                    payment_method=pmethod,
                    status="completed",
                    notes="Sample demo sale",
                    is_demo=True,
                )
                sale.items = sale_items
                db.add(sale)

        # Stock movements sample
        if db.query(StockMovement).filter(StockMovement.shop_id == shop.id).count() == 0:
            for pname in ("Basmati Rice", "Wheat Flour (Atta)", "Full Cream Milk", "White Bread"):
                prod = existing_products.get(pname)
                if prod:
                    db.add(StockMovement(
                        shop_id=shop.id,
                        product_id=prod.id,
                        movement_type="purchase",
                        quantity_change=prod.quantity,
                        previous_quantity=0,
                        new_quantity=prod.quantity,
                        unit_cost=prod.purchase_price,
                        reason="Demo opening stock",
                    ))

        # Expenses
        if db.query(Expense).filter(Expense.shop_id == shop.id).count() == 0:
            expense_specs = [
                ("Rent", "Monthly shop rent", 9500, 10, "Bank transfer", True, True, None),
                ("Electricity", "Shop electricity bill", 2450, 7, "UPI", False, True, None),
                ("Staff salaries", "Helper monthly salary", 6500, 5, "Cash", False, True, None),
                ("Packaging", "Carry bags & packing tape", 680, 3, "Cash", False, True, None),
                ("Transportation", "Wholesale mandi auto freight", 420, 2, "UPI", False, True, None),
                ("Maintenance", "Refrigerator servicing", 850, 1, "UPI", False, True, None),
                ("Electricity", "Upcoming December power bill", 2600, 0, "UPI", False, False, today + timedelta(days=5)),
            ]
            for cat, desc, amt, days_ago, pmethod, rec, paid, due in expense_specs:
                db.add(Expense(
                    shop_id=shop.id,
                    category=cat,
                    description=desc,
                    amount=Decimal(str(amt)),
                    expense_date=today - timedelta(days=days_ago),
                    payment_method=pmethod,
                    notes="Demo operating expense",
                    is_recurring_bill=rec,
                    is_paid=paid,
                    due_date=due,
                    is_demo=True,
                ))

        # Invoices & Payments
        if db.query(Invoice).filter(Invoice.shop_id == shop.id).count() == 0 and customers:
            inv_specs = [
                ("INV-DEMO-001", 0, -10, -3, [("Basmati Rice", 5), ("Sunflower Oil", 3)], 886, "paid"),
                ("INV-DEMO-002", 1, -6, 4, [("Wheat Flour (Atta)", 10), ("Toor Dal", 4)], 500, "partial"),
                ("INV-DEMO-003", 2, -2, 8, [("Desi Ghee", 2), ("Tata Tea Gold", 2)], 0, "unpaid"),
                ("INV-DEMO-004", 4, -14, -4, [("Sugar", 10), ("Tata Tea Gold", 3)], 400, "overdue"),
            ]
            for inv_num, c_idx, idays, ddays, items, paid_amt, status_val in inv_specs:
                cust = customers[c_idx % len(customers)]
                subtotal = Decimal("0.00")
                inv_items = []
                for pname, qty in items:
                    prod = existing_products.get(pname)
                    if not prod:
                        continue
                    lt = (prod.selling_price * qty).quantize(Decimal("0.01"))
                    subtotal += lt
                    inv_items.append(InvoiceItem(
                        product_id=prod.id,
                        product_name=prod.name,
                        unit=prod.unit,
                        quantity=qty,
                        unit_price=prod.selling_price,
                        line_total=lt,
                    ))
                actual_paid = subtotal if status_val == "paid" else Decimal(str(paid_amt))
                inv = Invoice(
                    shop_id=shop.id,
                    customer_id=cust.id,
                    customer_name=cust.name,
                    invoice_number=inv_num,
                    invoice_date=today + timedelta(days=idays),
                    due_date=today + timedelta(days=ddays),
                    subtotal=subtotal,
                    discount=Decimal("0.00"),
                    tax_rate=Decimal("0.00"),
                    tax_amount=Decimal("0.00"),
                    total_amount=subtotal,
                    amount_paid=actual_paid,
                    status=status_val,
                    notes="Demo customer invoice",
                    is_demo=True,
                )
                inv.items = inv_items
                db.add(inv)
                db.flush()
                if actual_paid > 0:
                    db.add(Payment(
                        shop_id=shop.id,
                        invoice_id=inv.id,
                        amount=actual_paid,
                        payment_date=today + timedelta(days=idays),
                        payment_method="UPI",
                        reference_number=f"UPI-{inv_num}",
                        notes="Demo payment",
                        is_demo=True,
                    ))

        # Initial Notification
        if db.query(Notification).filter(Notification.shop_id == shop.id).count() == 0:
            db.add(Notification(
                shop_id=shop.id,
                category="system",
                severity="info",
                title="Welcome to DukaanSathi AI",
                message="Demo workspace loaded with sample products, sales, invoices, batches, and competitor prices.",
                link_path="/",
            ))

        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    from app.db.migrate import init_and_migrate_db

    init_and_migrate_db()
    seed_demo_data()
    print("Database initialized and demo data seeded.")
