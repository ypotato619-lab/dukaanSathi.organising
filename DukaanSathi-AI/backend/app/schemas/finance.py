from datetime import date, datetime
from decimal import Decimal
from pydantic import BaseModel, Field, ConfigDict


class ExpenseCreate(BaseModel):
    category: str = Field(min_length=2, max_length=80)
    description: str = Field(min_length=2, max_length=255)
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    expense_date: date
    payment_method: str = Field(default="UPI", max_length=40)
    notes: str = Field(default="", max_length=1000)
    is_cogs_excluded: bool = False
    is_recurring_bill: bool = False
    is_paid: bool = True
    due_date: date | None = None


class ExpenseUpdate(ExpenseCreate):
    pass


class ExpenseOut(BaseModel):
    id: int
    shop_id: int
    category: str
    description: str
    amount: Decimal
    expense_date: date
    payment_method: str
    notes: str
    is_cogs_excluded: bool
    is_recurring_bill: bool
    is_paid: bool
    due_date: date | None
    is_demo: bool
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class InvoiceItemCreate(BaseModel):
    product_id: int
    quantity: int = Field(gt=0, le=1_000_000)
    unit_price: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)


class InvoiceCreate(BaseModel):
    customer_id: int | None = None
    customer_name: str = Field(default="Walk-in Customer", max_length=160)
    invoice_date: date
    due_date: date
    discount: Decimal = Field(default=Decimal("0.00"), ge=0, max_digits=12, decimal_places=2)
    tax_rate: Decimal = Field(default=Decimal("0.00"), ge=0, le=100, max_digits=6, decimal_places=2)
    notes: str = Field(default="", max_length=1000)
    items: list[InvoiceItemCreate] = Field(min_length=1)


class PaymentCreate(BaseModel):
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    payment_date: date
    payment_method: str = Field(default="UPI", max_length=40)
    reference_number: str = Field(default="", max_length=100)
    notes: str = Field(default="", max_length=500)


class PaymentOut(BaseModel):
    id: int
    invoice_id: int
    amount: Decimal
    payment_date: date
    payment_method: str
    reference_number: str
    notes: str
    is_demo: bool
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class InvoiceItemOut(BaseModel):
    id: int
    product_id: int | None
    product_name: str
    unit: str
    quantity: int
    unit_price: Decimal
    line_total: Decimal
    model_config = ConfigDict(from_attributes=True)


class InvoiceOut(BaseModel):
    id: int
    shop_id: int
    customer_id: int | None
    customer_name: str
    invoice_number: str
    invoice_date: date
    due_date: date
    subtotal: Decimal
    discount: Decimal
    tax_rate: Decimal
    tax_amount: Decimal
    total_amount: Decimal
    amount_paid: Decimal
    outstanding_balance: Decimal = Decimal("0.00")
    status: str
    notes: str
    is_demo: bool
    created_at: datetime
    items: list[InvoiceItemOut]
    payments: list[PaymentOut]
    model_config = ConfigDict(from_attributes=True)
