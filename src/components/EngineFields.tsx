import { ENGINE_PARAMS } from "../lib/engineParams";
import { Field } from "../ui";

/** Lecturas de motor opcionales (prueba de motor y vuelo). Todo vacío = no se guarda nada. */
export function EngineFields({ values, onChange }: { values: Record<string, string>; onChange: (v: Record<string, string>) => void }) {
  const groups: { id: "runup" | "flight"; title: string }[] = [
    { id: "runup", title: "Prueba de motor" },
    { id: "flight", title: "En vuelo / al aterrizar" },
  ];
  return (
    <div className="engine-fields">
      {groups.map((g) => (
        <fieldset key={g.id} className="engine-fields__group">
          <legend>{g.title}</legend>
          <div className="form-grid">
            {ENGINE_PARAMS.filter((p) => p.group === g.id).map((p) => (
              <Field key={p.key} label={`${p.label} (${p.unit})`}>
                {(id) => (
                  <input
                    id={id}
                    inputMode="decimal"
                    value={values[p.key] ?? ""}
                    onChange={(e) => onChange({ ...values, [p.key]: e.target.value })}
                  />
                )}
              </Field>
            ))}
          </div>
        </fieldset>
      ))}
      <p className="muted small">Opcional. Con los límites del manual apuntados en Flota, Bitácora te avisa si algo se sale y ves la tendencia en Mecánica.</p>
    </div>
  );
}
