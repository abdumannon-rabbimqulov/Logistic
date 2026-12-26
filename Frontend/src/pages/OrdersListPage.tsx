import { translate as t, useLocale } from "../i18n/language";
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { listMyOrders } from '../api/orders';
import { BottomNav } from '../components/BottomNav';
import { OrderStatusBadge } from '../components/OrderStatusBadge';
import { SupportBellButton } from '../components/SupportBellButton';
import { ChevronRightIcon, OrdersNavIcon, PlusIcon } from '../components/icons';
import type { OrderListItem } from '../types/api';
import { formatPrice, formatRelativeDate } from '../utils/format';
import styles from './OrdersListPage.module.css';

const FILTERS = [
  { value: 'all', label: 'Barchasi' },
  { value: 'active', label: 'Faol' },
  { value: 'past', label: 'Yakunlangan' },
] as const;
type Filter = typeof FILTERS[number]['value'];
const past = (order: OrderListItem) => order.status === 'COMPLETED' || order.status === 'CANCELLED';

export function OrdersListPage() {
  const locale = useLocale();
  const navigate = useNavigate();
  const [orders, setOrders] = useState<OrderListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('all');
  const request = useRef(0);

  const load = useCallback(async () => {
    const id = ++request.current;
    setError(null);
    setLoading(true);
    try {
      const result = await listMyOrders();
      if (id === request.current) setOrders(result);
    } catch (err) {
      if (id === request.current) setError(err instanceof ApiError ? err.message : t("Buyurtmalar yuklanmadi"));
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, []);

  useEffect(() => { document.title = t("Buyurtmalar · YUK"); }, [locale]);
  useEffect(() => {
    void load();
    return () => { request.current += 1; };
  }, [load]);

  const visible = useMemo(() => orders?.filter((order) => filter === 'all' || (filter === 'past' ? past(order) : !past(order))) ?? [], [orders, filter]);

  return (
    <main className={styles.page}>
      <header className={styles.topBar}>
        <h1 className={styles.title}>{t("Buyurtmalar")}</h1>
        <SupportBellButton />
      </header>
      <div className={styles.toolbar}>
        <div className={styles.filters} role="group" aria-label={t("Buyurtma holati")}>
          {FILTERS.map((item) => (
            <button key={item.value} type="button" aria-pressed={filter === item.value} onClick={() => setFilter(item.value)} className={filter === item.value ? styles.filterActive : styles.filter}>{t(item.label)}</button>
          ))}
        </div>
        <button className={styles.newButton} type="button" onClick={() => navigate('/order/new')}><PlusIcon color="#fff" />{" "}{t("Yangi buyurtma")}</button>
      </div>
      {error && <div className={styles.error} role="alert"><span>{error}{orders && t(" · Oxirgi yuklangan ro‘yxat")}</span><button className={styles.retryBtn} onClick={() => void load()}>{t("Qayta urinish")}</button></div>}
      {loading && orders === null && <div className={styles.empty} role="status">{t("Buyurtmalar yuklanmoqda…")}</div>}
      {!error && !loading && visible.length === 0 && (
        <div className={styles.empty}>
          <OrdersNavIcon color="var(--color-text-secondary)" />
          <strong>{filter === 'all' ? t("Hali buyurtmalar yo'q") : filter === 'active' ? t("Faol buyurtmalar yo'q") : t("Yakunlangan buyurtmalar yo'q")}</strong>
          <span>{filter === 'all' ? t("Yangi buyurtma tugmasi orqali yuk jo‘nating.") : t("Barchasi bo‘limidan boshqa buyurtmalarni ko‘rishingiz mumkin.")}</span>
        </div>
      )}
      <div className={styles.list} aria-busy={loading}>
        {visible.map((order) => (
          <button type="button" key={order.id} className={styles.card} onClick={() => navigate(`/orders/${order.id}`)}>
            <div className={styles.cardTop}><span className={styles.cargoName}>{order.cargo_name}</span><OrderStatusBadge status={order.status} /></div>
            <div className={styles.route}>
              <span className={styles.routeLine}><i className={styles.originDot} />{order.origin?.address || t("Yuk olish manzili")}</span>
              <span className={styles.routeLine}><i className={styles.destinationDot} />{order.destination?.address || t("Yetkazish manzili")}</span>
            </div>
            <div className={styles.cardFoot}><span className={styles.meta}>{formatRelativeDate(order.created_at)}</span><span className={styles.price}>{formatPrice(order.price)} {order.currency}</span><ChevronRightIcon /></div>
          </button>
        ))}
      </div>
      <BottomNav />
    </main>
  );
}
