import { interpolate as f, translate as t, useLocale } from "../i18n/language";
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { createOrder, estimatePrice, reverseGeocode } from '../api/orders';
import { AddressSearchSheet } from '../components/AddressSearchSheet';
import { MapPointPicker } from '../components/MapPointPicker';
import { type CargoDetails, CargoDetailsSheet } from '../components/CargoDetailsSheet';
import { MapLibreMap, type MapLibreMapHandle } from '../components/MapLibreMap';
import {
  BackIcon,
  ClockIcon,
  DestinationFlagIcon,
  LocationIcon,
  PinIcon,
  RouteIcon,
  SwapIcon,
  truckIconFor,
} from '../components/icons';
import { ApiError } from '../api/client';
import { staticFileUrl } from '../api/truckTypes';
import { useGeolocation } from '../hooks/useGeolocation';
import type { GeocodeSuggestion, OrderCreateInput, PriceEstimateOption } from '../types/api';
import type { OrderPointPrefill, OrderPrefillState } from '../types/navigation';
import { getCurrentPositionOnce, PositionError } from '../utils/currentPosition';
import { formatEta, formatPrice } from '../utils/format';
import { openTelegramLocationSettings } from '../utils/telegramLocation';
import styles from './OrderPage.module.css';

type PointTarget = 'origin' | 'destination' | null;

export function OrderPage() {
  const locale = useLocale();
  const navigate = useNavigate();
  const location = useLocation();
  const prefill = (location.state as OrderPrefillState | null) ?? null;
  const geolocation = useGeolocation();
  const mapRef = useRef<MapLibreMapHandle>(null);

  const [origin, setOrigin] = useState<OrderPointPrefill | null>(prefill?.origin ?? null);
  const [destination, setDestination] = useState<OrderPointPrefill | null>(prefill?.destination ?? null);
  const [selectedTruckTypeId, setSelectedTruckTypeId] = useState<number | null>(prefill?.truckTypeId ?? null);
  // Rasmi yuklanmagan transport turlari — ularda rasm o'rniga ikonka chiziladi.
  const [failedImages, setFailedImages] = useState<ReadonlySet<number>>(() => new Set());
  const markImageFailed = (id: number) => setFailedImages((prev) => new Set(prev).add(id));
  const [options, setOptions] = useState<PriceEstimateOption[]>([]);
  const [distanceKm, setDistanceKm] = useState<number | null>(null);
  const [durationMin, setDurationMin] = useState<number | null>(null);
  const [routeGeometry, setRouteGeometry] = useState<[number, number][] | null>(null);
  const [estimating, setEstimating] = useState(false);
  const [estimateError, setEstimateError] = useState<string | null>(null);
  const [estimateRevision, setEstimateRevision] = useState(0);
  // Manzil tanlashning asosiy usuli — markazdagi pin bilan xaritadan nuqta belgilash.
  const [pickerTarget, setPickerTarget] = useState<PointTarget>(null);
  const [addressSearchTarget, setAddressSearchTarget] = useState<PointTarget>(null);
  const [pickerDraft, setPickerDraft] = useState<OrderPointPrefill | null>(null);
  const [cargoSheetOpen, setCargoSheetOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [myMapPosition, setMyMapPosition] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [locationSettings, setLocationSettings] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // Yuk og'irligi (tonna) — narx og'irlikka ham bog'liq (truck type'ning 1 tonna-km narxi).
  // Kiritish paytida har harfda so'rov ketmasligi uchun 500 ms kechiktiriladi.
  const [cargoWeightInput, setCargoWeightInput] = useState<number | null>(null);
  const [cargoWeight, setCargoWeight] = useState<number | null>(null);
  useEffect(() => {
    document.title = t("Yangi buyurtma · YUK");
  }, [locale]);
  useEffect(() => {
    const id = window.setTimeout(() => setCargoWeight(cargoWeightInput), 500);
    return () => window.clearTimeout(id);
  }, [cargoWeightInput]);

  // Joriy manzilni avtomatik aniqlash (faqat origin hali berilmagan bo'lsa)
  useEffect(() => {
    if (origin || !geolocation.coords) return;
    const { latitude, longitude } = geolocation.coords;
    reverseGeocode(latitude, longitude)
      .then((res) => {
        setOrigin((previous) => previous ?? { address: res.address ?? t("Joriy joylashuv"), latitude, longitude });
      })
      .catch(() => {
        // aniqlanmasa — foydalanuvchi manzil qatoridan xaritani ochib tanlaydi
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geolocation.coords]);

  // Ikkala manzil ham bo'lganda narx/masofa hisoblanadi
  useEffect(() => {
    if (!origin || !destination) {
      setOptions([]);
      setDistanceKm(null);
      setDurationMin(null);
      setRouteGeometry(null);
      setEstimateError(null);
      return;
    }
    let cancelled = false;
    setEstimating(true);
    setEstimateError(null);
    estimatePrice(
      { latitude: origin.latitude, longitude: origin.longitude },
      { latitude: destination.latitude, longitude: destination.longitude },
      cargoWeight,
    )
      .then((res) => {
        if (cancelled) return;
        setOptions(res.options);
        setDistanceKm(res.distance_km);
        setDurationMin(res.duration_min);
        setRouteGeometry(res.route_geometry?.length ? res.route_geometry : null);
        setSelectedTruckTypeId((prev) => prev ?? res.options[0]?.truck_type_id ?? null);
      })
      .catch((err) => {
        if (cancelled) return;
        setOptions([]);
        setRouteGeometry(null);
        setEstimateError(err instanceof ApiError ? err.message : t("Masofa va narx hisoblanmadi. Qayta urinib ko‘ring."));
      })
      .finally(() => {
        if (!cancelled) setEstimating(false);
      });
    return () => {
      cancelled = true;
    };
  }, [origin, destination, cargoWeight, estimateRevision]);

  function handleSwap() {
    setOrigin(destination);
    setDestination(origin);
  }

  function openPointPicker(target: Exclude<PointTarget, null>) {
    setPickerDraft(null);
    setPickerTarget(target);
  }

  function returnToMapPicker() {
    const target = addressSearchTarget;
    setAddressSearchTarget(null);
    if (target) setPickerTarget(target);
  }

  function handleAddressSelected(suggestion: GeocodeSuggestion) {
    const target = addressSearchTarget;
    if (!target) return;
    const point = { address: suggestion.address, latitude: suggestion.latitude, longitude: suggestion.longitude };
    if (target === 'origin') setOrigin(point);
    else setDestination(point);
    setPickerDraft(null);
    setAddressSearchTarget(null);
    setPickerTarget(null);
  }

  // "Mening joylashuvim" tugmasi — xaritani foydalanuvchi joylashuviga yaqinlashtiradi.
  // Avval useGeolocation aniqlagan koordinata ishlatiladi; hali aniqlanmagan bo'lsa
  // (yoki ruxsat endi berilgan bo'lsa) qaytadan so'raladi.
  async function handleMyLocation() {
    if (locating) return;
    setLocationError(null);
    setLocationSettings(false);
    setLocating(true);
    try {
      const pos = await getCurrentPositionOnce();
      mapRef.current?.focusLocation(pos.latitude, pos.longitude);
      setMyMapPosition({ latitude: pos.latitude, longitude: pos.longitude });
    } catch (err) {
      setLocationError(err instanceof Error ? err.message : t("Joylashuv aniqlanmadi"));
      setLocationSettings(err instanceof PositionError && err.canOpenSettings);
    } finally {
      setLocating(false);
    }
  }

  // Xaritada belgi surib qo'yilganda: yangi koordinata uchun manzil nomi aniqlanadi,
  // keyin nuqta BIR marta yangilanadi (narx/marshrut ham bir marta qayta hisoblanadi).
  // Tez-tez surilsa, faqat eng oxirgi surishning natijasi qo'llanadi.
  const moveSeqRef = useRef({ origin: 0, destination: 0 });
  function handlePointMoved(target: 'origin' | 'destination', latitude: number, longitude: number) {
    const seq = ++moveSeqRef.current[target];
    const apply = (address: string) => {
      if (moveSeqRef.current[target] !== seq) return;
      const point: OrderPointPrefill = { address, latitude, longitude };
      if (target === 'origin') setOrigin(point);
      else setDestination(point);
    };
    reverseGeocode(latitude, longitude)
      .then((res) => apply(res.address ?? t("Xaritada belgilangan nuqta")))
      .catch(() => apply(t("Xaritada belgilangan nuqta")));
  }

  const selectedOption = useMemo(
    () => options.find((o) => o.truck_type_id === selectedTruckTypeId) ?? null,
    [options, selectedTruckTypeId],
  );

  const canSubmit = Boolean(origin && destination && selectedOption && !estimating);

  async function handleCargoSubmit(details: CargoDetails) {
    if (!origin || !destination || !selectedTruckTypeId) return;
    setSubmitting(true);
    setSubmitError(null);
    const payload: OrderCreateInput = {
      cargo_name: details.cargoName,
      weight: details.weight,
      volume: details.volume,
      // Foydalanuvchi tanlagan payt (CargoDetailsSheet). Ilgari bu yerda qattiq
      // `new Date()` turardi — ya'ni buyurtma DOIM "hozir tayyor" bo'lardi va
      // kelajakka rejalashtirish umuman mumkin emas edi.
      pickup_at: details.pickupAt.toISOString(),
      // Tushirish sharti ixtiyoriy — tanlanmagan bo'lsa maydonlar umuman yuborilmaydi.
      unloading_mode: details.unloadingMode,
      unloading_wait_hours: details.unloadingWaitHours,
      required_truck_type_id: selectedTruckTypeId,
      waypoints: [
        { sequence: 1, type: 'PICKUP', address: origin.address, latitude: origin.latitude, longitude: origin.longitude },
        { sequence: 2, type: 'DELIVERY', address: destination.address, latitude: destination.latitude, longitude: destination.longitude },
      ],
    };
    try {
      const order = await createOrder(payload);
      navigate(`/orders/${order.id}`, { replace: true });
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : t("Buyurtma yaratilmadi, qayta urinib ko'ring"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.mapLayer}>
        <MapLibreMap
          ref={mapRef}
          origin={origin}
          destination={destination}
          route={routeGeometry}
          userLocation={myMapPosition ?? geolocation.coords}
          onOriginClick={() => openPointPicker('origin')}
          onDestinationClick={() => openPointPicker('destination')}
          onOriginMove={(lat, lon) => handlePointMoved('origin', lat, lon)}
          onDestinationMove={(lat, lon) => handlePointMoved('destination', lat, lon)}
        />
        {durationMin !== null && (
          <div className={styles.routeBadge}>
            <span className={styles.routeBadgePart}>
              <RouteIcon />
              {distanceKm !== null ? `${Math.round(distanceKm)} km` : '—'}
            </span>
            <span className={styles.routeBadgeSep} />
            <span className={styles.routeBadgePart}>
              <ClockIcon />
              {formatEta(durationMin)}
            </span>
          </div>
        )}
        <div className={styles.topBar}>
          <button type="button" className={styles.iconBtn} onClick={() => navigate('/', { replace: true })} aria-label={t("Orqaga")}><BackIcon /></button>
          <h1 className={styles.mapTitle}>{t("Yangi buyurtma")}</h1>
          <button type="button" className={styles.iconBtn} onClick={() => void handleMyLocation()} disabled={locating} aria-label={t("Mening joylashuvim")} title={t("Mening joylashuvim")}>{locating ? "…" : <LocationIcon />}</button>
        </div>
      </div>

      <div className={styles.sheet}>
        <div className={styles.sheetHead}><h2>{t("Manzillar")}</h2><button type="button" className={styles.swapBtn} onClick={handleSwap} aria-label={t("Manzillarni almashtirish")}><SwapIcon />{" "}{t("Almashtirish")}</button></div>
        {locationError && <div className={styles.errorBanner} role="alert">{locationError}{locationSettings && <button type="button" className={styles.gpsSettings} onClick={openTelegramLocationSettings}>{t("Sozlamalarni ochish")}</button>}</div>}
        <div className={styles.addressBlock}>
          <div className={styles.addressRow}>
          <button type="button" className={styles.addressMain} onClick={() => { setPickerDraft(null); setAddressSearchTarget('origin'); }}>
            <span className={styles.originDot} />
            <div className={styles.rowText}>
              <div className={styles.rowLabel}>{t("Yuk olish joyi")}</div>
              {origin ? (
                <div className={styles.rowValue}>{origin.address}</div>
              ) : (
                <div className={styles.rowValuePlaceholder}>{t("Manzil tanlang")}</div>
              )}
            </div>
          </button>
            <button type="button" className={styles.mapPill} onClick={() => openPointPicker('origin')} aria-label={t("Yuk olish joyini xaritadan tanlash")}><PinIcon size={17} />{" "}{t("Xarita")}</button>
          </div>

          <div className={styles.addressRow}>
          <button type="button" className={styles.addressMain} onClick={() => { setPickerDraft(null); setAddressSearchTarget('destination'); }}>
            <DestinationFlagIcon />
            <div className={styles.rowText}>
              <div className={styles.rowLabel}>{t("Yetkazish joyi")}</div>
              {destination ? (
                <div className={styles.rowValue}>
                  {destination.address}
                  {distanceKm !== null ? ` · ${Math.round(distanceKm)} km` : ''}
                </div>
              ) : (
                <div className={styles.rowValuePlaceholder}>{t("Manzil tanlang")}</div>
              )}
            </div>
          </button>
            <button type="button" className={styles.mapPill} onClick={() => openPointPicker('destination')} aria-label={t("Yetkazish joyini xaritadan tanlash")}><PinIcon size={17} />{" "}{t("Xarita")}</button>
          </div>
        </div>

        {options.length > 0 && (
          <>
            <h2 className={styles.transportTitle}>{t("Transport turini tanlang")}</h2>
            <div className={styles.truckRow}>
              {options.map((opt) => {
                const Icon = truckIconFor(opt.name);
                const selected = opt.truck_type_id === selectedTruckTypeId;
                return (
                  <button
                    key={opt.truck_type_id}
                    className={selected ? styles.truckCardSelected : styles.truckCard}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setSelectedTruckTypeId(opt.truck_type_id)}
                  >
                    {opt.image_url && !failedImages.has(opt.truck_type_id) ? (
                      <img
                        className={styles.truckImg}
                        src={staticFileUrl(opt.image_url)}
                        alt={opt.name}
                        loading="lazy"
                        onError={() => markImageFailed(opt.truck_type_id)}
                      />
                    ) : (
                      <Icon color={selected ? 'var(--color-accent-pressed)' : 'var(--color-text-secondary)'} />
                    )}
                    {durationMin !== null && (
                      <span className={selected ? styles.truckDurationSelected : styles.truckDuration}>
                        {Math.round(durationMin)} {t("daq")}
                      </span>
                    )}
                    <span className={selected ? styles.truckNameSelected : styles.truckName}>{opt.name}</span>
                    <span className={selected ? styles.truckPriceSelected : styles.truckPrice}>{formatPrice(opt.price)}</span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {estimating && <div className={styles.estimateStatus} role="status">{t("Masofa va narx hisoblanmoqda…")}</div>}
        {estimateError && (
          <div className={styles.estimateError} role="alert">
            <span>{estimateError}</span>
            <button type="button" onClick={() => setEstimateRevision((revision) => revision + 1)}>{t("Qayta hisoblash")}</button>
          </div>
        )}
        {submitError && <div className={styles.errorBanner}>{submitError}</div>}

        <div className={styles.ctaRow}>
          <button className={styles.ctaMain} disabled={!canSubmit || submitting} onClick={() => setCargoSheetOpen(true)}>
            {selectedOption ? f('Davom etish · {0}', formatPrice(selectedOption.price)) : !origin || !destination ? t("Manzillarni tanlang") : t("Transport turini tanlang")}
          </button>
        </div>
      </div>

      {addressSearchTarget && (
        <AddressSearchSheet
          title={addressSearchTarget === 'origin' ? t("Yuk olish joyini qidirish") : t("Yetkazish manzilini qidirish")}
          onSelect={handleAddressSelected}
          onClose={() => { setAddressSearchTarget(null); setPickerDraft(null); }}
          onPickOnMap={returnToMapPicker}
        />
      )}

      {pickerTarget && (
        <MapPointPicker
          title={pickerTarget === 'origin' ? t("Yuk olish joyi") : t("Yetkazish manzili")}
          tone={pickerTarget}
          initial={pickerDraft ?? (pickerTarget === 'origin' ? origin : destination)}
          myLocation={geolocation.coords}
          onSearch={(point) => {
            setPickerDraft(point);
            setAddressSearchTarget(pickerTarget);
            setPickerTarget(null);
          }}
          onClose={() => {
            setPickerTarget(null);
            setPickerDraft(null);
          }}
          onConfirm={(point) => {
            if (pickerTarget === 'origin') setOrigin(point);
            else setDestination(point);
            setPickerTarget(null);
            setPickerDraft(null);
          }}
        />
      )}

      {cargoSheetOpen && (
        <CargoDetailsSheet
          onSubmit={handleCargoSubmit}
          onClose={() => setCargoSheetOpen(false)}
          submitting={submitting}
          apiError={submitError}
          onWeightChange={setCargoWeightInput}
          price={cargoWeight != null ? selectedOption?.price ?? null : null}
          priceLoading={estimating || cargoWeight !== cargoWeightInput}
        />
      )}
    </div>
  );
}
