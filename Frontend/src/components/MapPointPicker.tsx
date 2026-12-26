import { translate as t, useLocale } from "../i18n/language";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { reverseGeocode } from '../api/orders';
import { getCurrentPositionOnce, PositionError } from '../utils/currentPosition';
import { openTelegramLocationSettings } from '../utils/telegramLocation';
import { getTelegramWebApp } from '../telegram';
import { useMapLibreMap } from '../hooks/useMapLibreMap';
import { BackIcon, LocationIcon, SearchIcon } from './icons';
import styles from './MapPointPicker.module.css';

export interface PickedPoint {
  address: string;
  latitude: number;
  longitude: number;
}

interface Props {
  title: string;
  /** Boshlang'ich nuqta (mavjud manzil). Bo'lmasa — foydalanuvchi joylashuvi yoki O'zbekiston. */
  initial?: { latitude: number; longitude: number } | null;
  /** Foydalanuvchining joriy joylashuvi ("mening joylashuvim" tugmasi uchun). */
  myLocation?: { latitude: number; longitude: number } | null;
  /** Pin rangi: yuk olish — yashil, yetkazish — qizil. */
  tone?: 'origin' | 'destination';
  /** Ixtiyoriy qidiruvga o'tish; qidiruv natijasi nuqtani tasdiqlamaydi. */
  onSearch: (point: PickedPoint) => void;
  onConfirm: (point: PickedPoint) => void;
  onClose: () => void;
}

const POINT_ZOOM = 16;
const GEOCODE_DEBOUNCE_MS = 400;

function haptic(kind: 'light' | 'medium') {
  try {
    getTelegramWebApp()?.HapticFeedback?.impactOccurred(kind);
  } catch {
    // eski klientlarda HapticFeedback yo'q
  }
}

/**
 * Xaritadan nuqta tanlash — Yandex Go uslubida: pin ekran markazida QOTIB turadi,
 * foydalanuvchi esa xaritani uning ostida suradi. Xarita to'xtagach markaz
 * koordinatasi uchun manzil aniqlanadi (debounce bilan).
 *
 * Ilgari nuqtani o'zgartirish uchun kichik belgini aniq bosib sudrash kerak edi —
 * telefon ekranida bu qiyin edi. Endi istalgan joyni surish yoki bir marta bosish
 * kifoya: bosilgan joy markazga keladi.
 */
export function MapPointPicker({ title, initial, myLocation, tone = 'origin', onSearch, onConfirm, onClose }: Props) {
  useLocale();
  const containerRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();
  onCloseRef.current = onClose;
  const [center, setCenter] = useState<[number, number] | null>(
    initial ? [initial.latitude, initial.longitude] : null,
  );
  const [moving, setMoving] = useState(false);
  const [address, setAddress] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [addressFallback, setAddressFallback] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [locationSettings, setLocationSettings] = useState(false);
  const seqRef = useRef(0);

  // 1) Xarita: bir marta yaratiladi; MapLibre kutubxonasi shu yerda lazy-load bo'ladi.
  const start = initial ?? myLocation;
  const { mapRef: liveMapRef, ready: mapReady, failed: mapFailed } = useMapLibreMap(containerRef, start
    ? { center: [start.longitude, start.latitude], zoom: POINT_ZOOM }
    : undefined);
  useEffect(() => {
    const map = liveMapRef.current;
    if (!mapReady || !map) return;
    const updateCenter = () => {
      const { lat, lng } = map.getCenter();
      setCenter([lat, lng]);
    };
    const onMoveEnd = () => {
      const { lat, lng } = map.getCenter();
      setCenter([lat, lng]);
      setMoving(false);
      setLocationError(null);
      haptic('light');
    };
    map.on('movestart', () => setMoving(true));
    map.on('moveend', onMoveEnd);
    map.on('click', (event) => map.easeTo({ center: event.lngLat, duration: 250 }));
    updateCenter();
    return () => {
      map.off('moveend', onMoveEnd);
    };
  }, [liveMapRef, mapReady]);

  // 2) Markaz o'zgarganda manzilni aniqlash (oxirgi so'rov natijasigina olinadi).
  useEffect(() => {
    if (!center || moving) return;
    const seq = ++seqRef.current;
    setResolving(true);
    const timer = window.setTimeout(() => {
      reverseGeocode(center[0], center[1])
        .then((res) => {
          if (seq !== seqRef.current) return;
          const resolvedAddress = res.address?.trim();
          setAddress(resolvedAddress || t("Xaritadagi tanlangan nuqta"));
          setAddressFallback(!resolvedAddress);
        })
        .catch(() => {
          if (seq !== seqRef.current) return;
          setAddress(t("Xaritadagi tanlangan nuqta"));
          setAddressFallback(true);
        })
        .finally(() => seq === seqRef.current && setResolving(false));
    }, GEOCODE_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      if (seqRef.current === seq) seqRef.current += 1;
    };
  }, [center, moving]);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => closeButtonRef.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);

  async function goToMyLocation() {
    if (locating) return;
    setLocationError(null);
    setLocationSettings(false);
    setLocating(true);
    try {
      const pos = await getCurrentPositionOnce();
      liveMapRef.current?.easeTo({ center: [pos.longitude, pos.latitude], zoom: POINT_ZOOM, bearing: 0, duration: 250 });
    } catch (err) {
      setLocationError(err instanceof Error ? err.message : t("Joylashuv aniqlanmadi"));
      setLocationSettings(err instanceof PositionError && err.canOpenSettings);
    } finally {
      setLocating(false);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onCloseRef.current();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
    )).filter((element) => element.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function confirm() {
    if (!center || !address || resolving || moving) return;
    haptic('medium');
    onConfirm({ address, latitude: center[0], longitude: center[1] });
  }

  const busy = !mapReady || mapFailed || moving || resolving || !address;

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={handleKeyDown}>
      <div className={styles.mapStage}>
      <div ref={containerRef} className={styles.map} />

      {/* Markazdagi pin: xarita surilayotganda yuqoriga ko'tariladi, soya qoladi. */}
      <div className={styles.pinWrap} aria-hidden="true">
        <div className={`${styles.pin} ${tone === 'destination' ? styles.pinDestination : ''} ${moving ? styles.pinLifted : ''}`}>
          <span className={styles.pinHead} />
          <span className={styles.pinStem} />
        </div>
        <span className={`${styles.pinShadow} ${moving ? styles.pinShadowLifted : ''}`} />
      </div>

      <div className={styles.topBar}>
        <button ref={closeButtonRef} type="button" className={styles.roundBtn} onClick={onClose} aria-label={t("Orqaga")}>
          <BackIcon />
        </button>
        <h2 className={styles.title} id={titleId}>{title}</h2>
        <button
          type="button"
          className={styles.roundBtn}
          onClick={() => center && onSearch({ address: address ?? t("Xaritadagi tanlangan nuqta"), latitude: center[0], longitude: center[1] })}
          disabled={!center}
          aria-label={t("Manzil qidirish")}
          title={t("Manzil qidirish")}
        >
          <SearchIcon size={19} />
        </button>
      </div>

      <button type="button" className={styles.myLocationBtn} onClick={goToMyLocation} disabled={!mapReady || mapFailed || locating} aria-label={t("Mening joylashuvim")} title={t("Mening joylashuvim")}>
        {locating ? "…" : <LocationIcon />}
      </button>

      </div>
      <div className={styles.sheet}>
        <div className={styles.addressLabel}>{moving ? t("Xaritani suring…") : t("Manzil")}</div>
        <div className={styles.address} aria-live="polite">
          {moving || resolving ? <span className={styles.skeleton} /> : address}
        </div>
        {mapFailed ? (
          <div className={styles.error} role="alert">{t("Xarita yuklanmadi. Internetni tekshirib, oynani qayta oching.")}</div>
        ) : locationError ? (
          <div className={styles.error} role="status">{locationError}{locationSettings && <button type="button" className={styles.gpsSettings} onClick={openTelegramLocationSettings}>{t("Sozlamalarni ochish")}</button>}</div>
        ) : addressFallback ? (
          <div className={styles.hint} role="status">{t("Ko‘cha nomi topilmadi — aniq nuqta koordinata bilan saqlanadi.")}</div>
        ) : (
          <div className={styles.hint}>{t("Xaritani suring yoki kerakli joyni bir marta bosing")}</div>
        )}
        <button type="button" className={styles.confirmBtn} disabled={busy} onClick={confirm}>{t("Shu manzilni tanlash")}</button>
      </div>

    </div>
  );
}
