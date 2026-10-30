import { useState } from "react";
import { api, type Checklist, type ChecklistRun, type RunResult, type SquawkSeverity } from "../api";
import { PHASE_LABEL } from "../lib/phases";
import { FormStatus, useSubmit } from "../ui";
import { Check, Icon, X } from "../vendor/icons";

const SEVERITY: { id: SquawkSeverity; label: string }[] = [
  { id: "info", label: "Revisar" },
  { id: "limiting", label: "Limitación" },
  { id: "grounding", label: "No apto" },
];

type Props = {
  list: Checklist;
  onExit: () => void;
  exitLabel?: string;
  /** Avión al que se apunta la pasada (los fallos crean incidencias en él). */
  aircraftId?: number | null;
  onSaved?: (run: ChecklistRun) => void;
};

/** Ejecuta una checklist punto a punto: tocar la fila = OK; «Falla» pide nota y gravedad.
 * Al guardar, cada fallo se convierte en una incidencia del avión. */
export function ChecklistRunner({ list, onExit, exitLabel = "← Volver", aircraftId, onSaved }: Props) {
  const [results, setResults] = useState<RunResult[]>(() =>
    list.sections.flatMap((s) => s.items.map((it) => ({ section: s.title, label: it.label, check: it.check, ok: null, note: "", severity: "limiting" as SquawkSeverity })))
  );
  const [saved, setSaved] = useState<ChecklistRun | null>(null);
  const save = useSubmit();
  const total = results.length;
  const marked = results.filter((r) => r.ok !== null).length;
  const failed = results.filter((r) => r.ok === false).length;
  const target = aircraftId ?? list.aircraft_id ?? null;

  const update = (i: number, patch: Partial<RunResult>) => {
    setSaved(null);
    setResults((prev) => prev.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  };

  const submit = async () => {
    const run = await save.run(
      () => api.mechanics.createRun({ checklist_id: list.id, aircraft_id: target, results }),
      failed && target ? `Guardado · ${failed} incidencia${failed > 1 ? "s" : ""} creada${failed > 1 ? "s" : ""} en el avión` : "Guardado"
    );
    if (run) {
      setSaved(run);
      onSaved?.(run);
    }
  };

  let index = -1;
  return (
    <div className="checklist-run">
      <div className="quiz__top">
        <button type="button" className="btn btn--ghost btn--sm" onClick={onExit}>
          {exitLabel}
        </button>
        <span className="muted">
          {marked}/{total}
          {failed > 0 && <span className="text-crit"> · {failed} fallo{failed > 1 ? "s" : ""}</span>}
        </span>
      </div>
      <div className="progress" aria-hidden>
        <div className={`progress__fill${marked === total && !failed ? " is-done" : ""}`} style={{ width: `${total ? (marked / total) * 100 : 0}%` }} />
      </div>
      <h2>
        {list.name} {list.name !== PHASE_LABEL[list.phase] && <span className="tag">{PHASE_LABEL[list.phase]}</span>}
      </h2>
      {list.sections.map((s, si) => (
        <section key={si} className="checklist-run__section">
          <h3>{s.title}</h3>
          <ul className="plain-list">
            {s.items.map((it, ii) => {
              index += 1;
              const i = index;
              const r = results[i];
              return (
                <li key={`${si}-${ii}`} className={`checklist-run__row${r.ok === false ? " is-failed" : ""}`}>
                  <div className={`checklist-run__item${r.ok === true ? " is-done" : ""}`}>
                    <button
                      type="button"
                      className="checklist-run__main"
                      aria-pressed={r.ok === true}
                      onClick={() => update(i, { ok: r.ok === true ? null : true })}
                    >
                      <span className="checklist-run__box" aria-hidden>
                        {r.ok === true ? <Icon svg={Check} /> : r.ok === false ? <Icon svg={X} /> : ""}
                      </span>
                      <span className="checklist-run__label">{it.label}</span>
                      <span className="checklist-run__dots" aria-hidden />
                      <span className="checklist-run__check">{it.check}</span>
                    </button>
                    <button
                      type="button"
                      className={`checklist-run__fail${r.ok === false ? " is-active" : ""}`}
                      aria-pressed={r.ok === false}
                      aria-label={`${it.label}: marcar como fallo`}
                      onClick={() => update(i, { ok: r.ok === false ? null : false })}
                    >
                      Falla
                    </button>
                  </div>
                  {r.ok === false && (
                    <div className="checklist-run__failbox">
                      <input
                        aria-label={`Qué pasa con ${it.label}`}
                        placeholder="Qué has visto"
                        value={r.note}
                        maxLength={500}
                        onChange={(e) => update(i, { note: e.target.value })}
                      />
                      <div className="segmented segmented--sm" role="group" aria-label="Gravedad">
                        {SEVERITY.map((sv) => (
                          <button key={sv.id} type="button" className={r.severity === sv.id ? "is-active" : ""} aria-pressed={r.severity === sv.id} onClick={() => update(i, { severity: sv.id })}>
                            {sv.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {marked === total && total > 0 && !failed && <p className="doc-alert doc-alert--ok"><Icon svg={Check} /> Checklist completa</p>}
      {failed > 0 && (
        <p className="doc-alert doc-alert--warning">
          {target ? "Al guardar, cada fallo quedará como incidencia del avión (y en su pieza del modelo 3D)." : "Elige el avión en Volar o asigna la checklist a un avión para que los fallos se conviertan en incidencias."}
        </p>
      )}
      <div className="form-actions">
        <button type="button" className="btn btn--primary" disabled={!marked || save.state.status === "loading" || saved !== null} onClick={submit}>
          {saved ? <><Icon svg={Check} /> Guardado</> : save.state.status === "loading" ? "Guardando…" : "Guardar resultado"}
        </button>
      </div>
      <FormStatus state={save.state} />
    </div>
  );
}
