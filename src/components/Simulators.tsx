import { useState } from "react";
import { api } from "../api";
import { carbIceRisk, densityAltitudeFt, iceRiskFromRH, ignitionCheck, isaTempC, pressureAltitudeFt, type IceRisk } from "../lib/atmos";
import { FormStatus, useSubmit } from "../ui";
import { CloudSun, Icon, Plane } from "../vendor/icons";

/** METAR y elevación de la base (o de la estación METAR más cercana), para rellenar los simuladores. */
async function homeConditions() {
  const aerodromes = await api.aerodromes.list();
  const home = aerodromes.find((a) => a.is_home);
  const station = home?.metar_station || (home?.code && /^[A-Z]{4}$/.test(home.code) ? home.code : null);
  if (!station) throw new Error("Marca tu base en Flota con una estación METAR");
  const wx = await api.weather(station);
  if (wx.temp_c === null) throw new Error(`Sin METAR reciente en ${station}`);
  return { wx, elevation: home?.elevation_ft ?? null, station };
}

function Slider({ label, value, min, max, step = 1, unit, onChange }: { label: string; value: number; min: number; max: number; step?: number; unit: string; onChange: (v: number) => void }) {
  return (
    <label className="sim-slider">
      <span>
        {label}: <strong>{value} {unit}</strong>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-valuetext={`${value} ${unit}`} />
    </label>
  );
}

const RISK: Record<IceRisk, { label: string; cls: string; text: string }> = {
  high: { label: "Riesgo alto", cls: "nogo", text: "Muy húmedo: hielo probable, sobre todo a potencia reducida (descensos). Calefacción de carburador según el manual y vigila las rpm." },
  moderate: { label: "Riesgo moderado", cls: "marginal", text: "Humedad apreciable: puede formarse hielo, más en descensos con poca potencia." },
  low: { label: "Riesgo bajo", cls: "go", text: "Aire seco o temperatura fuera del rango típico. No es imposible: fíjate igualmente en caídas de rpm." },
};

/** Hielo en el carburador: temperatura y punto de rocío → humedad y riesgo orientativo. */
export function CarbIceSim() {
  const [temp, setTemp] = useState(15);
  const [dew, setDew] = useState(10);
  const load = useSubmit();
  const { risk, rh } = carbIceRisk(temp, dew);
  const r = RISK[risk];
  const fromMetar = async () => {
    const c = await load.run(homeConditions, "");
    if (c) {
      load.reset();
      setTemp(Math.round(c.wx.temp_c!));
      setDew(Math.round(c.wx.dewpoint_c ?? c.wx.temp_c!));
    }
  };
  // Mapa: temperatura (x) × humedad (y), coloreado con la misma función que el veredicto.
  const W = 300;
  const H = 150;
  const cells = [];
  for (let t = -15; t <= 40; t += 2.5) {
    for (let h = 0; h <= 100; h += 5) {
      const k = iceRiskFromRH(t + 1.25, h + 2.5);
      cells.push(<rect key={`${t}-${h}`} x={((t + 15) / 55) * W} y={H - (h / 100) * H - H / 20} width={W / 22 + 0.5} height={H / 20 + 0.5} className={`ice-cell ice-cell--${k}`} />);
    }
  }
  return (
    <div className="sim">
      <div className="sim__controls">
        <Slider label="Temperatura" value={temp} min={-15} max={40} unit="°C" onChange={(v) => { setTemp(v); if (dew > v) setDew(v); }} />
        <Slider label="Punto de rocío" value={dew} min={-25} max={temp} unit="°C" onChange={setDew} />
        <button type="button" className="btn btn--ghost btn--sm" onClick={fromMetar} disabled={load.state.status === "loading"}>
          <Icon svg={CloudSun} /> Usar el METAR de mi base
        </button>
        <FormStatus state={load.state} />
      </div>
      <div className={`sim__verdict sim__verdict--${r.cls}`} role="status">
        <strong>{r.label}</strong> · humedad relativa {Math.round(rh)} %<p>{r.text}</p>
      </div>
      <svg viewBox={`0 0 ${W} ${H + 18}`} className="ice-map" role="img" aria-label={`Mapa de riesgo: temperatura ${temp} °C, humedad ${Math.round(rh)} %, ${r.label}`}>
        {cells}
        <circle cx={((temp + 15) / 55) * W} cy={H - (rh / 100) * H} r={6} className="ice-map__dot" />
        <text x={0} y={H + 14} className="chart__axis">−15 °C</text>
        <text x={W} y={H + 14} textAnchor="end" className="chart__axis">40 °C</text>
        <text x={4} y={12} className="chart__axis">100 % HR</text>
      </svg>
      <p className="muted small">Orientativo y simplificado. Las autoridades publican tablas de probabilidad de hielo en carburador; el manual de tu avión dice cuándo usar la calefacción.</p>
    </div>
  );
}

/** Prueba de encendido: caída de rpm de cada circuito frente a los límites del manual. */
export function IgnitionSim() {
  const [a, setA] = useState(110);
  const [b, setB] = useState(130);
  const [maxDrop, setMaxDrop] = useState("");
  const [maxDiff, setMaxDiff] = useState("");
  const load = useSubmit();
  const num = (v: string) => (v.trim() === "" ? null : Number(v));
  const verdict = ignitionCheck(a, b, num(maxDrop), num(maxDiff));
  const fromAircraft = async () => {
    const list = await load.run(() => api.aircraft.list(), "");
    if (!list) return;
    const ac = list.find((x) => x.active) ?? list[0];
    const lim = (param: string) => ac?.engine_limits.find((l) => l.param === param)?.max ?? null;
    const drop = lim("drop") ?? lim("drop_a") ?? lim("drop_b");
    const diff = lim("drop_diff");
    if (drop === null && diff === null) {
      await load.run(() => Promise.reject(new Error("Tu avión no tiene esos límites: apúntalos en Flota → Horas y límites")));
      return;
    }
    load.reset();
    if (drop !== null) setMaxDrop(String(drop));
    if (diff !== null) setMaxDiff(String(diff));
  };
  const cls = verdict.status === "ok" ? "go" : verdict.status === "check" ? "marginal" : "nogo";
  return (
    <div className="sim">
      <div className="sim__controls">
        <Slider label="Caída circuito A" value={a} min={0} max={500} step={5} unit="rpm" onChange={setA} />
        <Slider label="Caída circuito B" value={b} min={0} max={500} step={5} unit="rpm" onChange={setB} />
        <div className="form-grid">
          <label className="sim-field">
            Caída máx. del manual
            <input inputMode="numeric" value={maxDrop} placeholder="rpm" onChange={(e) => setMaxDrop(e.target.value)} />
          </label>
          <label className="sim-field">
            Diferencia máx. del manual
            <input inputMode="numeric" value={maxDiff} placeholder="rpm" onChange={(e) => setMaxDiff(e.target.value)} />
          </label>
        </div>
        <button type="button" className="btn btn--ghost btn--sm" onClick={fromAircraft}>
          <Icon svg={Plane} /> Usar los límites de mi avión
        </button>
        <FormStatus state={load.state} />
      </div>
      <div className={`sim__verdict sim__verdict--${cls}`} role="status">
        <strong>{verdict.status === "ok" ? "Bien" : verdict.status === "check" ? "Faltan límites" : "No despegar"}</strong>
        <ul className="plain-list">
          {verdict.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </div>
      <p className="muted small">Al dejar un solo circuito, las rpm bajan un poco: es normal. Ninguna caída, una caída grande o mucha diferencia entre circuitos son motivo para no volar.</p>
    </div>
  );
}

/** Altitud de densidad: elevación, QNH y temperatura → «a qué altitud se comporta el avión». */
export function DensityAltSim() {
  const [elev, setElev] = useState(1742);
  const [qnh, setQnh] = useState(1013);
  const [oat, setOat] = useState(30);
  const load = useSubmit();
  const pa = pressureAltitudeFt(elev, qnh);
  const isa = isaTempC(pa);
  const da = densityAltitudeFt(elev, qnh, oat);
  const fromMetar = async () => {
    const c = await load.run(homeConditions, "");
    if (c) {
      load.reset();
      if (c.elevation !== null) setElev(c.elevation);
      if (c.wx.qnh_hpa) setQnh(Math.round(c.wx.qnh_hpa));
      setOat(Math.round(c.wx.temp_c!));
    }
  };
  const extra = da - elev;
  return (
    <div className="sim">
      <div className="sim__controls">
        <Slider label="Elevación del aeródromo" value={elev} min={0} max={6000} step={10} unit="ft" onChange={setElev} />
        <Slider label="QNH" value={qnh} min={980} max={1045} unit="hPa" onChange={setQnh} />
        <Slider label="Temperatura" value={oat} min={-15} max={45} unit="°C" onChange={setOat} />
        <button type="button" className="btn btn--ghost btn--sm" onClick={fromMetar} disabled={load.state.status === "loading"}>
          <Icon svg={CloudSun} /> Usar mi base hoy
        </button>
        <FormStatus state={load.state} />
      </div>
      <div className={`sim__verdict sim__verdict--${extra > 2000 ? "nogo" : extra > 1000 ? "marginal" : "go"}`} role="status">
        <strong>Altitud de densidad ≈ {Math.round(da).toLocaleString("es-ES")} ft</strong>
        <p>
          Altitud de presión {Math.round(pa).toLocaleString("es-ES")} ft · ISA a esa altitud {isa.toFixed(1)} °C ({oat - isa >= 0 ? "+" : ""}
          {(oat - isa).toFixed(1)} °C). El avión rinde como si el campo estuviera {Math.round(extra).toLocaleString("es-ES")} ft {extra >= 0 ? "más alto" : "más bajo"}:
          {extra > 0 ? " menos potencia, menos tracción de la hélice y menos sustentación → más carrera de despegue y peor ascenso." : " rinde mejor que en un día estándar."}
        </p>
      </div>
      <p className="muted small">Reglas de manual: 1 hPa ≈ 30 ft y 120 ft por cada °C sobre ISA. Para despegar, usa las tablas de performance de tu avión.</p>
    </div>
  );
}
