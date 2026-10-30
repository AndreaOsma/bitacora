import { useState } from "react";
import { api, type Aerodrome, type AerodromeIn, type AerodromeLookup, type Aircraft, type AircraftIn, type Category, type WBStation, type EngineLimit } from "../api";
import { CATEGORY_LABEL, hhmm, parseDuration } from "../format";
import { LIMIT_PARAMS } from "../lib/engineParams";
import { Card, ConfirmDelete, Empty, ErrorBox, Field, FormStatus, Loading, Modal, PageHeader, useLoad, useSubmit } from "../ui";
import { loadRefs } from "./Flights";
import { House, Icon, MapPin, Plane, X } from "../vendor/icons";

const numOrNull = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));
const str = (v: number | null) => (v === null ? "" : String(v));

export function Fleet() {
  const refs = useLoad(loadRefs, []);
  const [editingAc, setEditingAc] = useState<Aircraft | "new" | null>(null);
  const [editingAd, setEditingAd] = useState<Aerodrome | "new" | null>(null);

  if (refs.loading && !refs.data) return <Loading />;
  if (refs.error || !refs.data) return <ErrorBox message={refs.error ?? "Sin datos"} onRetry={refs.reload} />;

  return (
    <div className="page">
      <PageHeader title="Flota y aeródromos" />
      <Card
        title="Aeronaves"
        actions={
          <button type="button" className="btn btn--primary btn--sm" onClick={() => setEditingAc("new")}>
            + Aeronave
          </button>
        }
      >
        {refs.data.aircraft.length === 0 ? (
          <Empty icon={Plane} title="Añade el avión de la escuela" />
        ) : (
          <ul className="plain-list">
            {refs.data.aircraft.map((a) => (
              <li key={a.id}>
                <button type="button" className="list-row" onClick={() => setEditingAc(a)}>
                  <strong>{a.registration}</strong>
                  <span className="muted">
                    {a.model || "—"} · {CATEGORY_LABEL[a.category]}
                    {!a.active && " · inactiva"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card
        title="Aeródromos"
        actions={
          <button type="button" className="btn btn--primary btn--sm" onClick={() => setEditingAd("new")}>
            + Aeródromo
          </button>
        }
      >
        {refs.data.aerodromes.length === 0 ? (
          <Empty icon={MapPin} title="Añade tu aeródromo base" />
        ) : (
          <ul className="plain-list">
            {refs.data.aerodromes.map((a) => (
              <li key={a.id}>
                <button type="button" className="list-row" onClick={() => setEditingAd(a)}>
                  <strong>
                    {a.is_home && <><Icon svg={House} label="Base" /> </>}
                    {a.code ?? "—"}
                  </strong>
                  <span className="muted">
                    {a.name}
                    {a.runways && ` · ${a.runways}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Modal open={editingAc !== null} title={editingAc === "new" ? "Nueva aeronave" : "Editar aeronave"} onClose={() => setEditingAc(null)}>
        {editingAc !== null && (
          <AircraftForm
            aircraft={editingAc === "new" ? null : editingAc}
            onDone={() => {
              setEditingAc(null);
              void refs.reload();
            }}
          />
        )}
      </Modal>
      <Modal open={editingAd !== null} title={editingAd === "new" ? "Nuevo aeródromo" : "Editar aeródromo"} onClose={() => setEditingAd(null)}>
        {editingAd !== null && (
          <AerodromeForm
            aerodrome={editingAd === "new" ? null : editingAd}
            onDone={() => {
              setEditingAd(null);
              void refs.reload();
            }}
          />
        )}
      </Modal>
    </div>
  );
}

const EMPTY_AC: AircraftIn = {
  registration: "",
  model: "",
  category: "MAF",
  engine: "",
  notes: "",
  active: true,
  cruise_kt: null,
  fuel_burn_lph: null,
  fuel_capacity_l: null,
  mtow_kg: null,
  empty_weight_kg: null,
  empty_arm_m: null,
  cg_min_m: null,
  cg_max_m: null,
  wb_stations: [],
  hours_offset_min: 0,
  engine_limits: [],
  wing_position: "high",
  gear_type: "tricycle",
  hourly_rate_eur: null,
};

function AircraftForm({ aircraft, onDone }: { aircraft: Aircraft | null; onDone: () => void }) {
  const [form, setForm] = useState<AircraftIn>(aircraft ?? EMPTY_AC);
  const [offsetText, setOffsetText] = useState(aircraft?.hours_offset_min ? hhmm(aircraft.hours_offset_min) : "");
  const offsetMin = offsetText ? parseDuration(offsetText) : 0;
  const { state, run } = useSubmit();
  const set = <K extends keyof AircraftIn>(k: K, v: AircraftIn[K]) => setForm({ ...form, [k]: v });
  const num = (k: keyof AircraftIn, label: string, hint?: string) => (
    <Field label={label} hint={hint}>
      {(id) => <input id={id} inputMode="decimal" value={str(form[k] as number | null)} onChange={(e) => set(k, numOrNull(e.target.value) as never)} />}
    </Field>
  );
  const setStation = (i: number, patch: Partial<WBStation>) =>
    set(
      "wb_stations",
      form.wb_stations.map((s, k) => (k === i ? { ...s, ...patch } : s))
    );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (offsetMin === null) return;
    const payload = { ...form, hours_offset_min: offsetMin, engine_limits: form.engine_limits.filter((l) => l.name.trim() && l.value.trim()) };
    const ok = await run(() => (aircraft ? api.aircraft.update(aircraft.id, payload) : api.aircraft.create(payload)));
    if (ok) onDone();
  };

  return (
    <form className="form" onSubmit={submit}>
      <div className="form-grid">
        <Field label="Matrícula">{(id) => <input id={id} required placeholder="EC-XXX" value={form.registration} onChange={(e) => set("registration", e.target.value.toUpperCase())} />}</Field>
        <Field label="Modelo">{(id) => <input id={id} value={form.model} onChange={(e) => set("model", e.target.value)} />}</Field>
        <Field label="Categoría">
          {(id) => (
            <select id={id} value={form.category} onChange={(e) => set("category", e.target.value as Category)}>
              {(Object.keys(CATEGORY_LABEL) as Category[]).map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABEL[c]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Motor">{(id) => <input id={id} placeholder="Rotax 912 ULS" value={form.engine} onChange={(e) => set("engine", e.target.value)} />}</Field>
        <Field label="Ala">
          {(id) => (
            <select id={id} value={form.wing_position} onChange={(e) => set("wing_position", e.target.value as AircraftIn["wing_position"])}>
              <option value="high">Alta (con montantes)</option>
              <option value="low">Baja</option>
            </select>
          )}
        </Field>
        <Field label="Tren">
          {(id) => (
            <select id={id} value={form.gear_type} onChange={(e) => set("gear_type", e.target.value as AircraftIn["gear_type"])}>
              <option value="tricycle">Triciclo</option>
              <option value="taildragger">Patín de cola</option>
            </select>
          )}
        </Field>
        <label className="check">
          <input type="checkbox" checked={form.active} onChange={(e) => set("active", e.target.checked)} />
          En uso
        </label>
      </div>
      <div className="form-grid">
        {num("hourly_rate_eur", "Precio por hora (€)")}
      </div>
      <p className="muted small">Lo que te cobra la escuela o el club por hora de este avión: cada vuelo crea su gasto solo (en el vuelo puedes poner otro importe, o 0 si va con bono).</p>
      <details className="details">
        <summary>Performance y combustible</summary>
        <div className="form-grid">
          {num("cruise_kt", "Crucero (kt)")}
          {num("fuel_burn_lph", "Consumo (l/h)")}
          {num("fuel_capacity_l", "Depósito utilizable (l)")}
        </div>
      </details>
      <details className="details">
        <summary>Masa y centrado</summary>
        <p className="muted small">Copia los datos de la hoja de pesada / manual. Brazos en metros desde el datum.</p>
        <div className="form-grid">
          {num("mtow_kg", "MTOW (kg)")}
          {num("empty_weight_kg", "Peso en vacío (kg)")}
          {num("empty_arm_m", "Brazo en vacío (m)")}
          {num("cg_min_m", "CG mín. (m)")}
          {num("cg_max_m", "CG máx. (m)")}
        </div>
        <fieldset className="stations">
          <legend>Estaciones</legend>
          {form.wb_stations.map((s, i) => (
            <div key={i} className="stations__row">
              <input aria-label="Nombre" placeholder="Piloto" value={s.name} onChange={(e) => setStation(i, { name: e.target.value })} />
              <input aria-label="Brazo (m)" placeholder="brazo m" inputMode="decimal" value={str(s.arm_m)} onChange={(e) => setStation(i, { arm_m: numOrNull(e.target.value) ?? 0 })} />
              <input aria-label="Máximo (kg)" placeholder="máx kg" inputMode="decimal" value={str(s.max_kg)} onChange={(e) => setStation(i, { max_kg: numOrNull(e.target.value) })} />
              <select aria-label="Tipo" value={s.kind} onChange={(e) => setStation(i, { kind: e.target.value as WBStation["kind"] })}>
                <option value="seat">Asiento</option>
                <option value="baggage">Equipaje</option>
                <option value="fuel">Combustible (l)</option>
              </select>
              <button type="button" className="icon-btn" aria-label="Quitar estación" onClick={() => set("wb_stations", form.wb_stations.filter((_, k) => k !== i))}>
                <Icon svg={X} />
              </button>
            </div>
          ))}
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => set("wb_stations", [...form.wb_stations, { name: "", arm_m: 0, max_kg: null, kind: "seat" }])}
          >
            + Estación
          </button>
        </fieldset>
      </details>
      <details className="details">
        <summary>Horas y límites del motor</summary>
        <div className="form-grid">
          <Field label="Horas antes de usar Bitácora (h:mm)" hint="Las del libro del avión: se suman a lo que vueles aquí">
            {(id) => <input id={id} inputMode="decimal" placeholder="0:00" aria-invalid={offsetMin === null} value={offsetText} onChange={(e) => setOffsetText(e.target.value)} />}
          </Field>
        </div>
        <fieldset className="stations">
          <legend>Límites del manual (para tenerlos a mano)</legend>
          <p className="muted small">
            Si eliges qué lectura mide y le pones mínimo y/o máximo numéricos, Bitácora compara con ellos las lecturas de motor de cada vuelo.
          </p>
          {form.engine_limits.map((l, i) => {
            const patch = (v: Partial<EngineLimit>) => set("engine_limits", form.engine_limits.map((x, k) => (k === i ? { ...x, ...v } : x)));
            return (
              <div key={i} className="limits__block">
                <div className="limits__row">
                  <input aria-label="Nombre" placeholder="Temp. aceite" value={l.name} onChange={(e) => patch({ name: e.target.value })} />
                  <input aria-label="Valor" placeholder="mín–máx del manual" value={l.value} onChange={(e) => patch({ value: e.target.value })} />
                  <button type="button" className="icon-btn" aria-label="Quitar límite" onClick={() => set("engine_limits", form.engine_limits.filter((_, k) => k !== i))}>
                    <Icon svg={X} />
                  </button>
                </div>
                <div className="limits__row limits__row--num">
                  <select aria-label={`Lectura que mide ${l.name || "este límite"}`} value={l.param ?? ""} onChange={(e) => patch({ param: e.target.value || null })}>
                    <option value="">No se compara</option>
                    {LIMIT_PARAMS.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.label} ({p.unit})
                      </option>
                    ))}
                  </select>
                  <input aria-label="Mínimo" placeholder="mín" inputMode="decimal" disabled={!l.param} value={l.min ?? ""} onChange={(e) => patch({ min: numOrNull(e.target.value) })} />
                  <input aria-label="Máximo" placeholder="máx" inputMode="decimal" disabled={!l.param} value={l.max ?? ""} onChange={(e) => patch({ max: numOrNull(e.target.value) })} />
                </div>
              </div>
            );
          })}
          <div className="toolbar">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => set("engine_limits", [...form.engine_limits, { name: "", value: "" }])}>
              + Límite
            </button>
            {form.engine_limits.length === 0 && (
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() =>
                  set(
                    "engine_limits",
                    ["Rpm máx. / continuas", "Temp. aceite", "Presión de aceite", "Temp. culata / refrigerante", "Presión de combustible", "Vne", "Vs0 / Vs1"].map((name) => ({ name, value: "" }))
                  )
                }
              >
                Rellenar parámetros típicos
              </button>
            )}
          </div>
        </fieldset>
      </details>
      <Field label="Notas">{(id) => <textarea id={id} rows={2} value={form.notes} onChange={(e) => set("notes", e.target.value)} />}</Field>
      <div className="form-actions">
        {aircraft && <ConfirmDelete onConfirm={() => run(() => api.aircraft.remove(aircraft.id), "Borrada").then(onDone)} />}
        <button type="submit" className="btn btn--primary" disabled={state.status === "loading"}>
          Guardar
        </button>
      </div>
      <FormStatus state={state} />
    </form>
  );
}

const EMPTY_AD: AerodromeIn = {
  code: null,
  name: "",
  lat: null,
  lon: null,
  elevation_ft: null,
  runways: "",
  frequency: "",
  metar_station: null,
  is_home: false,
  notes: "",
};

function AerodromeForm({ aerodrome, onDone }: { aerodrome: Aerodrome | null; onDone: () => void }) {
  const [form, setForm] = useState<AerodromeIn>(aerodrome ?? EMPTY_AD);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<AerodromeLookup[] | null>(null);
  const search = useSubmit();
  const { state, run } = useSubmit();
  const set = <K extends keyof AerodromeIn>(k: K, v: AerodromeIn[K]) => setForm({ ...form, [k]: v });

  const doSearch = async () => {
    const r = await search.run(() => api.aerodromes.lookup(query), "");
    if (r) {
      search.reset();
      setResults(r);
    }
  };

  const pick = (r: AerodromeLookup) => {
    setForm({ ...form, code: r.code, name: r.name, lat: r.lat, lon: r.lon, elevation_ft: r.elevation_ft });
    setResults(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run(() => (aerodrome ? api.aerodromes.update(aerodrome.id, form) : api.aerodromes.create(form)));
    if (ok) onDone();
  };

  return (
    <form className="form" onSubmit={submit}>
      {!aerodrome && (
        <div className="lookup">
          <div className="inline-form">
            <Field label="Buscar en OurAirports" hint="Nombre, municipio o código. La primera búsqueda descarga la base (unos segundos).">
              {(id) => (
                <input
                  id={id}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void doSearch();
                    }
                  }}
                />
              )}
            </Field>
            <button type="button" className="btn btn--ghost btn--sm" disabled={query.trim().length < 2 || search.state.status === "loading"} onClick={doSearch}>
              {search.state.status === "loading" ? "Buscando…" : "Buscar"}
            </button>
          </div>
          <FormStatus state={search.state} />
          {results && (
            <ul className="lookup__results">
              {results.length === 0 && <li className="muted">Sin resultados: rellénalo a mano.</li>}
              {results.map((r) => (
                <li key={r.code}>
                  <button type="button" onClick={() => pick(r)}>
                    <strong>{r.code}</strong> {r.name} <span className="muted small">{r.country}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="form-grid">
        <Field label="Código">{(id) => <input id={id} value={form.code ?? ""} onChange={(e) => set("code", e.target.value.toUpperCase() || null)} />}</Field>
        <Field label="Nombre">{(id) => <input id={id} required value={form.name} onChange={(e) => set("name", e.target.value)} />}</Field>
        <Field label="Latitud">{(id) => <input id={id} inputMode="decimal" value={str(form.lat)} onChange={(e) => set("lat", numOrNull(e.target.value))} />}</Field>
        <Field label="Longitud">{(id) => <input id={id} inputMode="decimal" value={str(form.lon)} onChange={(e) => set("lon", numOrNull(e.target.value))} />}</Field>
        <Field label="Elevación (ft)">{(id) => <input id={id} inputMode="numeric" value={str(form.elevation_ft)} onChange={(e) => set("elevation_ft", numOrNull(e.target.value))} />}</Field>
        <Field label="Pistas">{(id) => <input id={id} placeholder="09/27 · 600 m · asfalto" value={form.runways} onChange={(e) => set("runways", e.target.value)} />}</Field>
        <Field label="Frecuencia">{(id) => <input id={id} placeholder="123.500" value={form.frequency} onChange={(e) => set("frequency", e.target.value)} />}</Field>
        <Field label="Estación METAR" hint="Aeropuerto cercano con METAR">
          {(id) => <input id={id} maxLength={4} value={form.metar_station ?? ""} onChange={(e) => set("metar_station", e.target.value.toUpperCase() || null)} />}
        </Field>
        <label className="check">
          <input type="checkbox" checked={form.is_home} onChange={(e) => set("is_home", e.target.checked)} />
          Es mi base
        </label>
      </div>
      <Field label="Notas" hint="Circuito, obstáculos, peculiaridades…">{(id) => <textarea id={id} rows={3} value={form.notes} onChange={(e) => set("notes", e.target.value)} />}</Field>
      <div className="form-actions">
        {aerodrome && <ConfirmDelete onConfirm={() => run(() => api.aerodromes.remove(aerodrome.id), "Borrado").then(onDone)} />}
        <button type="submit" className="btn btn--primary" disabled={state.status === "loading"}>
          Guardar
        </button>
      </div>
      <FormStatus state={state} />
    </form>
  );
}
