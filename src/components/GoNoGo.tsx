import { api, type GoStatus } from "../api";
import { Card, ErrorBox, Loading, useLoad } from "../ui";
import { CircleCheck, CircleDashed, Icon, OctagonAlert, TriangleAlert } from "../vendor/icons";

const STATUS: Record<GoStatus, { icon: string; title: string }> = {
  go: { icon: CircleCheck, title: "Dentro de tus mínimos" },
  marginal: { icon: TriangleAlert, title: "Marginal: cerca de tus límites" },
  nogo: { icon: OctagonAlert, title: "Fuera de tus mínimos" },
  unknown: { icon: CircleDashed, title: "Sin datos suficientes" },
};

/** Semáforo de mínimos personales para el aeródromo base. `compact` = tarjeta del panel. */
export function GoNoGo({ compact = false, onOpen }: { compact?: boolean; onOpen?: () => void }) {
  const { data, error, loading, reload } = useLoad(() => api.goNoGo(), []);

  if (loading && !data) return compact ? null : <Loading />;
  if (error) {
    if (compact) return null; // sin base/estación aún: no ensuciar el panel
    return <ErrorBox message={error} onRetry={reload} />;
  }
  if (!data) return null;
  const s = STATUS[data.status];
  const shown = compact ? data.checks.filter((c) => c.status !== "go").slice(0, 3) : data.checks;

  return (
    <Card
      className={`go-card go-card--${data.status}`}
      title={
        <span className="go-card__title">
          <Icon svg={s.icon} /> {compact ? "¿Vuelo hoy?" : s.title}
        </span>
      }
      actions={
        compact && onOpen ? (
          <button type="button" className="btn btn--ghost btn--sm" onClick={onOpen}>
            Detalle
          </button>
        ) : (
          <button type="button" className="btn btn--ghost btn--sm" onClick={reload}>
            Actualizar
          </button>
        )
      }
    >
      <p className="go-card__summary">
        {compact && <strong>{s.title}. </strong>}
        {data.aerodrome.code ?? data.aerodrome.name} · METAR {data.weather.station}
        {data.runway !== null && ` · pista ${String(data.runway).padStart(2, "0")}`}
      </p>
      {shown.length > 0 && (
        <ul className="go-checks">
          {shown.map((c) => (
            <li key={c.key} className={`go-check go-check--${c.status}`}>
              <span className="go-check__label">
                <Icon svg={STATUS[c.status].icon} /> {c.label}
              </span>
              <span className="go-check__detail">{c.detail}</span>
            </li>
          ))}
        </ul>
      )}
      {!compact && data.weather.metar && <p className="mono wx__raw">{data.weather.metar}</p>}
      {!compact && data.weather.taf && <p className="mono wx__raw">{data.weather.taf}</p>}
      {!compact && (
        <p className="muted small">
          Compara solo el METAR actual con los mínimos que has puesto en Ajustes. Revisa también el TAF, AEMET y los NOTAM: la
          decisión es tuya y de tu instructor.
        </p>
      )}
    </Card>
  );
}
