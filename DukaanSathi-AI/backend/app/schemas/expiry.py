from datetime import date, datetime
from decimal import Decimal
from pydantic import BaseModel, Field, ConfigDict


class InventoryBatchCreate(BaseModel):
    product_id: int
    batch_number: str = Field(min_length=1, max_length=80)
    quantity: int = Field(gt=0, le=1_000_000)
    manufacturing_date: date | None = None
    purchase_date: date
    expiry_date: date
    purchase_price: Decimal = Field(ge=0, max_digits=12, decimal_places=2)


class InventoryBatchOut(BaseModel):
    id: int
    shop_id: int
    product_id: int
    product_name: str = ""
    product_unit: str = "pcs"
    batch_number: str
    quantity: int
    initial_quantity: int
    manufacturing_date: date | None
    purchase_date: date
    expiry_date: date | None
    purchase_price: Decimal
    days_remaining: int | None = None
    alert_level: str = "safe"
    at_risk_value: Decimal = Decimal("0.00")
    is_demo: bool
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)
