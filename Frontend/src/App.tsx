import { translate as t, useLocale } from "./i18n/language";
import { lazy, Suspense } from 'react';
import { matchPath, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import styles from './App.module.css';
import { AuthProvider, useAuth } from './auth/AuthProvider';
import { getAccessToken } from './api/client';
import { useChatDeepLink } from './components/chat/useChatDeepLink';

import { getInitData } from './telegram';
import { LogoutButton } from './components/LogoutButton';

const NotificationsPage = lazy(() => import('./pages/NotificationsPage').then((module) => ({ default: module.NotificationsPage })));
const HomePage = lazy(() => import('./pages/HomePage').then((module) => ({ default: module.HomePage })));
const LiveMapPage = lazy(() => import('./pages/LiveMapPage').then((module) => ({ default: module.LiveMapPage })));
const LocalLoginPage = lazy(() => import('./pages/LocalLoginPage').then((module) => ({ default: module.LocalLoginPage })));
const OrderChatPage = lazy(() => import('./pages/OrderChatPage').then((module) => ({ default: module.OrderChatPage })));
const OrderPage = lazy(() => import('./pages/OrderPage').then((module) => ({ default: module.OrderPage })));
const SupportChatPage = lazy(() => import('./pages/SupportChatPage').then((module) => ({ default: module.SupportChatPage })));
const OrderTrackingPage = lazy(() => import('./pages/OrderTrackingPage').then((module) => ({ default: module.OrderTrackingPage })));
const OrdersListPage = lazy(() => import('./pages/OrdersListPage').then((module) => ({ default: module.OrdersListPage })));
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((module) => ({ default: module.ProfilePage })));
const RegisterPage = lazy(() => import('./pages/RegisterPage').then((module) => ({ default: module.RegisterPage })));
const PublicLandingPage = lazy(() => import('./pages/PublicLandingPage').then((module) => ({ default: module.PublicLandingPage })));

const AdminApp = lazy(() => import('./admin/AdminApp').then(({ AdminApp }) => ({ default: AdminApp })));
const ManagerApp = lazy(() => import('./manager/ManagerApp').then(({ ManagerApp }) => ({ default: ManagerApp })));
const DriverGate = lazy(() => import('./pages/DriverGate').then(({ DriverGate }) => ({ default: DriverGate })));

function LoadingScreen() {
  useLocale();
  return <div className={styles.centerScreen}><div className={styles.spinner} role="status" aria-label={t("Yuklanmoqda")} /></div>;
}

function SenderApp() {
  useLocale();
  // Telegram'dagi "Chatni ochish" (`startapp=chat_<id>`) — chat sahifasiga o'tish.
  useChatDeepLink();
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/order/new" element={<OrderPage />} />
      <Route path="/orders" element={<OrdersListPage />} />
      <Route path="/orders/:orderId" element={<OrderTrackingPage />} />
      <Route path="/orders/:orderId/chat" element={<OrderChatPage />} />
      <Route path="/map" element={<LiveMapPage role="sender" />} />
      {/* Yordam xizmati — har foydalanuvchiga bitta chat. Eski `/messages/:id` havolalari ham shu yerga. */}
      <Route path="/notifications" element={<NotificationsPage />} />
      <Route path="/messages" element={<SupportChatPage />} />
      <Route path="/messages/:ticketId" element={<Navigate to="/messages" replace />} />
      <Route path="/profile" element={<ProfilePage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function AuthGate() {
  useLocale();
  const { status, errorMessage, retry } = useAuth();
  const { pathname } = useLocation();
  const onLoginPage = Boolean(matchPath('/login', pathname));

  if (onLoginPage && status !== 'loading' && status !== 'local-login' && status !== 'signed-out' && status !== 'error') {
    const destination = status === 'admin' ? '/admin' : status === 'manager' ? '/manager' : '/';
    return <Navigate to={destination} replace />;
  }

  switch (status) {
    case 'loading':
      return <LoadingScreen />;

    case 'signed-out':
      if (!getInitData()) return onLoginPage ? <LocalLoginPage showHomeLink /> : <Navigate to="/login" replace />;
      return (
        <div className={styles.centerScreen}>
          <div className={styles.message} role="status">{t("Hisobdan chiqdingiz.")}</div>
          <button type="button" className={styles.retryBtn} onClick={retry}>{t("Telegram orqali kirish")}</button>
        </div>
      );

    case 'error':
      return (
        <div className={styles.centerScreen}>
          <div className={styles.wordmark}>YUK</div>
          <div className={styles.message}>{errorMessage ?? t("Kirishda xato yuz berdi")}</div>
          <button className={styles.retryBtn} onClick={retry}>{t("Qayta urinish")}</button>
        </div>
      );

    case 'local-login':
      return <LocalLoginPage showHomeLink={onLoginPage} />;

    case 'guest':
      return <RegisterPage />;

    case 'sender':
      return <SenderApp />;

    case 'driver':
      return <DriverGate />;

    case 'admin':
      return <AdminApp />;

    case 'manager':
      return <ManagerApp />;

    case 'unsupported':
      return (
        <div className={styles.centerScreen}>
          <div className={styles.wordmark}>YUK</div>
          <div className={styles.message}>{t("Bu ilova sender/haydovchi uchun. Sizning rolingiz uchun mo'ljallanmagan.")}</div>
          <LogoutButton />
        </div>
      );
  }
}

export default function App() {
  useLocale();
  const { pathname } = useLocation();
  // Ommaviy bosh sahifa Telegram tashqarisida, login sessiyasi yo'q tashrifchiga
  // ko'rsatiladi. Telegram Mini App va mavjud sessiyali brauzer odatdagi oqimda qoladi.
  if (pathname === '/' && !getInitData() && !getAccessToken()) {
    return <Suspense fallback={<LoadingScreen />}><PublicLandingPage /></Suspense>;
  }

  return (
    <AuthProvider>
      <Suspense fallback={<LoadingScreen />}>
        <AuthGate />
      </Suspense>
    </AuthProvider>
  );
}
