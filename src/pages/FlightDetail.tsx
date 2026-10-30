import { useMemo, useRef, useState } from "react";
import { ENGINE_PARAMS } from "../lib/engineParams";
import { api, type Flight, type SyllabusItem, type TrackPoint } from "../api";
import { AltitudeProfile } from "../components/AltitudeProfile";
import { FlightMap, type MapMarker } from "../components/FlightMap";
import { SignaturePad } from "../components/SignaturePad";
import { fmtDate, hhmm, LEVEL_LABEL, ROLE_LABEL } from "../format";
import type { Navigate } from "../router";
import { Card, ConfirmDelete, ErrorBox, FormStatus, Loading, Modal, PageHeader, useLoad, useSubmit } from "../ui";
import { acLabel, adLabel, loadRefs, toFlightIn, type Refs } from "./Flights";
import { Check, Icon, Signature, TriangleAlert, X } from "../vendor/icons";

type Data = { flight: Flight; refs: Refs; syllabus: SyllabusItem[]; track: TrackPoint[] | null };

export function FlightDetail({ navigate, flightId, dark }: { navigate: Navigate; flightId: number; dark: boolean }) {
  const { data, error, loading, reload, setData } = useLoad<Data>(async () => {
    const [flight, refs, syllabus] = await Promise.all([api.flights.get(flightId), loadRefs(), api.syllabus.list()]);
    const track = flight.has_track ? (await api.flights.track(flightId)).points : null;
    return { flight, refs, syllabus, track };
  }, [flightId]);
  const fileRef = useRef<HTMLInputElement>(null);
  const trackSubmit = useSubmit();
  const deleteSubmit = useSubmit();
  const signSubmit = useSubmit();
  const [signing, setSigning] = useState(false);

  const markers = useMemo<MapMarker[]>(() => {
    if (!data) return [];
    return [data.flight.departure_id, data.flight.arrival_id]
      .map((id) => data.refs.aerodromes.find((a) => a.id === id))
      .filter((a): a is NonNullable<typeof a> => Boolean(a && a.lat !== null && a.lon !== null))
      .map((a) => ({ id: a.id, lat: a.lat!, lon: a.lon!, label: a.code || a.name, home: a.is_home }));
  }, [data]);

  const tracks = useMemo(
    () => (data?.track ? [{ id: data.flight.id, role: data.flight.role, points: data.track }] : []),
    [data]
  );

  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorBox message={error ?? "Sin datos"} onRetry={reload} />;
  const { flight: f, refs, syllabus } = data;

  const onUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const updated = await trackSubmit.run(() => api.flights.uploadTrack(f.id, file), "Track importado");
    if (updated) {
      const track = (await api.flights.track(f.id)).points;
      setData({ ...data, flight: updated, track });
    }
  };

  const removeTrack = async () => {
    const updated = await trackSubmit.run(() => api.flights.deleteTrack(f.id), "Track eliminado");
    if (updated) setData({ ...data, flight: updated, track: null });
  };

  const saveSignature = async (png: string) => {
    const updated = await signSubmit.run(() => api.flights.update(f.id, { ...toFlightIn(f), instructor_signature: png }), "Firmado");
    if (updated) {
      setData({ ...data, flight: updated });
      setSigning(false);
    }
  };

  const removeSignature = async () => {
    const updated = await signSubmit.run(() => api.flights.update(f.id, { ...toFlightIn(f), instructor_signed: false, instructor_signature: "" }), "Firma eliminada");
    if (updated) setData({ ...data, flight: updated });
  };

  const removeFlight = async () => {
    const ok = await deleteSubmit.run(() => api.flights.remove(f.id).then(() => true), "Vuelo borrado");
    if (ok) navigate({ name: "flights" });
  };

  return (
    <div className="page">
      <PageHeader
        title={`${adLabel(refs, f.departure_id)} → ${adLabel(refs, f.arrival_id)}`}
        subtitle={`${fmtDate(f.date)} · ${acLabel(refs, f.aircraft_id)}`}
        actions={
          <>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate({ name: "flights" })}>
              ← Vuelos
            </button>
            <button type="button" className="btn btn--primary btn--sm" onClick={() => navigate({ name: "flight-edit", id: f.id })}>
              Editar
            </button>
          </>
        }
      />

      <div className="stat-row">
        <div className="stat">
          <span className="stat__label">Tiempo</span>
          <span className="stat__value">{hhmm(f.duration_min)}</span>
        </div>
        <div className="stat">
          <span className="stat__label">Función</span>
          <span className="stat__value stat__value--sm">
            <span className={`role-chip role-chip--${f.role}`}>{ROLE_LABEL[f.role]}</span>
          </span>
        </div>
        <div className="stat">
          <span className="stat__label">Aterrizajes</span>
          <span className="stat__value">{f.landings}</span>
        </div>
        {f.charged_eur !== null && (
          <div className="stat">
            <span className="stat__label">Coste</span>
            <span className="stat__value stat__value--sm">{f.charged_eur.toLocaleString("es-ES", { style: "currency", currency: "EUR" })}</span>
          </div>
        )}
        {f.track_distance_km !== null && (
          <div className="stat">
            <span className="stat__label">Distancia</span>
            <span className="stat__value">{f.track_distance_km} km</span>
          </div>
        )}
      </div>

      <div className="grid-2">
        <Card title="Datos">
          <dl className="dl">
            <dt>Calzos</dt>
            <dd>
              {f.off_block ?? "—"} → {f.on_block ?? "—"}
            </dd>
            <dt>Despegue / aterrizaje</dt>
            <dd>
              {f.takeoff ?? "—"} → {f.landing ?? "—"}
            </dd>
            <dt>Travesía</dt>
            <dd>{f.cross_country ? "Sí" : "No"}</dd>
            {f.role !== "pic" && (
              <>
                <dt>Instructor</dt>
                <dd>
                  {f.instructor || "—"} {f.instructor_signed ? <>· <Icon svg={Signature} /> firmado</> : "· pendiente de firma"}
                </dd>
              </>
            )}
            {f.track_max_alt_m !== null && (
              <>
                <dt>Altitud máx. (GPS)</dt>
                <dd>{Math.round(f.track_max_alt_m * 3.28084)} ft</dd>
              </>
            )}
            <dt>Observaciones</dt>
            <dd>{f.remarks || "—"}</dd>
          </dl>
        </Card>
        <Card title="Ejercicios">
          {f.exercises.length === 0 ? (
            <p className="muted">Sin ejercicios marcados.</p>
          ) : (
            <ul className="plain-list">
              {f.exercises.map((ex) => {
                const item = syllabus.find((s) => s.id === ex.item_id);
                return (
                  <li key={ex.item_id} className="req-list__row">
                    <span>
                      <span className="muted">{item?.code}</span> {item?.title}
                    </span>
                    <span className={`level level--${ex.level}`}>{LEVEL_LABEL[ex.level]}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {f.role !== "pic" && (
        <Card
          title="Firma del instructor"
          actions={
            f.has_signature ? (
              <ConfirmDelete onConfirm={removeSignature} label="Quitar firma" />
            ) : (
              <button type="button" className="btn btn--primary btn--sm" onClick={() => setSigning(true)}>
                <Icon svg={Signature} /> Firmar ahora
              </button>
            )
          }
        >
          {f.instructor_signature ? (
            <figure className="signature-view">
              <img src={f.instructor_signature} alt={`Firma de ${f.instructor || "el instructor"}`} />
              <figcaption className="muted small">
                {f.instructor || "Instructor"} · {f.signed_at ? new Date(f.signed_at + "Z").toLocaleString("es-ES") : ""}
              </figcaption>
            </figure>
          ) : (
            <p className="muted">{f.instructor_signed ? "Marcado como firmado en papel." : "Pendiente de firma."}</p>
          )}
          <FormStatus state={signSubmit.state} />
        </Card>
      )}

      {f.engine_data && <EngineReadings flight={f} />}

      <FlightRuns flightId={f.id} />

      {f.lesson_notes && (
        <Card title="Qué aprendí">
          <p className="prewrap">{f.lesson_notes}</p>
        </Card>
      )}

      <Card
        title="Track"
        actions={
          <>
            <input ref={fileRef} type="file" accept=".gpx,.igc" hidden onChange={onUpload} aria-label="Subir track GPX o IGC" />
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => fileRef.current?.click()} disabled={trackSubmit.state.status === "loading"}>
              {f.has_track ? "Reemplazar GPX/IGC" : "Subir GPX/IGC"}
            </button>
            {f.has_track && <ConfirmDelete onConfirm={removeTrack} label="Quitar" />}
          </>
        }
      >
        <FormStatus state={trackSubmit.state} />
        {tracks.length || markers.length ? (
          <>
            <FlightMap tracks={tracks} markers={markers} dark={dark} height="340px" />
            {data.track && <AltitudeProfile points={data.track} />}
          </>
        ) : (
          <p className="muted">Sube el GPX de tu app de navegación o el IGC del registrador para verlo en el mapa.</p>
        )}
      </Card>

      <Modal open={signing} title="Firma del instructor" onClose={() => setSigning(false)}>
        {signing && <SignaturePad onSave={saveSignature} onCancel={() => setSigning(false)} busy={signSubmit.state.status === "loading"} />}
      </Modal>

      <div className="danger-zone">
        <ConfirmDelete onConfirm={removeFlight} label="Borrar vuelo" />
        <FormStatus state={deleteSubmit.state} />
      </div>
    </div>
  );
}

/** Checklists pasadas durante este vuelo (desde Volar), con sus fallos. */
function FlightRuns({ flightId }: { flightId: number }) {
  const runs = useLoad(() => api.mechanics.runs({ flightId }), [flightId]);
  if (!runs.data?.length) return null;
  return (
    <Card title="Checklists de este vuelo">
      <ul className="plain-list">
        {runs.data.map((r) => (
          <li key={r.id} className={`run-result run-result--${r.failed ? "fail" : "ok"}`}>
            <span>
              <Icon svg={r.failed ? TriangleAlert : Check} /> <strong>{r.checklist_name}</strong>{" "}
              <span className="muted small">{r.failed ? `${r.failed} fallo${r.failed > 1 ? "s" : ""}` : "todo OK"}</span>
            </span>
            {r.results
              .filter((x) => x.ok === false)
              .map((x, i) => (
                <span key={i} className="small">
                  <Icon svg={X} /> {x.label}
                  {x.note && ` — ${x.note}`}
                </span>
              ))}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Lecturas de motor del vuelo y, si alguna se sale de los límites del manual, crear la
 * incidencia con un toque. */
function EngineReadings({ flight }: { flight: Flight }) {
  const create = useSubmit();
  const [created, setCreated] = useState<Set<string>>(new Set());
  const values = flight.engine_data ?? {};
  const diff = values.drop_a !== undefined && values.drop_b !== undefined ? Math.abs(values.drop_a - values.drop_b) : null;
  const report = async (param: string, text: string) => {
    if (!flight.aircraft_id) return;
    const ok = await create.run(
      () =>
        api.mechanics.createSquawk({
          aircraft_id: flight.aircraft_id!,
          reported_on: flight.date,
          description: `Motor: ${text}`,
          severity: "limiting",
          resolved_on: null,
          resolution: "",
          component: param.startsWith("drop") || param === "runup_rpm" ? "engine.ignition" : param.startsWith("oil") ? "engine.oil" : param === "cht" ? "engine.cooling" : "engine",
        }),
      "Incidencia creada en Mecánica"
    );
    if (ok) setCreated((prev) => new Set(prev).add(param));
  };
  return (
    <Card title="Motor">
      <dl className="dl">
        {ENGINE_PARAMS.filter((p) => values[p.key] !== undefined).map((p) => (
          <div key={p.key} className="dl__row">
            <dt>{p.label}</dt>
            <dd>
              {values[p.key]} {p.unit}
            </dd>
          </div>
        ))}
        {diff !== null && (
          <div className="dl__row">
            <dt>Diferencia entre circuitos</dt>
            <dd>{diff} rpm</dd>
          </div>
        )}
      </dl>
      {flight.engine_alerts.length > 0 && (
        <ul className="plain-list trend-alerts">
          {flight.engine_alerts.map((a) => (
            <li key={a.param + a.text} className="doc-alert doc-alert--warning engine-alert">
              <span><Icon svg={TriangleAlert} /> {a.text}</span>
              {flight.aircraft_id && (
                <button type="button" className="btn btn--ghost btn--sm" disabled={created.has(a.param)} onClick={() => report(a.param, a.text)}>
                  {created.has(a.param) ? <><Icon svg={Check} /> Creada</> : "Crear incidencia"}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <FormStatus state={create.state} />
    </Card>
  );
}
