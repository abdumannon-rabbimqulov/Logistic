"""Admin announcements: one durable message, a private inbox and a Telegram delivery per recipient."""

import asyncio
import logging
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import httpx
from sqlalchemy import (
    BigInteger, CheckConstraint, Column, DateTime, ForeignKey, Index, Integer,
    String, Table, Text, func, insert, literal, select, update,
)
from sqlalchemy.ext.asyncio import AsyncSession

from config.base import Base
from config.config import BOT_TOKEN, async_session
from services.telegram_broadcast import deliver
from users.models import User, UserRole

CAMPAIGN = Table(
    "notification_campaigns", Base.metadata,
    Column("id", Integer, primary_key=True),
    Column("request_key", String(36), nullable=False, unique=True),
    Column("created_by", BigInteger, ForeignKey("users.id", ondelete="SET NULL")),
    Column("audience", String(12), nullable=False),
    Column("target_user_id", BigInteger),
    Column("text", Text, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=func.now()),
    CheckConstraint("audience in ('all', 'sender', 'driver', 'user')", name="ck_notification_audience"),
)
RECIPIENT = Table(
    "notification_recipients", Base.metadata,
    Column("campaign_id", Integer, ForeignKey("notification_campaigns.id", ondelete="CASCADE"), primary_key=True),
    Column("user_id", BigInteger, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
    Column("read_at", DateTime(timezone=True)),
    Column("state", String(16), nullable=False),
    Column("available_at", DateTime(timezone=True), nullable=False),
    Column("attempts", Integer, nullable=False),
    Column("message_id", Integer),
    Column("detail", String(200)),
    CheckConstraint("state in ('queued', 'sending', 'sent', 'failed', 'unknown')", name="ck_notification_delivery_state"),
)
Index("ix_notification_recipient_inbox", RECIPIENT.c.user_id, RECIPIENT.c.read_at, RECIPIENT.c.campaign_id)
Index("ix_notification_recipient_queue", RECIPIENT.c.state, RECIPIENT.c.available_at)
logger = logging.getLogger(__name__)


def audience_users(audience: str, target_user_id: int | None):
    """Snapshot active, unblocked customer/driver IDs. User IDs are verified Telegram IDs."""
    query = select(User.id).where(
        User.is_active.is_(True), User.is_banned.is_(False),
        User.role.in_((UserRole.SENDER, UserRole.DRIVER)),
    )
    if audience in ("sender", "driver"):
        query = query.where(User.role == UserRole(audience))
    elif audience == "user":
        query = query.where(User.id == target_user_id)
    elif audience != "all":
        raise ValueError("Invalid audience")
    return query


async def populate_recipients(db: AsyncSession, campaign_id: int, audience: str,
                              target_user_id: int | None, now: datetime) -> int:
    query = audience_users(audience, target_user_id).with_only_columns(
        literal(campaign_id), User.id, literal("queued"),
        literal(now, type_=DateTime(timezone=True)), literal(0),
    )
    await db.execute(insert(RECIPIENT).from_select(
        ["campaign_id", "user_id", "state", "available_at", "attempts"], query,
    ))
    return int(await db.scalar(select(func.count()).select_from(RECIPIENT)
                               .where(RECIPIENT.c.campaign_id == campaign_id)) or 0)


async def claim(now: datetime):
    """Lease exactly one delivery. Ambiguous expired leases are not blindly retried."""
    async with async_session.begin() as db:
        await db.execute(update(RECIPIENT).where(
            RECIPIENT.c.state == "sending", RECIPIENT.c.available_at <= now,
        ).values(state="unknown", detail="Yuborilgani tasdiqlanmadi"))
        row = (await db.execute(
            select(RECIPIENT, CAMPAIGN.c.text, User.is_active, User.is_banned)
            .join(CAMPAIGN, CAMPAIGN.c.id == RECIPIENT.c.campaign_id)
            .join(User, User.id == RECIPIENT.c.user_id)
            .where(RECIPIENT.c.state == "queued", RECIPIENT.c.available_at <= now)
            .order_by(RECIPIENT.c.available_at, RECIPIENT.c.campaign_id, RECIPIENT.c.user_id)
            .limit(1).with_for_update(skip_locked=True, of=RECIPIENT)
        )).mappings().first()
        if row is None:
            return None
        where = (RECIPIENT.c.campaign_id == row["campaign_id"], RECIPIENT.c.user_id == row["user_id"])
        if not row["is_active"] or row["is_banned"]:
            await db.execute(update(RECIPIENT).where(*where).values(
                state="failed", detail="Foydalanuvchi nofaol yoki bloklangan",
            ))
            return None
        await db.execute(update(RECIPIENT).where(*where).values(
            state="sending", available_at=now + timedelta(minutes=2), attempts=row["attempts"] + 1,
        ))
        return SimpleNamespace(
            campaign_id=row["campaign_id"], user_id=row["user_id"],
            chat_id=str(row["user_id"]), text=row["text"], attempts=row["attempts"],
            scheduled_at=None,
        )


async def finish(job, result: dict):
    async with async_session.begin() as db:
        await db.execute(update(RECIPIENT).where(
            RECIPIENT.c.campaign_id == job.campaign_id, RECIPIENT.c.user_id == job.user_id,
            RECIPIENT.c.state == "sending",
        ).values(**result))


async def run(stop: asyncio.Event) -> None:
    """Use the existing Telegram transport. Plain text matches the Mini App exactly."""
    async with httpx.AsyncClient(base_url=f"https://api.telegram.org/bot{BOT_TOKEN}/", timeout=8) as client:
        while not stop.is_set():
            delay = 2.0
            try:
                job = await claim(datetime.now(timezone.utc))
                if job:
                    result = await asyncio.wait_for(deliver(client, job, datetime.now(timezone.utc)), timeout=20)
                    await finish(job, result)
                    delay = 0.1  # avoid flooding Telegram, separate from order dispatch
                    if result["state"] == "queued":
                        delay = max(delay, (result["available_at"] - datetime.now(timezone.utc)).total_seconds())
            except asyncio.CancelledError:
                raise
            except Exception:
                logger.warning("Bildirishnoma workerida xato yuz berdi")
            try:
                await asyncio.wait_for(stop.wait(), timeout=delay)
            except TimeoutError:
                pass
