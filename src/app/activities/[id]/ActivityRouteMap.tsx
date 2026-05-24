'use client';

import { useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import polyline from '@mapbox/polyline';
import 'leaflet/dist/leaflet.css';

function FitBounds({ positions }: { positions: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (positions.length === 0) return;
    const bounds = L.latLngBounds(positions.map(([lat, lng]) => L.latLng(lat, lng)));
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [20, 20] });
    }
  }, [positions, map]);
  return null;
}

export default function ActivityRouteMap({ polylineStr }: { polylineStr: string }) {
  const isDark =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;

  const tileUrl = isDark
    ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png'
    : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

  const tileAttribution = isDark
    ? '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
    : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

  const positions: [number, number][] = useMemo(() => {
    try {
      return polyline.decode(polylineStr);
    } catch {
      return [];
    }
  }, [polylineStr]);

  if (positions.length === 0) {
    return (
      <div className="h-full w-full flex items-center justify-center text-sm text-neutral-500">
        No route data.
      </div>
    );
  }

  return (
    <MapContainer
      center={positions[0]}
      zoom={13}
      scrollWheelZoom
      style={{ height: '100%', width: '100%' }}
    >
      <TileLayer key={isDark ? 'dark' : 'light'} url={tileUrl} attribution={tileAttribution} />
      <FitBounds positions={positions} />
      <Polyline positions={positions} pathOptions={{ color: '#f97316', weight: 4 }} />
    </MapContainer>
  );
}
