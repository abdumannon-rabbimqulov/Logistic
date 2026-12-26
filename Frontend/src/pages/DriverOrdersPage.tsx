import { translate as t, useLocale } from "../i18n/language";
import { SupportBellButton } from '../components/SupportBellButton';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { listAvailableOrders, listMyOrders } from '../api/orders';
import { DriverBottomNav } from '../components/DriverBottomNav';
import { ChevronRightIcon } from '../components/icons';
import type { OrderListItem, OrderStatus } from '../types/api';
import { formatPrice, formatRelativeDate, routeLabel, statusLabel } from '../utils/format';
import styles from './DriverOrdersPage.module.css';

const ACTIVE_STATUSES = new Set<OrderStatus>(['SCHEDULED', 'ACCEPTED', 'IN_PROGRESS']);

/** "Mening" — menga biriktirilganlar (GET /orders);
 *  "Mavjud" — hali haydovchisi topilmagan buyurtmalar (GET /orders/available/list). */
type Tab = 'mine' | 'available';

function statusClass(status: OrderStatus): string {
  if (ACTIVE_STATUSES.has(status)) return styles.chipActive;
  if (status === 'COMPLETED') return styles.chipDone;
  if (status === 'CANCELLED') return styles.chipCancelled;
  return styles.chipNeutral;
}

export function DriverOrdersPage() {
  useLocale();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('mine');
  const [orders, setOrders] = useState<OrderListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const request = useRef(0);
  const load = useCallback(async (which: Tab) => {
    const id = ++request.current;
    setOrders(null);
    setError(null);
    try {
      const result = which === 'mine' ? await listMyOrders() : await listAvailableOrders();
      if (id === request.current) setOrders(result);
    } catch (err) {
      if (id !== request.current) return;
      setError(err instanceof ApiError ? err.message : t("Buyurtmalar yuklanmadi"));
      setOrders([]);
    }
  }, []);

  useEffect(() => {
    void load(tab);
    return () => { request.current += 1; };
  }, [tab, load]);

  const isMine = tab === 'mine';

  return (
    <div className={styles.page}>
      <div className={styles.scroll}>
        <div className={styles.titleRow}><div className={styles.title}>{t("Buyurtmalar")}</div><SupportBellButton /></div>

        <div className={styles.tabs}>
          <button className={isMine ? styles.tabActive : styles.tab} aria-pressed={isMine} onClick={() => setTab('mine')}>{t("Mening buyurtmalarim")}</button>
          <button
            className={!isMine ? styles.tabActive : styles.tab}
            aria-pressed={!isMine} onClick={() => setTab('available')}
          >{t("Mavjud")}</button>
        </div>

        {error && <div className={styles.errorBanner} role="alert">{error}<button type="button" className={styles.retryBtn} onClick={() => void load(tab)}>{t("Qayta urinish")}</button></div>}

        {orders === null && <div className={styles.spinner} role="status" aria-label={t("Buyurtmalar yuklanmoqda")} />}

        {orders && orders.length === 0 && !error && (
          <div className={styles.empty}>
            <div className={styles.emptyTitle}>
              {isMine ? t("Hali buyurtma yo'q") : t("Hozircha ochiq buyurtma yo'q")}
            </div>
            <div className={styles.emptyHint}>
              {isMine
                ? t("Liniyaga chiqib birinchi taklifni qabul qiling.")
                : t("Yangi buyurtma paydo bo'lganda taklif o'zi keladi.")}
            </div>
          </div>
        )}

        {/* Ro'yxatdan to'g'ridan-to'g'ri qabul qilish yo'li ATAYLAB yo'q: navbat va
            60 soniyalik taklif oynasi server tomonida boshqariladi (dispatch), aks
            holda bir buyurtmani bir necha haydovchi bir vaqtda olishga urinardi. */}
        {!isMine && orders != null && orders.length > 0 && (
          <div className={styles.availableHint}>{t("Bu ro'yxat ma'lumot uchun. Buyurtma sizga navbat bo'yicha taklif sifatida keladi — uni bosh sahifada qabul qilasiz.")}</div>
        )}

        <div className={styles.list}>
          {orders?.map((order) => (
            <button
              key={order.id}
              className={styles.row}
              disabled={!isMine}
              onClick={isMine ? () => navigate(`/active/${order.id}`) : undefined}
            >
              <div className={styles.rowMain}>
                <div className={styles.rowTop}>
                  <span className={styles.cargo}>{order.cargo_name}</span>
                  <span className={statusClass(order.status)}>{statusLabel(order.status)}</span>
                </div>
                <div className={styles.route}>{routeLabel(order.origin?.address, order.destination?.address)}</div>
                <div className={styles.rowMeta}>
                  {formatRelativeDate(order.created_at)} · {order.weight} t
                </div>
              </div>
              <div className={styles.rowRight}>
                <span className={styles.price}>
                  {formatPrice(order.price)} {order.currency}
                </span>
                {isMine && <ChevronRightIcon />}
              </div>
            </button>
          ))}
        </div>
      </div>

      <DriverBottomNav />
    </div>
  );
}
