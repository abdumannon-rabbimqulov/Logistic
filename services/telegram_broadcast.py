"""Persistent delivery queue for admin Telegram announcements."""

import asyncio
import logging
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import httpx
from sqlalchemy import JSON, CheckConstraint, Column, DateTime, ForeignKey, Integer, String, Table, Text, UniqueConstraint, select, update

from config.base import Base
from config.config import BOT_TOKEN, async_session

TARGET = Table(
    "telegram_targets", Base.metadata,
    Column("id", Integer, primary_key=True),
    Column("name", String(100), nullable=False),
    Column("chat_id", String(20), unique=True, nullable=False),
    Column("text", Text, nullable=False),
    Column("times", JSON, nullable=False),
    Column("next_at", DateTime(timezone=True), index=True),
)
DELIVERY = Table(
    "telegram_deliveries", Base.metadata,
    Column("id", Integer, primary_key=True),
    Column("target_id", ForeignKey("telegram_targets.id"), nullable=False, index=True),
    Column("chat_id", String(20), nullable=False),
    Column("text", Text, nullable=False),
    Column("request_key", String(36)),
    Column("scheduled_at", DateTime(timezone=True)),
    Column("available_at", DateTime(timezone=True), nullable=False, index=True),
    Column("state", String(16), nullable=False),
    Column("detail", String(200)),
    Column("attempts", Integer, nullable=False),
    Column("message_id", Integer),
    UniqueConstraint("target_id", "request_key"),
    UniqueConstraint("target_id", "scheduled_at"),
    CheckConstraint("state in ('queued', 'sending', 'sent', 'failed', 'unknown')"),
)
TASHKENT = ZoneInfo("Asia/Tashkent")
GRACE = timedelta(minutes=5)
logger = logging.getLogger(__name__)


def next_slot(times: list[str], now: datetime) -> datetime:
    local = now.astimezone(TASHKENT)
    for value in times:
        hour, minute = map(int, value.split(":"))
        slot = local.replace(hour=hour, minute=minute, second=0, microsecond=0)
        if slot > local:
            return slot.astimezone(timezone.utc)
    hour, minute = map(int, times[0].split(":"))
    return (local + timedelta(days=1)).replace(
        hour=hour, minute=minute, second=0, microsecond=0
    ).astimezone(timezone.utc)


def delivery_values(target, now: datetime) -> dict:
    return dict(
        target_id=target.id, chat_id=target.chat_id, text=target.text,
        available_at=now, state="queued", attempts=0,
    )


async def claim(now: datetime):
    async with async_session.begin() as db:
        targets = (await db.execute(
            select(TARGET).where(TARGET.c.next_at <= now)
            .order_by(TARGET.c.next_at).limit(50).with_for_update(skip_locked=True)
        )).all()
        for target in targets:
            if now - target.next_at <= GRACE:
                await db.execute(DELIVERY.insert().values(
                    **delivery_values(target, now), scheduled_at=target.next_at,
                ))
            await db.execute(update(TARGET).where(TARGET.c.id == target.id).values(
                next_at=next_slot(target.times, now),
            ))

        await db.execute(update(DELIVERY).where(
            DELIVERY.c.state == "sending", DELIVERY.c.available_at <= now,
        ).values(state="unknown", detail="Yuborilgani tasdiqlanmadi"))
        job = (await db.execute(select(DELIVERY).where(
            DELIVERY.c.state == "queued", DELIVERY.c.available_at <= now,
        ).order_by(DELIVERY.c.available_at, DELIVERY.c.id)
          .limit(1).with_for_update(skip_locked=True))).first()
        if job:
            await db.execute(update(DELIVERY).where(DELIVERY.c.id == job.id).values(
                state="sending", available_at=now + timedelta(minutes=2),
                attempts=job.attempts + 1,
            ))
        return job


async def deliver(client: httpx.AsyncClient, job, now: datetime) -> dict:
    if job.scheduled_at and now - job.scheduled_at > GRACE:
        return dict(state="failed", detail="Yuborish vaqti o‘tib ketdi")
    try:
        response = await client.post("sendMessage", json={
            "chat_id": int(job.chat_id), "text": job.text,
        })
        data = response.json()
        if response.is_success and data.get("ok"):
            return dict(state="sent", message_id=data["result"]["message_id"], detail=None)
        if response.status_code == 429:
            delay = max(1, int(data.get("parameters", {}).get("retry_after", 1)))
            retry_at = datetime.now(timezone.utc) + timedelta(seconds=delay)
            if job.attempts < 2 and (not job.scheduled_at or retry_at <= job.scheduled_at + GRACE):
                return dict(state="queued", available_at=retry_at, detail="Telegram limiti")
            return dict(state="failed", detail="Telegram yuborish limiti")
        if response.status_code in (400, 403, 404):
            return dict(state="failed", detail="Chat ID va botning yozish huquqini tekshiring")
        if response.status_code < 500 and data.get("ok") is False:
            return dict(state="failed", detail="Telegram xabarni rad etdi")
    except (httpx.HTTPError, ValueError, TypeError, KeyError, AttributeError, OverflowError):
        pass
    return dict(state="unknown", detail="Yuborilgani tasdiqlanmadi")


async def run(stop: asyncio.Event) -> None:
    url = f"https://api.telegram.org/bot{BOT_TOKEN}/"
    async with httpx.AsyncClient(base_url=url, timeout=8) as client:
        while not stop.is_set():
            try:
                job = await claim(datetime.now(timezone.utc))
                if job:
                    result = await asyncio.wait_for(
                        deliver(client, job, datetime.now(timezone.utc)), timeout=20,
                    )
                    async with async_session.begin() as db:
                        await db.execute(update(DELIVERY).where(
                            DELIVERY.c.id == job.id, DELIVERY.c.state == "sending",
                        ).values(**result))
                    continue
            except Exception:
                logger.warning("Telegram xabarlari workerida xato yuz berdi")
            try:
                await asyncio.wait_for(stop.wait(), timeout=2)
            except TimeoutError:
                pass
