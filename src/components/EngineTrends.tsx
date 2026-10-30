import { useState } from "react";
import { api, type EngineTrends as Trends } from "../api";
import { fmtDate } from "../format";
import { Card, ErrorBox, Loading, useLoad } from "../ui";
import { Icon, TriangleAlert } from "../vendor/icons";

type Series = Trends["series"][number];

/** Una serie: valores por vuelo con la banda de límites del manual. Una gráfica por
 * parámetro (unidades distintas: nunca dos ejes en la misma). */
function TrendChart({ s }: { s: Series }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 320;
  const H = 120;
  const pad = { l: 36, r: 8, t: 10, b: 18 };
  const values = s.points.map((p) => p.value);
  const lo = Math.min(...values, s.min ?? Infinity);
  const hi = Math.max(...values, s.max ?? -Infinity);
  const span = hi - lo || Math.max(1, Math.abs(hi) * 0.1);
  const y0 = lo - span * 0.12;
  const y1 = hi + span * 0.12;
  const n = s.points.length;
  const x = (i: number) => pad.l + (n === 1 ? (W - pad.l - pad.r) / 2 : (i / (n - 1)) * (W - pad.l - pad.r));
  const y = (v: number) => pad.t + (1 - (v - y0) / (y1 - y0)) * (H - pad.t - pad.b);
  const out = (v: number) => (s.min !== null && v < s.min) || (s.max !== null && v > s.max);
  const path = s.points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const bandTop = y(s.max ?? y1);
  const bandBottom = y(s.min ?? y0);
  const h = hover !== null ? s.points[hover] : null;
  const last = s.points[n - 1];

  return (
    <figure className="trend">
      <figcaption className="trend__head">
        <strong>{s.label}</strong>
        <span className={`trend__last${out(last.value) ? " text-crit" : ""}`}>
          {last.value} {s.unit}
        </span>
      </figcaption>
      <div className="chart__plot">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${s.label}: ${n} lecturas, la última ${last.value} ${s.unit}${s.max !== null ? `, máximo del manual ${s.max}` : ""}${s.min !== null ? `, mínimo ${s.min}` : ""}`}>
          {(s.min !== null || s.max !== null) && <rect x={pad.l} y={bandTop} width={W - pad.l - pad.r} height={Math.max(0, bandBottom - bandTop)} className="trend__band" />}
          {s.max !== null && <line x1={pad.l} x2={W - pad.r} y1={y(s.max)} y2={y(s.max)} className="trend__limit" />}
          {s.min !== null && <line x1={pad.l} x2={W - pad.r} y1={y(s.min)} y2={y(s.min)} className="trend__limit" />}
          {/* Marcas del eje: los límites del manual si los hay; si no, el mínimo y el máximo medidos. */}
          {(s.min !== null || s.max !== null ? [s.min, s.max] : [Math.min(...values), Math.max(...values)])
            .filter((v): v is number => v !== null)
            .filter((v, i, arr) => arr.indexOf(v) === i)
            .map((v) => (
              <text key={v} x={pad.l - 4} y={y(v) + 3} textAnchor="end" className="chart__axis">
                {Number.isInteger(v) ? v : v.toFixed(1)}
              </text>
            ))}
          <path d={path} className="trend__line" />
          {s.points.map((p, i) => (
            <circle key={p.flight_id} cx={x(i)} cy={y(p.value)} r={hover === i ? 5 : 4} className={`trend__dot${out(p.value) ? " is-out" : ""}`} />
          ))}
          {s.points.map((p, i) => (
            <rect
              key={`hit-${p.flight_id}`}
              x={x(i) - 10}
              y={0}
              width={20}
              height={H}
              fill="transparent"
              tabIndex={0}
              aria-label={`${fmtDate(p.date)}: ${p.value} ${s.unit}`}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onBlur={() => setHover(null)}
            />
          ))}
        </svg>
        {h && hover !== null && (
          <div className="chart__tooltip" style={{ left: `${(x(hover) / W) * 100}%` }} role="status">
            <strong>
              {h.value} {s.unit}
            </strong>
            <span>{fmtDate(h.date)}</span>
            {out(h.value) && <span className="text-crit">Fuera de límites</span>}
          </div>
        )}
      </div>
    </figure>
  );
}

/** Tarjeta «Tendencias del motor» de Mecánica → Tu avión. */
export function EngineTrends({ aircraftId, refreshKey }: { aircraftId: number; refreshKey: string }) {
  const trends = useLoad(() => api.mechanics.engineTrends(aircraftId), [aircraftId, refreshKey]);
  const [asTable, setAsTable] = useState(false);
  if (trends.loading && !trends.data) return <Loading />;
  if (trends.error || !trends.data) return <ErrorBox message={trends.error ?? "Sin datos"} onRetry={trends.reload} />;
  const t = trends.data;
  return (
    <Card
      title="Tendencias del motor"
      actions={
        t.series.length > 0 && (
          <button type="button" className="btn btn--ghost btn--sm" aria-pressed={asTable} onClick={() => setAsTable((v) => !v)}>
            {asTable ? "Ver gráficas" : "Ver tabla"}
          </button>
        )
      }
    >
      {t.series.length === 0 ? (
        <p className="muted small">
          Apunta en cada vuelo (o en Volar) la caída de cada circuito en la prueba de motor y las temperaturas: aquí verás cómo evolucionan. Un
          motor que empieza a cambiar avisa antes de fallar.
        </p>
      ) : asTable ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Parámetro</th>
                <th scope="col">Fecha</th>
                <th scope="col" className="num">
                  Valor
                </th>
              </tr>
            </thead>
            <tbody>
              {t.series.flatMap((s) =>
                s.points.map((p) => (
                  <tr key={`${s.param}-${p.flight_id}`}>
                    <th scope="row">{s.label}</th>
                    <td>{fmtDate(p.date)}</td>
                    <td className="num">
                      {p.value} {s.unit}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="trend-grid">
          {t.series.map((s) => (
            <TrendChart key={s.param} s={s} />
          ))}
        </div>
      )}
      {t.alerts.length > 0 && (
        <ul className="plain-list trend-alerts">
          {t.alerts
            .slice(-5)
            .reverse()
            .map((a, i) => (
              <li key={i} className="doc-alert doc-alert--warning">
                <Icon svg={TriangleAlert} /> {fmtDate(a.date)} · {a.text}
              </li>
            ))}
        </ul>
      )}
      <p className="muted small">La banda verde son los límites numéricos que apuntes en Flota → Horas y límites.</p>
    </Card>
  );
}
