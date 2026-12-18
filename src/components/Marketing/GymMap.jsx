import { useEffect, useRef } from 'react';
import {
  Map,
  NavigationControl,
  Marker,
  LngLatBounds,
  setWorkerUrl,
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight, X, RotateCcw } from 'lucide-react';
import { BorderBeam } from '@/components/ui/border-beam';

setWorkerUrl(workerUrl);

const MAP_STYLE = 'https://tiles.openfreemap.org/styles/dark';
const OVERVIEW_VIEW = { center: [121.045, 14.59], zoom: 11, pitch: 24, bearing: -4 };
const EMPTY_GYMS = [];

function toLngLat(value) {
  if (!value) return undefined;

  if (Array.isArray(value)) {
    return [value[1], value[0]];
  }

  if (typeof value === 'object' && value.lat != null && value.lng != null) {
    return [value.lng, value.lat];
  }

  return undefined;
}

export default function GymMap({
  center,
  zoom,
  selectedGym,
  visibleGyms = EMPTY_GYMS,
  onSelectGym,
  onClearSelection,
}) {
  const wrapperRef = useRef(null);
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef([]);
  const initialCenterRef = useRef(center);
  const initialZoomRef = useRef(zoom);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapRef.current) return undefined;

    const map = new Map({
      container,
      style: MAP_STYLE,
      center: toLngLat(initialCenterRef.current) ?? OVERVIEW_VIEW.center,
      zoom: Number.isFinite(initialZoomRef.current) ? initialZoomRef.current : OVERVIEW_VIEW.zoom,
      pitch: 32,
      bearing: -8,
      canvasContextAttributes: { antialias: true },
      scrollZoom: false,
    });

    mapRef.current = map;
    const resizeFrame = requestAnimationFrame(() => {
      if (mapRef.current === map) {
        map.resize();
      }
    });
    map.addControl(
      new NavigationControl({ showCompass: true, visualizePitch: true }),
      'top-right'
    );

    const handleError = (event) => {
      try {
        const detail = event?.error?.message ?? event?.error;
        if (import.meta.env.DEV && detail) {
          console.warn('Map tile error:', detail);
        }
      } catch {
        return undefined;
      }
    };
    map.on('error', handleError);

    const handleMissingImage = (event) => {
      if (!event?.id || map.hasImage(event.id)) return;
      try {
        map.addImage(event.id, {
          width: 1,
          height: 1,
          data: new Uint8Array([0, 0, 0, 0]),
        });
      } catch {
        return undefined;
      }
    };
    map.on('styleimagemissing', handleMissingImage);

    const handleLoad = () => {
      try {
        const style = map.getStyle();
        if (!style?.layers) return;

        if (style.layers.some((layer) => layer.id === '3d-buildings')) return;

        const sources = style.sources ?? {};
        const sourceId =
          ['openmaptiles'].find((id) => Boolean(sources[id])) ??
          Object.keys(sources).find((id) => sources[id]?.type === 'vector');
        if (!sourceId) return;

        const labelLayer = style.layers.find(
          (layer) => layer.type === 'symbol' && Boolean(layer.layout?.['text-field'])
        );

        map.addLayer(
          {
            id: '3d-buildings',
            type: 'fill-extrusion',
            source: sourceId,
            'source-layer': 'building',
            minzoom: 14,
            filter: ['!=', ['get', 'hide_3d'], true],
            paint: {
              'fill-extrusion-color': '#16161f',
              'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 0],
              'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
              'fill-extrusion-opacity': 0.72,
            },
          },
          labelLayer?.id
        );
      } catch (error) {
        if (import.meta.env.DEV) {
          console.warn('Unable to add 3D buildings layer:', error);
        }
      }
    };
    map.on('load', handleLoad);

    const observer = new ResizeObserver(() => {
      if (mapRef.current === map) {
        map.resize();
      }
    });
    if (wrapperRef.current) {
      observer.observe(wrapperRef.current);
    }

    return () => {
      cancelAnimationFrame(resizeFrame);
      observer.disconnect();
      map.off('error', handleError);
      map.off('styleimagemissing', handleMissingImage);
      map.off('load', handleLoad);
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];
      mapRef.current = null;
      map.remove();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return undefined;

    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current = [];

    const gyms = Array.isArray(visibleGyms) ? visibleGyms : [];
    const markers = gyms.map((gym) => {
      const active = gym.id === selectedGym?.id;
      const shell = document.createElement('div');
      shell.style.zIndex = active ? '6' : '1';

      const element = document.createElement('button');
      element.type = 'button';
      element.className = `mf-marker ${active ? 'mf-marker-active' : 'mf-marker-idle'}`;
      element.setAttribute('aria-label', `View ${gym.name}`);
      element.setAttribute('title', gym.name);

      if (active) {
        const ping = document.createElement('span');
        ping.className = 'mf-marker-ping';
        ping.setAttribute('aria-hidden', 'true');
        element.appendChild(ping);
      }

      element.addEventListener('click', (event) => {
        event.stopPropagation();
        onSelectGym?.(gym.id);
      });

      shell.appendChild(element);

      return new Marker({ element: shell, anchor: 'center' })
        .setLngLat(toLngLat(gym))
        .addTo(map);
    });

    markersRef.current = markers;

    return () => {
      markers.forEach((marker) => marker.remove());
      if (markersRef.current === markers) {
        markersRef.current = [];
      }
    };
  }, [visibleGyms, selectedGym, onSelectGym]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (selectedGym) {
      map.flyTo({
        center: toLngLat(selectedGym),
        zoom: 15.6,
        pitch: 52,
        bearing: -18,
        duration: 1350,
        essential: true,
      });
      return;
    }

    const gyms = Array.isArray(visibleGyms) ? visibleGyms : [];

    if (gyms.length === 0) {
      map.flyTo({
        center: OVERVIEW_VIEW.center,
        zoom: OVERVIEW_VIEW.zoom,
        pitch: OVERVIEW_VIEW.pitch,
        bearing: OVERVIEW_VIEW.bearing,
        duration: 1100,
      });
      return;
    }

    if (gyms.length === 1) {
      map.flyTo({
        center: toLngLat(gyms[0]),
        zoom: 14.5,
        pitch: 40,
        bearing: -10,
        duration: 1100,
      });
      return;
    }

    const bounds = new LngLatBounds();
    gyms.forEach((gym) => bounds.extend(toLngLat(gym)));

    map.fitBounds(bounds, {
      padding: { top: 80, right: 80, bottom: 185, left: 80 },
      maxZoom: 13.5,
      pitch: 28,
      bearing: -6,
      duration: 1100,
    });
  }, [selectedGym, visibleGyms]);

  const directionsUrl = selectedGym
    ? `https://www.google.com/maps/dir/?api=1&destination=${selectedGym.lat},${selectedGym.lng}`
    : '';
  const cardMotion = reduceMotion
    ? { initial: false, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0 }, transition: { duration: 0 } }
    : null;

  return (
    <div
      ref={wrapperRef}
      className="mf-map-container relative h-full w-full overflow-hidden bg-[#09090d]"
    >
      <div
        ref={mapContainerRef}
        className="h-full w-full"
        style={{ width: '100%', height: '100%' }}
      />

      <div className="pointer-events-none absolute left-3 top-3 z-20 flex flex-wrap items-center gap-2 sm:left-4 sm:top-4">
        <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-white/12 bg-[#0b0b10]/80 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-white/85 backdrop-blur-md">
          <span className="relative flex h-2 w-2" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75 motion-reduce:animate-none" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
          </span>
          <span>Live 3D Vector Map</span>
        </div>

        {selectedGym ? (
          <button
            type="button"
            onClick={() => onClearSelection?.()}
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-[#0b0b10]/80 px-3 py-1.5 text-[11px] font-semibold text-white/85 backdrop-blur-md transition-colors duration-200 hover:border-white/25 hover:bg-white/10 hover:text-white"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Reset View
          </button>
        ) : null}
      </div>

      <div className="pointer-events-none absolute inset-x-4 bottom-4 z-20 flex">
        <AnimatePresence mode="wait">
          {selectedGym ? (
            <motion.div
              key={`gym-card-${selectedGym.id}`}
              initial={cardMotion?.initial ?? { opacity: 0, y: 12, scale: 0.98 }}
              animate={cardMotion?.animate ?? { opacity: 1, y: 0, scale: 1 }}
              exit={cardMotion?.exit ?? { opacity: 0, y: 8, scale: 0.98 }}
              transition={
                cardMotion?.transition ?? { duration: 0.22, ease: [0.22, 1, 0.36, 1] }
              }
              className="pointer-events-auto relative w-full overflow-hidden rounded-2xl border border-white/15 bg-[#0b0b10]/88 p-4 shadow-2xl shadow-black/75 backdrop-blur-xl sm:w-[400px]"
            >
              <BorderBeam
                borderWidth={1.5}
                colorFrom="#ef4444"
                colorTo="#7f1d1d"
                delay={0}
                duration={7}
                initialOffset={0}
                reverse={false}
                size={140}
              />

              <div className="relative flex gap-3.5">
                {selectedGym.image ? (
                  <img
                    src={selectedGym.image}
                    alt=""
                    loading="lazy"
                    className="w-20 h-20 rounded-xl object-cover border border-white/10 shrink-0"
                  />
                ) : null}

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-bold leading-snug tracking-tight text-white">
                        {selectedGym.name}
                      </h3>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-white/60">
                        {selectedGym.address.trim()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onClearSelection?.()}
                      aria-label="Dismiss selected branch"
                      className="-mr-1 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white/70 transition-colors duration-200 hover:border-white/25 hover:bg-white/10 hover:text-white"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-3">
                    <p className="truncate font-mono text-[11px] tabular-nums text-white/45">
                      {selectedGym.lat.toFixed(4)}, {selectedGym.lng.toFixed(4)}
                    </p>
                    <a
                      href={directionsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-red-500 transition-colors duration-200 hover:text-red-400"
                    >
                      Get Directions
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="gym-map-hint"
              initial={cardMotion?.initial ?? { opacity: 0, y: 8 }}
              animate={cardMotion?.animate ?? { opacity: 1, y: 0 }}
              exit={cardMotion?.exit ?? { opacity: 0, y: 6 }}
              transition={cardMotion?.transition ?? { duration: 0.2, ease: 'easeOut' }}
              className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-white/12 bg-[#0b0b10]/80 px-3.5 py-2 text-xs font-medium text-white/75 backdrop-blur-md"
            >
              <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-70 motion-reduce:animate-none" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-red-500" />
              </span>
              Select a branch or tap any pin to fly in
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
