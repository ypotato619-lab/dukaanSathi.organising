from datetime import date, timedelta
from decimal import Decimal
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from sqlalchemy.orm import Session, joinedload
from app.db.session import get_db
from app.db.time_utils import utcnow_naive
from app.models import Customer, Invoice, InvoiceFollowUp, InvoiceItem, Payment, Product, User
from app.schemas.finance import InvoiceCreate, InvoiceOut, PaymentCreate
from app.api.deps import get_current_user
from app.services.pdf_service import generate_invoice_pdf

router = APIRouter(prefix="/invoices", tags=["Invoices"])


def _determine_reminder_stage(due_date: date) -> tuple[str, date | None]:
    days_diff = (date.today() - due_date).days
    if days_diff >= 7:
        return "7_days_after", None
    if days_diff >= 3:
        return "3_days_after", due_date + timedelta(days=7)
    if days_diff >= 0:
        return "on_due_date", due_date + timedelta(days=3)
    if days_diff >= -3:
        return "3_days_before", due_date
    return "upcoming", due_date - timedelta(days=3)


def _build_reminder_message(inv: Invoice, shop_name: str) -> str:
    outstanding = max(0.0, float(inv.total_amount) - float(inv.amount_paid))
    if outstanding <= 0:
        return f"Hello {inv.customer_name}, thank you for completing payment for invoice {inv.invoice_number} ({shop_name})."
    return (
        f"Hello {inv.customer_name}, this is a friendly reminder regarding invoice {inv.invoice_number}. "
        f"Your remaining payment of ₹{outstanding:,.2f} is pending and was due on {inv.due_date.strftime('%d %B %Y')}. "
        f"Kindly complete the payment at your convenience. Thank you!"
    )


def _compute_status(total: Decimal, paid: Decimal, due_date: date) -> str:
    if paid >= total and total > 0:
        return "paid"
    if due_date < date.today() and paid < total:
        return "overdue"
    if paid > 0:
        return "partial"
    return "unpaid"


def _serialize_invoice(inv: Invoice) -> dict:
    data = InvoiceOut.model_validate(inv).model_dump()
    data["outstanding_balance"] = max(Decimal("0.00"), (inv.total_amount - inv.amount_paid).quantize(Decimal("0.01")))
    return data


@router.get("")
def list_invoices(
    status_filter: str | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None, max_length=100),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    invoices = (
        db.query(Invoice)
        .options(joinedload(Invoice.items), joinedload(Invoice.payments))
        .filter(Invoice.shop_id == user.shop.id)
        .order_by(Invoice.invoice_date.desc(), Invoice.id.desc())
        .all()
    )
    # Refresh overdue state dynamically based on current date
    dirty = False
    for inv in invoices:
        expected = _compute_status(inv.total_amount, inv.amount_paid, inv.due_date)
        if inv.status != expected:
            inv.status = expected
            dirty = True
    if dirty:
        db.commit()

    if status_filter and status_filter != "All":
        invoices = [i for i in invoices if i.status == status_filter]
    if search:
        s = search.strip().lower()
        invoices = [i for i in invoices if s in i.invoice_number.lower() or s in i.customer_name.lower()]
    return [_serialize_invoice(inv) for inv in invoices]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_invoice(payload: InvoiceCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    customer_name = payload.customer_name.strip() or "Walk-in Customer"
    if payload.customer_id:
        customer = db.query(Customer).filter(Customer.id == payload.customer_id, Customer.shop_id == user.shop.id).first()
        if not customer:
            raise HTTPException(status_code=404, detail="Selected customer not found")
        customer_name = customer.name

    subtotal = Decimal("0.00")
    inv_items: list[InvoiceItem] = []
    for item_in in payload.items:
        product = db.query(Product).filter(Product.id == item_in.product_id, Product.shop_id == user.shop.id).first()
        if not product:
            raise HTTPException(status_code=404, detail=f"Product ID {item_in.product_id} not found")
        unit_price = item_in.unit_price if item_in.unit_price is not None else product.selling_price
        line_total = (unit_price * item_in.quantity).quantize(Decimal("0.01"))
        subtotal += line_total
        inv_items.append(InvoiceItem(
            product_id=product.id,
            product_name=product.name,
            unit=product.unit,
            quantity=item_in.quantity,
            unit_price=unit_price,
            line_total=line_total,
        ))

    if payload.discount > subtotal:
        raise HTTPException(status_code=400, detail="Discount cannot exceed invoice subtotal")

    taxable = subtotal - payload.discount
    tax_amount = (taxable * payload.tax_rate / Decimal("100")).quantize(Decimal("0.01"))
    total_amount = (taxable + tax_amount).quantize(Decimal("0.01"))

    count = db.query(Invoice).filter(Invoice.shop_id == user.shop.id).count()
    inv_num = f"INV-{payload.invoice_date.strftime('%Y%m%d')}-{count + 1:03d}"

    invoice = Invoice(
        shop_id=user.shop.id,
        customer_id=payload.customer_id,
        customer_name=customer_name,
        invoice_number=inv_num,
        invoice_date=payload.invoice_date,
        due_date=payload.due_date,
        subtotal=subtotal,
        discount=payload.discount,
        tax_rate=payload.tax_rate,
        tax_amount=tax_amount,
        total_amount=total_amount,
        amount_paid=Decimal("0.00"),
        status=_compute_status(total_amount, Decimal("0.00"), payload.due_date),
        notes=payload.notes,
        is_demo=False,
    )
    invoice.items = inv_items
    db.add(invoice)
    db.commit()
    db.refresh(invoice)
    return _serialize_invoice(invoice)


@router.get("/payment-reminders")
def list_payment_reminders(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    invoices = (
        db.query(Invoice)
        .filter(Invoice.shop_id == user.shop.id)
        .order_by(Invoice.due_date.asc())
        .all()
    )
    followups = (
        db.query(InvoiceFollowUp)
        .filter(InvoiceFollowUp.shop_id == user.shop.id)
        .order_by(InvoiceFollowUp.followed_up_at.desc())
        .all()
    )
    fu_by_inv: dict[int, list[InvoiceFollowUp]] = {}
    for fu in followups:
        fu_by_inv.setdefault(fu.invoice_id, []).append(fu)

    reminders = []
    for inv in invoices:
        outstanding = max(0.0, float(inv.total_amount) - float(inv.amount_paid))
        if outstanding <= 0:
            continue
        stage, next_date = _determine_reminder_stage(inv.due_date)
        hist = fu_by_inv.get(inv.id, [])
        already_sent_stage = any(h.reminder_stage == stage for h in hist)
        last_fu = hist[0] if hist else None
        reminders.append({
            "invoice_id": inv.id,
            "invoice_number": inv.invoice_number,
            "customer_id": inv.customer_id,
            "customer_name": inv.customer_name,
            "invoice_date": inv.invoice_date,
            "due_date": inv.due_date,
            "total_amount": float(inv.total_amount),
            "amount_paid": float(inv.amount_paid),
            "remaining_balance": round(outstanding, 2),
            "status": _compute_status(inv.total_amount, inv.amount_paid, inv.due_date),
            "reminder_stage": stage,
            "already_followed_up_for_stage": already_sent_stage,
            "follow_up_status": "Followed Up" if last_fu else "Pending Follow-Up",
            "last_follow_up_date": last_fu.followed_up_at.date().isoformat() if last_fu else None,
            "next_follow_up_date": (last_fu.next_follow_up_date.isoformat() if last_fu and last_fu.next_follow_up_date else (next_date.isoformat() if next_date else None)),
            "message": _build_reminder_message(inv, user.shop.name),
        })

    return {"reminders": reminders}


@router.get("/{invoice_id}")
def get_invoice(invoice_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    invoice = (
        db.query(Invoice)
        .options(joinedload(Invoice.items), joinedload(Invoice.payments))
        .filter(Invoice.id == invoice_id, Invoice.shop_id == user.shop.id)
        .first()
    )
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")
    return _serialize_invoice(invoice)


@router.get("/{invoice_id}/pdf")
def download_invoice_pdf(invoice_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    invoice = (
        db.query(Invoice)
        .options(joinedload(Invoice.items))
        .filter(Invoice.id == invoice_id, Invoice.shop_id == user.shop.id)
        .first()
    )
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")
    pdf_bytes = generate_invoice_pdf(invoice, user.shop)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename={invoice.invoice_number}.pdf"},
    )


@router.post("/{invoice_id}/payments")
def record_payment(invoice_id: int, payload: PaymentCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    invoice = (
        db.query(Invoice)
        .options(joinedload(Invoice.items), joinedload(Invoice.payments))
        .filter(Invoice.id == invoice_id, Invoice.shop_id == user.shop.id)
        .first()
    )
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")

    outstanding = (invoice.total_amount - invoice.amount_paid).quantize(Decimal("0.01"))
    if outstanding <= 0:
        raise HTTPException(status_code=400, detail="This invoice is already fully paid")
    if payload.amount > outstanding:
        raise HTTPException(status_code=400, detail=f"Overpayment prevented: outstanding balance is ₹{outstanding:.2f}")

    try:
        payment = Payment(
            shop_id=user.shop.id,
            invoice_id=invoice.id,
            amount=payload.amount,
            payment_date=payload.payment_date,
            payment_method=payload.payment_method,
            reference_number=payload.reference_number,
            notes=payload.notes,
            is_demo=False,
        )
        db.add(payment)
        invoice.amount_paid = (invoice.amount_paid + payload.amount).quantize(Decimal("0.01"))
        invoice.status = _compute_status(invoice.total_amount, invoice.amount_paid, invoice.due_date)
        db.commit()
        db.refresh(invoice)
        return _serialize_invoice(invoice)
    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Could not record payment")


@router.get("/{invoice_id}/reminder")
def generate_payment_reminder(invoice_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    invoice = db.query(Invoice).filter(Invoice.id == invoice_id, Invoice.shop_id == user.shop.id).first()
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")
    outstanding = max(0.0, float(invoice.total_amount) - float(invoice.amount_paid))
    if outstanding <= 0:
        msg = f"Hello {invoice.customer_name}, thank you for completing payment for invoice {invoice.invoice_number} ({user.shop.name})."
    else:
        msg = (
            f"Hello {invoice.customer_name}, this is a friendly reminder from {user.shop.name} that invoice "
            f"{invoice.invoice_number} has an outstanding balance of ₹{outstanding:,.2f}. "
            f"Kindly complete the payment by {invoice.due_date.strftime('%d %B %Y')}. Thank you!"
        )
    return {"invoice_number": invoice.invoice_number, "outstanding_balance": outstanding, "message": msg, "sent_automatically": False}


@router.post("/{invoice_id}/follow-up")
def record_follow_up(invoice_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    invoice = db.query(Invoice).filter(Invoice.id == invoice_id, Invoice.shop_id == user.shop.id).first()
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")
    outstanding = max(0.0, float(invoice.total_amount) - float(invoice.amount_paid))
    if outstanding <= 0:
        raise HTTPException(status_code=400, detail="Invoice is already paid; no follow-up needed")

    stage, next_date = _determine_reminder_stage(invoice.due_date)
    existing_same_stage = (
        db.query(InvoiceFollowUp)
        .filter(InvoiceFollowUp.invoice_id == invoice.id, InvoiceFollowUp.reminder_stage == stage)
        .first()
    )
    msg = _build_reminder_message(invoice, user.shop.name)
    if existing_same_stage:
        return {
            "id": existing_same_stage.id,
            "invoice_id": invoice.id,
            "reminder_stage": stage,
            "duplicate_prevented": True,
            "follow_up_status": existing_same_stage.follow_up_status,
            "last_follow_up_date": existing_same_stage.followed_up_at.date().isoformat(),
            "next_follow_up_date": existing_same_stage.next_follow_up_date.isoformat() if existing_same_stage.next_follow_up_date else None,
            "message": existing_same_stage.message,
            "sent_automatically": False,
        }

    fu = InvoiceFollowUp(
        shop_id=user.shop.id,
        invoice_id=invoice.id,
        customer_id=invoice.customer_id,
        reminder_stage=stage,
        follow_up_status="Follow-Up Logged (Copy & Send)",
        message=msg,
        followed_up_at=utcnow_naive(),
        next_follow_up_date=next_date,
    )
    db.add(fu)
    db.commit()
    db.refresh(fu)
    return {
        "id": fu.id,
        "invoice_id": invoice.id,
        "reminder_stage": stage,
        "duplicate_prevented": False,
        "follow_up_status": fu.follow_up_status,
        "last_follow_up_date": fu.followed_up_at.date().isoformat(),
        "next_follow_up_date": fu.next_follow_up_date.isoformat() if fu.next_follow_up_date else None,
        "message": fu.message,
        "sent_automatically": False,
    }


@router.get("/{invoice_id}/follow-up-history")
def get_follow_up_history(invoice_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    invoice = db.query(Invoice).filter(Invoice.id == invoice_id, Invoice.shop_id == user.shop.id).first()
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")
    rows = (
        db.query(InvoiceFollowUp)
        .filter(InvoiceFollowUp.invoice_id == invoice.id, InvoiceFollowUp.shop_id == user.shop.id)
        .order_by(InvoiceFollowUp.followed_up_at.desc())
        .all()
    )
    return [
        {
            "id": r.id,
            "reminder_stage": r.reminder_stage,
            "follow_up_status": r.follow_up_status,
            "message": r.message,
            "followed_up_at": r.followed_up_at,
            "next_follow_up_date": r.next_follow_up_date,
        }
        for r in rows
    ]
