from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.models import Notification, User
from app.schemas.auth import PasswordChangeRequest, PreferencesUpdate, ProfileUpdate, ShopUpdate, UserOut
from app.core.security import hash_password, verify_password
from app.api.deps import get_current_user

router = APIRouter(tags=["Settings & Notifications"])


@router.put("/settings/profile", response_model=UserOut)
def update_profile(payload: ProfileUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    new_email = payload.email.lower()
    if new_email != user.email and db.query(User).filter(User.email == new_email, User.id != user.id).first():
        raise HTTPException(status_code=409, detail="Email already in use by another account")
    user.owner_name = payload.owner_name.strip()
    user.email = new_email
    user.phone = payload.phone.strip()
    db.commit()
    db.refresh(user)
    return user


@router.put("/settings/shop", response_model=UserOut)
def update_shop(payload: ShopUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    shop = user.shop
    for k, v in payload.model_dump().items():
        setattr(shop, k, v.strip() if isinstance(v, str) else v)
    db.commit()
    db.refresh(user)
    return user


@router.put("/settings/preferences", response_model=UserOut)
def update_preferences(payload: PreferencesUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if payload.min_margin_pct > payload.desired_margin_pct:
        raise HTTPException(status_code=400, detail="Minimum margin cannot exceed desired profit margin")
    shop = user.shop
    for k, v in payload.model_dump().items():
        setattr(shop, k, v)
    db.commit()
    db.refresh(user)
    return user


@router.put("/settings/password")
def change_password(payload: PasswordChangeRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if not verify_password(payload.current_password, user.hashed_password):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    user.hashed_password = hash_password(payload.new_password)
    db.commit()
    return {"updated": True}


@router.get("/notifications")
def list_notifications(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    notes = (
        db.query(Notification)
        .filter(Notification.shop_id == user.shop.id)
        .order_by(Notification.created_at.desc())
        .limit(20)
        .all()
    )
    return [
        {
            "id": n.id,
            "category": n.category,
            "severity": n.severity,
            "title": n.title,
            "message": n.message,
            "is_read": n.is_read,
            "link_path": n.link_path,
            "created_at": n.created_at,
        }
        for n in notes
    ]


@router.post("/notifications/read-all")
def mark_notifications_read(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    db.query(Notification).filter(Notification.shop_id == user.shop.id, Notification.is_read.is_(False)).update({"is_read": True})
    db.commit()
    return {"ok": True}
