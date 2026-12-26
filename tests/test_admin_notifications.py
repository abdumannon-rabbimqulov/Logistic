"""Notifications: authorization, scoped inbox, idempotency, and Telegram parity."""
import json
from datetime import datetime, timezone
from types import SimpleNamespace
from uuid import uuid4

import httpx
import pytest
from fastapi import FastAPI
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from Admin_panel.notifications_router import router as admin_router
from config.base import Base
from config.config import get_db
from services import announcements
from users.auth import get_current_active_user
from users.models import User, UserRole
from users.notifications_router import router as inbox_router


@pytest.mark.asyncio
async def test_admin_notification_inbox_and_telegram(monkeypatch):
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    sessions = async_sessionmaker(engine, expire_on_commit=False)
    async with engine.begin() as conn:
        await conn.run_sync(lambda sync: Base.metadata.create_all(sync, tables=[
            User.__table__, announcements.CAMPAIGN, announcements.RECIPIENT,
        ]))
    async with sessions.begin() as db:
        await db.execute(User.__table__.insert(), [
            dict(id=90101, full_name="Admin", role=UserRole.ADMIN, is_active=True, is_banned=False),
            dict(id=90102, full_name="Driver", role=UserRole.DRIVER, is_active=True, is_banned=False),
            dict(id=90103, full_name="Sender", role=UserRole.SENDER, is_active=True, is_banned=False),
            dict(id=90104, full_name="Blocked", role=UserRole.DRIVER, is_active=True, is_banned=True),
            dict(id=90105, full_name="Inactive", role=UserRole.DRIVER, is_active=False, is_banned=False),
        ])
    monkeypatch.setattr(announcements, "async_session", sessions)
    app = FastAPI()
    app.include_router(admin_router)
    app.include_router(inbox_router)
    current = SimpleNamespace(id=90103, role=UserRole.SENDER)

    async def db_override():
        async with sessions() as db:
            yield db

    async def user_override():
        return current

    app.dependency_overrides[get_db] = db_override
    app.dependency_overrides[get_current_active_user] = user_override
    message = "Sinov xabari: <GPS>\nYo‘l ochiq. 🚚"
    payload = dict(request_key=str(uuid4()), audience="driver", text=message)
    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            assert (await client.post("/system/notifications", json=payload)).status_code == 403
            current.id, current.role = 90101, UserRole.ADMIN
            assert (await client.get("/system/notifications/audience", params={"audience": "driver"})).json() == {"count": 1}
            response = await client.post("/system/notifications", json=payload)
            assert response.status_code == 202, response.text
            campaign = response.json()
            assert campaign["recipients"] == 1
            assert (await client.post("/system/notifications", json=payload)).json() == campaign
            assert (await client.post("/system/notifications", json={**payload, "text": "changed"})).status_code == 409
            assert (await client.post("/system/notifications", json={
                **payload, "request_key": str(uuid4()), "audience": "user", "target_user_id": 90104,
            })).status_code == 400
            current.id, current.role = 90103, UserRole.SENDER
            assert (await client.get("/notifications")).json() == []
            assert (await client.post(f"/notifications/{campaign['id']}/read")).status_code == 404
            current.id, current.role = 90102, UserRole.DRIVER
            items = (await client.get("/notifications")).json()
            assert len(items) == 1 and items[0]["text"] == message and items[0]["read_at"] is None
            assert (await client.get("/notifications/unread")).json() == {"count": 1}
            assert (await client.post(f"/notifications/{campaign['id']}/read")).status_code == 200
            assert (await client.get("/notifications/unread")).json() == {"count": 0}
            job = await announcements.claim(datetime.now(timezone.utc))
            assert job.user_id == 90102 and job.text == items[0]["text"]

            def fake_telegram(request):
                assert request.url.path.endswith("/sendMessage")
                assert json.loads(request.content) == {"chat_id": 90102, "text": message}
                return httpx.Response(200, json={"ok": True, "result": {"message_id": 123}})

            async with httpx.AsyncClient(transport=httpx.MockTransport(fake_telegram), base_url="https://test/") as bot:
                result = await announcements.deliver(bot, job, datetime.now(timezone.utc))
            await announcements.finish(job, result)
            assert await announcements.claim(datetime.now(timezone.utc)) is None
            current.id, current.role = 90101, UserRole.ADMIN
            history = (await client.get("/system/notifications")).json()
            assert len(history) == 1 and history[0]["sent"] == history[0]["total"] == history[0]["read"] == 1
    finally:
        await engine.dispose()
