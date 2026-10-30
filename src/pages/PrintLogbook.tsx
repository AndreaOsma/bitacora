import { useMemo, useState } from "react";
import { api, type Flight, type Settings } from "../api";
import { fmtDate, hhmm } from "../format";
import type { Navigate } from "../router";
import { ErrorBox, Loading, useLoad } from "../ui";
import { acLabel, adLabel, loadRefs, type Refs } from "./Flights";

type Data = { flights: Flight[]; refs: Refs; settings: Settings };
type Totals = { dual: number; solo: number; pic: number; landings: number };

const ZERO: Totals = { dual: 0, solo: 0, pic: 0, landings: 0 };
const add = (a: Totals, f: Flight): Totals => ({ ...a, [f.role]: a[f.role] + f.duration_min, landings: a.landings + f.landings });
const sum = (a: Totals, b: Totals): Totals => ({ dual: a.dual + b.dual, solo: a.solo + b.solo, pic: a.pic + b.pic, landings: a.landings + b.landings });

/** Cuaderno de vuelo listo para imprimir o guardar como PDF (formato de libro en papel:
 * totales por página, suma anterior y firma del instructor en cada línea). */
export function PrintLogbook({ navigate }: { navigate: Navigate }) {
  const [rowsPerPage, setRowsPerPage] = useState(14);
  const { data, error, loading, reload } = useLoad<Data>(async () => {
    const [flights, refs, settings] = await Promise.all([api.flights.listWithSignatures(), loadRefs(), api.settings.get()]);
    return { flights: flights.slice().reverse(), refs, settings };
  });

  const pages = useMemo(() => {
    if (!data) return [];
    const c = data.settings.carry_over;
    let carried: Totals = { dual: c.dual_minutes, solo: c.solo_minutes, pic: c.pic_minutes, landings: c.landings };
    const out: { rows: Flight[]; page: Totals; previous: Totals; total: Totals }[] = [];
    for (let i = 0; i < Math.max(1, data.flights.length); i += rowsPerPage) {
      const rows = data.flights.slice(i, i + rowsPerPage);
      const page = rows.reduce(add, ZERO);
      const total = sum(carried, page);
      out.push({ rows, page, previous: carried, total });
      carried = total;
    }
    return out;
  }, [data, rowsPerPage]);

  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorBox message={error ?? "Sin datos"} onRetry={reload} />;

  const totalsRow = (label: string, t: Totals) => (
    <tr className="logbook__totals">
      <th scope="row" colSpan={6}>
        {label}
      </th>
      <td className="num">{hhmm(t.dual)}</td>
      <td className="num">{hhmm(t.solo)}</td>
      <td className="num">{hhmm(t.pic)}</td>
      <td className="num">{t.landings}</td>
      <td colSpan={2} />
    </tr>
  );

  return (
    <div className="page page--wide logbook">
      <div className="toolbar no-print">
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate({ name: "flights" })}>
          ← Vuelos
        </button>
        <label className="inline-label">
          Líneas por página{" "}
          <select value={rowsPerPage} onChange={(e) => setRowsPerPage(Number(e.target.value))}>
            {[10, 12, 14, 18, 24].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <button type="button" className="btn btn--primary btn--sm" onClick={() => window.print()}>
          Imprimir / guardar PDF
        </button>
      </div>
      <p className="muted small no-print">En el diálogo de impresión elige "Guardar como PDF" y orientación horizontal.</p>

      {pages.map((p, idx) => (
        <section key={idx} className="logbook__page">
          <header className="logbook__head">
            <strong>Registro de tiempo de vuelo — {data.settings.pilot_name || "Piloto"}</strong>
            <span>
              Página {idx + 1} de {pages.length}
            </span>
          </header>
          <div className="table-wrap">
            <table className="table logbook__table">
              <thead>
                <tr>
                  <th rowSpan={2}>Fecha</th>
                  <th rowSpan={2}>Aeronave</th>
                  <th colSpan={2}>Salida</th>
                  <th colSpan={2}>Llegada</th>
                  <th colSpan={3}>Tiempo de vuelo</th>
                  <th rowSpan={2}>Aterr.</th>
                  <th rowSpan={2}>Instructor / observaciones</th>
                  <th rowSpan={2}>Firma</th>
                </tr>
                <tr>
                  <th>Lugar</th>
                  <th>Hora</th>
                  <th>Lugar</th>
                  <th>Hora</th>
                  <th>Doble</th>
                  <th>Solo</th>
                  <th>Mando</th>
                </tr>
              </thead>
              <tbody>
                {p.rows.map((f) => {
                  const ac = data.refs.aircraft.find((a) => a.id === f.aircraft_id);
                  return (
                    <tr key={f.id}>
                      <td>{fmtDate(f.date)}</td>
                      <td>
                        {acLabel(data.refs, f.aircraft_id)}
                        {ac?.model && <div className="muted small">{ac.model}</div>}
                      </td>
                      <td>{adLabel(data.refs, f.departure_id)}</td>
                      <td>{f.takeoff ?? f.off_block ?? ""}</td>
                      <td>{adLabel(data.refs, f.arrival_id)}</td>
                      <td>{f.landing ?? f.on_block ?? ""}</td>
                      <td className="num">{f.role === "dual" ? hhmm(f.duration_min) : ""}</td>
                      <td className="num">{f.role === "solo" ? hhmm(f.duration_min) : ""}</td>
                      <td className="num">{f.role === "pic" ? hhmm(f.duration_min) : ""}</td>
                      <td className="num">{f.landings}</td>
                      <td>
                        {f.instructor && <div>{f.instructor}</div>}
                        {f.remarks && <div className="muted small">{f.remarks}</div>}
                      </td>
                      <td className="logbook__sig">
                        {f.instructor_signature ? <img src={f.instructor_signature} alt={`Firma de ${f.instructor || "instructor"}`} /> : f.instructor_signed ? "Firmado" : ""}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                {totalsRow("Total esta página", p.page)}
                {totalsRow("Suma anterior", p.previous)}
                {totalsRow("Total", p.total)}
              </tfoot>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
