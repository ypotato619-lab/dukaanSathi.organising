from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.models import Product, User
from app.schemas.assistant import AssistantQueryRequest, AssistantQueryResponse
from app.api.deps import get_current_user
from app.services.ai_service import (
    answer_business_question,
    compute_expiry_risk,
    forecast_cashflow,
    forecast_product_demand,
)
from app.services.inventory_service import compute_restock_recommendations
from app.services.product_assistant_service import answer_product_question

router = APIRouter(tags=["AI & Forecasting"])


@router.post("/product-assistant/query", response_model=AssistantQueryResponse)
def product_assistant_query(payload: AssistantQueryRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    result = answer_product_question(db, user.shop, payload.question)
    return AssistantQueryResponse(**result)


@router.post("/assistant/query", response_model=AssistantQueryResponse)
def assistant_query(payload: AssistantQueryRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    result = answer_business_question(db, user.shop, payload.question)
    return AssistantQueryResponse(**result)


@router.get("/ai/restock-recommendations")
def restock_recommendations(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    recs = compute_restock_recommendations(db, user.shop)
    return {"recommendations": recs, "is_estimate": True}


@router.get("/ai/cashflow-forecast")
def cashflow_forecast_endpoint(horizon_days: int = Query(default=14, ge=7, le=30), db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return forecast_cashflow(db, user.shop, horizon_days=horizon_days)


@router.get("/ai/demand-forecast/{product_id}")
def demand_forecast_endpoint(product_id: int, horizon_days: int = Query(default=7, ge=3, le=30), db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    product = db.query(Product).filter(Product.id == product_id, Product.shop_id == user.shop.id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    return forecast_product_demand(db, user.shop, product, horizon_days=horizon_days)


@router.get("/ai/expiry-risk")
def expiry_risk_endpoint(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return {"risks": compute_expiry_risk(db, user.shop), "is_estimate": True}
