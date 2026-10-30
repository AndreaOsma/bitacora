import { Mascot } from "../vendor/learn-game";
import { api, type Doc, type LearnGame, type Requirement, type Stats, type TheorySubject } from "../api";
import { GoNoGo } from "../components/GoNoGo";
import { MonthlyChart } from "../components/MonthlyChart";
import { fmtDate, fmtMetric, hhmm } from "../format";
import type { Navigate } from "../router";
import { Card, ErrorBox, Loading, ProgressBar, useLoad, useUiMode } from "../ui";
import { Flame, Hourglass, Icon, OctagonAlert, PartyPopper, Plane } from "../vendor/icons";

type DashData = { stats: Stats; reqs: Requirement[]; docs: Doc[]; subjects: TheorySubject[]; game: LearnGame | null };

function licenseProgress(reqs: Requirement[]): number {
  const lic = reqs.filter((r) => r.group === "license");
  if (!lic.length) return 0;
  const sum = lic.reduce((acc, r) => {
    if (r.metric === "manual") return acc + (r.done ? 1 : 0);
    return acc + (r.target > 0 ? Math.min(1, r.current / r.target) : 1);
  }, 0);
  return sum / lic.length;
}

export function Dashboard({ navigate }: { navigate: Navigate }) {
  const mode = useUiMode();
  const { data, error, loading, reload } = useLoad<DashData>(async () => {
    const [stats, reqs, docs, subjects, game] = await Promise.all([
      api.stats(),
      api.requirements.list(),
      api.documents.list(),
      api.theory.subjects(),
      api.learn.game().catch(() => null),
    ]);
    return { stats, reqs, docs, subjects, game };
  });

  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorBox message={error ?? "Sin datos"} onRetry={reload} />;

  const { stats, reqs, docs, subjects, game } = data;
  const m = stats.metrics;
  const pct = licenseProgress(reqs);
  const pending = reqs.filter((r) => r.group === "license" && !r.done);
  const alerts = docs.filter((d) => d.status === "warning" || d.status === "expired");
  const due = subjects.reduce((a, s) => a + s.due_count, 0);
  const totalQuestions = subjects.reduce((a, s) => a + s.question_count, 0);
  const R = 52;
  const C = 2 * Math.PI * R;

  return (
    <div className="page dashboard">
      {/* Cada vista con su <h1> (el resto lo llevan en PageHeader); aquí sin cambiar el diseño. */}
      <h1 className="sr-only">Bitácora: inicio</h1>
      {game && totalQuestions > 0 && (
        <section className="learn-strip" aria-label="Teoría">
          <span className={`learn-strip__streak${game.streak ? " is-on" : ""}`} title="Días de racha">
            <Icon svg={Flame} /> {game.streak}
          </span>
          <span className="learn-strip__goal" title="XP de hoy">
            <ProgressBar value={Math.min(game.today_xp, game.goal)} max={game.goal} label="Meta diaria de XP" />
            <span className="small muted">
              {game.today_xp}/{game.goal} XP
            </span>
          </span>
          <a className="btn btn--ghost btn--sm" href="/teoria" onClick={(e) => (e.preventDefault(), navigate({ name: "theory" }))}>
            <Mascot kind="oso" mood="happy" size={22} /> {due ? `Repasar ${due}` : "Seguir el camino"}
          </a>
        </section>
      )}
      <section className="hero card">
        <div className="hero__ring" aria-label={`Progreso hacia la licencia: ${Math.round(pct * 100)}%`} role="img">
          <svg viewBox="0 0 120 120" aria-hidden>
            <circle cx="60" cy="60" r={R} className="hero__ring-track" />
            <circle
              cx="60"
              cy="60"
              r={R}
              className="hero__ring-fill"
              strokeDasharray={C}
              strokeDashoffset={C * (1 - pct)}
              transform="rotate(-90 60 60)"
            />
          </svg>
          <div className="hero__ring-label">
            <strong>{Math.round(pct * 100)}%</strong>
            <span>licencia</span>
          </div>
        </div>
        <div className="hero__body">
          <p className="hero__kicker muted">Horas totales</p>
          <p className="hero__number">{hhmm(m.total_minutes ?? 0)}</p>
          <p className="muted">
            {stats.flight_count} vuelos · {m.landings ?? 0} aterrizajes
            {stats.days_since_last_flight !== null && <> · último hace {stats.days_since_last_flight} d</>}
          </p>
          {stats.forecast && stats.forecast.remaining_minutes > 0 && (
            <p className="hero__forecast">
              {stats.forecast.eta_date ? (
                <>
                  A tu ritmo ({hhmm(stats.forecast.pace_minutes_per_week)} h/semana) completas las {hhmm(stats.forecast.target_minutes)} h de
                  instrucción hacia el <strong>{fmtDate(stats.forecast.eta_date)}</strong>.
                </>
              ) : (
                <>Te faltan {hhmm(stats.forecast.remaining_minutes)} h de instrucción. Vuela para estimar la fecha.</>
              )}
            </p>
          )}
          <div className="toolbar">
            <button type="button" className="btn btn--primary" onClick={() => navigate({ name: "airfield" })}>
              <Icon svg={Plane} />︎ Volar ahora
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => navigate({ name: "flight-new" })}>
              + Apuntar vuelo
            </button>
          </div>
        </div>
      </section>

      <GoNoGo compact onOpen={() => navigate({ name: "preflight" })} />

      <div className="stat-row">
        <div className="stat">
          <span className="stat__label">Doble mando</span>
          <span className="stat__value">{hhmm(m.dual_minutes ?? 0)}</span>
        </div>
        <div className="stat">
          <span className="stat__label">Solo</span>
          <span className="stat__value">{hhmm(m.solo_minutes ?? 0)}</span>
        </div>
        <div className="stat">
          <span className="stat__label">Al mando</span>
          <span className="stat__value">{hhmm(m.pic_minutes ?? 0)}</span>
        </div>
        {mode === "detailed" && (
          <>
            <div className="stat">
              <span className="stat__label">Travesía</span>
              <span className="stat__value">{hhmm(m.xc_minutes ?? 0)}</span>
            </div>
            <div className="stat">
              <span className="stat__label">Aeródromos</span>
              <span className="stat__value">{stats.aerodromes_visited}</span>
            </div>
          </>
        )}
      </div>

      <div className="grid-2">
        <Card
          title="Lo que te falta"
          actions={
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate({ name: "progress" })}>
              Ver todo
            </button>
          }
        >
          {pending.length === 0 ? (
            <p><Icon svg={PartyPopper} /> Todos los requisitos de la licencia están cumplidos.</p>
          ) : (
            <ul className="req-list">
              {pending.slice(0, mode === "detailed" ? 9 : 4).map((r) => (
                <li key={r.id}>
                  <div className="req-list__row">
                    <span>{r.label}</span>
                    {r.metric !== "manual" && (
                      <span className="muted num">
                        {fmtMetric(r.metric, r.current)} / {fmtMetric(r.metric, r.target)}
                      </span>
                    )}
                  </div>
                  {r.metric !== "manual" && <ProgressBar value={r.current} max={r.target} label={r.label} />}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="stack">
          <Card title="Teoría">
            {totalQuestions === 0 ? (
              <p className="muted">Aún no hay preguntas. Añádelas o impórtalas en Teoría.</p>
            ) : (
              <p>
                <strong>{due}</strong> {due === 1 ? "pregunta" : "preguntas"} para repasar hoy (de {totalQuestions}).
              </p>
            )}
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate({ name: "theory" })}>
              {due > 0 ? "Repasar ahora" : "Ir a teoría"}
            </button>
          </Card>
          <Card title="Documentos">
            {alerts.length === 0 ? (
              <p className="muted">{docs.length ? "Todo en vigor." : "Añade tu médico, radiofonista, seguro…"}</p>
            ) : (
              <ul className="plain-list">
                {alerts.map((d) => (
                  <li key={d.id} className={`doc-alert doc-alert--${d.status}`}>
                    <Icon svg={d.status === "expired" ? OctagonAlert : Hourglass} /> {d.title}:{" "}
                    {d.status === "expired" ? "caducado" : `caduca en ${d.days_left} días`} ({fmtDate(d.expires_on)})
                  </li>
                ))}
              </ul>
            )}
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate({ name: "documents" })}>
              Gestionar
            </button>
          </Card>
        </div>
      </div>

      <Card title="Horas por mes">
        <MonthlyChart data={stats.by_month} />
      </Card>

      {mode === "detailed" && stats.by_aircraft.length > 0 && (
        <Card title="Por aeronave">
          <ul className="plain-list">
            {stats.by_aircraft.map((a) => (
              <li key={a.registration} className="req-list__row">
                <span>{a.registration}</span>
                <span className="num">{hhmm(a.minutes)}</span>
              </li>
            ))}
          </ul>
          {stats.longest_flight && (
            <p className="muted">
              Vuelo más largo: {hhmm(stats.longest_flight.minutes)} el {fmtDate(stats.longest_flight.date)}
            </p>
          )}
        </Card>
      )}
    </div>
  );
}
