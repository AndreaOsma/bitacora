import { useState } from "react";
import { api, downloadUrl, type Doc, type DocIn, type DocKind } from "../api";
import { DOC_KIND_LABEL, fmtDate } from "../format";
import { ConfirmDelete, Empty, ErrorBox, Field, FormStatus, Loading, Modal, PageHeader, useLoad, useSubmit, useUiMode } from "../ui";
import { Ban, Check, FileText, Hourglass, Icon, IdCard, NotebookPen, Plane, Radio, School, Shield, Stethoscope } from "../vendor/icons";

const KIND_ICON: Record<DocKind, string> = {
  medical: Stethoscope,
  license: IdCard,
  radio: Radio,
  theory_exam: NotebookPen,
  insurance: Shield,
  aircraft: Plane,
  school: School,
  other: FileText,
};

export function Documents() {
  const mode = useUiMode();
  const docs = useLoad(() => api.documents.list(), []);
  const [editing, setEditing] = useState<Doc | "new" | null>(null);

  return (
    <div className="page">
      <PageHeader
        title="Documentos"
        subtitle="Caducidades de todo lo que tienes que llevar en regla."
        actions={
          <>
            <a className="btn btn--ghost btn--sm" href={downloadUrl("/documents/calendar.ics")}>
              Añadir al calendario
            </a>
            <button type="button" className="btn btn--primary" onClick={() => setEditing("new")}>
              + Documento
            </button>
          </>
        }
      />
      {docs.loading && !docs.data && <Loading />}
      {docs.error && <ErrorBox message={docs.error} onRetry={docs.reload} />}
      {docs.data?.length === 0 && (
        <Empty icon={IdCard} title="Nada registrado aún">
          Empieza por el certificado médico (requisitos LAPL), la autorización de alumno de tu escuela y el seguro.
        </Empty>
      )}
      <ul className="doc-grid">
        {docs.data?.map((d) => (
          <li key={d.id}>
            <button type="button" className={`card doc-card doc-card--${d.status}`} onClick={() => setEditing(d)}>
              <span className="doc-card__icon" aria-hidden>
                <Icon svg={KIND_ICON[d.kind]} />
              </span>
              <span className="doc-card__body">
                <strong>{d.title}</strong>
                <span className="muted small">
                  {DOC_KIND_LABEL[d.kind]}
                  {mode === "detailed" && d.number && ` · ${d.number}`}
                </span>
              </span>
              <span className="doc-card__status">
                {d.status === "none" && <span className="muted small">Sin caducidad</span>}
                {d.status === "ok" && <span className="small"><Icon svg={Check} /> hasta {fmtDate(d.expires_on)}</span>}
                {d.status === "warning" && <span className="small text-warn"><Icon svg={Hourglass} /> {d.days_left} días</span>}
                {d.status === "expired" && <span className="small text-crit"><Icon svg={Ban} /> caducado</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Modal open={editing !== null} title={editing === "new" ? "Nuevo documento" : "Editar documento"} onClose={() => setEditing(null)}>
        {editing !== null && (
          <DocForm
            doc={editing === "new" ? null : editing}
            onDone={() => {
              setEditing(null);
              void docs.reload();
            }}
          />
        )}
      </Modal>
    </div>
  );
}

function DocForm({ doc, onDone }: { doc: Doc | null; onDone: () => void }) {
  const [form, setForm] = useState<DocIn>(doc ?? { kind: "medical", title: "", number: "", issued_on: null, expires_on: null, notes: "", aircraft_id: null });
  const { state, run } = useSubmit();
  const aircraft = useLoad(() => api.aircraft.list(), []);
  const set = <K extends keyof DocIn>(k: K, v: DocIn[K]) => setForm({ ...form, [k]: v });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run(() => (doc ? api.documents.update(doc.id, form) : api.documents.create(form)));
    if (ok) onDone();
  };

  return (
    <form className="form" onSubmit={submit}>
      <div className="form-grid">
        <Field label="Tipo">
          {(id) => (
            <select
              id={id}
              value={form.kind}
              onChange={(e) => {
                const kind = e.target.value as DocKind;
                setForm({ ...form, kind, title: form.title || DOC_KIND_LABEL[kind] });
              }}
            >
              {(Object.keys(DOC_KIND_LABEL) as DocKind[]).map((k) => (
                <option key={k} value={k}>
                  {DOC_KIND_LABEL[k]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Nombre">{(id) => <input id={id} required value={form.title} onChange={(e) => set("title", e.target.value)} />}</Field>
        <Field label="Número">{(id) => <input id={id} value={form.number} onChange={(e) => set("number", e.target.value)} />}</Field>
        <Field label="Expedido">{(id) => <input id={id} type="date" value={form.issued_on ?? ""} onChange={(e) => set("issued_on", e.target.value || null)} />}</Field>
        <Field label="Aeronave" hint="Si es un documento del avión (seguro, certificado…)">
          {(id) => (
            <select id={id} value={form.aircraft_id ?? ""} onChange={(e) => set("aircraft_id", e.target.value ? Number(e.target.value) : null)}>
              <option value="">— (mío, no de un avión)</option>
              {aircraft.data?.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.registration}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Caduca">{(id) => <input id={id} type="date" value={form.expires_on ?? ""} onChange={(e) => set("expires_on", e.target.value || null)} />}</Field>
      </div>
      <Field label="Notas">{(id) => <textarea id={id} rows={3} value={form.notes} onChange={(e) => set("notes", e.target.value)} />}</Field>
      <div className="form-actions">
        {doc && <ConfirmDelete onConfirm={() => run(() => api.documents.remove(doc.id), "Borrado").then(onDone)} />}
        <button type="submit" className="btn btn--primary" disabled={state.status === "loading"}>
          Guardar
        </button>
      </div>
      <FormStatus state={state} />
    </form>
  );
}
