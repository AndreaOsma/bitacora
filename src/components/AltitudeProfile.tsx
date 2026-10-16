import { useMemo, useState } from "react";
import type { TrackPoint } from "../api";

const FT = 3.28084;

function haversineKm(a: TrackPoint, b: TrackPoint) {
  const r = Math.PI / 180;
  const dLat = (b[0] - a[0]) * r;
  const dLon = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Perfil de altitud (ft) frente a distancia recorrida (km), con lectura al pasar el dedo. */
export function AltitudeProfile({ points }: { points: TrackPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const series = useMemo(() => {
    let dist = 0;
    const out: { d: number; ft: number }[] = [];
    points.forEach((p, i) => {
      if (i > 0) dist += haversineKm(points[i - 1], p);
      if (p[2] !== null) out.push({ d: dist, ft: p[2] * FT });
    });
    return out;
  }, [points]);

  if (series.length < 2) return null;

  const W = 600;
  const H = 150;
  const padL = 44;
  const padB = 20;
  const maxD = series[series.length - 1].d || 1;
  const minFt = Math.floor(Math.min(...series.map((s) => s.ft)) / 500) * 500;
  const maxFt = Math.ceil(Math.max(...series.map((s) => s.ft)) / 500) * 500 || minFt + 500;
  const x = (d: number) => padL + (d / maxD) * (W - padL - 4);
  const y = (ft: number) => 6 + (1 - (ft - minFt) / (maxFt - minFt || 1)) * (H - padB - 6);
  const path = series.map((s, i) => `${i ? "L" : "M"}${x(s.d).toFixed(1)},${y(s.ft).toFixed(1)}`).join(" ");
  const area = `${path} L${x(maxD).toFixed(1)},${H - padB} L${padL},${H - padB} Z`;
  const ticks = [minFt, (minFt + maxFt) / 2, maxFt];
  const h = hover !== null ? series[hover] : null;

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const d = ((((e.clientX - rect.left) / rect.width) * W - padL) / (W - padL - 4)) * maxD;
    let best = 0;
    for (let i = 1; i < series.length; i++) if (Math.abs(series[i].d - d) < Math.abs(series[best].d - d)) best = i;
    setHover(best);
  };

  return (
    <div className="chart__plot altitude">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Perfil de altitud: de ${Math.round(minFt)} a ${Math.round(maxFt)} pies en ${maxD.toFixed(1)} km`}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W} y1={y(t)} y2={y(t)} className="chart__grid" />
            <text x={padL - 6} y={y(t) + 4} textAnchor="end" className="chart__axis">
              {Math.round(t)}
            </text>
          </g>
        ))}
        <text x={W - 2} y={H - 5} textAnchor="end" className="chart__axis">
          {maxD.toFixed(1)} km
        </text>
        <path d={area} className="altitude__area" />
        <path d={path} className="altitude__line" />
        {h && (
          <>
            <line x1={x(h.d)} x2={x(h.d)} y1={6} y2={H - padB} className="altitude__cursor" />
            <circle cx={x(h.d)} cy={y(h.ft)} r={4} className="altitude__dot" />
          </>
        )}
      </svg>
      {h && (
        <div className="chart__tooltip" style={{ left: `${(x(h.d) / W) * 100}%` }} role="status">
          <strong>{Math.round(h.ft)} ft</strong>
          <span>{h.d.toFixed(1)} km</span>
        </div>
      )}
    </div>
  );
}
