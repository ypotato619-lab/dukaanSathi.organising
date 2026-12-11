from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.models import Expense, User
from app.schemas.finance import ExpenseCreate, ExpenseOut, ExpenseUpdate
from app.api.deps import get_current_user

router = APIRouter(prefix="/expenses", tags=["Expenses"])

PREDEFINED_CATEGORIES = [
    "Rent",
    "Electricity",
    "Staff salaries",
    "Transportation",
    "Supplier payments",
    "Packaging",
    "Maintenance",
    "Marketing",
    "Miscellaneous",
]


@router.get("/categories")
def list_expense_categories(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    custom = [
        cat for (cat,) in db.query(Expense.category).filter(Expense.shop_id == user.shop.id).distinct().all()
        if cat not in PREDEFINED_CATEGORIES
    ]
    return {"categories": PREDEFINED_CATEGORIES + sorted(custom)}


@router.get("", response_model=list[ExpenseOut])
def list_expenses(
    category: str | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
    search: str | None = Query(default=None, max_length=100),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    query = db.query(Expense).filter(Expense.shop_id == user.shop.id)
    if category and category != "All":
        query = query.filter(Expense.category == category)
    if start_date:
        query = query.filter(Expense.expense_date >= start_date)
    if end_date:
        query = query.filter(Expense.expense_date <= end_date)
    expenses = query.order_by(Expense.expense_date.desc(), Expense.id.desc()).all()
    if search:
        s = search.strip().lower()
        expenses = [e for e in expenses if s in e.description.lower() or s in e.category.lower() or s in e.notes.lower()]
    return expenses


@router.post("", response_model=ExpenseOut, status_code=status.HTTP_201_CREATED)
def create_expense(payload: ExpenseCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    data = payload.model_dump()
    # Avoid double-counting supplier stock purchases as operating expense unless explicitly intended
    if payload.category.strip().lower() == "supplier payments" and "stock" in payload.description.lower():
        data["is_cogs_excluded"] = True
    expense = Expense(**data, shop_id=user.shop.id, is_demo=False)
    db.add(expense)
    db.commit()
    db.refresh(expense)
    return expense


@router.put("/{expense_id}", response_model=ExpenseOut)
def update_expense(expense_id: int, payload: ExpenseUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    expense = db.query(Expense).filter(Expense.id == expense_id, Expense.shop_id == user.shop.id).first()
    if not expense:
        raise HTTPException(status_code=404, detail="Expense not found")
    for k, v in payload.model_dump().items():
        setattr(expense, k, v)
    db.commit()
    db.refresh(expense)
    return expense


@router.delete("/{expense_id}")
def delete_expense(expense_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    expense = db.query(Expense).filter(Expense.id == expense_id, Expense.shop_id == user.shop.id).first()
    if not expense:
        raise HTTPException(status_code=404, detail="Expense not found")
    db.delete(expense)
    db.commit()
    return {"deleted": True, "id": expense_id}
