'use client';

import { useEffect, useMemo, useRef } from 'react';
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export type PrivacyCluster = {
  lat: number;
  lng: number;
  count: number;
  activity_ids: number[];
};

type MarkerMap = Map<number, L.CircleMarker>;

function intensityColor(count: number, maxCount: number): string {
  const ratio = maxCount > 0 ? Math.min(1, count / maxCount) : 0;
  const hue = 60 - 60 * ratio;
  return `hsl(${hue}, 90%, 50%)`;
}

function radiusFor(count: number): number {
  const r = Math.log2(count + 2) * 4;
  return Math.max(6, Math.min(30, r));
}

function FitBounds({ clusters }: { clusters: PrivacyCluster[] }) {
  const map = useMap();
  useEffect(() => {
    if (clusters.length === 0) return;
    const bounds = L.latLngBounds(clusters.map((c) => L.latLng(c.lat, c.lng)));
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 13 });
    }
  }, [clusters, map]);
  return null;
}

function FlyTo({
  selected,
  clusters,
  markerRefs,
}: {
  selected: number | null;
  clusters: PrivacyCluster[];
  markerRefs: React.MutableRefObject<MarkerMap>;
}) {
  const map = useMap();
  useEffect(() => {
    if (selected === null) return;
    const c = clusters[selected];
    if (!c) return;
    map.flyTo([c.lat, c.lng], Math.max(map.getZoom(), 14), { duration: 0.8 });
    const m = markerRefs.current.get(selected);
    if (m) {
      setTimeout(() => m.openPopup(), 600);
    }
  }, [selected, clusters, map, markerRefs]);
  return null;
}

export default function PrivacyMap({
  clusters,
  selectedIndex,
}: {
  clusters: PrivacyCluster[];
  selectedIndex: number | null;
}) {
  const markerRefs = useRef<MarkerMap>(new Map());
  const isDark =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;

  const tileUrl = isDark
    ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png'
    : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

  const tileAttribution = isDark
    ? '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
    : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

  const tileKey = isDark ? 'dark' : 'light';

  const maxCount = useMemo(
    () => clusters.reduce((m, c) => Math.max(m, c.count), 0),
    [clusters],
  );

  return (
    <MapContainer
      center={[0, 0]}
      zoom={2}
      scrollWheelZoom
      style={{ height: '100%', width: '100%' }}
    >
      <TileLayer key={tileKey} url={tileUrl} attribution={tileAttribution} />
      <FitBounds clusters={clusters} />
      <FlyTo
        selected={selectedIndex}
        clusters={clusters}
        markerRefs={markerRefs}
      />
      {clusters.map((c, idx) => (
        <ClusterCircle
          key={`${c.lat.toFixed(5)}:${c.lng.toFixed(5)}:${idx}`}
          cluster={c}
          color={intensityColor(c.count, maxCount)}
          radius={radiusFor(c.count)}
          onRef={(m) => {
            if (m) markerRefs.current.set(idx, m);
            else markerRefs.current.delete(idx);
          }}
        />
      ))}
    </MapContainer>
  );
}

function ClusterCircle({
  cluster,
  color,
  radius,
  onRef,
}: {
  cluster: PrivacyCluster;
  color: string;
  radius: number;
  onRef?: (m: L.CircleMarker | null) => void;
}) {
  return (
    <CircleMarker
      ref={(instance) => {
        onRef?.(instance as L.CircleMarker | null);
      }}
      center={[cluster.lat, cluster.lng]}
      radius={radius}
      pathOptions={{
        color,
        weight: 2,
        fillColor: color,
        fillOpacity: 0.55,
        opacity: 0.9,
      }}
    >
      <Popup>
        <div className="text-sm space-y-1">
          <div className="font-semibold">
            {cluster.count} {cluster.count === 1 ? 'point' : 'points'}
          </div>
          <div className="text-neutral-600">
            {cluster.lat.toFixed(4)}, {cluster.lng.toFixed(4)}
          </div>
          {cluster.activity_ids.length > 0 && (
            <div className="pt-1">
              <div className="text-xs uppercase tracking-wide text-neutral-500">
                Sample activities
              </div>
              <ul className="mt-1 space-y-0.5">
                {cluster.activity_ids.map((id) => (
                  <li key={id}>
                    <a
                      href={`https://www.strava.com/activities/${id}`}
                      target="_blank"
                      rel="noreferrer"
                      style={{ color: '#ea580c' }}
                    >
                      #{id} ↗
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </Popup>
    </CircleMarker>
  );
}
