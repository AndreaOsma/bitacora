/** Parámetros de motor que se pueden apuntar en cada vuelo. Espejo de PARAMS/DERIVED en
 * backend/app/engine.py (mismas claves); si añades uno, añádelo en los dos sitios. */
export type EngineParam = { key: string; label: string; unit: string; step: string; group: "runup" | "flight"; derived?: boolean };

export const ENGINE_PARAMS: EngineParam[] = [
  { key: "runup_rpm", label: "Rpm de la prueba", unit: "rpm", step: "50", group: "runup" },
  { key: "drop_a", label: "Caída circuito A", unit: "rpm", step: "5", group: "runup" },
  { key: "drop_b", label: "Caída circuito B", unit: "rpm", step: "5", group: "runup" },
  { key: "oil_temp", label: "Temp. aceite", unit: "°C", step: "1", group: "flight" },
  { key: "oil_press", label: "Presión aceite", unit: "bar", step: "0.1", group: "flight" },
  { key: "cht", label: "Temp. culata / refrigerante", unit: "°C", step: "1", group: "flight" },
  { key: "fuel_left", label: "Combustible al aterrizar", unit: "l", step: "1", group: "flight" },
];

export const DERIVED_PARAMS: EngineParam[] = [{ key: "drop_diff", label: "Diferencia entre circuitos", unit: "rpm", step: "5", group: "runup", derived: true }];

export const ALL_ENGINE_PARAMS = [...ENGINE_PARAMS, ...DERIVED_PARAMS];

/** Opciones del selector de límites: incluye «caída por circuito», que vale para A y B. */
export const LIMIT_PARAMS: EngineParam[] = [
  { key: "drop", label: "Caída por circuito (A y B)", unit: "rpm", step: "5", group: "runup", derived: true },
  ...ALL_ENGINE_PARAMS,
];

export const paramLabel = (key: string) => ALL_ENGINE_PARAMS.find((p) => p.key === key);

/** Formulario (texto) → lecturas numéricas; vacío → null (nada que guardar). */
export function toEngineData(values: Record<string, string>): Record<string, number> | null {
  const out: Record<string, number> = {};
  for (const p of ENGINE_PARAMS) {
    const raw = (values[p.key] ?? "").trim().replace(",", ".");
    if (raw === "") continue;
    const n = Number(raw);
    if (Number.isFinite(n)) out[p.key] = n;
  }
  return Object.keys(out).length ? out : null;
}

export function fromEngineData(data: Record<string, number> | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(data ?? {})) out[k] = String(v);
  return out;
}
