import { lazy, useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import './admin-global.css';
import { AdminLayout } from './AdminLayout';
import { ToastProvider } from './components/Toast';

const AdminNotifications = lazy(() => import('./pages/AdminNotifications').then((module) => ({ default: module.AdminNotifications })));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard').then((module) => ({ default: module.AdminDashboard })));
const AdminDrivers = lazy(() => import('./pages/AdminDrivers').then((module) => ({ default: module.AdminDrivers })));
const AdminMonitoring = lazy(() => import('./pages/AdminMonitoring').then((module) => ({ default: module.AdminMonitoring })));
const AdminOrders = lazy(() => import('./pages/AdminOrders').then((module) => ({ default: module.AdminOrders })));
const AdminProfile = lazy(() => import('./pages/AdminProfile').then((module) => ({ default: module.AdminProfile })));
const AdminSettings = lazy(() => import('./pages/AdminSettings').then((module) => ({ default: module.AdminSettings })));
const AdminTickets = lazy(() => import('./pages/AdminTickets').then((module) => ({ default: module.AdminTickets })));
const AdminTruckTypes = lazy(() => import('./pages/AdminTruckTypes').then((module) => ({ default: module.AdminTruckTypes })));
const AdminUsers = lazy(() => import('./pages/AdminUsers').then((module) => ({ default: module.AdminUsers })));

export function AdminApp() {
  // Admin — desktop panel: index.css dagi #root 480px cheklovini ochish uchun belgi qo'yamiz.
  useEffect(() => {
    document.documentElement.setAttribute('data-admin', '');
    return () => document.documentElement.removeAttribute('data-admin');
  }, []);

  return (
    <ToastProvider>
      <Routes>
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<AdminDashboard />} />
          <Route path="orders" element={<AdminOrders />} />
          <Route path="drivers" element={<AdminDrivers />} />
          <Route path="users" element={<AdminUsers />} />
          <Route path="truck-types" element={<AdminTruckTypes />} />
          <Route path="tickets" element={<AdminTickets />} />
          <Route path="notifications" element={<AdminNotifications />} />
          <Route path="monitoring" element={<AdminMonitoring />} />
          <Route path="settings" element={<AdminSettings />} />
          <Route path="profile" element={<AdminProfile />} />
        </Route>
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    </ToastProvider>
  );
}
