import { useEffect, useRef, useState } from "react";
import { api, type Checklist, type FlightIn, type Role } from "../api";
import { ChecklistRunner } from "../components/ChecklistRunner";
import { EngineFields } from "../components/EngineFields";
import { PhoneticAlphabet } from "../components/PhoneticAlphabet";
import { toEngineData } from "../lib/engineParams";
import { checklistFor, suggestedChecklists } from "../lib/phases";
import { diffHHMM, hhmm, ROLE_LABEL, todayISO } from "../format";
import type { Navigate } from "../router";
import { Card, ErrorBox, Field, FormStatus, Modal, PageHeader, useLoad, useSubmit } from "../ui";
import { discardPending, safeStore, saveFlightOrQueue, useOutbox } from "../useOutbox";
import { loadRefs } from "./Flights";
import { CaseSensitive, ClipboardList, CloudUpload, Icon, LifeBuoy, TriangleAlert } from "../vendor/icons";

type Phase = "idle" | "engine" | "airborne" | "landed" | "stopped";

type Session = {
  date: string;
  offBlock: string | null;
  takeoff: string | null;
  landing: string | null;
  onBlock: string | null;
  airborne: boolean;
  landings: number;
  aircraft_id: number | null;
  departure_id: number | null;
  arrival_id: number | null;
  role: Role;
  instructor: string;
  cross_country: boolean;
  remarks: string;
  /** Lecturas de motor en texto (como en el formulario). */
  engine: Record<string, string>;
  /** Pasadas de checklist guardadas durante este vuelo: se enlazan al guardarlo. */
  runIds: number[];
};

const KEY = "bitacora-airfield-v1";

const nowHHMM = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

const fresh = (prev?: Partial<Session>): Session => ({
  date: todayISO(),
  offBlock: null,
  takeoff: null,
  landing: null,
  onBlock: null,
  airborne: false,
  landings: 0,
  aircraft_id: prev?.aircraft_id ?? null,
  departure_id: prev?.departure_id ?? null,
  arrival_id: prev?.arrival_id ?? null,
  role: prev?.role ?? "dual",
  instructor: prev?.instructor ?? "",
  cross_country: false,
  remarks: "",
  runIds: [],
  engine: {},
});

function loadSession(): Session | null {
  try {
    const raw = safeStore.getItem(KEY);
    return raw ? ({ ...fresh(), ...JSON.parse(raw) } as Session) : null;
  } catch {
    return null;
  }
}

function phaseOf(s: Session): Phase {
  if (s.onBlock) return "stopped";
  if (s.airborne) return "airborne";
  if (s.landing) return "landed";
  if (s.offBlock) return "engine";
  return "idle";
}

/** Mantiene la pantalla encendida mientras hay un vuelo en curso (si el navegador lo permite). */
function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: { release: () => Promise<void> } | null = null;
    const request = () =>
      (navigator as Navigator & { wakeLock: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock
        .request("screen")
        .then((l) => (lock = l))
        .catch(() => undefined);
    void request();
    const onVisible = () => document.visibilityState === "visible" && void request();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      void lock?.release().catch(() => undefined);
    };
  }, [active]);
}

export function Airfield({ navigate }: { navigate: Navigate }) {
  const refs = useLoad(loadRefs, []);
  const checklists = useLoad(() => api.checklists.list(), []);
  const [runningList, setRunningList] = useState<Checklist | null>(null);
  const outbox = useOutbox();
  const [session, setSession] = useState<Session>(() => loadSession() ?? fresh());
  const [clock, setClock] = useState(nowHHMM());
  const [editing, setEditing] = useState(false);
  const { state, run, reset } = useSubmit();
  const [queuedMsg, setQueuedMsg] = useState<string | null>(null);
  const defaultsApplied = useRef(false);

  const phase = phaseOf(session);
  useWakeLock(phase === "engine" || phase === "airborne" || phase === "landed");

  useEffect(() => {
    try {
      safeStore.setItem(KEY, JSON.stringify(session));
    } catch {
      /* noop */
    }
  }, [session]);

  useEffect(() => {
    const t = window.setInterval(() => setClock(nowHHMM()), 5_000);
    return () => window.clearInterval(t);
  }, []);

  // Rellena avión, base e instructor del último vuelo la primera vez que hay datos.
  useEffect(() => {
    if (defaultsApplied.current || !refs.data || session.offBlock || session.aircraft_id) return;
    defaultsApplied.current = true;
    void api.flights
      .list()
      .then((flights) => {
        const last = flights[0];
        const home = refs.data!.aerodromes.find((a) => a.is_home)?.id ?? last?.arrival_id ?? null;
        setSession((s) => ({
          ...s,
          aircraft_id: s.aircraft_id ?? last?.aircraft_id ?? refs.data!.aircraft.find((a) => a.active)?.id ?? null,
          departure_id: s.departure_id ?? home,
          arrival_id: s.arrival_id ?? home,
          role: last?.role ?? s.role,
          instructor: s.instructor || (last?.role === "pic" ? "" : last?.instructor ?? ""),
        }));
      })
      .catch(() => undefined);
  }, [refs.data, session.offBlock, session.aircraft_id]);

  const set = <K extends keyof Session>(k: K, v: Session[K]) => setSession((s) => ({ ...s, [k]: v }));

  const action = () => {
    reset();
    setQueuedMsg(null);
    const t = nowHHMM();
    setSession((s) => {
      switch (phaseOf(s)) {
        case "idle":
          return { ...s, date: todayISO(), offBlock: t };
        case "engine":
          return { ...s, takeoff: t, airborne: true };
        case "airborne":
          return { ...s, landing: t, airborne: false, landings: s.landings + 1 };
        case "landed":
          return { ...s, onBlock: t };
        default:
          return s;
      }
    });
  };

  const touchAndGo = () => set("landings", session.landings + 1);
  const takeoffAgain = () => setSession((s) => ({ ...s, airborne: true, landing: null }));

  const minutes = diffHHMM(session.takeoff, session.landing ?? (session.airborne ? clock : null)) ?? 0;
  const blockMinutes = diffHHMM(session.offBlock, session.onBlock ?? (session.offBlock ? clock : null)) ?? 0;

  const save = async () => {
    const duration = diffHHMM(session.takeoff, session.landing) ?? diffHHMM(session.offBlock, session.onBlock);
    if (!duration) return;
    const payload: FlightIn = {
      date: session.date,
      aircraft_id: session.aircraft_id,
      departure_id: session.departure_id,
      arrival_id: session.arrival_id,
      off_block: session.offBlock,
      takeoff: session.takeoff,
      landing: session.landing,
      on_block: session.onBlock,
      duration_min: duration,
      role: session.role,
      cross_country: session.cross_country,
      landings: session.landings,
      instructor: session.role === "pic" ? "" : session.instructor,
      instructor_signed: false,
      remarks: session.remarks,
      engine_data: toEngineData(session.engine),
      lesson_notes: "",
      exercises: [],
    };
    const result = await run(() => saveFlightOrQueue(payload), "Guardado");
    if (!result) return;
    setSession(fresh(session));
    if (result.flight) {
      const flightId = result.flight.id;
      await Promise.all(session.runIds.map((id) => api.mechanics.linkRun(id, flightId).catch(() => undefined)));
      // Directo a la edición para marcar ejercicios y escribir "qué aprendí".
      navigate({ name: "flight-edit", id: result.flight.id });
    } else {
      setQueuedMsg("Sin conexión: el vuelo se ha guardado en el móvil y se subirá solo al recuperar cobertura.");
    }
  };

  const discard = () => {
    if (window.confirm("¿Descartar este vuelo?")) setSession(fresh(session));
  };

  const ACTION: Record<Phase, { label: string; hint: string; tone: string } | null> = {
    idle: { label: "Puesta en marcha", hint: "Calzos fuera", tone: "start" },
    engine: { label: "Despegue", hint: "Ruedas en el aire", tone: "go" },
    airborne: { label: "Aterrizaje", hint: "Toma final", tone: "land" },
    landed: { label: "Parada de motor", hint: "Calzos dentro", tone: "stop" },
    stopped: null,
  };
  const next = ACTION[phase];
  const suggested = suggestedChecklists(checklists.data ?? [], phase, session.aircraft_id);
  const emergency = checklistFor(checklists.data ?? [], "emergency", session.aircraft_id);
  const canSave = Boolean(diffHHMM(session.takeoff, session.landing) ?? diffHHMM(session.offBlock, session.onBlock));

  return (
    <div className="page airfield">
      <PageHeader title="Volar" subtitle="Toca al poner en marcha, al despegar y al aterrizar. Se guarda solo, aunque cierres la app." />

      {outbox.pending.length > 0 && (
        <div className="outbox-banner" role="status">
          <span>
            <Icon svg={CloudUpload} /> {outbox.pending.length} vuelo{outbox.pending.length > 1 ? "s" : ""} pendiente{outbox.pending.length > 1 ? "s" : ""} de subir
            {outbox.last?.error && <small className="muted"> · {outbox.last.error}</small>}
          </span>
          <button type="button" className="btn btn--ghost btn--sm" onClick={outbox.sync} disabled={outbox.busy}>
            {outbox.busy ? "Subiendo…" : "Subir ahora"}
          </button>
          {outbox.pending.some((p) => p.lastError) && (
            <ul className="plain-list small outbox-errors">
              {outbox.pending
                .filter((p) => p.lastError)
                .map((p) => (
                  <li key={p.localId}>
                    <Icon svg={TriangleAlert} /> {p.payload.date} {p.payload.takeoff ?? ""}: {p.lastError}{" "}
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => window.confirm("¿Descartar este vuelo pendiente?") && discardPending(p.localId)}
                    >
                      Descartar
                    </button>
                  </li>
                ))}
            </ul>
          )}
        </div>
      )}

      {queuedMsg && (
        <p className="form-status form-status--success" role="status">
          <Icon svg={CloudUpload} /> {queuedMsg}
        </p>
      )}

      <section className={`card airfield__panel airfield__panel--${phase}`}>
        <div className="airfield__timers">
          <div>
            <span className="stat__label">En vuelo</span>
            <span className="airfield__big">{hhmm(minutes)}</span>
          </div>
          <div>
            <span className="stat__label">Calzos</span>
            <span className="airfield__mid">{hhmm(blockMinutes)}</span>
          </div>
          <div>
            <span className="stat__label">Tomas</span>
            <span className="airfield__mid">{session.landings}</span>
          </div>
        </div>

        <ol className="airfield__steps" aria-label="Horas registradas">
          {(
            [
              ["offBlock", "Marcha"],
              ["takeoff", "Despegue"],
              ["landing", "Aterrizaje"],
              ["onBlock", "Parada"],
            ] as const
          ).map(([k, label]) => (
            <li key={k} className={session[k] ? "is-done" : ""}>
              <span className="muted small">{label}</span>
              {editing ? (
                <input type="time" aria-label={label} value={session[k] ?? ""} onChange={(e) => set(k, e.target.value || null)} />
              ) : (
                <strong>{session[k] ?? "—:—"}</strong>
              )}
            </li>
          ))}
        </ol>

        {(suggested.length > 0 || (checklists.data && checklists.data.length === 0)) && (
          <div className="airfield__checklists" aria-label="Checklists de este momento">
            {suggested.map((c) => (
              <button key={c.id} type="button" className={`btn btn--ghost airfield__checklist${c.phase === "before_takeoff" ? " is-key" : ""}`} onClick={() => setRunningList(c)}>
                <Icon svg={ClipboardList} /> {c.name}
              </button>
            ))}
            {checklists.data?.length === 0 && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate({ name: "preflight" })}>
                <Icon svg={ClipboardList} /> Añade tus checklists en Prevuelo
              </button>
            )}
          </div>
        )}

        {next && (
          <button type="button" className={`airfield__action airfield__action--${next.tone}`} onClick={action}>
            <span>{next.label}</span>
            <small>{next.hint}</small>
          </button>
        )}
        <div className="airfield__secondary">
          {phase === "airborne" && (
            <button type="button" className="btn btn--ghost" onClick={touchAndGo}>
              + Toma y despegue
            </button>
          )}
          {phase === "landed" && (
            <button type="button" className="btn btn--ghost" onClick={takeoffAgain}>
              ↺ Despegar otra vez
            </button>
          )}
          {emergency && (phase === "engine" || phase === "airborne") && (
            <button type="button" className="btn btn--danger" onClick={() => setRunningList(emergency)}>
              <Icon svg={LifeBuoy} /> {emergency.name}
            </button>
          )}
          {phase !== "idle" && (
            <button type="button" className="btn btn--ghost" onClick={() => setEditing((v) => !v)} aria-pressed={editing}>
              {editing ? "Listo" : "Corregir horas"}
            </button>
          )}
        </div>
      </section>

      <Modal open={runningList !== null} title="Checklist" onClose={() => setRunningList(null)}>
        {runningList && (
          <ChecklistRunner
            key={runningList.id}
            list={runningList}
            aircraftId={session.aircraft_id}
            onSaved={(run) => setSession((s) => ({ ...s, runIds: [...s.runIds, run.id] }))}
            onExit={() => setRunningList(null)}
            exitLabel="Cerrar"
          />
        )}
      </Modal>

      {phase !== "idle" && (
        <Card title="Datos del vuelo">
          {refs.error && <ErrorBox message="Sin conexión: los datos de aviones y aeródromos se completarán al editar el vuelo." />}
          <div className="form-grid">
            <Field label="Aeronave">
              {(id) => (
                <select id={id} value={session.aircraft_id ?? ""} onChange={(e) => set("aircraft_id", e.target.value ? Number(e.target.value) : null)}>
                  <option value="">—</option>
                  {refs.data?.aircraft.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.registration}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Llegada">
              {(id) => (
                <select id={id} value={session.arrival_id ?? ""} onChange={(e) => set("arrival_id", e.target.value ? Number(e.target.value) : null)}>
                  <option value="">—</option>
                  {refs.data?.aerodromes.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code ?? a.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Función">
              {(id) => (
                <select id={id} value={session.role} onChange={(e) => set("role", e.target.value as Role)}>
                  {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABEL[r]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            {session.role !== "pic" && (
              <Field label="Instructor">{(id) => <input id={id} value={session.instructor} onChange={(e) => set("instructor", e.target.value)} />}</Field>
            )}
            <label className="check">
              <input type="checkbox" checked={session.cross_country} onChange={(e) => set("cross_country", e.target.checked)} />
              Travesía
            </label>
          </div>
          <details className="details">
            <summary>Motor (opcional): prueba y temperaturas</summary>
            <EngineFields values={session.engine} onChange={(v) => set("engine", v)} />
          </details>
          <Field label="Nota rápida" wide>
            {(id) => <input id={id} value={session.remarks} placeholder="Circuitos, pérdidas…" onChange={(e) => set("remarks", e.target.value)} />}
          </Field>
          <div className="form-actions">
            <button type="button" className="btn btn--ghost" onClick={discard}>
              Descartar
            </button>
            <button type="button" className="btn btn--primary" disabled={!canSave || state.status === "loading"} onClick={save}>
              {state.status === "loading" ? "Guardando…" : "Guardar vuelo"}
            </button>
          </div>
          <FormStatus state={state} />
          {!canSave && <p className="muted small">Registra al menos despegue y aterrizaje (o marcha y parada) para poder guardarlo.</p>}
        </Card>
      )}

      {/* Chuleta de radio: siempre a mano, plegada para no estorbar mientras vuelas. */}
      <details className="card details phonetic-card">
        <summary><Icon svg={CaseSensitive} /> Alfabeto aeronáutico</summary>
        <PhoneticAlphabet />
      </details>
    </div>
  );
}
