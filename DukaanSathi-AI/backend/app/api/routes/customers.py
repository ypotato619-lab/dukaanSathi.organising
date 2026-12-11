from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload
from app.db.session import get_db
from app.models import Customer, Invoice, Sale, User
from app.schemas.sales import CustomerCreate, CustomerOut, CustomerUpdate
from app.api.deps import get_current_user

router = APIRouter(prefix="/customers", tags=["Customers"])


@router.get("", response_model=list[CustomerOut])
def list_customers(search: str | None = Query(default=None, max_length=100), db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    customers = db.query(Customer).filter(Customer.shop_id == user.shop.id).order_by(Customer.name.asc()).all()
    if search:
        s = search.strip().lower()
        customers = [c for c in customers if s in c.name.lower() or s in c.phone.lower() or s in c.address.lower()]
    return customers


@router.post("", response_model=CustomerOut, status_code=status.HTTP_201_CREATED)
def create_customer(payload: CustomerCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    customer = Customer(**payload.model_dump(), shop_id=user.shop.id, is_demo=False)
    db.add(customer)
    db.commit()
    db.refresh(customer)
    return customer


@router.get("/{customer_id}")
def get_customer_detail(customer_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    customer = db.query(Customer).filter(Customer.id == customer_id, Customer.shop_id == user.shop.id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")

    sales = (
        db.query(Sale)
        .options(joinedload(Sale.items))
        .filter(Sale.shop_id == user.shop.id, Sale.customer_id == customer.id)
        .order_by(Sale.sale_date.desc())
        .all()
    )
    invoices = (
        db.query(Invoice)
        .filter(Invoice.shop_id == user.shop.id, Invoice.customer_id == customer.id)
        .order_by(Invoice.invoice_date.desc())
        .all()
    )
    outstanding = round(sum(max(0.0, float(inv.total_amount) - float(inv.amount_paid)) for inv in invoices), 2)
    total_spent = round(sum(float(s.total_amount) for s in sales if s.status == "completed"), 2)

    return {
        "customer": CustomerOut.model_validate(customer),
        "total_spent": total_spent,
        "outstanding_balance": outstanding,
        "sales": [
            {"id": s.id, "sale_number": s.sale_number, "sale_date": s.sale_date, "total_amount": float(s.total_amount), "payment_method": s.payment_method, "status": s.status}
            for s in sales
        ],
        "invoices": [
            {
                "id": inv.id,
                "invoice_number": inv.invoice_number,
                "invoice_date": inv.invoice_date,
                "due_date": inv.due_date,
                "total_amount": float(inv.total_amount),
                "amount_paid": float(inv.amount_paid),
                "outstanding_balance": round(max(0.0, float(inv.total_amount) - float(inv.amount_paid)), 2),
                "status": inv.status,
            }
            for inv in invoices
        ],
    }


@router.put("/{customer_id}", response_model=CustomerOut)
def update_customer(customer_id: int, payload: CustomerUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    customer = db.query(Customer).filter(Customer.id == customer_id, Customer.shop_id == user.shop.id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    for k, v in payload.model_dump().items():
        setattr(customer, k, v)
    db.commit()
    db.refresh(customer)
    return customer


@router.delete("/{customer_id}")
def delete_customer(customer_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    customer = db.query(Customer).filter(Customer.id == customer_id, Customer.shop_id == user.shop.id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    db.delete(customer)
    db.commit()
    return {"deleted": True, "id": customer_id}
