from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import httpx
import pytest
from pydantic import ValidationError

from Admin_panel.telegram_router import TargetInput
from services.telegram_broadcast import deliver, next_slot


def test_schedule_rolls_over_in_tashkent():
    now = datetime(2026, 12, 9, 13, tzinfo=timezone.utc)
    assert next_slot(["09:00", "18:00"], now) == datetime(
        2026, 12, 10, 4, tzinfo=timezone.utc,
    )


def test_schedule_requires_time_when_enabled():
    params = dict(name="Test", chat_id="-100123", text="Salom", times=[])
    assert TargetInput(**params).values()["next_at"] is None
    with pytest.raises(ValidationError):
        TargetInput(**params, enabled=True)
    with pytest.raises(ValidationError):
        TargetInput(**(params | {"chat_id": "123"}))


@pytest.mark.parametrize(
    ("code", "body", "state"),
    [
        (200, {"ok": True, "result": {"message_id": 23}}, "sent"),
        (403, {"ok": False}, "failed"),
        (429, {"ok": False, "parameters": {"retry_after": 4}}, "queued"),
        (502, {"ok": False}, "unknown"),
    ],
)
async def test_delivery_outcomes(code, body, state):
    now = datetime.now(timezone.utc)
    job = SimpleNamespace(chat_id="-100123", text="<salom>", scheduled_at=now, attempts=0)

    def respond(request):
        assert request.url.path == "/sendMessage"
        assert b"parse_mode" not in request.content
        return httpx.Response(code, json=body)

    async with httpx.AsyncClient(
        base_url="https://telegram.invalid", transport=httpx.MockTransport(respond),
    ) as client:
        result = await deliver(client, job, now)
        assert result["state"] == state
        if state == "queued":
            assert result["available_at"] >= now + timedelta(seconds=4)
        assert (await deliver(client, job, now + timedelta(minutes=6)))["state"] == "failed"
