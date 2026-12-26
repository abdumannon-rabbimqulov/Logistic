import { useEffect, useState } from 'react';
import { getCurrentPositionOnce, type PositionSample } from '../utils/currentPosition';

interface GeolocationState { coords: PositionSample | null; error: string | null; loading: boolean }
export function useGeolocation(): GeolocationState {
  const [state, setState] = useState<GeolocationState>({ coords: null, error: null, loading: true });
  useEffect(() => {
    let cancelled = false;
    void getCurrentPositionOnce().then((coords) => {
      if (!cancelled) setState({ coords, error: null, loading: false });
    }).catch((err: unknown) => {
      if (!cancelled) setState({ coords: null, error: err instanceof Error ? err.message : 'GPS aniqlanmadi', loading: false });
    });
    return () => { cancelled = true; };
  }, []);
  return state;
}
