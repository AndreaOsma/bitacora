import { useRef, useState } from "react";
import { api, downloadUrl, type Category, type Minimums, type Settings } from "../api";
import { CATEGORY_LABEL, hhmm, parseDuration } from "../format";
import { Card, ErrorBox, Field, FormStatus, Loading, PageHeader, useLoad, useSubmit } from "../ui";
import { Icon, TriangleAlert } from "../vendor/icons";

const MINIMUM_FIELDS: { key: keyof Minimums; label: string; unit: string }[] = [
  { key: "max_wind_kt", label: "Viento medio máx.", unit: "kt" },
  { key: "max_gust_kt", label: "Rachas máx.", unit: "kt" },
  { key: "max_gust_spread_kt", label: "Diferencia de rachas máx.", unit: "kt" },
  { key: "max_crosswind_kt", label: "Cruzado máx.", unit: "kt" },
  { key: "max_tailwind_kt", label: "Cola máx.", unit: "kt" },
  { key: "min_visibility_m", label: "Visibilidad mín.", unit: "m" },
  { key: "min_ceiling_ft", label: "Techo mín.", unit: "ft" },
];

export function SettingsPage() {
  const settings = useLoad(() => api.settings.get(), []);
  if (settings.loading && !settings.data) return <Loading />;
  if (settings.error || !settings.data) return <ErrorBox message={settings.error ?? "Sin datos"} onRetry={settings.reload} />;
  return <SettingsForm initial={settings.data} />;
}

function SettingsForm({ initial }: { initial: Settings }) {
  const [form, setForm] = useState(initial);
  const [carry, setCarry] = useState({
    dual: initial.carry_over.dual_minutes ? hhmm(initial.carry_over.dual_minutes) : "",
    solo: initial.carry_over.solo_minutes ? hhmm(initial.carry_over.solo_minutes) : "",
    pic: initial.carry_over.pic_minutes ? hhmm(initial.carry_over.pic_minutes) : "",
  });
  const { state, run } = useSubmit();
  const restore = useSubmit();
  const fileRef = useRef<HTMLInputElement>(null);

  const parsed = {
    dual: carry.dual ? parseDuration(carry.dual) : 0,
    solo: carry.solo ? parseDuration(carry.solo) : 0,
    pic: carry.pic ? parseDuration(carry.pic) : 0,
  };
  const carryInvalid = Object.values(parsed).some((v) => v === null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (carryInvalid) return;
    const payload: Settings = {
      ...form,
      carry_over: { ...form.carry_over, dual_minutes: parsed.dual!, solo_minutes: parsed.solo!, pic_minutes: parsed.pic! },
    };
    const saved = await run(() => api.settings.put(payload));
    if (saved) setForm(saved);
  };

  const onRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!window.confirm("Restaurar sustituye TODOS los datos actuales por los de la copia. ¿Seguir?")) return;
    const ok = await restore.run(() => api.settings.restore(file), "Copia restaurada");
    if (ok) window.setTimeout(() => window.location.reload(), 800);
  };

  return (
    <div className="page">
      <PageHeader title="Ajustes" />
      <form className="stack" onSubmit={submit}>
        <Card title="Piloto">
          <div className="form-grid">
            <Field label="Nombre">{(id) => <input id={id} value={form.pilot_name} onChange={(e) => setForm({ ...form, pilot_name: e.target.value })} />}</Field>
            <Field label="Categoría ULM">
              {(id) => (
                <select id={id} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as Category })}>
                  {(Object.keys(CATEGORY_LABEL) as Category[]).map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABEL[c]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Licencia expedida el" hint="Activa el seguimiento de vigencia">
              {(id) => <input id={id} type="date" value={form.license_issued_on ?? ""} onChange={(e) => setForm({ ...form, license_issued_on: e.target.value || null })} />}
            </Field>
            <Field label="Avisar de caducidades con (días)">
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={1}
                  max={365}
                  value={form.expiry_warning_days}
                  onChange={(e) => setForm({ ...form, expiry_warning_days: Number(e.target.value) || 45 })}
                />
              )}
            </Field>
          </div>
          {form.category === "DCG" && <p className="muted small">En pendular el mínimo de instrucción es 10 h: ajusta ese requisito en Progreso.</p>}
        </Card>

        <Card title="Teoría">
          <div className="form-grid">
            <Field label="Meta diaria de XP" hint="Cuánto quieres estudiar al día">
              {(id) => (
                <input id={id} type="number" min={5} max={1000} value={form.learn_daily_xp ?? 30}
                  onChange={(e) => setForm({ ...form, learn_daily_xp: Number(e.target.value) || 30 })} />
              )}
            </Field>
            <Field label="Sonidos de acierto y fallo">
              {(id) => <input id={id} type="checkbox" className="switch" checked={form.learn_sounds !== false} onChange={(e) => setForm({ ...form, learn_sounds: e.target.checked })} />}
            </Field>
          </div>
          <p className="muted small">Estudiar suma XP; volar mantiene la racha pero no suma: el juego no debe empujarte a volar.</p>
        </Card>

        <Card title="Mínimos personales">
          <p className="muted small">
            Tus límites para el semáforo "¿Vuelo hoy?". Pídeselos a tu instructor para la suelta y súbelos con la experiencia. Vacío = sin límite.
          </p>
          <div className="form-grid">
            {MINIMUM_FIELDS.map(({ key, label, unit }) => (
              <Field key={key} label={`${label} (${unit})`}>
                {(id) => (
                  <input
                    id={id}
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={form.minimums[key] ?? ""}
                    onChange={(e) =>
                      setForm({ ...form, minimums: { ...form.minimums, [key]: e.target.value === "" ? null : Number(e.target.value) } })
                    }
                  />
                )}
              </Field>
            ))}
          </div>
        </Card>

        <NotificationsCard form={form} setForm={setForm} />

        <Card title="Totales anteriores">
          <p className="muted small">Si ya llevas horas en un cuaderno en papel, ponlas aquí y se suman a todos los totales y requisitos.</p>
          <div className="form-grid">
            <Field label="Doble mando (h:mm)">{(id) => <input id={id} inputMode="decimal" placeholder="0:00" aria-invalid={parsed.dual === null} value={carry.dual} onChange={(e) => setCarry({ ...carry, dual: e.target.value })} />}</Field>
            <Field label="Solo (h:mm)">{(id) => <input id={id} inputMode="decimal" placeholder="0:00" aria-invalid={parsed.solo === null} value={carry.solo} onChange={(e) => setCarry({ ...carry, solo: e.target.value })} />}</Field>
            <Field label="Al mando (h:mm)">{(id) => <input id={id} inputMode="decimal" placeholder="0:00" aria-invalid={parsed.pic === null} value={carry.pic} onChange={(e) => setCarry({ ...carry, pic: e.target.value })} />}</Field>
            <Field label="Aterrizajes">
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={0}
                  value={form.carry_over.landings}
                  onChange={(e) => setForm({ ...form, carry_over: { ...form.carry_over, landings: Number(e.target.value) || 0 } })}
                />
              )}
            </Field>
          </div>
        </Card>

        <div className="form-actions">
          <button type="submit" className="btn btn--primary" disabled={carryInvalid || state.status === "loading"}>
            Guardar ajustes
          </button>
        </div>
        <FormStatus state={state} />
      </form>

      <Card title="Copia de seguridad">
        <p className="muted small">Todo (vuelos, tracks, preguntas, documentos…) en un único JSON.</p>
        <div className="toolbar">
          <a className="btn btn--ghost btn--sm" href={downloadUrl("/backup")}>
            Descargar copia
          </a>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={onRestore} aria-label="Restaurar copia" />
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => fileRef.current?.click()} disabled={restore.state.status === "loading"}>
            Restaurar…
          </button>
        </div>
        <FormStatus state={restore.state} />
      </Card>
    </div>
  );
}

function NotificationsCard({ form, setForm }: { form: Settings; setForm: (s: Settings) => void }) {
  const status = useLoad(() => api.notifications.status(), []);
  const preview = useLoad(() => api.notifications.preview(), []);
  const test = useSubmit();
  const saveToken = useSubmit();
  const [token, setToken] = useState("");
  const n = form.notifications;
  const st = status.data;
  const storeToken = async (value: string, message: string) => {
    await saveToken.run(() => api.notifications.setToken(value), message);
    setToken("");
    status.reload();
  };
  const set = (patch: Partial<Settings["notifications"]>) => setForm({ ...form, notifications: { ...n, ...patch } });

  return (
    <Card title="Avisos por ntfy">
      {st && !st.configured && !n.server && (
        <p className="doc-alert doc-alert--warning" role="status">
          <Icon svg={TriangleAlert} /> Pon abajo tu servidor de ntfy (por ejemplo https://ntfy.sh) para recibir los avisos.
        </p>
      )}
      <p className="muted small">
        Un resumen al día con lo que importa: caducidades, días sin volar, preguntas pendientes y vigencia. Suscríbete en la app de ntfy al
        topic <code>{n.topic}</code>
        {st?.server ? (
          <>
            {" "}
            de <code>{st.server.replace(/^https?:\/\//, "")}</code>
          </>
        ) : (
          st?.installation_default && " del servidor de esta instalación"
        )}
        . En un servidor público como ntfy.sh, usa un topic difícil de adivinar.
      </p>
      <div className="form-grid">
        <Field
          label="Servidor ntfy"
          hint={st?.installation_default ? "Vacío: el de esta instalación." : "Por ejemplo https://ntfy.sh o el tuyo."}
          wide
        >
          {(id) => (
            <input
              id={id}
              type="url"
              inputMode="url"
              autoComplete="off"
              placeholder="https://ntfy.sh"
              pattern="https?://.+"
              value={n.server}
              onChange={(e) => set({ server: e.target.value.trim() })}
            />
          )}
        </Field>
        <Field
          label="Token de acceso (opcional)"
          hint={st?.has_token ? "Guardado. Escribe otro para cambiarlo. Solo se usa con tu servidor." : "Un token «tk_…» o «usuario:contraseña». Solo se usa con tu servidor."}
          wide
        >
          {(id) => (
            <div className="toolbar">
              <input id={id} type="password" autoComplete="off" spellCheck={false} placeholder={st?.has_token ? "••••••••" : "tk_…"} value={token} onChange={(e) => setToken(e.target.value)} />
              <button type="button" className="btn btn--ghost btn--sm" disabled={!token.trim() || saveToken.state.status === "loading"} onClick={() => storeToken(token.trim(), "Token guardado")}>
                Guardar token
              </button>
              {st?.has_token && (
                <button type="button" className="btn btn--ghost btn--sm" disabled={saveToken.state.status === "loading"} onClick={() => storeToken("", "Token quitado")}>
                  Quitar
                </button>
              )}
            </div>
          )}
        </Field>
        <label className="check">
          <input type="checkbox" checked={n.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
          Activar resumen diario
        </label>
        <Field label="Topic">{(id) => <input id={id} pattern="[A-Za-z0-9_-]{1,64}" value={n.topic} onChange={(e) => set({ topic: e.target.value })} />}</Field>
        <Field label="Hora del aviso">
          {(id) => (
            <select id={id} value={n.hour} onChange={(e) => set({ hour: Number(e.target.value) })}>
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, "0")}:00
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Avisar si llevo sin volar (días)">
          {(id) => <input id={id} type="number" min={1} max={365} value={n.inactivity_days} onChange={(e) => set({ inactivity_days: Number(e.target.value) || 14 })} />}
        </Field>
      </div>
      {preview.data && (
        <div className="digest-preview">
          <p className="small muted">Si se enviara ahora:</p>
          {preview.data.lines.length ? (
            <ul className="plain-list small">
              {preview.data.lines.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          ) : (
            <p className="small">Nada pendiente hoy: no se enviaría aviso.</p>
          )}
        </div>
      )}
      <div className="toolbar">
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          disabled={!status.data?.configured || test.state.status === "loading"}
          onClick={() => test.run(() => api.notifications.test(), "Enviado: mira el móvil")}
        >
          Enviar prueba
        </button>
        <span className="muted small">Guarda los ajustes antes de probar un servidor o un topic nuevo.</span>
      </div>
      <FormStatus state={saveToken.state} />
      <FormStatus state={test.state} />
    </Card>
  );
}
