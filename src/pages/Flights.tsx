import { useMemo, useState } from "react";
import { api, downloadUrl, type Aerodrome, type Aircraft, type Flight, type FlightIn, type Role } from "../api";
import { fmtDate, hhmm, ROLE_LABEL } from "../format";
import type { Navigate } from "../router";
import { Empty, ErrorBox, Loading, PageHeader, useLoad, useUiMode } from "../ui";
import { Icon, NotebookTabs, Signature } from "../vendor/icons";

export type Refs = { aircraft: Aircraft[]; aerodromes: Aerodrome[] };

export const loadRefs = async (): Promise<Refs> => {
  const [aircraft, aerodromes] = await Promise.all([api.aircraft.list(), api.aerodromes.list()]);
  return { aircraft, aerodromes };
};

export const adLabel = (refs: Refs | null, id: number | null) => {
  const ad = refs?.aerodromes.find((a) => a.id === id);
  return ad ? ad.code || ad.name : "—";
};

/** Vuelo guardado → carga para PUT, sin campos de solo lectura ni la firma (no se toca). */
export function toFlightIn(f: Flight): FlightIn {
  const {
    id: _id,
    has_track: _t,
    has_signature: _hs,
    signed_at: _sa,
    instructor_signature: _sig,
    track_distance_km: _d,
    track_max_alt_m: _a,
    charged_eur: _c,
    expense_id: _e,
    ...rest
  } = f;
  return rest;
}

export const acLabel = (refs: Refs | null, id: number | null) => refs?.aircraft.find((a) => a.id === id)?.registration ?? "—";

export function Flights({ navigate }: { navigate: Navigate }) {
  const mode = useUiMode();
  const [year, setYear] = useState<string>("");
  const [role, setRole] = useState<"" | Role>("");
  const flights = useLoad(() => api.flights.list(), []);
  const refs = useLoad(loadRefs, []);

  const years = useMemo(
    () => Array.from(new Set((flights.data ?? []).map((f) => f.date.slice(0, 4)))).sort().reverse(),
    [flights.data]
  );
  const shown = (flights.data ?? []).filter((f) => (!year || f.date.startsWith(year)) && (!role || f.role === role));
  const total = shown.reduce((a, f) => a + f.duration_min, 0);
  const landings = shown.reduce((a, f) => a + f.landings, 0);

  return (
    <div className="page">
      <PageHeader
        title="Vuelos"
        subtitle={flights.data ? `${shown.length} vuelos · ${hhmm(total)} h · ${landings} aterrizajes` : undefined}
        actions={
          <>
            <a className="btn btn--ghost btn--sm" href={downloadUrl("/flights/export.csv")}>
              CSV
            </a>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate({ name: "print" })}>
              Cuaderno / PDF
            </button>
            <button type="button" className="btn btn--primary" onClick={() => navigate({ name: "flight-new" })}>
              + Vuelo
            </button>
          </>
        }
      />

      <div className="filters no-print">
        <label>
          <span className="sr-only">Año</span>
          <select value={year} onChange={(e) => setYear(e.target.value)}>
            <option value="">Todos los años</option>
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Función</span>
          <select value={role} onChange={(e) => setRole(e.target.value as Role | "")}>
            <option value="">Todas las funciones</option>
            {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {flights.loading && !flights.data && <Loading />}
      {flights.error && <ErrorBox message={flights.error} onRetry={flights.reload} />}
      {flights.data && flights.data.length === 0 && (
        <Empty icon={NotebookTabs} title="Tu bitácora está en blanco">
          Registra tu primer vuelo. Si ya llevas horas en papel, ponlas como totales anteriores en Ajustes.
        </Empty>
      )}

      {shown.length > 0 && (
        <>
          <ul className="flight-cards">
            {shown.map((f) => (
              <FlightCard key={f.id} flight={f} refs={refs.data} onOpen={() => navigate({ name: "flight", id: f.id })} />
            ))}
          </ul>

          <div className="table-wrap flight-table">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Fecha</th>
                  <th scope="col">Aeronave</th>
                  <th scope="col">Ruta</th>
                  {mode === "detailed" && (
                    <>
                      <th scope="col">Desp.</th>
                      <th scope="col">Aterr.</th>
                    </>
                  )}
                  <th scope="col">Función</th>
                  <th scope="col" className="num">
                    Tiempo
                  </th>
                  <th scope="col" className="num">
                    Ldg
                  </th>
                  {mode === "detailed" && <th scope="col">Instructor</th>}
                  <th scope="col">Observaciones</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((f) => (
                  <tr key={f.id} className="is-clickable" onClick={() => navigate({ name: "flight", id: f.id })}>
                    <td>
                      <a
                        href={`/vuelos/${f.id}`}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          navigate({ name: "flight", id: f.id });
                        }}
                      >
                        {fmtDate(f.date)}
                      </a>
                    </td>
                    <td>{acLabel(refs.data, f.aircraft_id)}</td>
                    <td>
                      {adLabel(refs.data, f.departure_id)} → {adLabel(refs.data, f.arrival_id)}
                    </td>
                    {mode === "detailed" && (
                      <>
                        <td>{f.takeoff ?? "—"}</td>
                        <td>{f.landing ?? "—"}</td>
                      </>
                    )}
                    <td>
                      <span className={`role-chip role-chip--${f.role}`}>{ROLE_LABEL[f.role]}</span>
                      {f.cross_country && <span className="tag">Travesía</span>}
                    </td>
                    <td className="num">{hhmm(f.duration_min)}</td>
                    <td className="num">{f.landings}</td>
                    {mode === "detailed" && (
                      <td>
                        {f.instructor || "—"} {f.instructor_signed && <span title="Firmado"><Icon svg={Signature} /></span>}
                      </td>
                    )}
                    <td className="truncate">{f.remarks}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" colSpan={mode === "detailed" ? 6 : 4}>
                    Total
                  </th>
                  <td className="num">{hhmm(total)}</td>
                  <td className="num">{landings}</td>
                  <td colSpan={mode === "detailed" ? 2 : 1} />
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function FlightCard({ flight: f, refs, onOpen }: { flight: Flight; refs: Refs | null; onOpen: () => void }) {
  return (
    <li>
      <button type="button" className="flight-card" onClick={onOpen}>
        <div className="flight-card__main">
          <span className="flight-card__route">
            {adLabel(refs, f.departure_id)} → {adLabel(refs, f.arrival_id)}
          </span>
          <span className="muted">
            {fmtDate(f.date)} · {acLabel(refs, f.aircraft_id)}
          </span>
        </div>
        <div className="flight-card__side">
          <span className="flight-card__time">{hhmm(f.duration_min)}</span>
          <span className={`role-chip role-chip--${f.role}`}>{ROLE_LABEL[f.role]}</span>
        </div>
      </button>
    </li>
  );
}
