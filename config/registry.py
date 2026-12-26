# register.py
from config.base import Base
from users.models import User, UserRole, BalanceTransaction, BalanceTransactionType, VerificationCode
from driver.models import Driver, TruckType, DriverVerificationStatus
from order.models import Order, OrderWaypoint, OrderRoutePostGIS, OrderStatus, WaypointType, WaypointStatus
from order.dispatch_models import DispatchAttempt, DispatchAttemptStatus, DispatchMatchType
from Admin_panel.models import PlatformSettings
from services.outbox import OutboxEvent
from services.telegram_broadcast import DELIVERY, TARGET
from services.announcements import CAMPAIGN, RECIPIENT
from services.pricing_v2_admin import PricingV2Tariff

# Barcha modellarni SQLAlchemy ro'yxatidan o'tkazish (Registry) kafolati
__all__ = [
    "Base",
    "User", "UserRole", "BalanceTransaction", "BalanceTransactionType", "VerificationCode",
    "Driver", "TruckType", "DriverVerificationStatus",
    "Order", "OrderWaypoint", "OrderRoutePostGIS", "OrderStatus", "WaypointType", "WaypointStatus",
    "DispatchAttempt", "DispatchAttemptStatus", "DispatchMatchType",
    "PlatformSettings",
    "OutboxEvent", "PricingV2Tariff", "TARGET", "DELIVERY", "CAMPAIGN", "RECIPIENT",
]