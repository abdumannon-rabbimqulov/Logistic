from datetime import datetime, timezone
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, StringConstraints, model_validator
from sqlalchemy import select, true, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from Admin_panel.validation import is_admin
from config.config import get_db
from services.telegram_broadcast import DELIVERY, TARGET, delivery_values, next_slot

router = APIRouter(
    prefix="/settings/telegram", dependencies=[Depends(is_admin)],
)

ClockTime = Annotated[str, StringConstraints(pattern=r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$")]


class TargetInput(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    chat_id: Annotated[str, StringConstraints(pattern=r"^-[1-9][0-9]{0,17}$")]
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4096)]
    times: list[ClockTime] = Field(max_length=1440)
    enabled: bool = False

    @model_validator(mode="after")
    def check_schedule(self):
        self.times = sorted(set(self.times))
        if self.enabled and not self.times:
            raise ValueError("Faol jadval uchun yuborish vaqtini kiriting")
        return self

    def values(self):
        values = self.model_dump(exclude={"enabled"})
        return dict(**values, next_at=next_slot(self.times, datetime.now(timezone.utc)) if self.enabled else None)


class SendInput(BaseModel):
    request_key: UUID


@router.get("")
async def list_targets(db: AsyncSession = Depends(get_db)):
    latest = (
        select(DELIVERY.c.state, DELIVERY.c.detail)
        .where(DELIVERY.c.target_id == TARGET.c.id)
        .order_by(DELIVERY.c.id.desc()).limit(1).correlate(TARGET).lateral()
    )
    rows = (await db.execute(
        select(TARGET, latest.c.state, latest.c.detail)
        .outerjoin(latest, true()).order_by(TARGET.c.id)
    )).mappings()
    return [dict(row) for row in rows]


async def save(db: AsyncSession, statement, *, cancel_queued: bool = False):
    try:
        row = (await db.execute(statement.returning(TARGET.c.id))).scalar_one_or_none()
        if row is not None and cancel_queued:
            await db.execute(update(DELIVERY).where(
                DELIVERY.c.target_id == row,
                DELIVERY.c.scheduled_at.is_not(None),
                DELIVERY.c.state == "queued",
            ).values(state="failed", detail="Jadval o‘zgartirildi"))
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(409, "Bu Chat ID allaqachon saqlangan") from exc
    if row is None:
        raise HTTPException(404, "Telegram manzili topilmadi")
    return {"id": row}


@router.post("", status_code=201)
async def create_target(data: TargetInput, db: AsyncSession = Depends(get_db)):
    return await save(db, TARGET.insert().values(**data.values()))


@router.patch("/{target_id}")
async def update_target(target_id: int, data: TargetInput, db: AsyncSession = Depends(get_db)):
    return await save(
        db, update(TARGET).where(TARGET.c.id == target_id).values(**data.values()),
        cancel_queued=True,
    )


@router.post("/{target_id}/send", status_code=202)
async def send_once(target_id: int, data: SendInput, db: AsyncSession = Depends(get_db)):
    target = (await db.execute(
        select(TARGET).where(TARGET.c.id == target_id).with_for_update()
    )).first()
    if not target:
        raise HTTPException(404, "Telegram manzili topilmadi")
    key = str(data.request_key)
    existing = await db.scalar(select(DELIVERY.c.id).where(
        DELIVERY.c.target_id == target_id, DELIVERY.c.request_key == key,
    ))
    if existing is None:
        existing = await db.scalar(DELIVERY.insert().values(
            **delivery_values(target, datetime.now(timezone.utc)), request_key=key,
        ).returning(DELIVERY.c.id))
    await db.commit()
    return {"id": existing}
