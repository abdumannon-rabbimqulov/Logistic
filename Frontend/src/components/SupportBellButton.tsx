import { interpolate as f, translate as t, useLocale } from "../i18n/language";
import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { getNotificationUnread } from '../api/notifications';
import { getUnreadSummary } from '../api/support';
import { BellIcon } from './icons';
import styles from './SupportBellButton.module.css';

/** A bell opens the inbox, NEVER a chat. Support replies remain a separate link in that inbox. */
export function SupportBellButton() {
  useLocale();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [announcements, setAnnouncements] = useState(0);
  const [support, setSupport] = useState(0);
  const refresh = useCallback(async () => {
    if (document.hidden) return;
    const [a, b] = await Promise.allSettled([getNotificationUnread(), getUnreadSummary()]);
    if (a.status === 'fulfilled') setAnnouncements(a.value.count);
    if (b.status === 'fulfilled') setSupport(b.value.tickets);
  }, []);
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 45_000);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [refresh]);
  const unread = announcements + support;
  return (
    <button type="button" className={styles.iconCircle} onClick={() => navigate('/notifications', { state: { from: pathname } })}
      aria-label={unread ? f('Bildirishnomalar, {0} ta o‘qilmagan', unread) : t("Bildirishnomalar")}>
      <BellIcon />
      {unread > 0 && <span className={styles.badge} aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
    </button>
  );
}
