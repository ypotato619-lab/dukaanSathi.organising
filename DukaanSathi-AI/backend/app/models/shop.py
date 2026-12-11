from datetime import datetime
from decimal import Decimal
from sqlalchemy import String, DateTime, ForeignKey, Integer, Numeric, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.session import Base
from app.db.time_utils import utcnow_naive


class Shop(Base):
    __tablename__ = "shops"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    category: Mapped[str] = mapped_column(String(80), nullable=False)
    address: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    city: Mapped[str] = mapped_column(String(100), default="", nullable=False)
    phone: Mapped[str] = mapped_column(String(30), default="", nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    logo_url: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    currency: Mapped[str] = mapped_column(String(10), default="INR", nullable=False)
    default_min_stock: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    desired_margin_pct: Mapped[Decimal] = mapped_column(Numeric(6, 2), default=Decimal("20.00"), nullable=False)
    min_margin_pct: Mapped[Decimal] = mapped_column(Numeric(6, 2), default=Decimal("8.00"), nullable=False)
    default_safety_stock: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    default_lead_time_days: Mapped[int] = mapped_column(Integer, default=3, nullable=False)
    expiry_alert_days: Mapped[int] = mapped_column(Integer, default=7, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow_naive, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow_naive, onupdate=utcnow_naive, nullable=False)

    owner: Mapped["User"] = relationship(back_populates="shop")
    products: Mapped[list["Product"]] = relationship(back_populates="shop", cascade="all, delete-orphan")
