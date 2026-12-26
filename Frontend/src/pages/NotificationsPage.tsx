import { dateLocale } from '../i18n/language';
import { interpolate as f, translate as t, useLocale } from "../i18n/language";
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { getNotifications, markAllNotificationsRead, markNotificationRead, type NotificationItem } from '../api/notifications';
import { getUnreadSummary } from '../api/support';
import { BackIcon, BellIcon, CheckIcon, ChevronRightIcon, MessagesNavIcon } from '../components/icons';
import styles from './NotificationsPage.module.css';

function errorText(err: unknown) { return err instanceof ApiError ? err.message : t("Bildirishnomalar yuklanmadi. Qayta urinib ko‘ring."); }
const stamp = () => new Intl.DateTimeFormat(dateLocale(), { dateStyle: 'medium', timeStyle: 'short' });

export function NotificationsPage() {
  useLocale();
  const navigate = useNavigate();
  const { state } = useLocation();
  const backPath = typeof state?.from === 'string' && /^\/(?:orders|profile|earnings|map)?$/.test(state.from) ? state.from : '/';
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [supportUnread, setSupportUnread] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const request = useRef(0);
  const load = useCallback(async (before?: number, silent = false) => {
    const sequence = ++request.current;
    if (!silent) setLoading(true);
    if (!silent) setError('');
    try {
      const rows = await getNotifications(before);
      if (sequence !== request.current) return;
      setItems((old) => before ? [...old, ...rows.filter((r) => !old.some((o) => o.id === r.id))] :
        silent ? [...rows, ...old.filter((o) => !rows.some((r) => r.id === o.id) && o.id < (rows.at(-1)?.id ?? 0))] : rows);
      if (!silent || before) setMore(rows.length === 30);
    } catch (err) { if (sequence === request.current && !silent) setError(errorText(err)); }
    finally { if (sequence === request.current) setLoading(false); }
  }, []);
  useEffect(() => {
    void load();
    const refreshSupport = () => getUnreadSummary().then((s) => setSupportUnread(s.tickets)).catch(() => undefined);
    void refreshSupport();
    const refresh = () => { if (!document.hidden) { void load(undefined, true); void refreshSupport(); } };
    const timer = window.setInterval(refresh, 45_000);
    document.addEventListener('visibilitychange', refresh);
    return () => { request.current += 1; clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [load]);

  async function open(item: NotificationItem) {
    setExpanded((old) => { const next = new Set(old); if (next.has(item.id)) next.delete(item.id); else next.add(item.id); return next; });
    if (item.read_at) return;
    try {
      await markNotificationRead(item.id);
      setItems((old) => old.map((i) => i.id === item.id ? { ...i, read_at: new Date().toISOString() } : i));
    } catch (err) { setError(errorText(err)); }
  }
  async function readAll() {
    if (busy) return;
    setBusy(true); setError('');
    try {
      await markAllNotificationsRead();
      setItems((old) => old.map((i) => ({ ...i, read_at: i.read_at ?? new Date().toISOString() })));
    } catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <button type="button" className={styles.icon} aria-label={t("Orqaga")} onClick={() => navigate(backPath, { replace: true })}><BackIcon /></button>
        <h1>{t("Bildirishnomalar")}</h1>
        <button type="button" className={styles.icon} title={t("Barchasini o‘qilgan deb belgilash")} aria-label={t("Barchasini o‘qilgan deb belgilash")} disabled={busy || !items.length} onClick={() => void readAll()}><CheckIcon /></button>
      </header>
      <button type="button" className={styles.support} onClick={() => navigate('/messages')}>
        <span className={styles.symbol}><MessagesNavIcon /></span><span className={styles.supportText}><strong>{t("Yordam chati")}</strong><small>{supportUnread ? f('{0} ta o‘qilmagan javob', supportUnread) : t("Operator bilan yozishmalar")}</small></span><ChevronRightIcon />
      </button>
      <div className={styles.sectionTitle}>{t("Admin xabarlari")}</div>
      {error && <div role="alert" className={styles.error}>{error}<button type="button" onClick={() => void load()}>{t("Qayta urinish")}</button></div>}
      {loading && items.length === 0 && <p role="status" className={styles.empty}>{t("Yuklanmoqda…")}</p>}
      {!loading && !error && !items.length && <div className={styles.empty}><BellIcon size={32} /><strong>{t("Hozircha bildirishnoma yo‘q")}</strong><span>{t("Admin xabarlari shu yerda ko‘rinadi.")}</span></div>}
      <div className={styles.list}>
        {items.map((item) => <button key={item.id} type="button" className={item.read_at ? styles.item : styles.unreadItem}
          aria-expanded={expanded.has(item.id)} onClick={() => void open(item)}>
          <span className={styles.symbol}><BellIcon /></span>
          <span className={styles.itemText}><span className={styles.itemTop}><strong>{t("YUK · Admin")}</strong>{!item.read_at && <span className={styles.dot} aria-label={t("O‘qilmagan")} />}</span><time dateTime={item.created_at}>{stamp().format(new Date(item.created_at))}</time><span className={expanded.has(item.id) ? styles.fullText : styles.preview}>{item.text}</span></span>
          <ChevronRightIcon />
        </button>)}
      </div>
      {more && <button type="button" className={styles.loadMore} disabled={loading} onClick={() => void load(items.at(-1)?.id)}>{loading ? t("Yuklanmoqda…") : t("Oldingi xabarlar")}</button>}
    </div>
  );
}
