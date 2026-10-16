import { useCallback, useMemo } from "react";
import { api, type Flight, type Role } from "../api";
import { FlightMap, type MapLine, type MapMarker, type MapTrack } from "../components/FlightMap";
import { fmtDate, ROLE_LABEL } from "../format";
import type { Navigate } from "../router";
import { Card, ErrorBox, Loading, PageHeader, useLoad } from "../ui";
import { loadRefs, type Refs } from "./Flights";

type Data = { refs: Refs; flights: Flight[]; tracks: Awaited<ReturnType<typeof api.flights.allTracks>> };

export function MapPage({ navigate, dark }: { navigate: Navigate; dark: boolean }) {
  const { data, error, loading, reload } = useLoad<Data>(async () => {
    const [refs, flights, tracks] = await Promise.all([loadRefs(), api.flights.list(), api.flights.allTracks()]);
    return { refs, flights, tracks };
  });

  const { markers, lines, tracks } = useMemo(() => {
    if (!data) return { markers: [] as MapMarker[], lines: [] as MapLine[], tracks: [] as MapTrack[] };
    const byId = new Map(data.refs.aerodromes.map((a) => [a.id, a]));
    const used = new Set<number>();
    const lineMap = new Map<string, MapLine>();
    const withTrack = new Set(data.tracks.map((t) => t.flight_id));
    for (const f of data.flights) {
      const dep = f.departure_id ? byId.get(f.departure_id) : undefined;
      const arr = f.arrival_id ? byId.get(f.arrival_id) : undefined;
      if (dep) used.add(dep.id);
      if (arr) used.add(arr.id);
      // Ruta directa solo si no hay track real y sale/llega de sitios distintos.
      if (withTrack.has(f.id) || !dep || !arr || dep.id === arr.id || dep.lat === null || arr.lat === null) continue;
      const key = [dep.id, arr.id].sort().join("-");
      const prev = lineMap.get(key);
      lineMap.set(key, {
        from: [dep.lat!, dep.lon!],
        to: [arr.lat!, arr.lon!],
        role: f.role,
        count: (prev?.count ?? 0) + 1,
      });
    }
    const markers: MapMarker[] = Array.from(used)
      .map((id) => byId.get(id)!)
      .filter((a) => a.lat !== null && a.lon !== null)
      .map((a) => ({ id: a.id, lat: a.lat!, lon: a.lon!, label: `${a.code ?? ""} ${a.name}`.trim(), home: a.is_home }));
    const tracks: MapTrack[] = data.tracks.map((t) => ({ id: t.flight_id, role: t.role, points: t.points, label: fmtDate(t.date) }));
    return { markers, lines: Array.from(lineMap.values()), tracks };
  }, [data]);

  const openFlight = useCallback((id: number) => navigate({ name: "flight", id }), [navigate]);

  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorBox message={error ?? "Sin datos"} onRetry={reload} />;

  return (
    <div className="page page--wide">
      <PageHeader
        title="Mapa"
        subtitle={`${markers.length} aeródromos · ${tracks.length} tracks · ${lines.length} rutas`}
      />
      <Card>
        <FlightMap tracks={tracks} markers={markers} lines={lines} dark={dark} onTrackClick={openFlight} height="min(70vh, 640px)" />
        <ul className="chart__legend map-legend" aria-label="Leyenda">
          {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
            <li key={r}>
              <span className={`chart__swatch chart__swatch--${r}`} aria-hidden />
              {ROLE_LABEL[r]}
            </li>
          ))}
          <li>
            <span className="map-legend__dash" aria-hidden /> Ruta directa (sin track)
          </li>
        </ul>
        {markers.length === 0 && (
          <p className="muted">Añade coordenadas a tus aeródromos (Flota → buscar en OurAirports) y sube tracks GPX para ver tus vuelos aquí.</p>
        )}
      </Card>
    </div>
  );
}
