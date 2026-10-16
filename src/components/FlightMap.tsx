import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import type { Role, TrackPoint } from "../api";

export type MapTrack = { id: number; role: Role; points: TrackPoint[]; label?: string };
export type MapMarker = { id: number; lat: number; lon: number; label: string; home?: boolean };
export type MapLine = { from: [number, number]; to: [number, number]; role: Role; count: number };

const ROLE_COLOR: Record<Role, string> = { dual: "#3987e5", solo: "#d95926", pic: "#199e70" };

type Props = {
  tracks?: MapTrack[];
  markers?: MapMarker[];
  lines?: MapLine[];
  dark: boolean;
  onTrackClick?: (id: number) => void;
  height?: string;
};

/** Mapa OSM con tracks, rutas directas entre aeródromos y marcadores. */
export function FlightMap({ tracks = [], markers = [], lines = [], dark, onTrackClick, height = "420px" }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!el.current || map.current) return;
    map.current = L.map(el.current, { zoomControl: true, attributionControl: true }).setView([40.2, -3.7], 6);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    return () => {
      map.current?.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const m = map.current;
    const group = layer.current;
    if (!m || !group) return;
    group.clearLayers();
    const bounds = L.latLngBounds([]);

    for (const line of lines) {
      L.polyline([line.from, line.to], {
        color: ROLE_COLOR[line.role],
        weight: Math.min(6, 2 + line.count * 0.5),
        opacity: 0.55,
        dashArray: "6 6",
      }).addTo(group);
      bounds.extend(line.from).extend(line.to);
    }
    for (const t of tracks) {
      const latlngs = t.points.map((p) => [p[0], p[1]] as [number, number]);
      const poly = L.polyline(latlngs, { color: ROLE_COLOR[t.role], weight: 3, opacity: 0.9 }).addTo(group);
      if (t.label) poly.bindTooltip(t.label, { sticky: true });
      if (onTrackClick) poly.on("click", () => onTrackClick(t.id));
      latlngs.forEach((ll) => bounds.extend(ll));
    }
    for (const mk of markers) {
      L.circleMarker([mk.lat, mk.lon], {
        radius: mk.home ? 8 : 6,
        color: dark ? "#0b1220" : "#ffffff",
        weight: 2,
        fillColor: mk.home ? "#eda100" : "#2a78d6",
        fillOpacity: 1,
      })
        .bindTooltip(mk.label)
        .addTo(group);
      bounds.extend([mk.lat, mk.lon]);
    }
    if (bounds.isValid()) m.fitBounds(bounds, { padding: [30, 30], maxZoom: 12 });
  }, [tracks, markers, lines, dark, onTrackClick]);

  return <div ref={el} className={`flight-map${dark ? " flight-map--dark" : ""}`} style={{ height }} role="region" aria-label="Mapa de vuelos" />;
}
