import { useMemo, useState } from "react";
import { api, type Metric, type Requirement, type RequirementIn, type SyllabusItem, type SyllabusItemIn } from "../api";
import { fmtDate, fmtMetric, LEVEL_LABEL, metricIsMinutes, parseDuration, hhmm } from "../format";
import { Card, ConfirmDelete, ErrorBox, Field, FormStatus, Loading, Modal, PageHeader, ProgressBar, useLoad, useSubmit, useUiMode } from "../ui";
import { CircleCheck, Icon, Pencil } from "../vendor/icons";

type Data = { reqs: Requirement[]; syllabus: SyllabusItem[]; metrics: Metric[] };

export function Progress() {
  const mode = useUiMode();
  const { data, error, loading, reload } = useLoad<Data>(async () => {
    const [reqs, syllabus, metrics] = await Promise.all([api.requirements.list(), api.syllabus.list(), api.metrics()]);
    return { reqs, syllabus, metrics };
  });
  const [editingReq, setEditingReq] = useState<Requirement | "new" | null>(null);
  const [editingItem, setEditingItem] = useState<SyllabusItem | "new" | null>(null);

  const phases = useMemo(() => {
    const map = new Map<string, SyllabusItem[]>();
    for (const item of data?.syllabus ?? []) map.set(item.phase, [...(map.get(item.phase) ?? []), item]);
    return Array.from(map.entries());
  }, [data]);

  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorBox message={error ?? "Sin datos"} onRetry={reload} />;

  const toggleManual = async (r: Requirement) => {
    await api.requirements.update(r.id, { ...r, done_manual: !r.done_manual });
    void reload();
  };

  const groups: { key: Requirement["group"]; title: string; subtitle: string }[] = [
    { key: "license", title: "Para obtener la licencia", subtitle: "Mínimos legales (RD 123/2015 consolidado, mar. 2026). Tu escuela puede pedir más." },
    { key: "recency", title: "Para mantenerla en vigor", subtitle: "Experiencia reciente una vez tengas la licencia." },
  ];
  const syllabusDone = data.syllabus.filter((s) => s.best_level === 3).length;

  return (
    <div className="page">
      <PageHeader
        title="Progreso"
        subtitle={`${data.reqs.filter((r) => r.group === "license" && r.done).length}/${data.reqs.filter((r) => r.group === "license").length} requisitos · ${syllabusDone}/${data.syllabus.length} ejercicios dominados`}
      />

      {groups.map((g) => (
        <Card
          key={g.key}
          title={g.title}
          actions={
            g.key === "license" && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditingReq("new")}>
                + Requisito
              </button>
            )
          }
        >
          <p className="muted small">{g.subtitle}</p>
          <ul className="req-list">
            {data.reqs
              .filter((r) => r.group === g.key)
              .map((r) => (
                <li key={r.id} className={r.done ? "is-done" : ""}>
                  <div className="req-list__row">
                    {r.metric === "manual" ? (
                      <label className="check">
                        <input type="checkbox" checked={r.done_manual} onChange={() => toggleManual(r)} />
                        {r.label}
                      </label>
                    ) : (
                      <span>
                        {r.done ? <><Icon svg={CircleCheck} label="Hecho" /> </> : ""}
                        {r.label}
                      </span>
                    )}
                    <span className="req-list__meta">
                      {r.metric !== "manual" && (
                        <span className="num">
                          {fmtMetric(r.metric, r.current)} / {fmtMetric(r.metric, r.target)}
                        </span>
                      )}
                      <button type="button" className="icon-btn" aria-label={`Editar ${r.label}`} onClick={() => setEditingReq(r)}>
                        <Icon svg={Pencil} />
                      </button>
                    </span>
                  </div>
                  {r.metric !== "manual" && <ProgressBar value={r.current} max={r.target} label={r.label} />}
                  {mode === "detailed" && r.source && <small className="muted">{r.source}</small>}
                </li>
              ))}
          </ul>
        </Card>
      ))}

      <Card
        title="Programa de vuelo"
        actions={
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditingItem("new")}>
            + Ejercicio
          </button>
        }
      >
        <p className="muted small">El nivel sale de los ejercicios que marcas en cada vuelo. Es un programa tipo: ajústalo al de tu escuela.</p>
        {phases.map(([phase, items]) => (
          <div key={phase} className="syllabus-phase">
            <h3>
              {phase}{" "}
              <span className="muted small">
                {items.filter((i) => i.best_level === 3).length}/{items.length}
              </span>
            </h3>
            <ul className="syllabus-grid">
              {items.map((item) => (
                <li key={item.id}>
                  <button type="button" className={`syllabus-item level--${item.best_level}`} onClick={() => setEditingItem(item)}>
                    <span className="syllabus-item__code">{item.code}</span>
                    <span className="syllabus-item__title">{item.title}</span>
                    <span className="syllabus-item__level">
                      {LEVEL_LABEL[item.best_level]}
                      {mode === "detailed" && item.times > 0 && ` · ${item.times}× · ${fmtDate(item.last_date)}`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Card>

      <Modal open={editingReq !== null} title={editingReq === "new" ? "Nuevo requisito" : "Editar requisito"} onClose={() => setEditingReq(null)}>
        {editingReq !== null && (
          <RequirementForm
            req={editingReq === "new" ? null : editingReq}
            metrics={data.metrics}
            onDone={() => {
              setEditingReq(null);
              void reload();
            }}
          />
        )}
      </Modal>
      <Modal open={editingItem !== null} title={editingItem === "new" ? "Nuevo ejercicio" : "Editar ejercicio"} onClose={() => setEditingItem(null)}>
        {editingItem !== null && (
          <SyllabusForm
            item={editingItem === "new" ? null : editingItem}
            phases={phases.map(([p]) => p)}
            onDone={() => {
              setEditingItem(null);
              void reload();
            }}
          />
        )}
      </Modal>
    </div>
  );
}

function RequirementForm({ req, metrics, onDone }: { req: Requirement | null; metrics: Metric[]; onDone: () => void }) {
  const [form, setForm] = useState<RequirementIn>(
    req ?? { group: "license", label: "", metric: "instruction_minutes", target: 0, done_manual: false, source: "" }
  );
  const [targetText, setTargetText] = useState(() =>
    req ? (metricIsMinutes(req.metric) ? hhmm(req.target) : String(req.target)) : ""
  );
  const { state, run } = useSubmit();
  const isMinutes = metricIsMinutes(form.metric);
  const target = form.metric === "manual" ? 0 : isMinutes ? parseDuration(targetText) : Number(targetText);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (target === null || Number.isNaN(target)) return;
    const payload = { ...form, target };
    const ok = await run(() => (req ? api.requirements.update(req.id, payload) : api.requirements.create(payload)));
    if (ok) onDone();
  };

  return (
    <form className="form" onSubmit={submit}>
      <Field label="Descripción">{(id) => <input id={id} required value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />}</Field>
      <Field label="Se calcula con">
        {(id) => (
          <select id={id} value={form.metric} onChange={(e) => setForm({ ...form, metric: e.target.value })}>
            {metrics.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      {form.metric !== "manual" && (
        <Field label={isMinutes ? "Objetivo (h:mm)" : "Objetivo"}>
          {(id) => <input id={id} required inputMode="decimal" value={targetText} onChange={(e) => setTargetText(e.target.value)} />}
        </Field>
      )}
      <Field label="Grupo">
        {(id) => (
          <select id={id} value={form.group} onChange={(e) => setForm({ ...form, group: e.target.value as RequirementIn["group"] })}>
            <option value="license">Obtener la licencia</option>
            <option value="recency">Mantenerla en vigor</option>
          </select>
        )}
      </Field>
      <Field label="Fuente" hint="Artículo, escuela…">{(id) => <input id={id} value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} />}</Field>
      <div className="form-actions">
        {req && <ConfirmDelete onConfirm={() => run(() => api.requirements.remove(req.id), "Borrado").then(onDone)} />}
        <button type="submit" className="btn btn--primary" disabled={state.status === "loading"}>
          Guardar
        </button>
      </div>
      <FormStatus state={state} />
    </form>
  );
}

function SyllabusForm({ item, phases, onDone }: { item: SyllabusItem | null; phases: string[]; onDone: () => void }) {
  const [form, setForm] = useState<SyllabusItemIn>(item ?? { code: "", phase: phases[0] ?? "", title: "", description: "" });
  const { state, run } = useSubmit();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run(() => (item ? api.syllabus.update(item.id, form) : api.syllabus.create(form)));
    if (ok) onDone();
  };
  return (
    <form className="form" onSubmit={submit}>
      <div className="form-grid">
        <Field label="Código">{(id) => <input id={id} required maxLength={16} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />}</Field>
        <Field label="Fase">
          {(id) => (
            <>
              <input id={id} required list="phase-list" value={form.phase} onChange={(e) => setForm({ ...form, phase: e.target.value })} />
              <datalist id="phase-list">
                {phases.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </>
          )}
        </Field>
      </div>
      <Field label="Ejercicio">{(id) => <input id={id} required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />}</Field>
      <Field label="Notas">{(id) => <textarea id={id} rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />}</Field>
      <div className="form-actions">
        {item && <ConfirmDelete onConfirm={() => run(() => api.syllabus.remove(item.id), "Borrado").then(onDone)} />}
        <button type="submit" className="btn btn--primary" disabled={state.status === "loading"}>
          Guardar
        </button>
      </div>
      <FormStatus state={state} />
    </form>
  );
}
