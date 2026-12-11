from datetime import date, timedelta


def register(client, email="owner@example.com"):
    return client.post("/api/auth/register", json={
        "owner_name": "Test Owner",
        "email": email,
        "password": "StrongPass123",
        "shop_name": "Test Kirana",
        "shop_category": "Grocery & Kirana",
        "shop_address": "Main Road",
        "city": "Jaipur",
        "phone": "9876543210",
    })


def auth_headers(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def test_health(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_register_login_me_and_product_crud(client):
    created = register(client)
    assert created.status_code == 201, created.text
    token = created.json()["access_token"]
    headers = auth_headers(token)

    assert client.get("/api/auth/me", headers=headers).status_code == 200

    # Create product
    p = client.post("/api/products", headers=headers, json={
        "name": "Demo Rice",
        "category": "Grains",
        "sku": "R-1",
        "purchase_price": "50.00",
        "selling_price": "65.00",
        "quantity": 20,
        "min_stock": 5,
        "unit": "kg",
        "supplier_name": "Supplier",
        "description": "Long grain",
    })
    assert p.status_code == 201, p.text
    pid = p.json()["id"]

    # Edit product
    upd = client.put(f"/api/products/{pid}", headers=headers, json={
        "name": "Premium Basmati Rice",
        "category": "Grains",
        "sku": "R-1",
        "purchase_price": "52.00",
        "selling_price": "68.00",
        "min_stock": 6,
        "unit": "kg",
        "supplier_name": "Supplier A",
        "description": "Aged rice",
        "safety_stock": 5,
        "lead_time_days": 3,
    })
    assert upd.status_code == 200
    assert upd.json()["name"] == "Premium Basmati Rice"

    # Purchase stock & prevent negative stock
    adj_in = client.post("/api/inventory/adjust", headers=headers, json={
        "product_id": pid,
        "movement_type": "purchase",
        "quantity": 10,
        "unit_cost": "52.00",
        "reason": "New stock arrival",
    })
    assert adj_in.status_code == 200
    assert adj_in.json()["new_quantity"] == 30

    neg = client.post("/api/inventory/adjust", headers=headers, json={
        "product_id": pid,
        "movement_type": "damage",
        "quantity": 999,
        "reason": "Too high",
    })
    assert neg.status_code == 400

    # Delete product
    p2 = client.post("/api/products", headers=headers, json={
        "name": "Temp Item", "category": "Other", "purchase_price": "10", "selling_price": "15", "quantity": 5
    }).json()
    assert client.delete(f"/api/products/{p2['id']}", headers=headers).status_code == 200
    assert client.get(f"/api/products/{p2['id']}", headers=headers).status_code == 404


def test_sales_expenses_customers_invoices_and_pdf(client):
    token = register(client).json()["access_token"]
    headers = auth_headers(token)

    prod = client.post("/api/products", headers=headers, json={
        "name": "Toor Dal", "category": "Pulses", "purchase_price": "100.00", "selling_price": "130.00", "quantity": 25, "min_stock": 5, "unit": "kg"
    }).json()

    cust = client.post("/api/customers", headers=headers, json={
        "name": "Amit Kumar", "phone": "9876543210", "address": "Jaipur", "notes": "Regular"
    })
    assert cust.status_code == 201
    cid = cust.json()["id"]

    # Record sale and verify automatic stock reduction
    sale = client.post("/api/sales", headers=headers, json={
        "sale_date": date.today().isoformat(),
        "customer_id": cid,
        "discount": "10.00",
        "tax_amount": "0.00",
        "payment_method": "UPI",
        "items": [{"product_id": prod["id"], "quantity": 4}],
    })
    assert sale.status_code == 201, sale.text
    assert float(sale.json()["total_amount"]) == 510.0
    assert float(sale.json()["gross_profit"]) == 110.0
    assert client.get(f"/api/products/{prod['id']}", headers=headers).json()["quantity"] == 21

    # Cancel sale and verify stock reversal
    cancel = client.post(f"/api/sales/{sale.json()['id']}/cancel", headers=headers)
    assert cancel.status_code == 200
    assert cancel.json()["status"] == "cancelled"
    assert client.get(f"/api/products/{prod['id']}", headers=headers).json()["quantity"] == 25

    # Record new active sale
    sale2 = client.post("/api/sales", headers=headers, json={
        "sale_date": date.today().isoformat(),
        "customer_id": cid,
        "payment_method": "Cash",
        "items": [{"product_id": prod["id"], "quantity": 5}],
    })
    assert sale2.status_code == 201

    # Record expense
    exp = client.post("/api/expenses", headers=headers, json={
        "category": "Electricity",
        "description": "December bill",
        "amount": "500.00",
        "expense_date": date.today().isoformat(),
        "payment_method": "UPI",
    })
    assert exp.status_code == 201

    # Invoice + partial payment + overpayment guard + PDF
    inv = client.post("/api/invoices", headers=headers, json={
        "customer_id": cid,
        "invoice_date": date.today().isoformat(),
        "due_date": (date.today() + timedelta(days=7)).isoformat(),
        "discount": "0.00",
        "tax_rate": "0.00",
        "items": [{"product_id": prod["id"], "quantity": 4}],
    })
    assert inv.status_code == 201, inv.text
    inv_id = inv.json()["id"]
    assert float(inv.json()["total_amount"]) == 520.0

    pay1 = client.post(f"/api/invoices/{inv_id}/payments", headers=headers, json={
        "amount": "200.00", "payment_date": date.today().isoformat(), "payment_method": "UPI"
    })
    assert pay1.status_code == 200
    assert pay1.json()["status"] == "partial"
    assert float(pay1.json()["outstanding_balance"]) == 320.0

    overpay = client.post(f"/api/invoices/{inv_id}/payments", headers=headers, json={
        "amount": "400.00", "payment_date": date.today().isoformat(), "payment_method": "Cash"
    })
    assert overpay.status_code == 400

    pdf = client.get(f"/api/invoices/{inv_id}/pdf", headers=headers)
    assert pdf.status_code == 200
    assert pdf.headers["content-type"] == "application/pdf"
    assert pdf.content.startswith(b"%PDF")

    rem = client.get(f"/api/invoices/{inv_id}/reminder", headers=headers)
    assert rem.status_code == 200
    assert "320.00" in rem.json()["message"]


def test_competitor_prices_expiry_ai_and_reports(client):
    token = register(client).json()["access_token"]
    headers = auth_headers(token)

    prod = client.post("/api/products", headers=headers, json={
        "name": "Basmati Rice", "category": "Grains", "purchase_price": "70.00", "selling_price": "95.00", "quantity": 12, "min_stock": 15, "unit": "kg"
    }).json()

    # Competitor store & normalized 500g observation
    comp = client.post("/api/competitors", headers=headers, json={
        "name": "Gupta General Store", "location": "Malviya Nagar", "city": "Jaipur", "is_verified": True
    }).json()
    obs = client.post("/api/prices/observations", headers=headers, json={
        "product_id": prod["id"],
        "competitor_id": comp["id"],
        "brand": "India Gate",
        "quality_grade": "Classic",
        "pack_quantity": "500",
        "pack_unit": "g",
        "observed_price": "44.00",
        "observation_date": date.today().isoformat(),
        "is_verified": True,
    })
    assert obs.status_code == 201, obs.text
    assert float(obs.json()["normalized_unit_price"]) == 88.0
    assert obs.json()["normalized_base_unit"] == "kg"

    cmp_res = client.get(f"/api/prices/compare/{prod['id']}", headers=headers)
    assert cmp_res.status_code == 200
    assert cmp_res.json()["recommendation"]["status"] == "above_market"

    # Expiry batch
    batch = client.post("/api/expiry/batches", headers=headers, json={
        "product_id": prod["id"],
        "batch_number": "B-EXP-1",
        "quantity": 4,
        "purchase_date": (date.today() - timedelta(days=10)).isoformat(),
        "expiry_date": (date.today() + timedelta(days=2)).isoformat(),
        "purchase_price": "70.00",
    })
    assert batch.status_code == 201
    alerts = client.get("/api/expiry/alerts", headers=headers).json()
    assert alerts["summary"]["expiring_3d_count"] == 1

    # AI assistant & forecasting
    ai = client.post("/api/assistant/query", headers=headers, json={"question": "Which products are running low?"})
    assert ai.status_code == 200
    assert "Basmati Rice" in ai.json()["answer"]

    forecast = client.get(f"/api/ai/demand-forecast/{prod['id']}", headers=headers)
    assert forecast.status_code == 200
    assert forecast.json()["sufficient_data"] is False

    # Reports CSV
    csv_rep = client.get("/api/reports/inventory?format=csv", headers=headers)
    assert csv_rep.status_code == 200
    assert "Basmati Rice" in csv_rep.text

    # Cashflow summary
    cf = client.get("/api/cashflow/summary", headers=headers)
    assert cf.status_code == 200


def test_duplicate_registration_and_shop_isolation(client):
    assert register(client).status_code == 201
    assert register(client).status_code == 409
    assert client.get("/api/products").status_code == 401

    first = register(client, "one@example.com").json()["access_token"]
    second = register(client, "two@example.com").json()["access_token"]

    p = client.post("/api/products", headers=auth_headers(first), json={
        "name": "Private item", "category": "Other", "purchase_price": 1, "selling_price": 2, "quantity": 10
    }).json()
    client.post("/api/customers", headers=auth_headers(first), json={"name": "Private Customer"})

    assert client.get("/api/products", headers=auth_headers(second)).json() == []
    assert client.get(f"/api/products/{p['id']}", headers=auth_headers(second)).status_code == 404
    assert client.get("/api/customers", headers=auth_headers(second)).json() == []


def test_enhancements_demand_chatbot_insights_location_and_reminders(client):
    token = register(client, "enhanced@example.com").json()["access_token"]
    headers = auth_headers(token)

    # Create high-demand low-stock product & low-demand product
    p_fast = client.post("/api/products", headers=headers, json={
        "name": "Fast Milk", "category": "Dairy", "purchase_price": "25.00", "selling_price": "32.00", "quantity": 10, "min_stock": 8, "unit": "litre"
    }).json()
    p_slow = client.post("/api/products", headers=headers, json={
        "name": "Slow Spice", "category": "Spices", "purchase_price": "40.00", "selling_price": "55.00", "quantity": 15, "min_stock": 5, "unit": "pack"
    }).json()

    cust = client.post("/api/customers", headers=headers, json={"name": "Rahul Sharma", "phone": "9876500000"}).json()

    # Record a sale of 8 Fast Milk -> leaves 2 (<= min_stock 8)
    s = client.post("/api/sales", headers=headers, json={
        "sale_date": date.today().isoformat(),
        "customer_id": cust["id"],
        "payment_method": "UPI",
        "items": [{"product_id": p_fast["id"], "quantity": 8}],
    })
    assert s.status_code == 201

    # Demand analysis & high-demand low-stock alert
    dem = client.get("/api/inventory/demand-analysis", headers=headers).json()
    assert any(x["product_id"] == p_fast["id"] and x["is_high_demand_low_stock"] for x in dem["high_demand_low_stock"])
    assert any(x["product_id"] == p_slow["id"] for x in dem["low_demand"])

    alerts = client.get("/api/inventory/alerts", headers=headers).json()
    assert len(alerts["notifications"]) >= 1
    aid = alerts["notifications"][0]["id"]
    assert client.post(f"/api/inventory/alerts/{aid}/resolve", headers=headers).status_code == 200

    # Discontinue low-demand product preserving historical sales
    disc = client.post(f"/api/products/{p_slow['id']}/discontinue", headers=headers)
    assert disc.status_code == 200
    assert disc.json()["is_discontinued"] is True

    # Restricted Product Assistant: allowed & unrelated refusal
    pa_ok = client.post("/api/product-assistant/query", headers=headers, json={"question": "How many units of Fast Milk were sold this month?"})
    assert pa_ok.status_code == 200
    assert "8" in pa_ok.json()["answer"]

    pa_refuse = client.post("/api/product-assistant/query", headers=headers, json={"question": "Tell me a funny joke about cricket"})
    assert pa_refuse.status_code == 200
    assert pa_refuse.json()["answer"] == "I can only help with your shop's products, inventory, sales, and demand-related information."

    # Sales insights
    tc = client.get("/api/sales/top-customers?period=30d", headers=headers).json()
    assert tc["highest_purchasing_customer"]["customer_name"] == "Rahul Sharma"
    bs = client.get("/api/sales/best-selling-products?period=30d", headers=headers).json()
    assert bs["most_popular_product"]["product_name"] == "Fast Milk"
    assert client.get("/api/sales/product-trends", headers=headers).status_code == 200

    # Location-based price comparison
    store = client.post("/api/competitors", headers=headers, json={
        "name": "Local Mart", "location": "Malviya Nagar", "city": "Jaipur", "pincode": "302017", "is_verified": True
    }).json()
    client.post("/api/prices/observations", headers=headers, json={
        "product_id": p_fast["id"], "competitor_id": store["id"], "pack_quantity": "1", "pack_unit": "litre", "observed_price": "30.00", "observation_date": date.today().isoformat(), "is_verified": True
    })
    assert len(client.get("/api/prices/search?q=Milk", headers=headers).json()) == 1
    assert "Jaipur" in client.get("/api/prices/locations", headers=headers).json()["cities"]
    cmp_ok = client.get(f"/api/prices/compare?product_id={p_fast['id']}&city=Jaipur", headers=headers).json()
    assert len(cmp_ok["observations"]) == 1
    cmp_empty = client.get(f"/api/prices/compare?product_id={p_fast['id']}&city=Mumbai", headers=headers).json()
    assert cmp_empty["empty_location_message"] == "No verified prices available for this location."

    # Expiry upcoming + resolve
    batch = client.post("/api/expiry/batches", headers=headers, json={
        "product_id": p_fast["id"], "batch_number": "FM-1", "quantity": 2, "purchase_date": date.today().isoformat(), "expiry_date": (date.today() + timedelta(days=2)).isoformat(), "purchase_price": "25.00"
    }).json()
    assert len(client.get("/api/expiry/upcoming", headers=headers).json()["upcoming"]) == 1
    assert client.post(f"/api/expiry/alerts/{batch['id']}/resolve", headers=headers).status_code == 200

    # Invoice payment reminders & follow-up
    inv = client.post("/api/invoices", headers=headers, json={
        "customer_id": cust["id"], "invoice_date": date.today().isoformat(), "due_date": (date.today() + timedelta(days=2)).isoformat(),
        "items": [{"product_id": p_fast["id"], "quantity": 2}]
    }).json()
    rems = client.get("/api/invoices/payment-reminders", headers=headers).json()["reminders"]
    assert len(rems) == 1
    fu1 = client.post(f"/api/invoices/{inv['id']}/follow-up", headers=headers).json()
    assert fu1["duplicate_prevented"] is False
    fu2 = client.post(f"/api/invoices/{inv['id']}/follow-up", headers=headers).json()
    assert fu2["duplicate_prevented"] is True
    assert len(client.get(f"/api/invoices/{inv['id']}/follow-up-history", headers=headers).json()) == 1
