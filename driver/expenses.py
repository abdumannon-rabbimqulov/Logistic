"""Haydovchining buyurtmaga bog‘langan xarajatlari."""

from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from config.config import get_db
from driver.models import Driver, DriverOrderExpense
from order.models import Order, OrderStatus
from users.auth import get_current_user
from users.models import User

router = APIRouter(prefix="/me/orders/{order_id}/expenses")


class ExpenseInput(BaseModel):
    category: Literal["fuel", "road", "parking", "handling", "other"]
    amount: Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=2)]
    incurred_on: date
    note: Annotated[str | None, Field(max_length=300)] = None


class ExpenseCreate(ExpenseInput):
    id: UUID


class ExpenseRead(ExpenseCreate):
    model_config = ConfigDict(from_attributes=True)


async def _driver_id(db: AsyncSession, user: User) -> int:
    driver_id = await db.scalar(select(Driver.id).where(Driver.user_id == user.id))
    if driver_id is None:
        raise HTTPException(404, "Haydovchi profili topilmadi.")
    return driver_id


@router.get("", response_model=list[ExpenseRead])
async def list_expenses(
    order_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
    skip: int = Query(0, ge=0),
    limit: int = Query(30, ge=1, le=100),
):
    driver_id = await _driver_id(db, user)
    return (await db.scalars(
        select(DriverOrderExpense)
        .where(
            DriverOrderExpense.driver_id == driver_id,
            DriverOrderExpense.order_id == order_id,
            DriverOrderExpense.cancelled_at.is_(None),
        )
        .order_by(DriverOrderExpense.incurred_on.desc(), DriverOrderExpense.id.desc())
        .offset(skip)
        .limit(limit)
    )).all()


@router.post("", response_model=ExpenseRead)
async def create_expense(
    order_id: int,
    data: ExpenseCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    driver_id = await _driver_id(db, user)
    existing = await db.get(DriverOrderExpense, data.id)
    if existing is None:
        status = await db.scalar(
            select(Order.status)
            .where(Order.id == order_id, Order.driver_id == driver_id)
            .with_for_update()
        )
        if status is None:
            raise HTTPException(404, "Buyurtma topilmadi.")
        if status not in {OrderStatus.ACCEPTED, OrderStatus.IN_PROGRESS, OrderStatus.COMPLETED}:
            raise HTTPException(409, "Bu holatdagi buyurtmaga xarajat qo‘shib bo‘lmaydi.")
        await db.execute(
            insert(DriverOrderExpense)
            .values(**data.model_dump(), order_id=order_id, driver_id=driver_id)
            .on_conflict_do_nothing(index_elements=[DriverOrderExpense.id])
        )
        existing = await db.get(DriverOrderExpense, data.id)
    if existing.driver_id != driver_id or existing.order_id != order_id:
        raise HTTPException(409, "Xarajat identifikatori band.")
    result = ExpenseRead.model_validate(existing)
    original = existing.history[0]["previous"] if existing.history else result.model_dump()
    if ExpenseInput.model_validate(original) != ExpenseInput.model_validate(data.model_dump()):
        raise HTTPException(409, "Xarajat identifikatori boshqa qiymatlar bilan yuborilgan.")
    await db.commit()
    return result


async def _lock_expense(db: AsyncSession, user: User, order_id: int, expense_id: UUID):
    driver_id = await _driver_id(db, user)
    expense = await db.scalar(
        select(DriverOrderExpense)
        .where(
            DriverOrderExpense.id == expense_id,
            DriverOrderExpense.driver_id == driver_id,
            DriverOrderExpense.order_id == order_id,
        )
        .with_for_update()
    )
    if expense is None:
        raise HTTPException(404, "Xarajat topilmadi.")
    return expense


def _remember(expense: DriverOrderExpense, action: str, now: datetime) -> None:
    previous = ExpenseRead.model_validate(expense).model_dump(mode="json", exclude={"id"})
    expense.history = [*expense.history, {"action": action, "at": now.isoformat(), "previous": previous}]


@router.patch("/{expense_id}", response_model=ExpenseRead)
async def edit_expense(
    order_id: int,
    expense_id: UUID,
    data: ExpenseInput,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    expense = await _lock_expense(db, user, order_id, expense_id)
    if expense.cancelled_at is not None:
        raise HTTPException(404, "Xarajat topilmadi.")
    if ExpenseInput.model_validate(ExpenseRead.model_validate(expense).model_dump()) != data:
        _remember(expense, "edited", datetime.now(timezone.utc))
        for name, value in data.model_dump().items():
            setattr(expense, name, value)
    result = ExpenseRead.model_validate(expense)
    await db.commit()
    return result


@router.delete("/{expense_id}", status_code=204)
async def cancel_expense(
    order_id: int,
    expense_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    expense = await _lock_expense(db, user, order_id, expense_id)
    if expense.cancelled_at is None:
        now = datetime.now(timezone.utc)
        _remember(expense, "cancelled", now)
        expense.cancelled_at = now
    await db.commit()
    return Response(status_code=204)
