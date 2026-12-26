import { getTelegramLocationOnce, isTelegramLocationSupported, TelegramLocationError } from './telegramLocation';

export interface PositionSample {
  latitude: number;
  longitude: number;
  accuracy: number | null;
}
export type PositionReason = 'denied' | 'unavailable' | 'timeout';
export class PositionError extends Error {
  canOpenSettings: boolean;
  reason: PositionReason;
  constructor(message: string, canOpenSettings = false, reason: PositionReason = 'unavailable') {
    super(message);
    this.canOpenSettings = canOpenSettings;
    this.reason = reason;
  }
}
let inFlight: Promise<PositionSample> | null = null;

function getBrowserPositionOnce(): Promise<PositionSample> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new PositionError('Qurilmangiz geolokatsiyani qo‘llab-quvvatlamaydi')); return; }
    let done = false;
    const finish = (callback: () => void) => { if (!done) { done = true; clearTimeout(timer); callback(); } };
    const timer = window.setTimeout(() => finish(() => reject(new PositionError(
      'Joylashuv aniqlanmadi. GPSni tekshirib qayta urining.', false, 'timeout'))), 12_000);
    try {
      navigator.geolocation.getCurrentPosition(
        (position) => finish(() => {
          const c = position.coords;
          if (!Number.isFinite(c.latitude) || !Number.isFinite(c.longitude) || Math.abs(c.latitude) > 90 || Math.abs(c.longitude) > 180) {
            reject(new PositionError('GPS noto‘g‘ri koordinata qaytardi.')); return;
          }
          resolve({ latitude: c.latitude, longitude: c.longitude, accuracy: Number.isFinite(c.accuracy) && c.accuracy >= 0 ? c.accuracy : null });
        }),
        (err) => finish(() => {
          if (err.code === err.PERMISSION_DENIED) reject(new PositionError('Joylashuvga ruxsat berilmagan. Telefon sozlamalaridan ruxsat bering.', false, 'denied'));
          else if (err.code === err.POSITION_UNAVAILABLE) reject(new PositionError('GPS signali topilmadi. Telefon joylashuv xizmatini tekshiring.'));
          else reject(new PositionError('GPS javob bermadi. Qayta urinib ko‘ring.', false, 'timeout'));
        }),
        { enableHighAccuracy: true, timeout: 10_000, maximumAge: 10_000 },
      );
    } catch { finish(() => reject(new PositionError('Joylashuv xizmatini ishga tushirib bo‘lmadi.'))); }
  });
}

async function requestPosition(): Promise<PositionSample> {
  if (isTelegramLocationSupported()) {
    try { return await getTelegramLocationOnce(); }
    catch (err) {
      if (err instanceof TelegramLocationError) {
        // Never switch providers to bypass an explicit user denial. For unsupported
        // or temporarily broken native callbacks, try the browser's normal permission flow.
        if (err.reason === 'denied') throw new PositionError(err.message, err.canOpenSettings, err.reason);
        try { return await getBrowserPositionOnce(); }
        catch { throw new PositionError(err.message, err.canOpenSettings, err.reason); }
      }
      throw err;
    }
  }
  return getBrowserPositionOnce();
}

export function getCurrentPositionOnce(): Promise<PositionSample> {
  inFlight ??= requestPosition().finally(() => { inFlight = null; });
  return inFlight;
}
