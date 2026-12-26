"""Private persistent inbox. Every read/update is scoped to the authenticated user."""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from config.config import get_db
from services.announcements import CAMPAIGN, RECIPIENT
from users.auth import get_current_active_user
from users.models import User

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.get("/unread")
async def unread(user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)):
    count = await db.scalar(select(func.count()).select_from(RECIPIENT).where(
        RECIPIENT.c.user_id == user.id, RECIPIENT.c.read_at.is_(None),
    ))
    return {"count": int(count or 0)}


@router.get("")
async def inbox(limit: int = Query(30, ge=1, le=100), before_id: int | None = Query(None, gt=0),
                user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)):
    query = select(CAMPAIGN.c.id, CAMPAIGN.c.text, CAMPAIGN.c.created_at, RECIPIENT.c.read_at).join(
        RECIPIENT, RECIPIENT.c.campaign_id == CAMPAIGN.c.id,
    ).where(RECIPIENT.c.user_id == user.id)
    if before_id is not None:
        query = query.where(CAMPAIGN.c.id < before_id)
    rows = (await db.execute(query.order_by(CAMPAIGN.c.id.desc()).limit(limit))).mappings().all()
    return [dict(row) for row in rows]


@router.post("/read-all")
async def read_all(user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)):
    await db.execute(update(RECIPIENT).where(RECIPIENT.c.user_id == user.id, RECIPIENT.c.read_at.is_(None))
                     .values(read_at=datetime.now(timezone.utc)))
    await db.commit()
    return {"ok": True}


@router.post("/{notification_id}/read")
async def mark_read(notification_id: int, user: User = Depends(get_current_active_user),
                    db: AsyncSession = Depends(get_db)):
    row = await db.scalar(select(RECIPIENT.c.campaign_id).where(
        RECIPIENT.c.campaign_id == notification_id, RECIPIENT.c.user_id == user.id,
    ))
    if row is None:
        raise HTTPException(404, "Bildirishnoma topilmadi")
    await db.execute(update(RECIPIENT).where(RECIPIENT.c.campaign_id == notification_id,
        RECIPIENT.c.user_id == user.id, RECIPIENT.c.read_at.is_(None)).values(read_at=datetime.now(timezone.utc)))
    await db.commit()
    return {"ok": True}
