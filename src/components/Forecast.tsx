import { useState } from "react";
import { api, type ForecastDay, type ForecastHour, type GoStatus } from "../api";
import { Card, Empty, ErrorBox, Loading, useLoad, useUiMode } from "../ui";
import { Check, CircleCheck, CircleDashed, CloudSun, Icon, OctagonAlert, Plane, TriangleAlert } from "../vendor/icons";

const ICON: Record<GoStatus, string> = { go: CircleCheck, marginal: TriangleAlert, nogo: OctagonAlert, unknown: CircleDashed };
const NAME: Record<GoStatus, string> = { go: "Dentro de tus mínimos", marginal: "Marginal", nogo: "Fuera de tus mínimos", unknown: "Sin datos" };
const NOTAM_URL = "https://insignia.enaire.es/";
const AIS_URL = "https://ais.enaire.es/";

const dayLabel = (iso: string) => new Date(`${iso}T12:00`).toLocaleDateString("es-ES", { weekday: "short", day: "numeric" });
const dayLong = (iso: string) => new Date(`${iso}T12:00`).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
const kt = (v: number | null) => (v === null ? "sin datos" : `${Math.round(v)} kt`);

function HourRow({ h }: { h: ForecastHour }) {
  const wind = h.wind_kt === null ? "sin datos" : `${h.wind_dir === null ? "" : `${String(Math.round(h.wind_dir)).padStart(3, "0")}° `}${Math.round(h.wind_kt)}${h.gust_kt ? ` (rachas ${Math.round(h.gust_kt)})` : ""} kt`;
  const align =
    h.head_kt === null || h.cross_kt === null
      ? null
      : `${h.head_kt >= 0 ? "frontal" : "cola"} ${Math.round(Math.abs(h.head_kt))} kt · cruzado ${Math.round(h.cross_kt)} kt (pista ${String(h.runway).padStart(2, "0")})`;
  return (
    <li className={`go-check go-check--${h.status}`}>
      <span className="go-check__label">
        <Icon svg={ICON[h.status]} /> <span className="sr-only">{NAME[h.status]}. </span>
        {h.time}
      </span>
      <span className="go-check__detail">
        Viento {wind}
        {align && <> · {align}</>}
        <br />
        1000 ft: {kt(h.wind_1000_kt)} · 2500 ft: {kt(h.wind_2500_kt)}
        {h.wind_2500_dir !== null && ` de ${Math.round(h.wind_2500_dir)}°`}
        <br />
        Techo {h.ceiling_ft === null ? "sin techo" : `~${h.ceiling_ft} ft`} · visibilidad {h.visibility_m === null ? "sin datos" : `${Math.round(h.visibility_m)} m`}
        {h.status !== "go" && (
          <>
            <br />
            <strong>{h.reason}</strong>
          </>
        )}
      </span>
    </li>
  );
}

function DayDetail({ day, marked, onToggle, busy }: { day: ForecastDay; marked: boolean; onToggle: () => void; busy: boolean }) {
  const detailed = useUiMode() === "detailed";
  return (
    <div role="group" aria-label={dayLong(day.date)}>
      <p className="go-card__summary">
        <strong>{dayLong(day.date)}</strong> · orto {day.sunrise} · ocaso {day.sunset}
      </p>
      {day.slots.length === 0 ? (
        <p className="muted small">Sin franjas con luz y datos para este día.</p>
      ) : (
        <ul className="go-checks">
          {day.slots.map((s) => (
            <li key={s.key} className={`go-check go-check--${s.status}`}>
              <span className="go-check__label">
                <Icon svg={ICON[s.status]} /> <span className="sr-only">{NAME[s.status]}. </span>
                {s.label} <span className="muted small">{s.from}–{s.to}</span>
              </span>
              <span className="go-check__detail">{s.reason}</span>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="btn btn--ghost btn--sm" onClick={onToggle} disabled={busy} aria-pressed={marked}>
        {marked ? <><Icon svg={Check} /> Vuelo previsto (quitar)</> : "Marcar «vuelo previsto»"}
      </button>
      {detailed && day.hours.length > 0 && (
        <>
          <h3 className="small">Hora a hora</h3>
          <ul className="go-checks">
            {day.hours.map((h) => (
              <HourRow key={h.time} h={h} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** Previsión de los próximos 7 días para el aeródromo base, con tus mínimos. */
export function Forecast() {
  const { data, error, loading, reload } = useLoad(() => api.forecast(), []);
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [markError, setMarkError] = useState<string | null>(null);

  const toggle = async (day: string, marked: boolean) => {
    setBusy(true);
    setMarkError(null);
    try {
      await (marked ? api.unmarkFlightDay(day) : api.markFlightDay(day));
      await reload();
    } catch (e) {
      setMarkError(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setBusy(false);
    }
  };

  const actions = (
    <button type="button" className="btn btn--ghost btn--sm" onClick={reload}>
      Actualizar
    </button>
  );
  const day = data && (data.days.find((d) => d.date === picked) ?? data.days[0]);

  return (
    <Card title="Previsión 7 días" actions={actions}>
      {loading && !data && <Loading />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && data.days.length === 0 && <Empty icon={CloudSun} title="Sin datos de previsión">Vuelve a intentarlo más tarde.</Empty>}
      {data && day && (
        <>
          <div className="forecast-days" role="group" aria-label="Días">
            {data.days.map((d) => (
              <button
                key={d.date}
                type="button"
                className={`forecast-day forecast-day--${d.status}${d.date === day.date ? " is-active" : ""}`}
                aria-pressed={d.date === day.date}
                aria-label={`${dayLong(d.date)}: ${NAME[d.status]}${data.flight_days.includes(d.date) ? ", vuelo previsto" : ""}`}
                onClick={() => setPicked(d.date)}
              >
                <span>{dayLabel(d.date)}</span>
                <Icon svg={ICON[d.status]} />
                {data.flight_days.includes(d.date) ? <Icon svg={Plane} label="Vuelo previsto" /> : <span aria-hidden> </span>}
              </button>
            ))}
          </div>
          <p className="muted small">
            Previsión Open-Meteo para {data.aerodrome.code ?? data.aerodrome.name}, con tus mínimos. El día cuenta con su mejor franja; el techo es una estimación.
          </p>
          {markError && <ErrorBox message={markError} />}
          <DayDetail day={day} marked={data.flight_days.includes(day.date)} busy={busy} onToggle={() => toggle(day.date, data.flight_days.includes(day.date))} />
        </>
      )}
      <p className="muted small">
        NOTAM:{" "}
        <a href={NOTAM_URL} target="_blank" rel="noopener noreferrer">ENAIRE INSIGNIA</a> ·{" "}
        <a href={AIS_URL} target="_blank" rel="noopener noreferrer">AIS España</a>
      </p>
      <p className="muted small" role="note">
        <strong>La decisión de volar es siempre del instructor y del piloto.</strong> Esta previsión es solo una ayuda.
      </p>
    </Card>
  );
}
