import { dateLocale } from '../i18n/language';
import { interpolate as f, translate as t, useLocale } from "../i18n/language";
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { updateDriverAvailability } from '../api/drivers';
import { acceptDispatch, getActiveDispatch, listMyOrders, rejectDispatch } from '../api/orders';
import { SupportBellButton } from '../components/SupportBellButton';
import { DispatchOfferCard } from '../components/DispatchOfferCard';
import { DriverBottomNav } from '../components/DriverBottomNav';
import { GoOnlineSheet, type GoOnlineResult } from '../components/GoOnlineSheet';
import { MapLibreMap } from '../components/MapLibreMap';
import { ChevronRightIcon, PowerIcon } from '../components/icons';
import { useDispatchSignal } from '../hooks/useDispatchSignal';
import { useDriverLocation } from './DriverLocationContext';
import { openTelegramLocationSettings } from '../utils/telegramLocation';
import type { DispatchAttemptResponse, OrderListItem } from '../types/api';
import { formatPrice, statusLabel } from '../utils/format';
import { useDriverCabinet } from './DriverCabinetContext';
import styles from './DriverHomePage.module.css';

/** Signal WebSocket'i ishlamay turganda — avvalgidek tez-tez so'raladi. */
const DISPATCH_POLL_MS = 3000;
/** WebSocket ulangan paytda — faqat zaxira (signal qaysidir sabab bilan yo'qolsa). */
const DISPATCH_SAFETY_POLL_MS = 30_000;
const ACTIVE_STATUSES = new Set(['SCHEDULED', 'ACCEPTED', 'IN_PROGRESS']);

function formatAvailableFrom(dateIso: string): string {
  return new Date(dateIso).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'long' });
}

export function DriverHomePage() {
  useLocale();
  const navigate = useNavigate();
  const { cabinet, setCabinet } = useDriverCabinet();

  const [sheetOpen, setSheetOpen] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [attempt, setAttempt] = useState<DispatchAttemptResponse | null>(null);
  const [offerBusy, setOfferBusy] = useState<'accept' | 'reject' | null>(null);
  const [activeOrder, setActiveOrder] = useState<OrderListItem | null>(null);

  const busyRef = useRef(false);
  const pollingRef = useRef(false);

  // Jonli joylashuv: xaritadagi ko'k nuqta. Liniyadagi holatda koordinata
  // `/drivers/ws/location` orqali backendga ham uzatiladi (admin jonli xaritasi).
  const { coords, error: geoError, loading: gpsLoading, canOpenSettings, retry: retryGps, setTripActive } = useDriverLocation();

  // Faol (ACCEPTED/IN_PROGRESS) buyurtmani aniqlash — bosh sahifada tez o'tish uchun.
  const loadActiveOrder = useCallback(async () => {
    try {
      const orders = await listMyOrders();
      setActiveOrder(orders.find((o) => ACTIVE_STATUSES.has(o.status)) ?? null);
      setTripActive(orders.some((o) => o.status === 'ACCEPTED' || o.status === 'IN_PROGRESS'));
    } catch {
      // ro'yxat yuklanmasa ham qolgan UI ishlaydi
    }
  }, [setTripActive]);

  useEffect(() => {
    void loadActiveOrder();
  }, [loadActiveOrder]);

  // Faol taklifni o'qish. Liniyadan chiqilgach kelgan kechikkan javob kartani
  // qayta ko'rsatmasligi uchun `onlineRef` tekshiriladi.
  const onlineRef = useRef(cabinet.is_available);
  useEffect(() => {
    onlineRef.current = cabinet.is_available;
    if (!cabinet.is_available) setAttempt(null);
  }, [cabinet.is_available]);

  const refreshDispatch = useCallback(async () => {
    if (busyRef.current || pollingRef.current) return;
    pollingRef.current = true;
    try {
      const next = await getActiveDispatch();
      // Qo'shimcha himoya: backend endi muddati o'tgan taklifni qaytarmaydi
      // (services/dispatch.py get_active_attempt), lekin soatlar farqi yoki kechikkan
      // javob sabab o'tib ketgani kelsa — kartani ko'rsatmaymiz (0 soniyalik miltillash).
      const fresh = next && new Date(next.expires_at).getTime() > Date.now() ? next : null;
      if (onlineRef.current && !busyRef.current) setAttempt(fresh);
    } catch {
      // jim — keyingi signal yoki zaxira so'rovda qayta urinadi
    } finally {
      pollingRef.current = false;
    }
  }, []);

  // Taklif o'zgarganini server WebSocket orqali aytadi (tracking_service
  // `/drivers/ws/dispatch`) — ulanish ochilganda ham bir marta o'qiladi.
  const { connected: signalConnected } = useDispatchSignal({
    enabled: cabinet.is_available,
    onSignal: refreshDispatch,
  });

  // Zaxira so'rov: WS ulangan paytda 30 s da bir, ulanmagan paytda avvalgidek 3 s.
  useEffect(() => {
    if (!cabinet.is_available) return;
    void refreshDispatch();
    const id = window.setInterval(refreshDispatch, signalConnected ? DISPATCH_SAFETY_POLL_MS : DISPATCH_POLL_MS);
    return () => window.clearInterval(id);
  }, [cabinet.is_available, signalConnected, refreshDispatch]);

  async function handleGoOnline(result: GoOnlineResult) {
    setToggling(true);
    setError(null);
    try {
      const updated = await updateDriverAvailability({
        is_available: true,
        // `current_region` faqat kiritilgan bo'lsa yuboriladi — backend `exclude_unset`
        // bilan ishlaydi, shuning uchun bo'sh qiymat eski qiymatni o'chirmaydi.
        ...(result.currentRegion ? { current_region: result.currentRegion } : {}),
        available_from_date: result.availableFromDate,
      });
      setCabinet(updated);
      setSheetOpen(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("O'zgartirib bo'lmadi"));
    } finally {
      setToggling(false);
    }
  }

  async function handleGoOffline() {
    setToggling(true);
    setError(null);
    try {
      const updated = await updateDriverAvailability({ is_available: false, available_from_date: null });
      setCabinet(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("O'zgartirib bo'lmadi"));
    } finally {
      setToggling(false);
    }
  }

  async function handleAccept() {
    if (!attempt) return;
    busyRef.current = true;
    setOfferBusy('accept');
    setError(null);
    try {
      const order = await acceptDispatch(attempt.id);
      setAttempt(null);
      setTripActive(true);
      navigate(`/active/${order.id}`, { state: { from: "home" } });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("Qabul qilib bo'lmadi — taklif eskirgan bo'lishi mumkin"));
      setAttempt(null);
    } finally {
      busyRef.current = false;
      setOfferBusy(null);
    }
  }

  async function handleReject() {
    if (!attempt) return;
    busyRef.current = true;
    setOfferBusy('reject');
    setError(null);
    try {
      await rejectDispatch(attempt.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("Rad etib bo'lmadi"));
    } finally {
      setAttempt(null);
      busyRef.current = false;
      setOfferBusy(null);
    }
  }

  const isFutureAvailability =
    Boolean(cabinet.available_from_date) && new Date(cabinet.available_from_date!) > new Date();

  const onlineHint = !cabinet.is_available
    ? t("O'chirilgan — buyurtma takliflari kelmaydi")
    : isFutureAvailability
      ? f('{0} dan yuk qabul qilasiz', formatAvailableFrom(cabinet.available_from_date!))
      : t("Yoqilgan — takliflarni qabul qilyapsiz");

  // Taklif kelganda xaritada A/B nuqtalari va OSRM marshrut chizig'i ko'rsatiladi —
  // haydovchi qabul qilishdan oldin yo'nalishni ko'z bilan baholay olishi uchun.
  // (Koordinatalar bo'lmasa `undefined` beriladi va xarita odatdagidek haydovchini kuzatadi.)
  const offer = attempt?.order;
  const offerOrigin =
    offer?.origin_latitude != null && offer.origin_longitude != null
      ? { latitude: offer.origin_latitude, longitude: offer.origin_longitude }
      : null;
  const offerDestination =
    offer?.destination_latitude != null && offer.destination_longitude != null
      ? { latitude: offer.destination_latitude, longitude: offer.destination_longitude }
      : null;

  return (
    <div className={styles.page}>
      {/* Bosh sahifa — xarita. Qolgan hamma narsa uning ustida "suzadi". */}
      <div className={styles.mapLayer}>
        <MapLibreMap
          origin={offerOrigin}
          destination={offerDestination}
          route={offer?.route_geometry?.length ? offer.route_geometry : null}
          userLocation={coords}
          followUser
        />
      </div>

      {/* Yuqori qatlam: "liniyaga chiqish" power tugmasi (chapda) + holat chipi */}
      <div className={styles.topBar}>
        <button
          className={cabinet.is_available ? styles.powerBtnOn : styles.powerBtnOff}
          onClick={() => (cabinet.is_available ? handleGoOffline() : setSheetOpen(true))}
          disabled={toggling || cabinet.is_blocked}
          aria-pressed={cabinet.is_available}
          aria-label={cabinet.is_available ? t("Liniyadan chiqish") : t("Liniyaga chiqish")}
          title={onlineHint}
        >
          <PowerIcon size={21} color="#fff" />
          <span>{toggling ? t("Kuting…") : cabinet.is_available ? t("Liniyadan chiqish") : t("Liniyaga chiqish")}</span>
        </button>
        <div className={styles.topInfo}>
          <div className={cabinet.is_available ? styles.statusOnline : styles.statusOffline}>
            <span className={styles.statusDot} />
            {cabinet.is_available ? t("Liniyada") : t("Oflayn")}
          </div>
          {!coords && !geoError && gpsLoading && <div className={styles.geoChip}>{t("GPS aniqlanmoqda…")}</div>}
          {coords && <div className={styles.geoChip}>{t("GPS faol")}</div>}
        </div>
        <div className={styles.bell}><SupportBellButton /></div>
      </div>

      {/* Pastki suzuvchi qatlam: taklif / faol buyurtma / liniyaga chiqish */}
      <div className={styles.floatLayer}>
        {geoError && <div className={styles.geoWarn} role="alert">{geoError}<div className={styles.gpsActions}>{canOpenSettings && <button type="button" onClick={openTelegramLocationSettings}>{t("Sozlamalar")}</button>}<button type="button" onClick={retryGps}>{t("GPSni qayta aniqlash")}</button></div></div>}
        {error && <div className={styles.errorBanner}>{error}</div>}

        {activeOrder && !attempt && (
          <button className={styles.activeCard} onClick={() => navigate(`/active/${activeOrder.id}`, { state: { from: "home" } })}>
            <div className={styles.activeInfo}>
              <div className={styles.activeStatus}>
                <span className={styles.activeDot} />
                {statusLabel(activeOrder.status)}
              </div>
              <div className={styles.activeCargo}>{activeOrder.cargo_name}</div>
              <div className={styles.activeMeta}>
                {formatPrice(activeOrder.price)} {activeOrder.currency}
              </div>
            </div>
            <ChevronRightIcon color="#fff" />
          </button>
        )}

        {!attempt && cabinet.is_available && !activeOrder && (
          <div className={styles.searching}>
            <span className={styles.searchingPulse} />{t("Buyurtma qidirilmoqda...")}</div>
        )}

        {cabinet.is_blocked && (
          <div className={styles.blockedBanner}>{t("Siz bloklangansiz — liniyaga chiqa olmaysiz. Sabab uchun administratsiyaga murojaat qiling.")}</div>
        )}

        {/* Holat matni — power tugmasi nima qilishini so'z bilan tushuntiradi. */}
        {!cabinet.is_blocked && !attempt && (!cabinet.is_available || isFutureAvailability) && <div className={styles.hintChip}>{onlineHint}</div>}
      </div>

      {/* Taklif — xaritani bosib qolmaslik uchun pastdan chiquvchi, tortiladigan sheet.
          `floatLayer` ichida emas, alohida qatlamda: u ekran pastiga "yopishib" turadi. */}
      {attempt && (
        <DispatchOfferCard
          attempt={attempt}
          onAccept={handleAccept}
          onReject={handleReject}
          onExpire={() => setAttempt(null)}
          busy={offerBusy}
        />
      )}

      {sheetOpen && (
        <GoOnlineSheet onSubmit={handleGoOnline} onClose={() => setSheetOpen(false)} submitting={toggling} />
      )}
      <DriverBottomNav />
    </div>
  );
}
