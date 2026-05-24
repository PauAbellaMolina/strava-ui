'use client';

import { useEffect, useMemo, useRef } from 'react';
import { MapContainer, TileLayer, Polyline, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import polyline from '@mapbox/polyline';
import 'leaflet/dist/leaflet.css';

type Route = {
  id: number;
  name: string;
  sport_type: string;
  distance_m: number;
  polyline: string;
};

type DecodedRoute = {
  id: number;
  name: string;
  sport_type: string;
  distance_m: number;
  positions: [number, number][];
};

const SPORT_COLORS: Record<string, string> = {
  Run: '#f97316',
  Ride: '#3b82f6',
  Walk: '#10b981',
  Hike: '#a855f7',
  Swim: '#06b6d4',
};

const FALLBACK_COLOR = '#737373';
const HEATMAP_COLOR = '#f97316';

function colorForSport(sport: string): string {
  return SPORT_COLORS[sport] ?? FALLBACK_COLOR;
}

function FitBounds({ routes }: { routes: DecodedRoute[] }) {
  const map = useMap();
  useEffect(() => {
    if (routes.length === 0) return;
    const all: [number, number][] = [];
    for (const r of routes) all.push(...r.positions);
    if (all.length === 0) return;
    const bounds = L.latLngBounds(all.map(([lat, lng]) => L.latLng(lat, lng)));
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [20, 20] });
    }
  }, [routes, map]);
  return null;
}

export default function LeafletMap({
  routes,
  mode,
}: {
  routes: Route[];
  mode: 'routes' | 'heatmap';
}) {
  const isDark =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;

  const tileUrl = isDark
    ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png'
    : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

  const tileAttribution = isDark
    ? '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
    : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

  const decoded: DecodedRoute[] = useMemo(() => {
    const out: DecodedRoute[] = [];
    for (const r of routes) {
      try {
        const positions = polyline.decode(r.polyline);
        if (positions.length > 0) {
          out.push({
            id: r.id,
            name: r.name,
            sport_type: r.sport_type,
            distance_m: r.distance_m,
            positions,
          });
        }
      } catch {
        // skip malformed polylines
      }
    }
    return out;
  }, [routes]);

  const tileKey = isDark ? 'dark' : 'light';

  return (
    <MapContainer
      center={[0, 0]}
      zoom={2}
      scrollWheelZoom
      style={{ height: '100%', width: '100%' }}
    >
      <TileLayer key={tileKey} url={tileUrl} attribution={tileAttribution} />
      <FitBounds routes={decoded} />
      {decoded.map((r) =>
        mode === 'heatmap' ? (
          <Polyline
            key={r.id}
            positions={r.positions}
            pathOptions={{ color: HEATMAP_COLOR, weight: 3, opacity: 0.15 }}
          />
        ) : (
          <RoutePolyline key={r.id} route={r} />
        )
      )}
    </MapContainer>
  );
}

function RoutePolyline({ route }: { route: DecodedRoute }) {
  const ref = useRef<L.Polyline | null>(null);
  const color = colorForSport(route.sport_type);

  return (
    <Polyline
      ref={(instance) => {
        ref.current = instance as L.Polyline | null;
      }}
      positions={route.positions}
      pathOptions={{ color, weight: 2, opacity: 0.7 }}
      eventHandlers={{
        mouseover: () => {
          ref.current?.setStyle({ weight: 5, opacity: 1 });
          ref.current?.bringToFront();
        },
        mouseout: () => {
          ref.current?.setStyle({ weight: 2, opacity: 0.7 });
        },
      }}
    >
      <Popup>
        <div className="text-sm">
          <div className="font-medium">{route.name}</div>
          <div className="text-neutral-600">
            {route.sport_type} · {(route.distance_m / 1000).toFixed(1)} km
          </div>
          <a
            href={`https://www.strava.com/activities/${route.id}`}
            target="_blank"
            rel="noreferrer"
            style={{ color: '#ea580c' }}
          >
            View on Strava
          </a>
        </div>
      </Popup>
    </Polyline>
  );
}
