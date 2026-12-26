import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { LngLatBoundsLike, Map as MapLibreMapInstance, MapOptions } from 'maplibre-gl';

export const UZ_CENTER: [number, number] = [64.585262, 41.377491];
export const UZ_BOUNDS: [[number, number], [number, number]] = [[55.9, 37.1], [73.2, 45.6]];
const OVERVIEW_BEARING = -90;
const MAP_BOUNDS: [[number, number], [number, number]] = [[30, 10], [100, 68]];
export const MAP_STYLE_URL = import.meta.env.VITE_MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/liberty';

interface OverviewOptions {
  bearing?: number;
  maxZoom?: number;
  padding?: number | { top: number; bottom: number; left: number; right: number };
}

export function fitUzbekistanOverview(
  map: MapLibreMapInstance,
  bounds: LngLatBoundsLike = UZ_BOUNDS,
  duration = 0,
  { bearing = OVERVIEW_BEARING, maxZoom = 4, padding = 32 }: OverviewOptions = {},
) {
  const camera = map.cameraForBounds(bounds, { bearing, padding, maxZoom });
  if (camera) map.easeTo({ ...camera, duration });
}

interface Options extends Partial<MapOptions> {
  styleUrl?: string;
  overview?: OverviewOptions;
}

export function useMapLibreMap(containerRef: RefObject<HTMLDivElement | null>, options: Options = {}) {
  const mapRef = useRef<MapLibreMapInstance | null>(null);
  const moduleRef = useRef<typeof import('../maps/mapLibreRuntime') | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const retry = useCallback(() => { setFailed(false); setReady(false); setRevision((r) => r + 1); }, []);

  useEffect(() => {
    if (!containerRef.current) return;
    let cancelled = false;
    let loaded = false;
    let map: MapLibreMapInstance | null = null;
    let observer: ResizeObserver | null = null;
    const { styleUrl, overview, ...mapOptions } = options;
    void Promise.all([import('../maps/mapLibreRuntime'), import('maplibre-gl/dist/maplibre-gl.css')]).then(([module]) => {
      if (cancelled || !containerRef.current) return;
      try {
        const { Map } = module;
        moduleRef.current = module;
        map = new Map({
          container: containerRef.current,
          style: styleUrl ?? MAP_STYLE_URL,
          center: UZ_CENTER,
          bearing: overview?.bearing ?? OVERVIEW_BEARING,
          zoom: 3,
          minZoom: 2,
          maxZoom: 18,
          maxBounds: MAP_BOUNDS,
          attributionControl: { compact: true },
          pitchWithRotate: false,
          dragRotate: true,
          touchZoomRotate: true,
          touchPitch: false,
          ...mapOptions,
        });
        mapRef.current = map;
        // Viewport size changes when a bottom sheet or mobile keyboard opens.
        if (typeof ResizeObserver !== 'undefined') {
          observer = new ResizeObserver(() => map?.resize());
          observer.observe(containerRef.current);
        }
        if (!options.center && !options.bounds) fitUzbekistanOverview(map, UZ_BOUNDS, 0, overview);
        map.once('style.load', () => {
          loaded = true;
          if (!cancelled) {
            setFailed(false);
            setReady(true);
          }
        });
        map.on('error', (event) => {
          if (event.error && !loaded && !cancelled) setFailed(true);
        });
      } catch {
        setFailed(true);
      }
    }).catch(() => setFailed(true));
    return () => {
      cancelled = true;
      observer?.disconnect();
      map?.remove();
      mapRef.current = null;
      setReady(false);
    };
    // A map instance is created once per mounted surface; callers update its data through sources.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [containerRef, revision]);

  return { mapRef, moduleRef, ready, failed, retry };
}
