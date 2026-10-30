import { useState } from "react";
import {
  api,
  type Aircraft,
  type ChecklistRun,
  type MaintenanceIn,
  type MaintenanceItem,
  type ServiceExtra,
  type ServiceIn,
  type ServiceRecord,
  type Squawk,
  type SquawkIn,
  type SquawkSeverity,
} from "../api";
import { FourStroke } from "../components/FourStroke";
import { PitotSim } from "../components/PitotSim";
import { CarbIceSim, DensityAltSim, IgnitionSim } from "../components/Simulators";
import { EngineTrends } from "../components/EngineTrends";
import { PlaneTwin } from "../components/PlaneTwin";
import { TOPICS, type Topic } from "../content/mechanics";
import { fmtDate, hhmm, todayISO } from "../format";
import type { Navigate } from "../router";
import { eur } from "./Expenses";
import { Card, ConfirmDelete, Empty, ErrorBox, Field, FormStatus, Loading, Modal, PageHeader, useLoad, useSubmit, useUiMode } from "../ui";
import { ArrowRight, Ban, Check, CircleCheck, CircleMinus, Icon, Library, NotebookPen, OctagonAlert, Plane, RotateCw, Siren, TriangleAlert, Wrench, X } from "../vendor/icons";

type Tab = "learn" | "aircraft";

export function Mechanics({ navigate }: { navigate: Navigate }) {
  const [tab, setTab] = useState<Tab>("learn");
  // Tema que abrir al pasar de «Tu avión» a «Aprende» desde una pieza del modelo 3D.
  const [topic, setTopic] = useState<string | null>(null);
  const learn = (id: string) => {
    setTopic(id);
    setTab("learn");
    window.scrollTo({ top: 0 });
  };
  return (
    <div className="page">
      <PageHeader title="Mecánica" subtitle="Cómo funciona tu avión y cómo está hoy." />
      <div className="tabs" role="tablist" aria-label="Mecánica">
        {(
          [
            ["learn", "Aprende"],
            ["aircraft", "Tu avión"],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "is-active" : ""} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {tab === "learn" ? <Learn navigate={navigate} initialTopic={topic} /> : <YourAircraft onLearn={learn} />}
    </div>
  );
}

// ---------- Aprende ----------

function Learn({ navigate, initialTopic = null }: { navigate: Navigate; initialTopic?: string | null }) {
  const [open, setOpen] = useState<Topic | null>(() => TOPICS.find((t) => t.id === initialTopic) ?? null);
  const mode = useUiMode();

  if (open)
    return (
      <TopicView
        topic={open}
        onBack={() => setOpen(null)}
        onOpen={(t) => {
          setOpen(t);
          window.scrollTo({ top: 0 });
        }}
        navigate={navigate}
      />
    );

  const symptoms = TOPICS.flatMap((t) => (t.symptoms ?? []).map((s) => ({ ...s, topic: t })));

  return (
    <>
      <p className="muted small">
        Conocimiento general de la aeronave (materia AGK del teórico). Los valores concretos (rpm, temperaturas, presiones, velocidades) están en el
        manual de tu motor y de tu avión, y son los que mandan.
      </p>
      <ul className="topic-grid">
        {TOPICS.map((t) => (
          <li key={t.id}>
            <button type="button" className="card topic-card" onClick={() => setOpen(t)}>
              <span className="topic-card__icon" aria-hidden>
                <Icon svg={t.icon} />
              </span>
              <span className="topic-card__title">{t.title}</span>
              <span className="muted small">{t.summary}</span>
              {t.interactive && <span className="tag">Interactivo</span>}
            </button>
          </li>
        ))}
      </ul>
      <Card title={<><Icon svg={Siren} /> Síntomas en vuelo: qué pueden ser y qué hacer</>}>
        <div className="table-wrap">
          <table className="table symptoms">
            <thead>
              <tr>
                <th scope="col">Notas…</th>
                <th scope="col">Puede ser</th>
                <th scope="col">Qué hacer</th>
              </tr>
            </thead>
            <tbody>
              {symptoms.map((s) => (
                <tr key={s.sign}>
                  <th scope="row">
                    {s.sign}
                    {mode === "detailed" && <div className="muted small">{s.topic.title}</div>}
                  </th>
                  <td>{s.meaning}</td>
                  <td>{s.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small">Orientativo. Ante la duda, prioriza volar el avión y aterrizar en un sitio seguro; las acciones de emergencia de tu avión están en su manual.</p>
      </Card>
    </>
  );
}

function TopicView({ topic, onBack, onOpen, navigate }: { topic: Topic; onBack: () => void; onOpen: (t: Topic) => void; navigate: Navigate }) {
  const index = TOPICS.findIndex((t) => t.id === topic.id);
  const next = TOPICS[(index + 1) % TOPICS.length];
  return (
    <article className="topic">
      <button type="button" className="btn btn--ghost btn--sm" onClick={onBack}>
        ← Todos los temas
      </button>
      <header className="topic__head">
        <span className="topic__icon" aria-hidden>
          <Icon svg={topic.icon} />
        </span>
        <div>
          <h2>{topic.title}</h2>
          <p className="muted">{topic.summary}</p>
        </div>
      </header>
      {topic.interactive === "fourstroke" && (
        <Card>
          <FourStroke />
        </Card>
      )}
      {topic.interactive === "carbice" && (
        <Card title="¿Hay riesgo hoy?">
          <CarbIceSim />
        </Card>
      )}
      {topic.interactive === "ignition" && (
        <Card title="Simula tu prueba de encendido">
          <IgnitionSim />
        </Card>
      )}
      {topic.interactive === "density" && (
        <Card title="Calcula la altitud de densidad">
          <DensityAltSim />
        </Card>
      )}
      {topic.interactive === "pitot" && (
        <Card title="¿Qué pasa si…?">
          <PitotSim />
        </Card>
      )}
      <Card>
        {topic.body.map((p, i) => (
          <p key={i} className="topic__p">
            {p}
          </p>
        ))}
      </Card>
      <div className="grid-2">
        <Card title="Lo esencial">
          <ul className="bullet-list">
            {topic.keyPoints.map((k) => (
              <li key={k}>{k}</li>
            ))}
          </ul>
        </Card>
        {topic.preflight && (
          <Card title="En el prevuelo">
            <ul className="bullet-list bullet-list--check">
              {topic.preflight.map((k) => (
                <li key={k}>{k}</li>
              ))}
            </ul>
          </Card>
        )}
      </div>
      {topic.symptoms && (
        <Card title="Si notas…">
          <ul className="plain-list">
            {topic.symptoms.map((s) => (
              <li key={s.sign} className="symptom">
                <strong>{s.sign}</strong>
                <span className="muted small">Puede ser: {s.meaning}</span>
                <span>→ {s.action}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div className="toolbar topic__nav">
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate({ name: "theory" })}>
          <Icon svg={Library} /> Practicar preguntas (AGK)
        </button>
        <button type="button" className="btn btn--primary btn--sm" onClick={() => onOpen(next)}>
          <Icon svg={next.icon} /> {next.title} <Icon svg={ArrowRight} />
        </button>
      </div>
    </article>
  );
}

// ---------- Tu avión ----------

const SEVERITY: Record<SquawkSeverity, { label: string; icon: string }> = {
  info: { label: "Para revisar", icon: NotebookPen },
  limiting: { label: "Limitación", icon: TriangleAlert },
  grounding: { label: "No apto para volar", icon: Ban },
};

function YourAircraft({ onLearn }: { onLearn: (topic: string) => void }) {
  const aircraft = useLoad(() => api.aircraft.list(), []);
  const [selected, setSelected] = useState<number | null>(null);
  const ac = aircraft.data?.find((a) => a.id === selected) ?? aircraft.data?.find((a) => a.active) ?? aircraft.data?.[0] ?? null;

  if (aircraft.loading && !aircraft.data) return <Loading />;
  if (aircraft.error) return <ErrorBox message={aircraft.error} onRetry={aircraft.reload} />;
  if (!ac)
    return (
      <Empty icon={Plane} title="Añade primero tu avión en Flota">
        Después podrás llevar sus horas, el mantenimiento y las incidencias que encuentres en el prevuelo.
      </Empty>
    );

  return (
    <>
      {aircraft.data!.length > 1 && (
        <label className="inline-label">
          Aeronave{" "}
          <select value={ac.id} onChange={(e) => setSelected(Number(e.target.value))}>
            {aircraft.data!.map((a) => (
              <option key={a.id} value={a.id}>
                {a.registration}
              </option>
            ))}
          </select>
        </label>
      )}
      <AircraftPanel key={ac.id} aircraft={ac} onLearn={onLearn} />
    </>
  );
}

function AircraftPanel({ aircraft, onLearn }: { aircraft: Aircraft; onLearn: (topic: string) => void }) {
  const summary = useLoad(() => api.mechanics.summary(aircraft.id), [aircraft.id]);
  const [editingItem, setEditingItem] = useState<MaintenanceItem | "new" | "new-life" | null>(null);
  const [editingSquawk, setEditingSquawk] = useState<Squawk | "new" | null>(null);
  const [doneFor, setDoneFor] = useState<MaintenanceItem | null>(null);
  const [resolving, setResolving] = useState<Squawk | null>(null);
  const [editingService, setEditingService] = useState<ServiceRecord | "new" | null>(null);
  const [planOpen, setPlanOpen] = useState(false);
  const [openRun, setOpenRun] = useState<ChecklistRun | null>(null);
  const reload = () => void summary.reload();

  if (summary.loading && !summary.data) return <Loading />;
  if (summary.error || !summary.data) return <ErrorBox message={summary.error ?? "Sin datos"} onRetry={summary.reload} />;
  const s = summary.data;
  const open = s.squawks.filter((q) => !q.resolved_on);
  const recurring = s.maintenance.filter((m) => m.kind !== "life");
  const lifeParts = s.maintenance.filter((m) => m.kind === "life");
  const closed = s.squawks.filter((q) => q.resolved_on);

  return (
    <>
      <div className="stat-row">
        <div className="stat">
          <span className="stat__label">{aircraft.registration} · horas</span>
          <span className="stat__value">{hhmm(s.minutes)}</span>
        </div>
        <div className="stat">
          <span className="stat__label">Incidencias abiertas</span>
          <span className={`stat__value${open.some((q) => q.severity === "grounding") ? " text-crit" : ""}`}>{open.length}</span>
        </div>
        {s.check && (
          <div className={`stat stat--${s.check.status}`}>
            <span className="stat__label">Estado</span>
            <span className="stat__value stat__value--sm">
              {s.check.status === "go" ? <><Icon svg={CircleCheck} /> Apto</> : s.check.status === "marginal" ? <><Icon svg={TriangleAlert} /> Revisar</> : <><Icon svg={OctagonAlert} /> No apto</>}
            </span>
          </div>
        )}
      </div>
      {s.check && s.check.status !== "go" && <p className={`doc-alert doc-alert--${s.check.status === "nogo" ? "expired" : "warning"}`}>{s.check.detail}</p>}

      <PlaneTwin
        aircraft={aircraft}
        refreshKey={JSON.stringify([open.map((q) => [q.id, q.severity, q.description]), s.maintenance.map((m) => [m.id, m.status])])}
        onLearn={onLearn}
      />

      <Card
        title="Incidencias"
        actions={
          <button type="button" className="btn btn--primary btn--sm" onClick={() => setEditingSquawk("new")}>
            + Incidencia
          </button>
        }
      >
        <p className="muted small">Lo que veas en el prevuelo o notes en vuelo. Comunícalo también a la escuela: aquí queda tu registro.</p>
        {open.length === 0 && <p className="muted">Sin incidencias abiertas.</p>}
        <ul className="plain-list">
          {open.map((q) => (
            <li key={q.id} className="squawk-row">
              <button type="button" className={`list-row squawk squawk--${q.severity}`} onClick={() => setEditingSquawk(q)}>
                <span>
                  <Icon svg={SEVERITY[q.severity].icon} /> <strong>{q.description}</strong>
                </span>
                <span className="muted small">
                  {SEVERITY[q.severity].label} · {fmtDate(q.reported_on)}
                </span>
              </button>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setResolving(q)}>
                <Icon svg={Check} /> Resolver
              </button>
            </li>
          ))}
        </ul>
        {closed.length > 0 && (
          <details className="details">
            <summary>Resueltas ({closed.length})</summary>
            <ul className="plain-list">
              {closed.map((q) => (
                <li key={q.id}>
                  <button type="button" className="list-row" onClick={() => setEditingSquawk(q)}>
                    <span><Icon svg={Check} /> {q.description}</span>
                    <span className="muted small">
                      {fmtDate(q.resolved_on)}
                      {q.resolution && ` · ${q.resolution}`}
                      {q.service_id && <> · <Icon svg={Wrench} /> con intervención</>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </Card>

      <Card title="Checklists hechas">
        {s.runs.length === 0 ? (
          <p className="muted small">
            Cuando pases una checklist (en Volar o en Prevuelo) y le des a «Guardar resultado», queda aquí. Los puntos que fallen se convierten
            en incidencias.
          </p>
        ) : (
          <ul className="plain-list">
            {s.runs.slice(0, 8).map((r) => (
              <li key={r.id}>
                <button type="button" className={`list-row run-row${r.failed ? " run-row--failed" : ""}`} onClick={() => setOpenRun(r)}>
                  <span>
                    <Icon svg={r.failed ? TriangleAlert : Check} /> <strong>{r.checklist_name}</strong>
                  </span>
                  <span className="muted small">
                    {new Date(r.run_at + "Z").toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" })}
                    {r.failed ? ` · ${r.failed} fallo${r.failed > 1 ? "s" : ""}` : " · todo OK"}
                    {r.flight_id ? " · enlazada a un vuelo" : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card
        title="Mantenimiento"
        actions={
          <div className="toolbar">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setPlanOpen(true)}>
              Plan sugerido
            </button>
            <button type="button" className="btn btn--primary btn--sm" onClick={() => setEditingItem("new")}>
              + Tarea
            </button>
          </div>
        }
      >
        <p className="muted small">
          Por horas, por meses o ambos: vence lo que llegue antes. Las horas son las previas del avión (Flota) más lo que vueles en Bitácora con
          él.
        </p>
        {s.maintenance.length === 0 && <p className="muted">Sin tareas. Añade las del manual de mantenimiento (hay sugerencias al crear una).</p>}
        {recurring.length === 0 && s.maintenance.length > 0 && <p className="muted">Sin tareas periódicas.</p>}
        <MaintList items={recurring} onEdit={setEditingItem} onDone={setDoneFor} />
      </Card>

      <Card
        title="Componentes con vida limitada"
        actions={
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditingItem("new-life")}>
            + Componente
          </button>
        }
      >
        <p className="muted small">
          TBO del motor, hélice, paracaídas, batería… Se sustituyen al llegar a su vida, por horas o por fecha. Apunta cuándo se instalaron y la vida
          que da el fabricante: avisa con margen para planificarlo.
        </p>
        {lifeParts.length === 0 ? (
          <p className="muted small">Añádelos desde «Plan sugerido».</p>
        ) : (
          <MaintList items={lifeParts} onEdit={setEditingItem} onDone={setDoneFor} />
        )}
      </Card>

      <EngineTrends aircraftId={aircraft.id} refreshKey={String(s.minutes)} />

      <Card
        title="Historial de intervenciones"
        actions={
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditingService("new")}>
            + Intervención
          </button>
        }
      >
        {s.services.length === 0 ? (
          <p className="muted small">Cada revisión, cambio de pieza o reparación, con quién la hizo y cuánto costó. Se rellena sola al marcar tareas hechas o resolver incidencias.</p>
        ) : (
          <>
            <ul className="plain-list">
              {s.services.map((r) => (
                <li key={r.id}>
                  <button type="button" className="list-row service-row" onClick={() => setEditingService(r)}>
                    <span>
                      <Icon svg={Wrench} /> <strong>{r.title}</strong>
                      {r.parts && <span className="muted small"> · {r.parts}</span>}
                    </span>
                    <span className="muted small">
                      {fmtDate(r.date)}
                      {r.hours !== null && ` · ${r.hours} h`}
                      {r.performed_by && ` · ${r.performed_by}`}
                      {r.cost_eur !== null && ` · ${eur(r.cost_eur)}`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {s.services.some((r) => r.cost_eur) && (
              <p className="muted small">Total en intervenciones: {eur(s.services.reduce((a, r) => a + (r.cost_eur ?? 0), 0))}</p>
            )}
          </>
        )}
      </Card>

      <Card title="Límites del manual">
        {aircraft.engine_limits.length ? (
          <dl className="dl">
            {aircraft.engine_limits.map((l) => (
              <div key={l.name} className="dl__row">
                <dt>{l.name}</dt>
                <dd>{l.value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="muted">Apunta en Flota → {aircraft.registration} → Horas y límites los valores del manual para tenerlos siempre a mano.</p>
        )}
      </Card>

      <Modal
        open={editingItem !== null}
        title={editingItem === "new" ? "Nueva tarea" : editingItem === "new-life" ? "Nuevo componente con vida limitada" : "Editar"}
        onClose={() => setEditingItem(null)}
      >
        {editingItem !== null && (
          <MaintenanceForm
            aircraftId={aircraft.id}
            currentHours={s.minutes / 60}
            item={editingItem === "new" || editingItem === "new-life" ? null : editingItem}
            defaultKind={editingItem === "new-life" ? "life" : "recurring"}
            onDone={() => {
              setEditingItem(null);
              void summary.reload();
            }}
          />
        )}
      </Modal>
      <Modal open={editingSquawk !== null} title={editingSquawk === "new" ? "Nueva incidencia" : "Incidencia"} onClose={() => setEditingSquawk(null)}>
        {editingSquawk !== null && (
          <SquawkForm
            aircraftId={aircraft.id}
            squawk={editingSquawk === "new" ? null : editingSquawk}
            onDone={() => {
              setEditingSquawk(null);
              void summary.reload();
            }}
          />
        )}
      </Modal>
      <Modal open={doneFor !== null} title={doneFor ? `Hecho hoy: ${doneFor.title}` : ""} onClose={() => setDoneFor(null)}>
        {doneFor && (
          <DoneForm
            item={doneFor}
            onDone={() => {
              setDoneFor(null);
              reload();
            }}
          />
        )}
      </Modal>
      <Modal open={resolving !== null} title="Resolver incidencia" onClose={() => setResolving(null)}>
        {resolving && (
          <ResolveForm
            squawk={resolving}
            onDone={() => {
              setResolving(null);
              reload();
            }}
          />
        )}
      </Modal>
      <Modal open={editingService !== null} title={editingService === "new" ? "Nueva intervención" : "Intervención"} onClose={() => setEditingService(null)}>
        {editingService !== null && (
          <ServiceForm
            aircraftId={aircraft.id}
            maintenance={s.maintenance}
            record={editingService === "new" ? null : editingService}
            onDone={() => {
              setEditingService(null);
              reload();
            }}
          />
        )}
      </Modal>
      <Modal open={planOpen} title={`Plan de mantenimiento sugerido · ${aircraft.registration}`} onClose={() => setPlanOpen(false)}>
        {planOpen && (
          <PlanForm
            aircraftId={aircraft.id}
            onDone={() => {
              setPlanOpen(false);
              reload();
            }}
          />
        )}
      </Modal>
      <Modal open={openRun !== null} title={openRun?.checklist_name ?? ""} onClose={() => setOpenRun(null)}>
        {openRun && (
          <ul className="plain-list">
            {openRun.results.map((r, i) => (
              <li key={i} className={`run-result run-result--${r.ok === false ? "fail" : r.ok ? "ok" : "skip"}`}>
                <span>
                  <Icon svg={r.ok === false ? X : r.ok ? Check : CircleMinus} /> {r.label}
                  {r.check && <span className="muted small"> · {r.check}</span>}
                </span>
                {r.note && <span className="small">{r.note}</span>}
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </>
  );
}

const numOrNull = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));

function MaintenanceForm({
  aircraftId,
  currentHours,
  item,
  defaultKind = "recurring",
  onDone,
}: {
  aircraftId: number;
  currentHours: number;
  item: MaintenanceItem | null;
  defaultKind?: MaintenanceItem["kind"];
  onDone: () => void;
}) {
  const [form, setForm] = useState<MaintenanceIn>(
    item ?? { aircraft_id: aircraftId, title: "", interval_hours: null, interval_months: null, last_done_hours: null, last_done_on: null, notes: "", component: null, kind: defaultKind }
  );
  const suggestions = useLoad(() => api.mechanics.suggestions(aircraftId), [aircraftId]);
  const { state, run } = useSubmit();
  const set = <K extends keyof MaintenanceIn>(k: K, v: MaintenanceIn[K]) => setForm({ ...form, [k]: v });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run(() => (item ? api.mechanics.updateItem(item.id, form) : api.mechanics.createItem(form)));
    if (ok) onDone();
  };

  return (
    <form className="form" onSubmit={submit}>
      {!item && suggestions.data && (
        <div className="chips" aria-label="Sugerencias">
          {suggestions.data.items.filter((sg) => !sg.present && sg.kind === form.kind).map((sg) => (
            <button
              key={sg.title}
              type="button"
              className="chip"
              onClick={() =>
                setForm({ ...form, title: sg.title, kind: sg.kind, interval_hours: sg.interval_hours, interval_months: sg.interval_months, component: sg.component, notes: sg.note })
              }
            >
              {sg.title}
            </button>
          ))}
        </div>
      )}
      <Field label="Tarea">{(id) => <input id={id} required value={form.title} onChange={(e) => set("title", e.target.value)} />}</Field>
      <ComponentSelect value={form.component} onChange={(v) => set("component", v)} />
      <div className="form-grid">
        <Field label={form.kind === "life" ? "Vida (horas)" : "Cada (horas)"}>{(id) => <input id={id} inputMode="decimal" value={form.interval_hours ?? ""} onChange={(e) => set("interval_hours", numOrNull(e.target.value))} />}</Field>
        <Field label={form.kind === "life" ? "Vida (meses)" : "Cada (meses)"}>{(id) => <input id={id} inputMode="numeric" value={form.interval_months ?? ""} onChange={(e) => set("interval_months", numOrNull(e.target.value))} />}</Field>
        <Field label={form.kind === "life" ? "Instalado a (horas del avión)" : "Última vez (horas del avión)"} hint={`Ahora: ${currentHours.toFixed(1)} h`}>
          {(id) => <input id={id} inputMode="decimal" value={form.last_done_hours ?? ""} onChange={(e) => set("last_done_hours", numOrNull(e.target.value))} />}
        </Field>
        <Field label={form.kind === "life" ? "Instalado el" : "Última vez (fecha)"}>{(id) => <input id={id} type="date" max={todayISO()} value={form.last_done_on ?? ""} onChange={(e) => set("last_done_on", e.target.value || null)} />}</Field>
      </div>
      <p className="muted small">Los intervalos de las sugerencias son orientativos: confírmalos con el manual de mantenimiento de tu motor y avión.</p>
      <Field label="Notas">{(id) => <textarea id={id} rows={2} value={form.notes} onChange={(e) => set("notes", e.target.value)} />}</Field>
      <div className="form-actions">
        {item && <ConfirmDelete onConfirm={() => run(() => api.mechanics.removeItem(item.id), "Borrada").then(onDone)} />}
        <button type="submit" className="btn btn--primary" disabled={state.status === "loading"}>
          Guardar
        </button>
      </div>
      <FormStatus state={state} />
    </form>
  );
}

function SquawkForm({ aircraftId, squawk, onDone }: { aircraftId: number; squawk: Squawk | null; onDone: () => void }) {
  const [form, setForm] = useState<SquawkIn>(
    squawk ?? { aircraft_id: aircraftId, reported_on: todayISO(), description: "", severity: "info", resolved_on: null, resolution: "", component: null }
  );
  const { state, run } = useSubmit();
  const set = <K extends keyof SquawkIn>(k: K, v: SquawkIn[K]) => setForm({ ...form, [k]: v });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run(() => (squawk ? api.mechanics.updateSquawk(squawk.id, form) : api.mechanics.createSquawk(form)));
    if (ok) onDone();
  };

  return (
    <form className="form" onSubmit={submit}>
      <Field label="Qué has visto">{(id) => <textarea id={id} required rows={3} value={form.description} onChange={(e) => set("description", e.target.value)} placeholder="Ej.: holgura en el alerón izquierdo" />}</Field>
      <fieldset className="role-picker">
        <legend>Gravedad</legend>
        {(Object.keys(SEVERITY) as SquawkSeverity[]).map((k) => (
          <label key={k} className={`role-picker__opt${form.severity === k ? " is-active" : ""}`}>
            <input type="radio" name="severity" checked={form.severity === k} onChange={() => set("severity", k)} />
            <Icon svg={SEVERITY[k].icon} /> {SEVERITY[k].label}
          </label>
        ))}
      </fieldset>
      <ComponentSelect value={form.component} onChange={(v) => set("component", v)} />
      <div className="form-grid">
        <Field label="Fecha">{(id) => <input id={id} type="date" max={todayISO()} required value={form.reported_on} onChange={(e) => set("reported_on", e.target.value)} />}</Field>
        <Field label="Resuelta el">{(id) => <input id={id} type="date" max={todayISO()} value={form.resolved_on ?? ""} onChange={(e) => set("resolved_on", e.target.value || null)} />}</Field>
      </div>
      {form.resolved_on && (
        <Field label="Cómo se resolvió">{(id) => <input id={id} value={form.resolution} onChange={(e) => set("resolution", e.target.value)} />}</Field>
      )}
      <div className="form-actions">
        {squawk && <ConfirmDelete onConfirm={() => run(() => api.mechanics.removeSquawk(squawk.id), "Borrada").then(onDone)} />}
        {squawk && !squawk.resolved_on && !form.resolved_on && (
          <button type="button" className="btn btn--ghost" onClick={() => set("resolved_on", todayISO())}>
            Marcar resuelta hoy
          </button>
        )}
        <button type="submit" className="btn btn--primary" disabled={state.status === "loading"}>
          Guardar
        </button>
      </div>
      <FormStatus state={state} />
    </form>
  );
}

/** Pieza a la que va la incidencia o tarea. "Automática" la deduce del texto; elegirla a
 * mano corrige al gemelo cuando las palabras clave no aciertan. */
function ComponentSelect({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const options = useLoad(() => api.mechanics.components(), []);
  const groups = Array.from(new Set((options.data ?? []).map((o) => o.group)));
  return (
    <Field label="Pieza" hint="En automático se deduce del texto; elígela si el modelo 3D la pone donde no es.">
      {(id) => (
        <select id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">Automática</option>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {options.data!
                .filter((o) => o.group === g)
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      )}
    </Field>
  );
}

const EMPTY_EXTRA: ServiceExtra = { parts: "", performed_by: "", cost_eur: null, notes: "", add_expense: true };

/** Piezas, quién lo hizo, coste y si se apunta en Gastos (compartido por varios formularios). */
function ServiceExtraFields({ value, onChange, notesLabel = "Notas" }: { value: ServiceExtra; onChange: (v: ServiceExtra) => void; notesLabel?: string }) {
  const [cost, setCost] = useState(value.cost_eur !== null ? String(value.cost_eur).replace(".", ",") : "");
  return (
    <>
      <div className="form-grid">
        <Field label="Piezas / materiales">{(id) => <input id={id} value={value.parts} placeholder="Aceite 3 l, filtro…" onChange={(e) => onChange({ ...value, parts: e.target.value })} />}</Field>
        <Field label="Quién lo hizo">{(id) => <input id={id} value={value.performed_by} placeholder="Escuela, taller, mecánico…" onChange={(e) => onChange({ ...value, performed_by: e.target.value })} />}</Field>
        <Field label="Coste (€)">
          {(id) => (
            <input
              id={id}
              inputMode="decimal"
              value={cost}
              onChange={(e) => {
                setCost(e.target.value);
                onChange({ ...value, cost_eur: numOrNull(e.target.value) });
              }}
            />
          )}
        </Field>
      </div>
      {value.cost_eur ? (
        <label className="check">
          <input type="checkbox" checked={value.add_expense} onChange={(e) => onChange({ ...value, add_expense: e.target.checked })} />
          Apuntar el coste en Gastos
        </label>
      ) : null}
      <Field label={notesLabel}>{(id) => <textarea id={id} rows={2} value={value.notes} onChange={(e) => onChange({ ...value, notes: e.target.value })} />}</Field>
    </>
  );
}

function DoneForm({ item, onDone }: { item: MaintenanceItem; onDone: () => void }) {
  const [record, setRecord] = useState(true);
  const [extra, setExtra] = useState<ServiceExtra>(EMPTY_EXTRA);
  const { state, run } = useSubmit();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run(() => api.mechanics.markDone(item.id, record ? extra : undefined), "Registrado como hecho hoy");
    if (ok) onDone();
  };
  return (
    <form className="form" onSubmit={submit}>
      <p className="muted small">Queda hecha hoy con las horas actuales del avión.</p>
      <label className="check">
        <input type="checkbox" checked={record} onChange={(e) => setRecord(e.target.checked)} />
        Guardar también en el historial de intervenciones
      </label>
      {record && <ServiceExtraFields value={extra} onChange={setExtra} />}
      <div className="form-actions">
        <button type="submit" className="btn btn--primary" disabled={state.status === "loading"}>
          <Icon svg={Check} /> Hecho hoy
        </button>
      </div>
      <FormStatus state={state} />
    </form>
  );
}

function ResolveForm({ squawk, onDone }: { squawk: Squawk; onDone: () => void }) {
  const [on, setOn] = useState(todayISO());
  const [resolution, setResolution] = useState("");
  const [record, setRecord] = useState(false);
  const [extra, setExtra] = useState<ServiceExtra>(EMPTY_EXTRA);
  const { state, run } = useSubmit();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run(() => api.mechanics.resolveSquawk(squawk.id, on, resolution, record ? extra : undefined), "Resuelta");
    if (ok) onDone();
  };
  return (
    <form className="form" onSubmit={submit}>
      <p>
        <strong>{squawk.description}</strong>
      </p>
      <div className="form-grid">
        <Field label="Resuelta el">{(id) => <input id={id} type="date" required min={squawk.reported_on} max={todayISO()} value={on} onChange={(e) => setOn(e.target.value)} />}</Field>
      </div>
      <Field label="Cómo se resolvió">{(id) => <input id={id} value={resolution} placeholder="Ej.: purgado el circuito de frenos" onChange={(e) => setResolution(e.target.value)} />}</Field>
      <label className="check">
        <input type="checkbox" checked={record} onChange={(e) => setRecord(e.target.checked)} />
        Hubo una intervención (piezas, taller, coste)
      </label>
      {record && <ServiceExtraFields value={extra} onChange={setExtra} />}
      <div className="form-actions">
        <button type="submit" className="btn btn--primary" disabled={state.status === "loading"}>
          <Icon svg={Check} /> Resolver
        </button>
      </div>
      <FormStatus state={state} />
    </form>
  );
}

function ServiceForm({ aircraftId, maintenance, record, onDone }: { aircraftId: number; maintenance: MaintenanceItem[]; record: ServiceRecord | null; onDone: () => void }) {
  const [form, setForm] = useState<ServiceIn>(
    record ?? {
      aircraft_id: aircraftId,
      date: todayISO(),
      hours: null,
      component: null,
      title: "",
      description: "",
      parts: "",
      performed_by: "",
      cost_eur: null,
      maintenance_id: null,
      add_expense: true,
    }
  );
  const [cost, setCost] = useState(record?.cost_eur != null ? String(record.cost_eur).replace(".", ",") : "");
  const { state, run } = useSubmit();
  const set = <K extends keyof ServiceIn>(k: K, v: ServiceIn[K]) => setForm({ ...form, [k]: v });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = { ...form, add_expense: Boolean(form.add_expense && !record?.expense_id) };
    const ok = await run(() => (record ? api.mechanics.updateService(record.id, payload) : api.mechanics.createService(payload)));
    if (ok) onDone();
  };
  return (
    <form className="form" onSubmit={submit}>
      <Field label="Qué se hizo">{(id) => <input id={id} required value={form.title} onChange={(e) => set("title", e.target.value)} />}</Field>
      <div className="form-grid">
        <Field label="Fecha">{(id) => <input id={id} type="date" required max={todayISO()} value={form.date} onChange={(e) => set("date", e.target.value)} />}</Field>
        <Field label="Horas del avión" hint="Vacío = las actuales">
          {(id) => <input id={id} inputMode="decimal" value={form.hours ?? ""} onChange={(e) => set("hours", numOrNull(e.target.value))} />}
        </Field>
        <Field label="Tarea de mantenimiento" hint="La deja hecha en esa fecha">
          {(id) => (
            <select id={id} value={form.maintenance_id ?? ""} onChange={(e) => set("maintenance_id", e.target.value ? Number(e.target.value) : null)}>
              <option value="">—</option>
              {maintenance.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <ComponentSelect value={form.component} onChange={(v) => set("component", v)} />
      <div className="form-grid">
        <Field label="Piezas / materiales">{(id) => <input id={id} value={form.parts} onChange={(e) => set("parts", e.target.value)} />}</Field>
        <Field label="Quién lo hizo">{(id) => <input id={id} value={form.performed_by} onChange={(e) => set("performed_by", e.target.value)} />}</Field>
        <Field label="Coste (€)">
          {(id) => (
            <input
              id={id}
              inputMode="decimal"
              value={cost}
              onChange={(e) => {
                setCost(e.target.value);
                set("cost_eur", numOrNull(e.target.value));
              }}
            />
          )}
        </Field>
      </div>
      {form.cost_eur && !record?.expense_id ? (
        <label className="check">
          <input type="checkbox" checked={Boolean(form.add_expense)} onChange={(e) => set("add_expense", e.target.checked)} />
          Apuntar el coste en Gastos
        </label>
      ) : record?.expense_id ? (
        <p className="muted small">Coste apuntado en Gastos.</p>
      ) : null}
      <Field label="Notas">{(id) => <textarea id={id} rows={2} value={form.description} onChange={(e) => set("description", e.target.value)} />}</Field>
      <div className="form-actions">
        {record && <ConfirmDelete onConfirm={() => run(() => api.mechanics.removeService(record.id), "Borrada").then(onDone)} />}
        <button type="submit" className="btn btn--primary" disabled={state.status === "loading"}>
          Guardar
        </button>
      </div>
      <FormStatus state={state} />
    </form>
  );
}

function PlanForm({ aircraftId, onDone }: { aircraftId: number; onDone: () => void }) {
  const plan = useLoad(() => api.mechanics.suggestions(aircraftId), [aircraftId]);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const { state, run } = useSubmit();
  if (plan.loading && !plan.data) return <Loading />;
  if (plan.error || !plan.data) return <ErrorBox message={plan.error ?? "Sin datos"} onRetry={plan.reload} />;
  const missing = plan.data.items.filter((i) => !i.present);
  const chosen = picked ?? new Set(missing.map((i) => i.title));
  const toggle = (t: string) => {
    const next = new Set(chosen);
    if (next.has(t)) next.delete(t);
    else next.add(t);
    setPicked(next);
  };
  const submit = async () => {
    const added = await run(() => api.mechanics.applySuggestions(aircraftId, Array.from(chosen)), "Tareas añadidas");
    if (added) onDone();
  };
  return (
    <div className="form">
      <p className="muted small">
        Plan de partida para <strong>{plan.data.label}</strong>. Los intervalos vacíos los fija el manual de mantenimiento de tu motor y avión: complétalos
        con la escuela.
      </p>
      {missing.length === 0 ? (
        <p className="doc-alert doc-alert--ok"><Icon svg={Check} /> Ya tienes todas las tareas del plan.</p>
      ) : (
        <ul className="plain-list">
          {missing.map((i) => (
            <li key={i.title}>
              <label className="check plan-item">
                <input type="checkbox" checked={chosen.has(i.title)} onChange={() => toggle(i.title)} />
                <span>
                  <strong>{i.title}</strong>
                  <span className="muted small">
                    {" "}
                    · {[i.interval_hours && `${i.interval_hours} h`, i.interval_months && `${i.interval_months} meses`].filter(Boolean).join(" / ") || "intervalo según manual"}
                    {i.note && ` · ${i.note}`}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <div className="form-actions">
        <button type="button" className="btn btn--primary" disabled={!chosen.size || state.status === "loading"} onClick={submit}>
          Añadir {chosen.size || ""} tarea{chosen.size === 1 ? "" : "s"}
        </button>
      </div>
      <FormStatus state={state} />
    </div>
  );
}

/** Lista de tareas de mantenimiento o componentes con vida limitada. */
function MaintList({ items, onEdit, onDone }: { items: MaintenanceItem[]; onEdit: (m: MaintenanceItem) => void; onDone: (m: MaintenanceItem) => void }) {
  return (
    <ul className="plain-list">
      {items.map((m) => (
        <li key={m.id} className={`maint maint--${m.status}`}>
          <div className="maint__main">
            <strong>{m.title}</strong>
            <span className="muted small">
              {[m.interval_hours && `${m.kind === "life" ? "vida de" : "cada"} ${m.interval_hours} h`, m.interval_months && `${m.kind === "life" ? "vida de" : "cada"} ${m.interval_months} meses`]
                .filter(Boolean)
                .join(" o ")}
              {m.last_done_on && ` · ${m.kind === "life" ? "instalado" : "hecho"} ${fmtDate(m.last_done_on)}`}
              {m.last_done_hours !== null && ` a ${m.last_done_hours} h`}
            </span>
          </div>
          <div className="maint__due">
            {m.status === "unknown" && (
              <span className="muted small">
                {m.interval_hours || m.interval_months ? m.kind === "life" ? "Falta cuándo se instaló" : "Falta la última vez que se hizo" : m.kind === "life" ? "Sin vida apuntada: añádela del manual" : "Sin intervalo: añádelo del manual"}
              </span>
            )}
            {m.hours_left !== null && <span className="small">{m.hours_left < 0 ? `vencido hace ${Math.abs(m.hours_left)} h` : `quedan ${m.hours_left} h`}</span>}
            {m.days_left !== null && (
              <span className="small">{m.days_left < 0 ? `vencido hace ${Math.abs(m.days_left)} días` : `vence ${fmtDate(m.due_on)}`}</span>
            )}
          </div>
          <div className="toolbar">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => onEdit(m)}>
              Editar
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => onDone(m)}>
              {m.kind === "life" ? <><Icon svg={RotateCw} /> Sustituido hoy</> : <><Icon svg={Check} /> Hecho hoy</>}
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
