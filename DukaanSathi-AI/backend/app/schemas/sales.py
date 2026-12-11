from datetime import date, datetime
from decimal import Decimal
from pydantic import BaseModel, Field, ConfigDict


class CustomerCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    phone: str = Field(default="", max_length=30)
    email: str = Field(default="", max_length=255)
    address: str = Field(default="", max_length=255)
    notes: str = Field(default="", max_length=1000)


class CustomerUpdate(CustomerCreate):
    pass


class CustomerOut(BaseModel):
    id: int
    shop_id: int
    name: str
    phone: str
    email: str
    address: str
    notes: str
    is_demo: bool
    created_at: datetime
    updated_at: datetime
    model_config = ConfigDict(from_attributes=True)


class SaleItemCreate(BaseModel):
    product_id: int
    quantity: int = Field(gt=0, le=1_000_000)
    unit_price: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)


class SaleCreate(BaseModel):
    sale_date: date
    customer_id: int | None = None
    customer_name: str = Field(default="Walk-in Customer", max_length=160)
    discount: Decimal = Field(default=Decimal("0.00"), ge=0, max_digits=12, decimal_places=2)
    tax_amount: Decimal = Field(default=Decimal("0.00"), ge=0, max_digits=12, decimal_places=2)
    payment_method: str = Field(default="Cash", max_length=40)
    notes: str = Field(default="", max_length=1000)
    items: list[SaleItemCreate] = Field(min_length=1)


class SaleItemOut(BaseModel):
    id: int
    product_id: int | None
    product_name: str
    unit: str
    quantity: int
    unit_price: Decimal
    unit_cost: Decimal
    line_total: Decimal
    line_cogs: Decimal
    model_config = ConfigDict(from_attributes=True)


class SaleOut(BaseModel):
    id: int
    shop_id: int
    customer_id: int | None
    customer_name: str
    sale_number: str
    sale_date: date
    subtotal: Decimal
    discount: Decimal
    tax_amount: Decimal
    total_amount: Decimal
    total_cogs: Decimal
    gross_profit: Decimal
    payment_method: str
    status: str
    notes: str
    is_demo: bool
    created_at: datetime
    items: list[SaleItemOut]
    model_config = ConfigDict(from_attributes=True)
