import { createContext, useContext } from 'react';
import type { useLiveLocation } from '../hooks/useLiveLocation';

type DriverLocation = ReturnType<typeof useLiveLocation> & { setTripActive: (active: boolean) => void };
export const DriverLocationContext = createContext<DriverLocation | null>(null);
export function useDriverLocation(): DriverLocation {
  const value = useContext(DriverLocationContext);
  if (!value) throw new Error('DriverLocationContext missing');
  return value;
}
