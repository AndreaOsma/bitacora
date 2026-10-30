import { useState } from "react";
import { pitotStatic, type Maneuver } from "../lib/pitot";
import { Check, Icon, TriangleAlert } from "../vendor/icons";

const MANEUVERS: { id: Maneuver; label: string }[] = [
  { id: "climb", label: "Subiendo" },
  { id: "level", label: "Nivelado" },
  { id: "descent", label: "Bajando" },
];

/** "¿Qué pasa si…?": tapa el pitot o la estática y mira qué marcan los instrumentos. */
export function PitotSim() {
  const [pitot, setPitot] = useState(false);
  const [stat, setStat] = useState(false);
  const [m, setM] = useState<Maneuver>("climb");
  const r = pitotStatic(pitot, stat, m);
  const rows = [
    { name: "Anemómetro", sub: "pitot + estática", reading: r.asi },
    { name: "Altímetro", sub: "estática", reading: r.alt },
    { name: "Variómetro", sub: "estática", reading: r.vsi },
  ];

  return (
    <div className="pitot-sim">
      <div className="pitot-sim__controls">
        <label className="check">
          <input type="checkbox" checked={pitot} onChange={(e) => setPitot(e.target.checked)} />
          Pitot obstruido (y su drenaje)
        </label>
        <label className="check">
          <input type="checkbox" checked={stat} onChange={(e) => setStat(e.target.checked)} />
          Toma estática obstruida
        </label>
        <div className="segmented" role="group" aria-label="Maniobra">
          {MANEUVERS.map((x) => (
            <button key={x.id} type="button" className={m === x.id ? "is-active" : ""} aria-pressed={m === x.id} onClick={() => setM(x.id)}>
              {x.label}
            </button>
          ))}
        </div>
      </div>
      <ul className="pitot-sim__readings" aria-live="polite">
        {rows.map((row) => (
          <li key={row.name} className={row.reading.ok ? "is-ok" : "is-bad"}>
            <div className="pitot-sim__head">
              <strong>{row.name}</strong>
              <span className="muted small">{row.sub}</span>
              <span className="pitot-sim__value">
                <Icon svg={row.reading.ok ? Check : TriangleAlert} /> {row.reading.value}
              </span>
            </div>
            <p className="small">{row.reading.why}</p>
          </li>
        ))}
      </ul>
      {stat && <p className="muted small">Si tu avión tiene fuente estática alternativa, ábrela: dará pequeños errores, pero devuelve altímetro y variómetro.</p>}
    </div>
  );
}
