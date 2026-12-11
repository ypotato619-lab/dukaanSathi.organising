from decimal import Decimal
from pydantic import BaseModel, EmailStr, Field, ConfigDict


class RegisterRequest(BaseModel):
    owner_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)
    shop_name: str = Field(min_length=2, max_length=160)
    shop_category: str = Field(min_length=2, max_length=80)
    shop_address: str = Field(default="", max_length=255)
    city: str = Field(default="", max_length=100)
    phone: str = Field(default="", max_length=30)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=72)


class ShopOut(BaseModel):
    id: int
    name: str
    category: str
    address: str
    city: str
    phone: str
    description: str = ""
    logo_url: str = ""
    currency: str = "INR"
    default_min_stock: int = 5
    desired_margin_pct: Decimal = Decimal("20.00")
    min_margin_pct: Decimal = Decimal("8.00")
    default_safety_stock: int = 5
    default_lead_time_days: int = 3
    expiry_alert_days: int = 7
    model_config = ConfigDict(from_attributes=True)


class UserOut(BaseModel):
    id: int
    owner_name: str
    email: EmailStr
    phone: str = ""
    shop: ShopOut
    model_config = ConfigDict(from_attributes=True)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class ProfileUpdate(BaseModel):
    owner_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str = Field(default="", max_length=30)


class ShopUpdate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    category: str = Field(min_length=2, max_length=80)
    address: str = Field(default="", max_length=255)
    city: str = Field(default="", max_length=100)
    phone: str = Field(default="", max_length=30)
    description: str = Field(default="", max_length=1000)
    logo_url: str = Field(default="", max_length=500)


class PreferencesUpdate(BaseModel):
    currency: str = Field(default="INR", min_length=1, max_length=10)
    default_min_stock: int = Field(default=5, ge=0, le=10000)
    desired_margin_pct: Decimal = Field(default=Decimal("20.00"), ge=0, le=500)
    min_margin_pct: Decimal = Field(default=Decimal("8.00"), ge=0, le=500)
    default_safety_stock: int = Field(default=5, ge=0, le=10000)
    default_lead_time_days: int = Field(default=3, ge=0, le=365)
    expiry_alert_days: int = Field(default=7, ge=1, le=365)


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=72)
    new_password: str = Field(min_length=8, max_length=72)
