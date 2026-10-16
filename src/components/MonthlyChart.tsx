import { useState } from "react";
import type { Stats } from "../api";
import { hhmm, ROLE_LABEL } from "../format";

const SERIES = ["dual", "solo", "pic"] as const;
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

const monthLabel = (key: string) => MONTHS[Number(key.slice(5, 7)) - 1];

/** Barras apiladas de horas por mes y función a bordo, con tooltip y vista de tabla. */
export function MonthlyChart({ data }: { data: Stats["by_month"] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const totals = data.map((d) => d.dual + d.solo + d.pic);
  const maxMinutes = Math.max(60, ...totals);
  // Escala en horas redondas para que las marcas del eje sean legibles.
  const maxHours = Math.ceil(maxMinutes / 60);
  const step = maxHours <= 4 ? 1 : maxHours <= 10 ? 2 : 5;
  const top = Math.ceil(maxHours / step) * step * 60;
  const ticks = Array.from({ length: top / 60 / step + 1 }, (_, i) => i * step * 60);

  const W = 600;
  const H = 200;
  const padL = 32;
  const padB = 22;
  const plotW = W - padL;
  const plotH = H - padB - 8;
  const slot = plotW / data.length;
  const barW = Math.min(28, slot * 0.6);
  const y = (min: number) => 8 + plotH - (min / top) * plotH;

  return (
    <div className="chart">
      <div className="chart__toolbar">
        <ul className="chart__legend" aria-label="Leyenda">
          {SERIES.map((s) => (
            <li key={s}>
              <span className={`chart__swatch chart__swatch--${s}`} aria-hidden />
              {ROLE_LABEL[s]}
            </li>
          ))}
        </ul>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setAsTable((v) => !v)} aria-pressed={asTable}>
          {asTable ? "Ver gráfica" : "Ver tabla"}
        </button>
      </div>

      {asTable ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Mes</th>
                {SERIES.map((s) => (
                  <th key={s} scope="col" className="num">
                    {ROLE_LABEL[s]}
                  </th>
                ))}
                <th scope="col" className="num">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((d, i) => (
                <tr key={d.month}>
                  <th scope="row">
                    {monthLabel(d.month)} {d.month.slice(0, 4)}
                  </th>
                  {SERIES.map((s) => (
                    <td key={s} className="num">
                      {hhmm(d[s])}
                    </td>
                  ))}
                  <td className="num">{hhmm(totals[i])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="chart__plot" onMouseLeave={() => setHover(null)}>
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Horas de vuelo por mes en los últimos 12 meses">
            {ticks.map((t) => (
              <g key={t}>
                <line x1={padL} x2={W} y1={y(t)} y2={y(t)} className="chart__grid" />
                <text x={padL - 6} y={y(t) + 4} className="chart__axis" textAnchor="end">
                  {t / 60}h
                </text>
              </g>
            ))}
            {data.map((d, i) => {
              const cx = padL + slot * i + slot / 2;
              let acc = 0;
              const segs = SERIES.filter((s) => d[s] > 0).map((s) => {
                const y0 = y(acc);
                acc += d[s];
                return { s, y: y(acc), h: y0 - y(acc) };
              });
              return (
                <g key={d.month}>
                  {segs.map((seg, k) => (
                    <rect
                      key={seg.s}
                      x={cx - barW / 2}
                      y={seg.y}
                      width={barW}
                      height={Math.max(0, seg.h - (k > 0 ? 2 : 0))}
                      rx={k === segs.length - 1 ? 4 : 0}
                      className={`chart__bar chart__bar--${seg.s}${hover !== null && hover !== i ? " is-dim" : ""}`}
                    />
                  ))}
                  <text x={cx} y={H - 6} className="chart__axis" textAnchor="middle">
                    {monthLabel(d.month)}
                  </text>
                  {/* Zona de hover más grande que la barra */}
                  <rect
                    x={padL + slot * i}
                    y={0}
                    width={slot}
                    height={H - padB}
                    fill="transparent"
                    onMouseEnter={() => setHover(i)}
                    onFocus={() => setHover(i)}
                    onBlur={() => setHover(null)}
                    tabIndex={0}
                    aria-label={`${monthLabel(d.month)} ${d.month.slice(0, 4)}: ${hhmm(totals[i])} horas`}
                  />
                </g>
              );
            })}
          </svg>
          {hover !== null && (
            <div className="chart__tooltip" style={{ left: `${((padL + slot * hover + slot / 2) / W) * 100}%` }} role="status">
              <strong>
                {monthLabel(data[hover].month)} {data[hover].month.slice(0, 4)}
              </strong>
              {SERIES.map((s) => (
                <span key={s}>
                  <span className={`chart__swatch chart__swatch--${s}`} aria-hidden /> {ROLE_LABEL[s]}: {hhmm(data[hover][s])}
                </span>
              ))}
              <span className="chart__tooltip-total">Total: {hhmm(totals[hover])}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
