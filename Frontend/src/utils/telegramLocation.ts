import { getTelegramWebApp } from '../telegram';
import type { PositionSample } from './currentPosition';

const INIT_TIMEOUT_MS = 4_000;
const LOCATION_TIMEOUT_MS = 12_000;
type Reason = 'denied' | 'unavailable' | 'timeout';

export class TelegramLocationError extends Error {
  canOpenSettings: boolean;
  reason: Reason;
  constructor(message: string, canOpenSettings = false, reason: Reason = 'unavailable') {
    super(message);
    this.canOpenSettings = canOpenSettings;
    this.reason = reason;
  }
}

export function isTelegramLocationSupported(): boolean {
  const webApp = getTelegramWebApp();
  if (!webApp?.LocationManager) return false;
  try { return webApp.isVersionAtLeast('8.0'); } catch { return false; }
}

/** Telegram callbacks are not guaranteed to arrive on a suspended/older WebView. */
function bounded<T>(start: (resolve: (value: T) => void, reject: (error: Error) => void) => void,
                    timeout: number): Promise<T> {
  return new Promise((resolve, reject) => {
    let finished = false;
    const settle = (action: () => void) => { if (!finished) { finished = true; clearTimeout(timer); action(); } };
    const timer = window.setTimeout(() => settle(() => reject(new TelegramLocationError(
      'GPS javob bermadi. Qayta urinib ko‘ring.', false, 'timeout'))), timeout);
    try { start((value) => settle(() => resolve(value)), (error) => settle(() => reject(error))); }
    catch { settle(() => reject(new TelegramLocationError('Telegram joylashuv xizmati ishga tushmadi'))); }
  });
}

let inFlight: Promise<PositionSample> | null = null;
let initPromise: Promise<void> | null = null;

async function requestLocation(): Promise<PositionSample> {
  const manager = getTelegramWebApp()?.LocationManager;
  if (!manager) throw new TelegramLocationError('Telegram joylashuv menejeri mavjud emas');
  if (!manager.isInited) {
    // Reset even on timeout so the next tap can initialize instead of hanging forever.
    initPromise ??= bounded<void>((resolve) => manager.init(() => resolve()), INIT_TIMEOUT_MS).finally(() => { initPromise = null; });
    await initPromise;
  }
  if (!manager.isLocationAvailable) throw new TelegramLocationError('Telefon joylashuv xizmati yoqilganini tekshiring.');
  return bounded<PositionSample>((resolve, reject) => {
    manager.getLocation((data) => {
      if (!data) {
        const denied = manager.isAccessRequested && !manager.isAccessGranted;
        reject(new TelegramLocationError(denied
          ? 'Joylashuvga ruxsat berilmagan. Telegram sozlamalaridan ruxsat bering.'
          : 'Joylashuv aniqlanmadi. Qayta urinib ko‘ring.', denied, denied ? 'denied' : 'unavailable'));
        return;
      }
      if (!Number.isFinite(data.latitude) || !Number.isFinite(data.longitude) ||
          Math.abs(data.latitude) > 90 || Math.abs(data.longitude) > 180) {
        reject(new TelegramLocationError('GPS noto‘g‘ri koordinata qaytardi. Qayta urinib ko‘ring.'));
        return;
      }
      resolve({ latitude: data.latitude, longitude: data.longitude,
        accuracy: Number.isFinite(data.horizontal_accuracy) && data.horizontal_accuracy! >= 0 ? data.horizontal_accuracy : null });
    });
  }, LOCATION_TIMEOUT_MS);
}

/** Share a single native request between the map, initial location and tracking. */
export function getTelegramLocationOnce(): Promise<PositionSample> {
  inFlight ??= requestLocation().finally(() => { inFlight = null; });
  return inFlight;
}

/** Only call in response to an explicit button tap. */
export function openTelegramLocationSettings(): void {
  try { getTelegramWebApp()?.LocationManager?.openSettings(); } catch { /* older client */ }
}
