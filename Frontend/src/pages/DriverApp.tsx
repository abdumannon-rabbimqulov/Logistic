import { lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { getMyDriverCabinetOrNull } from '../api/drivers';
import { useChatDeepLink } from '../components/chat/useChatDeepLink';
import type { DriverCabinet } from '../types/api';
import { useLiveLocation } from '../hooks/useLiveLocation';
import { listMyOrders } from '../api/orders';
import { DriverLocationContext } from './DriverLocationContext';
import { CabinetContext } from './DriverCabinetContext';

const NotificationsPage = lazy(() => import('./NotificationsPage').then((module) => ({ default: module.NotificationsPage })));
const DriverActiveOrderPage = lazy(() => import('./DriverActiveOrderPage').then((module) => ({ default: module.DriverActiveOrderPage })));
const DriverEarningsPage = lazy(() => import('./DriverEarningsPage').then((module) => ({ default: module.DriverEarningsPage })));
const DriverHomePage = lazy(() => import('./DriverHomePage').then((module) => ({ default: module.DriverHomePage })));
const DriverOrdersPage = lazy(() => import('./DriverOrdersPage').then((module) => ({ default: module.DriverOrdersPage })));
const DriverProfilePage = lazy(() => import('./DriverProfilePage').then((module) => ({ default: module.DriverProfilePage })));
const LiveMapPage = lazy(() => import('./LiveMapPage').then((module) => ({ default: module.LiveMapPage })));
const OrderChatPage = lazy(() => import('./OrderChatPage').then((module) => ({ default: module.OrderChatPage })));
const SupportChatPage = lazy(() => import('./SupportChatPage').then((module) => ({ default: module.SupportChatPage })));

interface Props {
  initialCabinet: DriverCabinet;
}

export function DriverApp({ initialCabinet }: Props) {
  const [cabinet, setCabinet] = useState<DriverCabinet>(initialCabinet);
  const { pathname } = useLocation();
  const [activeTrip, setActiveTrip] = useState(false);
  const tripRevision = useRef(0);
  const setTripActive = useCallback((active: boolean) => { tripRevision.current += 1; setActiveTrip(active); }, []);
  // One GPS session for the whole cabinet, not one per route. Offline drivers
  // keep tracking only during an active trip; the home map may show a local point.
  const broadcast = !cabinet.is_blocked && (cabinet.is_available || activeTrip);
  const location = useLiveLocation({ broadcast, enabled: broadcast || pathname === '/' || pathname.startsWith('/active/') });
  useEffect(() => {
    if (cabinet.is_available) return;
    let cancelled = false;
    const refresh = () => {
      if (document.hidden) return;
      const revision = tripRevision.current;
      void listMyOrders().then((orders) => {
        if (!cancelled && revision === tripRevision.current) setActiveTrip(orders.some((order) => order.status === 'ACCEPTED' || order.status === 'IN_PROGRESS'));
      }).catch(() => undefined);
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => { cancelled = true; document.removeEventListener('visibilitychange', refresh); };
  }, [cabinet.is_available, pathname]);
  // Telegram'dagi "Chatni ochish" (`startapp=chat_<id>`) — chat sahifasiga o'tish.
  useChatDeepLink();

  async function reloadCabinet() {
    const fresh = await getMyDriverCabinetOrNull();
    if (fresh) setCabinet(fresh);
  }

  return (
    <CabinetContext.Provider value={{ cabinet, setCabinet, reloadCabinet }}>
      <DriverLocationContext.Provider value={{ ...location, setTripActive }}>
      <Routes>
        <Route path="/" element={<DriverHomePage />} />
        <Route path="/active/:orderId" element={<DriverActiveOrderPage />} />
        {/* Buyurtma chati — sender bilan bir xil yo'l (bildirishnoma havolasi ikkalasida ishlaydi). */}
        <Route path="/orders/:orderId/chat" element={<OrderChatPage />} />
        <Route path="/orders" element={<DriverOrdersPage />} />
        <Route path="/earnings" element={<DriverEarningsPage />} />
        <Route path="/map" element={<LiveMapPage role="driver" />} />
        {/* Yordam chati haydovchi uchun ham ochiq — support har qanday autentifikatsiyalangan
            foydalanuvchini qabul qiladi (get_principal), rol farqi yo'q. */}
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/messages" element={<SupportChatPage />} />
        <Route path="/messages/:ticketId" element={<Navigate to="/messages" replace />} />
        <Route path="/profile" element={<DriverProfilePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </DriverLocationContext.Provider>
    </CabinetContext.Provider>
  );
}
