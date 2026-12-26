"""Admin-only announcement composition and status."""
from datetime import datetime, timezone
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, StringConstraints, model_validator
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from config.config import get_db
from services.announcements import CAMPAIGN, RECIPIENT, audience_users, populate_recipients
from users.models import User
from users.permissions import get_current_admin_user

router = APIRouter(prefix="/system/notifications", tags=["Notifications"], dependencies=[Depends(get_current_admin_user)])
Audience = Literal["all", "sender", "driver", "user"]


class AnnouncementInput(BaseModel):
    request_key: UUID
    audience: Audience
    target_user_id: Annotated[int | None, Field(gt=0, le=2**52-1)] = None
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4096)]

    @model_validator(mode="after")
    def validate_target(self):
        if (self.audience == "user") != (self.target_user_id is not None):
            raise ValueError("Bitta foydalanuvchi uchun ID kiriting")
        # Telegram counts UTF-16 code units; reject oversized emoji-heavy messages too.
        if len(self.text.encode("utf-16-le")) // 2 > 4096:
            raise ValueError("Xabar 4096 belgidan oshmasligi kerak")
        return self


@router.get("/audience")
async def preview_audience(audience: Audience, target_user_id: int | None = Query(None, gt=0, le=2**52-1),
                           db: AsyncSession = Depends(get_db)):
    if (audience == "user") != (target_user_id is not None):
        raise HTTPException(422, "Foydalanuvchi ID sini kiriting")
    count = await db.scalar(select(func.count()).select_from(audience_users(audience, target_user_id).subquery()))
    return {"count": int(count or 0)}


@router.post("", status_code=202)
async def send_announcement(data: AnnouncementInput, admin: User = Depends(get_current_admin_user),
                            db: AsyncSession = Depends(get_db)):
    key = str(data.request_key)
    values = dict(request_key=key, created_by=admin.id, audience=data.audience,
                  target_user_id=data.target_user_id, text=data.text)
    try:
        campaign_id = await db.scalar(CAMPAIGN.insert().values(**values).returning(CAMPAIGN.c.id))
    except IntegrityError:
        await db.rollback()
        existing = (await db.execute(select(CAMPAIGN).where(CAMPAIGN.c.request_key == key))).mappings().first()
        if existing is None:
            raise
        if any(existing[k] != v for k, v in values.items()):
            raise HTTPException(409, "Yuborish kaliti boshqa xabarga tegishli")
        count = await db.scalar(select(func.count()).select_from(RECIPIENT)
                                .where(RECIPIENT.c.campaign_id == existing["id"]))
        return {"id": existing["id"], "recipients": int(count or 0)}
    count = await populate_recipients(db, campaign_id, data.audience, data.target_user_id, datetime.now(timezone.utc))
    if count == 0:
        await db.rollback()
        raise HTTPException(400, "Tanlangan guruhda faol foydalanuvchi topilmadi")
    await db.commit()
    return {"id": campaign_id, "recipients": count}


@router.get("")
async def history(limit: int = Query(30, ge=1, le=100), before_id: int | None = Query(None, gt=0),
                  db: AsyncSession = Depends(get_db)):
    campaigns = select(CAMPAIGN)
    if before_id is not None:
        campaigns = campaigns.where(CAMPAIGN.c.id < before_id)
    rows = (await db.execute(campaigns.order_by(CAMPAIGN.c.id.desc()).limit(limit))).mappings().all()
    ids = [r["id"] for r in rows]
    if not ids:
        return []
    status = (await db.execute(
        select(RECIPIENT.c.campaign_id, RECIPIENT.c.state, func.count().label("count"),
               func.count(RECIPIENT.c.read_at).label("read"))
        .where(RECIPIENT.c.campaign_id.in_(ids))
        .group_by(RECIPIENT.c.campaign_id, RECIPIENT.c.state)
    )).mappings().all()
    summaries = {i: dict(total=0, read=0, queued=0, sending=0, sent=0, failed=0, unknown=0) for i in ids}
    for row in status:
        counts = summaries[row["campaign_id"]]
        counts[row["state"]] += row["count"]
        counts["total"] += row["count"]
        counts["read"] += row["read"]
    return [{**{k: r[k] for k in ("id", "audience", "target_user_id", "text", "created_at")},
             **summaries[r["id"]]} for r in rows]
