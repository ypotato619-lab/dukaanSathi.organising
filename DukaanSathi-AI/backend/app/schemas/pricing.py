from datetime import date, datetime
from decimal import Decimal
from pydantic import BaseModel, Field, ConfigDict


class CompetitorStoreCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    category: str = Field(default="Grocery & Kirana", max_length=80)
    location: str = Field(default="", max_length=200)
    city: str = Field(default="", max_length=100)
    pincode: str = Field(default="", max_length=20)
    contact: str = Field(default="", max_length=120)
    is_verified: bool = False


class CompetitorStoreUpdate(CompetitorStoreCreate):
    pass


class CompetitorStoreOut(BaseModel):
    id: int
    shop_id: int
    name: str
    category: str
    location: str
    city: str
    pincode: str = ""
    contact: str
    is_verified: bool
    is_demo: bool
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class PriceObservationCreate(BaseModel):
    product_id: int
    competitor_id: int
    brand: str = Field(default="Standard", min_length=1, max_length=120)
    quality_grade: str = Field(default="Regular", min_length=1, max_length=80)
    pack_quantity: Decimal = Field(gt=0, max_digits=12, decimal_places=3)
    pack_unit: str = Field(default="kg", min_length=1, max_length=30)
    observed_price: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    observation_date: date
    source: str = Field(default="Manually observed", max_length=80)
    is_verified: bool = False
    notes: str = Field(default="", max_length=500)


class PriceObservationUpdate(BaseModel):
    brand: str = Field(default="Standard", min_length=1, max_length=120)
    quality_grade: str = Field(default="Regular", min_length=1, max_length=80)
    pack_quantity: Decimal = Field(gt=0, max_digits=12, decimal_places=3)
    pack_unit: str = Field(default="kg", min_length=1, max_length=30)
    observed_price: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    observation_date: date
    source: str = Field(default="Manually observed", max_length=80)
    is_verified: bool = False
    notes: str = Field(default="", max_length=500)


class CompetitorPriceOut(BaseModel):
    id: int
    product_id: int
    competitor_id: int
    competitor_name: str = ""
    competitor_location: str = ""
    brand: str
    quality_grade: str
    pack_quantity: Decimal
    pack_unit: str
    observed_price: Decimal
    normalized_unit_price: Decimal
    normalized_base_unit: str
    observation_date: date
    source: str
    is_verified: bool
    is_outdated: bool = False
    notes: str
    is_demo: bool
    model_config = ConfigDict(from_attributes=True)
