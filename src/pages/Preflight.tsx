import { useEffect, useMemo, useState } from "react";
import { api, type Aircraft, type Checklist, type ChecklistIn, type ChecklistPhase, type Weather } from "../api";
import { ChecklistRunner } from "../components/ChecklistRunner";
import { PHASE_LABEL, PHASE_ORDER } from "../lib/phases";
import { Forecast } from "../components/Forecast";
import { GoNoGo } from "../components/GoNoGo";
import { hhmm } from "../format";
import { checklistFromText, checklistToText } from "../lib/checklistText";
import { oppositeRunway, windComponents } from "../lib/wind";
import { Card, ConfirmDelete, Empty, ErrorBox, Field, FormStatus, Loading, Modal, PageHeader, useLoad, useSubmit } from "../ui";
import { loadRefs, type Refs } from "./Flights";
import { Ban, CircleCheck, Icon, OctagonAlert, Scale, TriangleAlert } from "../vendor/icons";

type Tab = "go" | "wx" | "wind" | "wb" | "fuel" | "check";
const TABS: { id: Tab; label: string }[] = [
  { id: "go", label: "¿Vuelo hoy?" },
  { id: "wx", label: "Meteo" },
  { id: "wind", label: "Viento" },
  { id: "wb", label: "Masa y centrado" },
  { id: "fuel", label: "Combustible" },
  { id: "check", label: "Checklists" },
];

// Gasolina de automoción (la habitual en Rotax): ~0,72 kg/l.
const FUEL_DENSITY = 0.72;

export function Preflight() {
  const [tab, setTab] = useState<Tab>("go");
  const refs = useLoad(loadRefs, []);
  const [wind, setWind] = useState<{ dir: number | null; kt: number | null; gust: number | null }>({ dir: null, kt: null, gust: null });

  return (
    <div className="page">
      <PageHeader title="Antes de volar" subtitle="Herramientas de apoyo: la decisión final y los datos oficiales son tuyos y de tu instructor." />
      <div className="tabs" role="tablist" aria-label="Herramientas de prevuelo">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            className={tab === t.id ? "is-active" : ""}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {refs.loading && !refs.data && <Loading />}
        {refs.error && <ErrorBox message={refs.error} onRetry={refs.reload} />}
        {tab === "go" && (
          <>
            <GoNoGo />
            <Forecast />
          </>
        )}
        {refs.data && tab === "wx" && <WeatherPanel refs={refs.data} onWind={setWind} />}
        {tab === "wind" && <WindPanel initial={wind} />}
        {refs.data && tab === "wb" && <WeightBalancePanel aircraft={refs.data.aircraft} />}
        {refs.data && tab === "fuel" && <FuelPanel aircraft={refs.data.aircraft} />}
        {refs.data && tab === "check" && <ChecklistsPanel aircraft={refs.data.aircraft} />}
      </div>
    </div>
  );
}

function WeatherPanel({ refs, onWind }: { refs: Refs; onWind: (w: { dir: number | null; kt: number | null; gust: number | null }) => void }) {
  const home = refs.aerodromes.find((a) => a.is_home);
  const defaultStation = home?.metar_station || (home?.code && /^[A-Z]{4}$/.test(home.code) ? home.code : "") || "";
  const [station, setStation] = useState(defaultStation);
  const [wx, setWx] = useState<Weather | null>(null);
  const { state, run } = useSubmit();

  const fetchWx = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const res = await run(() => api.weather(station.trim().toUpperCase()), "Actualizado");
    if (res) {
      setWx(res);
      onWind({ dir: typeof res.wind_dir === "number" ? res.wind_dir : null, kt: res.wind_kt, gust: res.gust_kt });
    }
  };

  useEffect(() => {
    if (defaultStation) void fetchWx();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stations = Array.from(new Set(refs.aerodromes.map((a) => a.metar_station || (a.code && /^[A-Z]{4}$/.test(a.code) ? a.code : null)).filter(Boolean))) as string[];

  return (
    <Card>
      <form className="inline-form" onSubmit={fetchWx}>
        <Field label="Estación (OACI)" hint="Muchos campos de ULM no tienen METAR: usa el aeropuerto más cercano.">
          {(id) => (
            <>
              <input
                id={id}
                list="wx-stations"
                value={station}
                maxLength={4}
                pattern="[A-Za-z]{4}"
                placeholder="LEMD"
                onChange={(e) => setStation(e.target.value.toUpperCase())}
              />
              <datalist id="wx-stations">
                {stations.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </>
          )}
        </Field>
        <button type="submit" className="btn btn--primary btn--sm" disabled={!/^[A-Z]{4}$/.test(station) || state.status === "loading"}>
          {state.status === "loading" ? "Consultando…" : "Consultar"}
        </button>
      </form>
      {state.status === "error" && <FormStatus state={state} />}
      {wx && (
        <div className="wx">
          <div className="wx__head">
            <strong>{wx.station}</strong> <span className="muted">{wx.name}</span>
            {wx.flight_category && <span className={`tag wx-cat wx-cat--${wx.flight_category.toLowerCase()}`}>{wx.flight_category}</span>}
          </div>
          {wx.metar ? (
            <>
              <div className="stat-row">
                <div className="stat">
                  <span className="stat__label">Viento</span>
                  <span className="stat__value stat__value--sm">
                    {wx.wind_dir === "VRB" ? "VRB" : `${String(wx.wind_dir ?? "—").padStart(3, "0")}°`} {wx.wind_kt ?? "—"} kt
                    {wx.gust_kt ? ` G${wx.gust_kt}` : ""}
                  </span>
                </div>
                <div className="stat">
                  <span className="stat__label">Temp / rocío</span>
                  <span className="stat__value stat__value--sm">
                    {wx.temp_c ?? "—"}° / {wx.dewpoint_c ?? "—"}°
                  </span>
                </div>
                <div className="stat">
                  <span className="stat__label">QNH</span>
                  <span className="stat__value stat__value--sm">{wx.qnh_hpa ? Math.round(wx.qnh_hpa) : "—"} hPa</span>
                </div>
              </div>
              <p className="mono wx__raw">{wx.metar}</p>
            </>
          ) : (
            <p className="muted">Sin METAR reciente para esta estación.</p>
          )}
          {wx.taf && <p className="mono wx__raw">{wx.taf}</p>}
          <p className="muted small">Fuente: aviationweather.gov (NOAA). Consulta siempre también AEMET y los NOTAM vigentes (ENAIRE ICARO).</p>
        </div>
      )}
    </Card>
  );
}

function WindPanel({ initial }: { initial: { dir: number | null; kt: number | null; gust: number | null } }) {
  const [runway, setRunway] = useState("09");
  const [dir, setDir] = useState(initial.dir !== null ? String(initial.dir) : "");
  const [kt, setKt] = useState(initial.kt !== null ? String(initial.kt) : "");
  const [gust, setGust] = useState(initial.gust !== null ? String(initial.gust) : "");
  const [limit, setLimit] = useState("");

  const rwyNum = Number(runway);
  const valid = runway !== "" && rwyNum >= 1 && rwyNum <= 36 && dir !== "" && kt !== "";
  const rwyDeg = rwyNum * 10;
  const base = valid ? windComponents(rwyDeg, Number(dir), Number(kt)) : null;
  const gusty = valid && gust ? windComponents(rwyDeg, Number(dir), Number(gust)) : null;
  const worstCross = Math.max(Math.abs(base?.cross ?? 0), Math.abs(gusty?.cross ?? 0));
  const overLimit = limit !== "" && worstCross > Number(limit);
  const opposite = String(oppositeRunway(rwyNum)).padStart(2, "0");

  return (
    <Card>
      <div className="form-grid">
        <Field label="Pista" hint={`La opuesta es la ${opposite}`}>
          {(id) => <input id={id} inputMode="numeric" maxLength={2} value={runway} onChange={(e) => setRunway(e.target.value.replace(/\D/g, ""))} />}
        </Field>
        <Field label="Dirección del viento (°)">{(id) => <input id={id} inputMode="numeric" value={dir} onChange={(e) => setDir(e.target.value.replace(/\D/g, ""))} />}</Field>
        <Field label="Intensidad (kt)">{(id) => <input id={id} inputMode="numeric" value={kt} onChange={(e) => setKt(e.target.value.replace(/\D/g, ""))} />}</Field>
        <Field label="Rachas (kt)">{(id) => <input id={id} inputMode="numeric" value={gust} onChange={(e) => setGust(e.target.value.replace(/\D/g, ""))} />}</Field>
        <Field label="Máx. cruzado demostrado (kt)" hint="Del manual del avión">
          {(id) => <input id={id} inputMode="numeric" value={limit} onChange={(e) => setLimit(e.target.value.replace(/\D/g, ""))} />}
        </Field>
      </div>
      {base && (
        <div className="wind-result">
          <WindDiagram runwayDeg={rwyDeg} windDir={Number(dir)} />
          <div className="stack">
            <div className="stat">
              <span className="stat__label">{base.head >= 0 ? "Viento en cara" : "Viento en cola"}</span>
              <span className={`stat__value${base.head < 0 ? " text-warn" : ""}`}>{Math.abs(base.head).toFixed(0)} kt</span>
            </div>
            <div className="stat">
              <span className="stat__label">Cruzado {base.cross >= 0 ? "desde la derecha" : "desde la izquierda"}</span>
              <span className={`stat__value${overLimit ? " text-crit" : ""}`}>
                {Math.abs(base.cross).toFixed(0)} kt{gusty && ` (rachas ${Math.abs(gusty.cross).toFixed(0)})`}
              </span>
            </div>
            {overLimit && <p className="doc-alert doc-alert--expired"><Icon svg={Ban} /> Por encima del cruzado máximo que has indicado</p>}
            {base.head < 0 && <p className="doc-alert doc-alert--warning"><Icon svg={TriangleAlert} /> Viento en cola: valora la pista {opposite}</p>}
          </div>
        </div>
      )}
    </Card>
  );
}

function WindDiagram({ runwayDeg, windDir }: { runwayDeg: number; windDir: number }) {
  return (
    <svg viewBox="-60 -60 120 120" className="wind-diagram" role="img" aria-label={`Pista ${runwayDeg / 10}, viento de ${windDir} grados`}>
      <circle r="56" className="wind-diagram__ring" />
      <g transform={`rotate(${runwayDeg})`}>
        <rect x="-6" y="-44" width="12" height="88" rx="2" className="wind-diagram__rwy" />
        <text y="38" textAnchor="middle" className="wind-diagram__label" transform="rotate(180 0 34)">
          {String(runwayDeg / 10).padStart(2, "0")}
        </text>
      </g>
      <g transform={`rotate(${windDir})`}>
        <line y1="-56" y2="-22" className="wind-diagram__arrow" />
        <path d="M -6 -30 L 0 -20 L 6 -30 Z" className="wind-diagram__head" />
      </g>
      <text y="-48" textAnchor="middle" className="wind-diagram__n">
        N
      </text>
    </svg>
  );
}

function WeightBalancePanel({ aircraft }: { aircraft: Aircraft[] }) {
  const usable = aircraft.filter((a) => a.empty_weight_kg && a.empty_arm_m !== null && a.wb_stations.length);
  const [acId, setAcId] = useState<number | null>(usable[0]?.id ?? null);
  const ac = usable.find((a) => a.id === acId) ?? null;
  const [loads, setLoads] = useState<Record<number, string>>({});

  useEffect(() => setLoads({}), [acId]);

  if (!usable.length)
    return (
      <Empty icon={Scale} title="Faltan datos de masa y centrado">
        En Flota, rellena en tu avión el peso en vacío, su brazo y las estaciones (piloto, pasajero, equipaje, combustible) con los datos del manual.
      </Empty>
    );

  const rows = (ac?.wb_stations ?? []).map((st, i) => {
    const raw = Number((loads[i] ?? "").replace(",", ".")) || 0;
    const kg = st.kind === "fuel" ? raw * FUEL_DENSITY : raw;
    return { st, raw, kg, moment: kg * st.arm_m, over: st.max_kg !== null && kg > st.max_kg };
  });
  const empty = { kg: ac!.empty_weight_kg!, moment: ac!.empty_weight_kg! * ac!.empty_arm_m! };
  const total = rows.reduce((a, r) => a + r.kg, empty.kg);
  const moment = rows.reduce((a, r) => a + r.moment, empty.moment);
  const cg = total ? moment / total : 0;
  const overMtow = ac!.mtow_kg !== null && total > ac!.mtow_kg!;
  const hasLimits = ac!.cg_min_m !== null && ac!.cg_max_m !== null;
  const cgOut = hasLimits && (cg < ac!.cg_min_m! || cg > ac!.cg_max_m!);

  return (
    <Card>
      <Field label="Aeronave">
        {(id) => (
          <select id={id} value={acId ?? ""} onChange={(e) => setAcId(Number(e.target.value))}>
            {usable.map((a) => (
              <option key={a.id} value={a.id}>
                {a.registration} {a.model}
              </option>
            ))}
          </select>
        )}
      </Field>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Estación</th>
              <th scope="col">Carga</th>
              <th scope="col" className="num">
                kg
              </th>
              <th scope="col" className="num">
                Brazo (m)
              </th>
              <th scope="col" className="num">
                Momento
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Vacío</th>
              <td />
              <td className="num">{empty.kg.toFixed(1)}</td>
              <td className="num">{ac!.empty_arm_m!.toFixed(3)}</td>
              <td className="num">{empty.moment.toFixed(1)}</td>
            </tr>
            {rows.map((r, i) => (
              <tr key={i} className={r.over ? "is-crit" : ""}>
                <th scope="row">{r.st.name}</th>
                <td>
                  <input
                    className="input-sm"
                    inputMode="decimal"
                    aria-label={`${r.st.name} en ${r.st.kind === "fuel" ? "litros" : "kg"}`}
                    placeholder={r.st.kind === "fuel" ? "litros" : "kg"}
                    value={loads[i] ?? ""}
                    onChange={(e) => setLoads({ ...loads, [i]: e.target.value })}
                  />
                </td>
                <td className="num">
                  {r.kg.toFixed(1)}
                  {r.over && <> <Icon svg={OctagonAlert} label="Supera el límite" /></>}
                </td>
                <td className="num">{r.st.arm_m.toFixed(3)}</td>
                <td className="num">{r.moment.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={2}>
                Total
              </th>
              <td className={`num${overMtow ? " text-crit" : ""}`}>{total.toFixed(1)}</td>
              <td className={`num${cgOut ? " text-crit" : ""}`}>{cg.toFixed(3)}</td>
              <td className="num">{moment.toFixed(1)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {hasLimits && (
        <div className="cg-bar" aria-label={`Centro de gravedad ${cg.toFixed(3)} m, límites ${ac!.cg_min_m} a ${ac!.cg_max_m}`} role="img">
          {(() => {
            const lo = ac!.cg_min_m!;
            const hi = ac!.cg_max_m!;
            const pad = (hi - lo) * 0.5;
            const pos = Math.min(100, Math.max(0, ((cg - (lo - pad)) / (hi - lo + 2 * pad)) * 100));
            return (
              <>
                <div className="cg-bar__ok" style={{ left: "25%", width: "50%" }} />
                <div className={`cg-bar__marker${cgOut ? " is-out" : ""}`} style={{ left: `${pos}%` }} />
                <span className="cg-bar__lbl" style={{ left: "25%" }}>
                  {lo}
                </span>
                <span className="cg-bar__lbl" style={{ left: "75%" }}>
                  {hi}
                </span>
              </>
            );
          })()}
        </div>
      )}
      <p className={overMtow || cgOut ? "doc-alert doc-alert--expired" : "doc-alert doc-alert--ok"}>
        {overMtow ? <><Icon svg={OctagonAlert} /> Supera la MTOW ({ac!.mtow_kg} kg)</> : cgOut ? <><Icon svg={OctagonAlert} /> Centro de gravedad fuera de límites</> : <><Icon svg={CircleCheck} /> Dentro de límites{ac!.mtow_kg ? ` · margen ${(ac!.mtow_kg - total).toFixed(0)} kg` : ""}</>}
      </p>
      <p className="muted small">Combustible en litros (×{FUEL_DENSITY} kg/l, gasolina). Verifica siempre con la hoja oficial del avión.</p>
    </Card>
  );
}

function FuelPanel({ aircraft }: { aircraft: Aircraft[] }) {
  const [acId, setAcId] = useState<number | null>(aircraft.find((a) => a.fuel_burn_lph)?.id ?? aircraft[0]?.id ?? null);
  const ac = aircraft.find((a) => a.id === acId);
  const [distance, setDistance] = useState("");
  const [burn, setBurn] = useState("");
  const [speed, setSpeed] = useState("");
  const [reserveMin, setReserveMin] = useState("30");
  const [taxiL, setTaxiL] = useState("2");

  useEffect(() => {
    setBurn(ac?.fuel_burn_lph ? String(ac.fuel_burn_lph) : "");
    setSpeed(ac?.cruise_kt ? String(ac.cruise_kt) : "");
  }, [ac]);

  const nm = Number(distance.replace(",", "."));
  const kt = Number(speed.replace(",", "."));
  const lph = Number(burn.replace(",", "."));
  const tripMin = nm > 0 && kt > 0 ? (nm / kt) * 60 : 0;
  const tripL = (tripMin / 60) * lph;
  const reserveL = (Number(reserveMin) / 60) * lph;
  const totalL = tripL + reserveL + (Number(taxiL) || 0);
  const capacity = ac?.fuel_capacity_l ?? null;

  return (
    <Card>
      <div className="form-grid">
        <Field label="Aeronave">
          {(id) => (
            <select id={id} value={acId ?? ""} onChange={(e) => setAcId(Number(e.target.value) || null)}>
              <option value="">—</option>
              {aircraft.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.registration}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Distancia (NM)">{(id) => <input id={id} inputMode="decimal" value={distance} onChange={(e) => setDistance(e.target.value)} />}</Field>
        <Field label="Velocidad respecto al suelo (kt)">{(id) => <input id={id} inputMode="decimal" value={speed} onChange={(e) => setSpeed(e.target.value)} />}</Field>
        <Field label="Consumo (l/h)">{(id) => <input id={id} inputMode="decimal" value={burn} onChange={(e) => setBurn(e.target.value)} />}</Field>
        <Field label="Reserva (min)">{(id) => <input id={id} inputMode="numeric" value={reserveMin} onChange={(e) => setReserveMin(e.target.value)} />}</Field>
        <Field label="Rodaje / arranque (l)">{(id) => <input id={id} inputMode="decimal" value={taxiL} onChange={(e) => setTaxiL(e.target.value)} />}</Field>
      </div>
      {tripMin > 0 && lph > 0 && (
        <div className="stat-row">
          <div className="stat">
            <span className="stat__label">Tiempo en ruta</span>
            <span className="stat__value">{hhmm(tripMin)}</span>
          </div>
          <div className="stat">
            <span className="stat__label">Ruta + reserva + rodaje</span>
            <span className={`stat__value${capacity && totalL > capacity ? " text-crit" : ""}`}>{totalL.toFixed(1)} l</span>
          </div>
          {capacity && (
            <div className="stat">
              <span className="stat__label">Autonomía con depósito lleno</span>
              <span className="stat__value">{hhmm((capacity / lph) * 60)}</span>
            </div>
          )}
        </div>
      )}
      {capacity && totalL > capacity && <p className="doc-alert doc-alert--expired"><Icon svg={Ban} /> No cabe en el depósito ({capacity} l): planifica una parada.</p>}
    </Card>
  );
}

function ChecklistsPanel({ aircraft }: { aircraft: Aircraft[] }) {
  const lists = useLoad(() => api.checklists.list(), []);
  const [running, setRunning] = useState<Checklist | null>(null);
  const [editing, setEditing] = useState<Checklist | "new" | null>(null);
  const [packFor, setPackFor] = useState<number | "">(aircraft.find((a) => a.active)?.id ?? "");
  const tmpl = useSubmit();

  if (running) return <ChecklistRunner list={running} onExit={() => setRunning(null)} />;

  const byPhase = PHASE_ORDER.map((phase) => ({ phase, items: (lists.data ?? []).filter((l) => l.phase === phase) })).filter((g) => g.items.length);
  const addPack = () =>
    tmpl.run(
      () =>
        api.checklists.pack(packFor === "" ? null : packFor).then((created) => {
          void lists.reload();
          return created;
        }),
      "Pack añadido (las fases que ya tenías no se duplican)"
    );

  return (
    <>
      <div className="toolbar">
        <button type="button" className="btn btn--primary btn--sm" onClick={() => setEditing("new")}>
          + Checklist
        </button>
        <label className="inline-label">
          Pack multieje (Rotax) para{" "}
          <select value={packFor} onChange={(e) => setPackFor(e.target.value ? Number(e.target.value) : "")}>
            <option value="">cualquier avión</option>
            {aircraft.map((a) => (
              <option key={a.id} value={a.id}>
                {a.registration}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn btn--ghost btn--sm" onClick={addPack} disabled={tmpl.state.status === "loading"}>
          Añadir pack
        </button>
      </div>
      <FormStatus state={tmpl.state} />
      <p className="muted small">
        El pack trae todas las fases (de prevuelo a parada, más fallo de motor tras el despegue) como plantilla genérica. Adáptalo al
        manual de tu avión y a lo que te enseñe tu escuela: la de tu avión manda sobre la genérica.
      </p>
      {lists.loading && !lists.data && <Loading />}
      {lists.data?.length === 0 && (
        <Empty icon={CircleCheck} title="Sin checklists">
          Añade el pack y edítalo, o copia las del manual de tu avión.
        </Empty>
      )}
      {byPhase.map(({ phase, items }) => (
        <section key={phase} className="checklist-group">
          <h3 className={`checklist-group__title${phase === "before_takeoff" ? " is-key" : ""}${phase === "emergency" ? " is-emergency" : ""}`}>
            {PHASE_LABEL[phase]}
          </h3>
          <ul className="plain-list checklist-list">
            {items.map((l) => (
              <li key={l.id} className="card checklist-list__item">
                <div>
                  <strong>{l.name}</strong>
                  <p className="muted small">
                    {aircraft.find((a) => a.id === l.aircraft_id)?.registration ?? "Cualquier aeronave"} ·{" "}
                    {l.sections.reduce((a, s) => a + s.items.length, 0)} puntos
                  </p>
                </div>
                <div className="toolbar">
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditing(l)}>
                    Editar
                  </button>
                  <button type="button" className="btn btn--primary btn--sm" onClick={() => setRunning(l)}>
                    Empezar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <Modal open={editing !== null} title={editing === "new" ? "Nueva checklist" : "Editar checklist"} onClose={() => setEditing(null)}>
        {editing !== null && (
          <ChecklistEditor
            list={editing === "new" ? null : editing}
            aircraft={aircraft}
            onDone={() => {
              setEditing(null);
              void lists.reload();
            }}
          />
        )}
      </Modal>
    </>
  );
}

function ChecklistEditor({ list, aircraft, onDone }: { list: Checklist | null; aircraft: Aircraft[]; onDone: () => void }) {
  const [name, setName] = useState(list?.name ?? "");
  const [aircraftId, setAircraftId] = useState<number | null>(list?.aircraft_id ?? null);
  const [phase, setPhase] = useState<ChecklistPhase>(list?.phase ?? "before_takeoff");
  const [text, setText] = useState(list ? checklistToText(list.sections) : "# Exterior\nCombustible — Cantidad y drenaje\n");
  const sections = useMemo(() => checklistFromText(text), [text]);
  const { state, run } = useSubmit();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload: ChecklistIn = { name, aircraft_id: aircraftId, phase, sections };
    const ok = await run(() => (list ? api.checklists.update(list.id, payload) : api.checklists.create(payload)));
    if (ok) onDone();
  };

  return (
    <form className="form" onSubmit={submit}>
      <Field label="Nombre">{(id) => <input id={id} required value={name} onChange={(e) => setName(e.target.value)} />}</Field>
      <Field label="Aeronave">
        {(id) => (
          <select id={id} value={aircraftId ?? ""} onChange={(e) => setAircraftId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Cualquiera</option>
            {aircraft.map((a) => (
              <option key={a.id} value={a.id}>
                {a.registration}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label="Fase">
        {(id) => (
          <select id={id} value={phase} onChange={(e) => setPhase(e.target.value as ChecklistPhase)}>
            {PHASE_ORDER.map((p) => (
              <option key={p} value={p}>
                {PHASE_LABEL[p]}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label="Puntos" hint={`"# Sección" y una línea por punto: "Elemento — Comprobación". ${sections.reduce((a, s) => a + s.items.length, 0)} puntos en ${sections.length} secciones.`}>
        {(id) => <textarea id={id} rows={12} className="mono" value={text} onChange={(e) => setText(e.target.value)} />}
      </Field>
      <div className="form-actions">
        {list && <ConfirmDelete onConfirm={() => run(() => api.checklists.remove(list.id), "Borrada").then(onDone)} />}
        <button type="submit" className="btn btn--primary" disabled={!sections.length || state.status === "loading"}>
          Guardar
        </button>
      </div>
      <FormStatus state={state} />
    </form>
  );
}
