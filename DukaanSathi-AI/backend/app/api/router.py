from fastapi import APIRouter
from app.api.routes import (
    ai,
    auth,
    cashflow,
    customers,
    dashboard,
    expenses,
    expiry,
    inventory,
    invoices,
    pricing,
    products,
    reports,
    sales,
    settings,
)

api_router = APIRouter(prefix="/api")
api_router.include_router(auth.router)
api_router.include_router(products.router)
api_router.include_router(inventory.router)
api_router.include_router(sales.router)
api_router.include_router(expenses.router)
api_router.include_router(cashflow.router)
api_router.include_router(customers.router)
api_router.include_router(invoices.router)
api_router.include_router(pricing.router)
api_router.include_router(expiry.router)
api_router.include_router(ai.router)
api_router.include_router(reports.router)
api_router.include_router(settings.router)
api_router.include_router(dashboard.router)
