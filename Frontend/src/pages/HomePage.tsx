import { interpolate as f, translate as t, useLocale } from "../i18n/language";
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { listMyOrders } from '../api/orders';
import { listTruckTypes } from '../api/truckTypes';
import { AddressSearchSheet } from '../components/AddressSearchSheet';
import { BottomSheetModal } from '../components/BottomSheetModal';
import { BottomNav } from '../components/BottomNav';
import { ChevronRightIcon, HomeAddressIcon, PinIcon, PlusIcon, WorkAddressIcon, truckIconFor } from '../components/icons';
import { SupportBellButton } from '../components/SupportBellButton';
import { useSavedAddresses } from '../hooks/useSavedAddresses';
import type { GeocodeSuggestion, OrderListItem, TruckType } from '../types/api';
import type { OrderPrefillState } from '../types/navigation';
import { formatPrice, formatRelativeDate, routeLabel } from '../utils/format';
import { orderStatusMeta } from '../utils/orderStatus';
import styles from './HomePage.module.css';

// PENDING ham faol: ilgari "haydovchi qidirilmoqda" buyurtmasi bosh sahifada umuman
// ko'rinmasdi va mijoz uni yo'qotib qo'ygandek his qilardi.
const ACTIVE_STATUSES = new Set(['PENDING', 'SCHEDULED', 'ACCEPTED', 'IN_PROGRESS']);
const PAST_STATUSES = new Set(['COMPLETED', 'CANCELLED']);

export function HomePage() {
  const locale = useLocale();
  const navigate = useNavigate();
  const { addresses, add, remove } = useSavedAddresses();
  const [savingAddress, setSavingAddress] = useState(false);
  const [addressDraft, setAddressDraft] = useState<GeocodeSuggestion | null>(null);
  const [addressLabel, setAddressLabel] = useState('');
  function saveAddress() {
    if (!addressDraft || !addressLabel.trim()) return;
    add({ label: addressLabel.trim(), address: addressDraft.address, latitude: addressDraft.latitude, longitude: addressDraft.longitude });
    setAddressDraft(null);
    setAddressLabel('');
  }
  const [truckTypes, setTruckTypes] = useState<TruckType[]>([]);
  const [activeOrder, setActiveOrder] = useState<OrderListItem | null>(null);
  const [activeCount, setActiveCount] = useState(0);
  const [recentOrders, setRecentOrders] = useState<OrderListItem[]>([]);
  const [ordersState, setOrdersState] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [truckTypesState, setTruckTypesState] = useState<'loading' | 'loaded' | 'error'>('loading');
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const currentRequest = ++requestId.current;
    setOrdersState((state) => state === 'loaded' ? 'loaded' : 'loading');
    setTruckTypesState((state) => state === 'loaded' ? 'loaded' : 'loading');
    // Ro'yxat yo'nalishlarni o'zi qaytaradi — buyurtma boshiga alohida so'rov kerak emas.
    const [typesResult, ordersResult] = await Promise.allSettled([listTruckTypes(), listMyOrders()]);
    if (currentRequest !== requestId.current) return;

    if (typesResult.status === 'fulfilled') {
      setTruckTypes(typesResult.value);
      setTruckTypesState('loaded');
    } else {
      setTruckTypesState('error');
    }

    if (ordersResult.status === 'fulfilled') {
      const orders = ordersResult.value;
      const active = orders.filter((o) => ACTIVE_STATUSES.has(o.status));
      setActiveOrder(active[0] ?? null);
      setActiveCount(active.length);
      setRecentOrders(orders.filter((o) => PAST_STATUSES.has(o.status)).slice(0, 3));
      setOrdersState('loaded');
    } else {
      setOrdersState('error');
    }
  }, []);

  useEffect(() => { document.title = t("Bosh sahifa · YUK"); }, [locale]);
  useEffect(() => {
    void load();
    // Ilovaga qaytilganda faol buyurtma holati yangilanadi.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      requestId.current += 1;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  function goToOrderScreen(prefill?: OrderPrefillState) {
    navigate('/order/new', { state: prefill });
  }

  const activeTruckType = activeOrder
    ? truckTypes.find((t) => t.id === activeOrder.required_truck_type_id)
    : undefined;
  const ActiveTruckIcon = truckIconFor(activeTruckType?.name ?? '');

  return (
    <div className={styles.page}>
      <div className={styles.scroll}>
        <div className={styles.topBar}>
          <div className={styles.wordmark}>YUK</div>
          <div className={styles.topActions}>
            <SupportBellButton />
          </div>
        </div>

        <div className={styles.section}>
          <button className={styles.mainCta} onClick={() => goToOrderScreen()}>
            <div className={styles.mainCtaIcon}>
              <PinIcon color="#fff" />
            </div>
            <div className={styles.mainCtaText}>
              <div className={styles.mainCtaTitle}>{t("Yangi buyurtma")}</div>
              <div className={styles.mainCtaSubtitle}>{t("Yuk olish va yetkazish manzilini tanlang")}</div>
            </div>
            <ChevronRightIcon color="#fff" />
          </button>
        </div>

        {ordersState === 'loading' && <div className={styles.inlineState} role="status">{t("Buyurtmalar yuklanmoqda…")}</div>}
        {ordersState === 'error' && (
          <div className={styles.inlineError} role="alert">
            <span>{t("Buyurtmalar yuklanmadi. Internet aloqasini tekshirib, qayta urinib ko‘ring.")}</span>
            <button type="button" className={styles.retryInline} onClick={() => void load()}>{t("Qayta urinish")}</button>
          </div>
        )}

        {activeOrder && (
          <div className={styles.section}>
            <button className={styles.activeCard} onClick={() => navigate(`/orders/${activeOrder.id}`)}>
              <div className={styles.activeTop}>
                <div className={styles.activeStatus}>
                  <span className={styles.activeDot} />
                  <span>{orderStatusMeta(activeOrder.status).label}</span>
                </div>
                {activeCount > 1 && (
                  <span className={styles.activeMore}>
                    {t("yana")} {activeCount - 1}{" "}{t("ta faol")}</span>
                )}
              </div>
              <div className={styles.activeBody}>
                <div className={styles.activeIconBox}>
                  <ActiveTruckIcon color="#fff" />
                </div>
                <div className={styles.activeInfo}>
                  <div className={styles.activeRoute}>
                    {routeLabel(activeOrder.origin?.address, activeOrder.destination?.address)}
                  </div>
                  <div className={styles.activeMeta}>{formatPrice(activeOrder.price)} {activeOrder.currency}</div>
                </div>
                <span className={styles.trackBtn}>{t("Kuzatish")}</span>
              </div>
            </button>
          </div>
        )}

        {truckTypesState === 'loading' && <div className={styles.inlineState} role="status">{t("Transport turlari yuklanmoqda…")}</div>}
        {truckTypesState === 'error' && (
          <div className={styles.inlineError} role="alert">
            <span>{t("Transport turlari yuklanmadi.")}</span>
            <button type="button" className={styles.retryInline} onClick={() => void load()}>{t("Qayta urinish")}</button>
          </div>
        )}
        {truckTypes.length > 0 && (
          <div className={styles.transportSection}>
            <div className={styles.sectionTitle}>{t("Transport turini tanlang")}</div>
            <div className={styles.transportScroll}>
              {truckTypes.map((t) => {
                const Icon = truckIconFor(t.name);
                return (
                  <button
                    key={t.id}
                    className={styles.transportItem}
                    onClick={() => goToOrderScreen({ truckTypeId: t.id })}
                  >
                    <div className={styles.transportIconBox}>
                      <Icon />
                    </div>
                    <span className={styles.transportLabel}>{t.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className={styles.section}>
          <div className={styles.sectionTitle} style={{ padding: 0 }}>{t("Saqlangan manzillar")}</div>
          <div style={{ marginTop: 8 }}>
            {addresses.length === 0 && <div className={styles.emptyHint}>{t("Hali saqlangan manzil yo'q")}</div>}
            {addresses.map((a) => (
              <div key={a.id} className={styles.savedAddressRow}>
              <button
                className={styles.addressRow}
                onClick={() =>
                  goToOrderScreen({
                    destination: { address: a.address, latitude: a.latitude, longitude: a.longitude },
                  })
                }
              >
                <div className={styles.addressIconBox}>
                  {a.label.toLowerCase().includes('ish') ? <WorkAddressIcon /> : <HomeAddressIcon />}
                </div>
                <div className={styles.addressInfo}>
                  <div className={styles.addressLabel}>{a.label}</div>
                  <div className={styles.addressSub}>{a.address}</div>
                </div>
              </button>
              <button type="button" className={styles.removeAddress} aria-label={f('{0} manzilini o‘chirish', a.label)} onClick={() => remove(a.id)}>×</button>
              </div>
            ))}
            <button className={styles.addressRow} onClick={() => setSavingAddress(true)}>
              <div className={styles.addressIconBox}>
                <PlusIcon color="var(--color-text-primary)" />
              </div>
              <div className={styles.addressInfo}>
                <div className={styles.addressLabel}>{t("Manzil qo'shish")}</div>
              </div>
            </button>
          </div>
        </div>

        {ordersState === 'loaded' && recentOrders.length === 0 && (
          <div className={styles.section}>
            <div className={styles.sectionTitle} style={{ padding: 0 }}>{t("Oxirgi buyurtmalar")}</div>
            <div className={styles.emptyHint}>{t("Yakunlangan buyurtmalar hozircha yo‘q.")}</div>
          </div>
        )}

        {recentOrders.length > 0 && (
          <div className={styles.section}>
            <div className={styles.sectionHead}><div className={styles.sectionTitle}>{t("Oxirgi buyurtmalar")}</div><button type="button" className={styles.seeAll} onClick={() => navigate("/orders")}>{t("Barchasi")}{" "}<ChevronRightIcon size={14} /></button></div>
            <div className={styles.recentList}>
              {recentOrders.map((order) => {
                const truckType = truckTypes.find((t) => t.id === order.required_truck_type_id);
                return (
                  <div key={order.id} className={styles.recentCard}>
                    <div className={styles.recentInfo}>
                      <div className={styles.recentRoute}>
                        {routeLabel(order.origin?.address, order.destination?.address)}
                      </div>
                      <div className={styles.recentMeta}>
                        {formatRelativeDate(order.created_at)} · {truckType?.name ?? ''}
                      </div>
                    </div>
                    <button
                      className={styles.repeatBtn}
                      onClick={() =>
                        goToOrderScreen({
                          truckTypeId: order.required_truck_type_id ?? undefined,
                          origin: order.origin
                            ? { address: order.origin.address ?? '', latitude: Number(order.origin.latitude), longitude: Number(order.origin.longitude) }
                            : undefined,
                          destination: order.destination
                            ? {
                                address: order.destination.address ?? '',
                                latitude: Number(order.destination.latitude),
                                longitude: Number(order.destination.longitude),
                              }
                            : undefined,
                        })
                      }
                    >{t("Takrorlash")}</button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {savingAddress && <AddressSearchSheet title={t("Saqlanadigan manzilni qidiring")} onClose={() => setSavingAddress(false)} onSelect={(point) => { setSavingAddress(false); setAddressDraft(point); setAddressLabel(''); }} />}
      {addressDraft && <BottomSheetModal title={t("Manzilni saqlash")} onClose={() => setAddressDraft(null)}>
        <form className={styles.saveAddressForm} onSubmit={(event) => { event.preventDefault(); saveAddress(); }}>
          <div className={styles.addressSub}>{addressDraft.address}</div>
          <label htmlFor="saved-address-name">{t("Manzil nomi")}</label>
          <input id="saved-address-name" data-autofocus value={addressLabel} onChange={(event) => setAddressLabel(event.target.value)} placeholder={t("Uy, ish yoki ombor")} maxLength={40} />
          <button type="submit" disabled={!addressLabel.trim()}>{t("Saqlash")}</button>
        </form>
      </BottomSheetModal>}
      <BottomNav />
    </div>
  );
}
