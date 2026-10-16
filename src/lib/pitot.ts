/** Qué indican anemómetro, altímetro y variómetro con tomas obstruidas. Modelo cualitativo
 * de manual (pitot obstruido con su drenaje también tapado, que es el caso de examen). */
export type Maneuver = "climb" | "level" | "descent";
export type Reading = { value: string; ok: boolean; why: string };
export type Readings = { asi: Reading; alt: Reading; vsi: Reading };

export function pitotStatic(pitotBlocked: boolean, staticBlocked: boolean, m: Maneuver): Readings {
  const real = {
    asi: "Velocidad real",
    alt: m === "climb" ? "Sube" : m === "descent" ? "Baja" : "Constante",
    vsi: m === "climb" ? "Positivo" : m === "descent" ? "Negativo" : "Cero",
  };
  const ok = (value: string, why: string): Reading => ({ value, ok: true, why });
  const bad = (value: string, why: string): Reading => ({ value, ok: false, why });

  const alt = staticBlocked
    ? bad("Congelado", "La presión estática queda atrapada: marca la altitud a la que se tapó.")
    : ok(real.alt, "Toma estática libre.");
  const vsi = staticBlocked
    ? bad("Cero", "Sin cambios de presión estática, no detecta ascenso ni descenso.")
    : ok(real.vsi, "Toma estática libre.");

  let asi: Reading;
  if (pitotBlocked && staticBlocked) {
    asi = bad("Congelado", "Ambas presiones atrapadas: la aguja no se mueve aunque cambie la velocidad.");
  } else if (pitotBlocked) {
    asi =
      m === "level"
        ? bad("Fijo", "La presión del pitot queda atrapada: no responde a cambios de velocidad.")
        : bad(
            m === "climb" ? "Aumenta" : "Disminuye",
            "Se comporta como un altímetro: al subir baja la estática y la diferencia con el pitot atrapado crece (al bajar, al revés). Peligro: puedes entrar en pérdida creyendo que vas rápido."
          );
  } else if (staticBlocked) {
    asi =
      m === "level"
        ? ok("Casi correcto", "Mientras no cambies de altitud, la estática atrapada coincide con la real.")
        : bad(
            m === "climb" ? "Indica menos" : "Indica más",
            m === "climb"
              ? "La estática atrapada es mayor que la real: la diferencia con el pitot sale menor de lo que es."
              : "La estática atrapada es menor que la real: indica más velocidad de la real (riesgo de pasarte de velocidad)."
          );
  } else {
    asi = ok(real.asi, "Pitot y estática libres.");
  }
  return { asi, alt, vsi };
}
