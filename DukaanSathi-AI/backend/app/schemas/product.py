from datetime import date, datetime
from decimal import Decimal
from pydantic import BaseModel, Field, ConfigDict, model_validator


class ProductCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    category: str = Field(min_length=2, max_length=80)
    sku: str | None = Field(default=None, max_length=80)
    purchase_price: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    selling_price: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    quantity: int = Field(ge=0, le=1_000_000)
    min_stock: int = Field(default=5, ge=0, le=1_000_000)
    unit: str = Field(default="pcs", min_length=1, max_length=30)
    supplier_name: str = Field(default="", max_length=120)
    description: str = Field(default="", max_length=1000)
    safety_stock: int = Field(default=5, ge=0, le=1_000_000)
    lead_time_days: int = Field(default=3, ge=0, le=365)

    @model_validator(mode="after")
    def validate_prices(self):
        if self.purchase_price < 0 or self.selling_price < 0:
            raise ValueError("Prices cannot be negative")
        return self


class ProductUpdate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    category: str = Field(min_length=2, max_length=80)
    sku: str | None = Field(default=None, max_length=80)
    purchase_price: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    selling_price: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    min_stock: int = Field(default=5, ge=0, le=1_000_000)
    unit: str = Field(default="pcs", min_length=1, max_length=30)
    supplier_name: str = Field(default="", max_length=120)
    description: str = Field(default="", max_length=1000)
    safety_stock: int = Field(default=5, ge=0, le=1_000_000)
    lead_time_days: int = Field(default=3, ge=0, le=365)


class ProductOut(BaseModel):
    id: int
    shop_id: int
    name: str
    category: str
    sku: str | None
    purchase_price: Decimal
    selling_price: Decimal
    quantity: int
    min_stock: int
    unit: str
    supplier_name: str
    description: str = ""
    safety_stock: int = 5
    lead_time_days: int = 3
    is_discontinued: bool = False
    discontinued_at: datetime | None = None
    is_demo: bool
    created_at: datetime
    updated_at: datetime
    model_config = ConfigDict(from_attributes=True)


class StockAdjustRequest(BaseModel):
    product_id: int
    movement_type: str = Field(pattern="^(purchase|adjustment_in|adjustment_out|damage|expiry_writeoff)$")
    quantity: int = Field(gt=0, le=1_000_000)
    unit_cost: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    reason: str = Field(default="", max_length=255)
    movement_date: date | None = None
    batch_number: str | None = Field(default=None, max_length=80)
    expiry_date: date | None = None


class StockMovementOut(BaseModel):
    id: int
    product_id: int
    product_name: str = ""
    movement_type: str
    quantity_change: int
    previous_quantity: int
    new_quantity: int
    unit_cost: Decimal | None
    reason: str
    reference_type: str | None
    reference_id: int | None
    movement_date: datetime
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)
