import { useEffect, useMemo, useState } from "react";
import { api, type FlightIn, type Role, type SyllabusItem } from "../api";
import { diffHHMM, hhmm, LEVEL_LABEL, parseDuration, ROLE_LABEL, todayISO } from "../format";
import type { Navigate } from "../router";
import { EngineFields } from "../components/EngineFields";
import { fromEngineData, toEngineData } from "../lib/engineParams";
import { ErrorBox, Field, FormStatus, Loading, PageHeader, useLoad, useSubmit, useUiMode } from "../ui";
import { loadRefs, toFlightIn, type Refs } from "./Flights";
import { ChevronDown, ChevronRight, Icon } from "../vendor/icons";

type FormData = { refs: Refs; syllabus: SyllabusItem[]; initial: FlightIn };

const EMPTY: FlightIn = {
  date: todayISO(),
  aircraft_id: null,
  departure_id: null,
  arrival_id: null,
  off_block: null,
  takeoff: null,
  landing: null,
  on_block: null,
  duration_min: 0,
  role: "dual",
  cross_country: false,
  landings: 1,
  instructor: "",
  instructor_signed: false,
  remarks: "",
  lesson_notes: "",
  exercises: [],
  engine_data: null,
  cost_eur: null,
};

async function loadForm(flightId?: number): Promise<FormData> {
  const [refs, syllabus] = await Promise.all([loadRefs(), api.syllabus.list()]);
  if (flightId) {
    return { refs, syllabus, initial: toFlightIn(await api.flights.get(flightId)) };
  }
  // Vuelo nuevo: hereda aeronave, instructor y base del último vuelo (lo habitual en un curso).
  const last = (await api.flights.list())[0];
  const home = refs.aerodromes.find((a) => a.is_home)?.id ?? null;
  return {
    refs,
    syllabus,
    initial: {
      ...EMPTY,
      date: todayISO(),
      aircraft_id: last?.aircraft_id ?? refs.aircraft.find((a) => a.active)?.id ?? null,
      instructor: last?.role === "pic" ? "" : last?.instructor ?? "",
      role: last?.role ?? "dual",
      departure_id: home ?? last?.arrival_id ?? null,
      arrival_id: home ?? last?.arrival_id ?? null,
    },
  };
}

export function FlightForm({ navigate, flightId }: { navigate: Navigate; flightId?: number }) {
  const { data, error, loading, reload } = useLoad(() => loadForm(flightId), [flightId]);
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorBox message={error ?? "Sin datos"} onRetry={reload} />;
  return <FlightFormInner key={flightId ?? "new"} data={data} navigate={navigate} flightId={flightId} />;
}

function FlightFormInner({ data, navigate, flightId }: { data: FormData; navigate: Navigate; flightId?: number }) {
  const mode = useUiMode();
  const [form, setForm] = useState<FlightIn>(data.initial);
  const [durationText, setDurationText] = useState(data.initial.duration_min ? hhmm(data.initial.duration_min) : "");
  const [durationTouched, setDurationTouched] = useState(Boolean(flightId));
  const [showExercises, setShowExercises] = useState(data.initial.exercises.length > 0);
  const [engine, setEngine] = useState<Record<string, string>>(() => fromEngineData(data.initial.engine_data));
  const [showEngine, setShowEngine] = useState(Boolean(data.initial.engine_data));
  const [costText, setCostText] = useState(data.initial.cost_eur != null ? String(data.initial.cost_eur).replace(".", ",") : "");
  const { state, run } = useSubmit();

  const set = <K extends keyof FlightIn>(key: K, value: FlightIn[K]) => setForm((f) => ({ ...f, [key]: value }));
  const time = (key: "off_block" | "takeoff" | "landing" | "on_block") => (e: React.ChangeEvent<HTMLInputElement>) =>
    set(key, e.target.value || null);

  // Tiempo de vuelo automático (despegue→aterrizaje, o calzos si no hay) mientras no lo edites a mano.
  const autoMinutes = diffHHMM(form.takeoff, form.landing) ?? diffHHMM(form.off_block, form.on_block);
  useEffect(() => {
    if (!durationTouched && autoMinutes) setDurationText(hhmm(autoMinutes));
  }, [autoMinutes, durationTouched]);

  const phases = useMemo(() => {
    const map = new Map<string, SyllabusItem[]>();
    for (const item of data.syllabus) map.set(item.phase, [...(map.get(item.phase) ?? []), item]);
    return Array.from(map.entries());
  }, [data.syllabus]);

  const levelOf = (itemId: number) => form.exercises.find((e) => e.item_id === itemId)?.level ?? 0;
  const setLevel = (itemId: number, level: number) =>
    set(
      "exercises",
      level === 0
        ? form.exercises.filter((e) => e.item_id !== itemId)
        : [...form.exercises.filter((e) => e.item_id !== itemId), { item_id: itemId, level }]
    );

  const durationMinutes = parseDuration(durationText);
  const durationInvalid = durationText !== "" && (durationMinutes === null || durationMinutes <= 0);

  // Coste: vacío = precio/hora del avión × duración (el gasto se crea solo); un importe = ese; 0 = sin gasto.
  const aircraft = data.refs.aircraft.find((a) => a.id === form.aircraft_id);
  const rate = aircraft?.hourly_rate_eur ?? null;
  const autoCost = rate && durationMinutes ? Math.round((rate * durationMinutes) / 60 * 100) / 100 : null;
  const costValue = costText.trim() === "" ? null : Number(costText.replace(",", "."));
  const costInvalid = costValue !== null && (!Number.isFinite(costValue) || costValue < 0);
  const eur = (n: number) => n.toLocaleString("es-ES", { style: "currency", currency: "EUR" });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!durationMinutes) return;
    if (costInvalid) return;
    const payload = { ...form, duration_min: durationMinutes, engine_data: toEngineData(engine), cost_eur: costValue };
    const saved = await run(
      () => (flightId ? api.flights.update(flightId, payload) : api.flights.create(payload)),
      "Vuelo guardado"
    );
    if (saved) navigate({ name: "flight", id: saved.id });
  };

  return (
    <div className="page">
      <PageHeader title={flightId ? "Editar vuelo" : "Nuevo vuelo"} />
      <form className="form card" onSubmit={submit} noValidate>
        <div className="form-grid">
          <Field label="Fecha">
            {(id) => (
              <input id={id} type="date" required max={todayISO()} value={form.date} onChange={(e) => set("date", e.target.value)} />
            )}
          </Field>
          <Field label="Aeronave" hint={data.refs.aircraft.length ? undefined : "Añádelas en Flota"}>
            {(id) => (
              <select id={id} value={form.aircraft_id ?? ""} onChange={(e) => set("aircraft_id", e.target.value ? Number(e.target.value) : null)}>
                <option value="">—</option>
                {data.refs.aircraft.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.registration} {a.model && `· ${a.model}`}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Salida">
            {(id) => (
              <select id={id} value={form.departure_id ?? ""} onChange={(e) => set("departure_id", e.target.value ? Number(e.target.value) : null)}>
                <option value="">—</option>
                {data.refs.aerodromes.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code ? `${a.code} · ` : ""}
                    {a.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Llegada">
            {(id) => (
              <select id={id} value={form.arrival_id ?? ""} onChange={(e) => set("arrival_id", e.target.value ? Number(e.target.value) : null)}>
                <option value="">—</option>
                {data.refs.aerodromes.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code ? `${a.code} · ` : ""}
                    {a.name}
                  </option>
                ))}
              </select>
            )}
          </Field>

          {mode === "detailed" && (
            <Field label="Calzos fuera">{(id) => <input id={id} type="time" value={form.off_block ?? ""} onChange={time("off_block")} />}</Field>
          )}
          <Field label="Despegue">{(id) => <input id={id} type="time" value={form.takeoff ?? ""} onChange={time("takeoff")} />}</Field>
          <Field label="Aterrizaje">{(id) => <input id={id} type="time" value={form.landing ?? ""} onChange={time("landing")} />}</Field>
          {mode === "detailed" && (
            <Field label="Calzos dentro">{(id) => <input id={id} type="time" value={form.on_block ?? ""} onChange={time("on_block")} />}</Field>
          )}

          <Field label="Tiempo de vuelo" hint="h:mm, decimal (1.5) o minutos">
            {(id) => (
              <input
                id={id}
                inputMode="decimal"
                required
                placeholder="0:45"
                aria-invalid={durationInvalid}
                value={durationText}
                onChange={(e) => {
                  setDurationTouched(true);
                  setDurationText(e.target.value);
                }}
              />
            )}
          </Field>
          <Field label="Aterrizajes">
            {(id) => (
              <div className="stepper">
                <button type="button" aria-label="Uno menos" onClick={() => set("landings", Math.max(0, form.landings - 1))}>
                  −
                </button>
                <input id={id} type="number" min={0} max={200} value={form.landings} onChange={(e) => set("landings", Number(e.target.value) || 0)} />
                <button type="button" aria-label="Uno más" onClick={() => set("landings", Math.min(200, form.landings + 1))}>
                  +
                </button>
              </div>
            )}
          </Field>
          <Field
            label="Coste (€)"
            hint={
              costInvalid
                ? "Pon un importe (p. ej. 120 o 95,50)"
                : autoCost !== null
                  ? `Vacío = ${eur(autoCost)} (${eur(rate!)}/h de ${aircraft!.registration}) · 0 = sin gasto (bono)`
                  : "Pon el precio por hora del avión en Flota y se calcula solo · 0 = sin gasto"
            }
          >
            {(id) => (
              <input id={id} inputMode="decimal" placeholder={autoCost !== null ? String(autoCost).replace(".", ",") : "—"} aria-invalid={costInvalid}
                value={costText} onChange={(e) => setCostText(e.target.value)} />
            )}
          </Field>
        </div>

        <fieldset className="role-picker">
          <legend>Función</legend>
          {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
            <label key={r} className={`role-picker__opt role-chip--${r}${form.role === r ? " is-active" : ""}`}>
              <input type="radio" name="role" value={r} checked={form.role === r} onChange={() => set("role", r)} />
              {ROLE_LABEL[r]}
            </label>
          ))}
        </fieldset>

        <div className="form-grid">
          <label className="check">
            <input type="checkbox" checked={form.cross_country} onChange={(e) => set("cross_country", e.target.checked)} />
            Travesía / navegación
          </label>
          {form.role !== "pic" && (
            <>
              <Field label="Instructor">
                {(id) => <input id={id} value={form.instructor} maxLength={120} onChange={(e) => set("instructor", e.target.value)} />}
              </Field>
              <label className="check">
                <input type="checkbox" checked={form.instructor_signed} onChange={(e) => set("instructor_signed", e.target.checked)} />
                Firmado por el instructor
              </label>
            </>
          )}
        </div>

        <div className="exercises">
          <button type="button" className="btn btn--ghost btn--sm" aria-expanded={showExercises} onClick={() => setShowExercises((v) => !v)}>
            <Icon svg={showExercises ? ChevronDown : ChevronRight} /> Ejercicios del programa ({form.exercises.length})
          </button>
          {showExercises &&
            phases.map(([phase, items]) => (
              <fieldset key={phase} className="exercises__phase">
                <legend>{phase}</legend>
                {items.map((item) => (
                  <div key={item.id} className="exercise-row">
                    <span>
                      <span className="muted">{item.code}</span> {item.title}
                    </span>
                    <div className="segmented segmented--sm" role="group" aria-label={`Nivel en ${item.title}`}>
                      {LEVEL_LABEL.map((lbl, lvl) => (
                        <button
                          key={lbl}
                          type="button"
                          className={levelOf(item.id) === lvl ? "is-active" : ""}
                          aria-pressed={levelOf(item.id) === lvl}
                          onClick={() => setLevel(item.id, lvl)}
                        >
                          {lvl === 0 ? "—" : lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </fieldset>
            ))}
        </div>

        <div className="exercises" hidden={mode === "minimal" && !showEngine}>
          <button type="button" className="btn btn--ghost btn--sm" aria-expanded={showEngine} onClick={() => setShowEngine((v) => !v)}>
            <Icon svg={showEngine ? ChevronDown : ChevronRight} /> Parámetros de motor (opcional)
          </button>
          {showEngine && <EngineFields values={engine} onChange={setEngine} />}
        </div>

        <Field label="Observaciones" wide>
          {(id) => <input id={id} value={form.remarks} maxLength={4000} placeholder="Lo que pondrías en el cuaderno oficial" onChange={(e) => set("remarks", e.target.value)} />}
        </Field>
        <Field label="Qué aprendí hoy" wide hint="Solo para ti: sensaciones, errores, lo que te dijo el instructor">
          {(id) => <textarea id={id} rows={4} value={form.lesson_notes} maxLength={8000} onChange={(e) => set("lesson_notes", e.target.value)} />}
        </Field>

        <div className="form-actions">
          <button type="button" className="btn btn--ghost" onClick={() => (flightId ? navigate({ name: "flight", id: flightId }) : navigate({ name: "flights" }))}>
            Cancelar
          </button>
          <button type="submit" className="btn btn--primary" disabled={state.status === "loading" || !durationMinutes || durationInvalid || costInvalid}>
            {state.status === "loading" ? "Guardando…" : "Guardar vuelo"}
          </button>
        </div>
        <FormStatus state={state} />
      </form>
    </div>
  );
}
