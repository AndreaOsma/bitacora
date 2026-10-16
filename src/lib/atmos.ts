/** Cálculos de atmósfera y motor para los simuladores de «Aprende». Fórmulas de manual,
 * orientativas: para operar mandan las tablas del manual de tu avión. */

/** Humedad relativa (%) a partir de temperatura y punto de rocío (fórmula de Magnus). */
export function relativeHumidity(tempC: number, dewC: number): number {
  const a = 17.625;
  const b = 243.04;
  const rh = 100 * Math.exp((a * dewC) / (b + dewC) - (a * tempC) / (b + tempC));
  return Math.max(0, Math.min(100, rh));
}

export type IceRisk = "high" | "moderate" | "low";

/** Riesgo orientativo de hielo en el carburador. Puede formarse con temperaturas de hasta
 * unos 30 °C y humedad alta, más a potencia reducida (descensos). Umbrales simplificados:
 * no sustituye a las tablas de las autoridades ni al manual. */
export function carbIceRisk(tempC: number, dewC: number): { risk: IceRisk; rh: number } {
  const rh = relativeHumidity(tempC, dewC);
  return { risk: iceRiskFromRH(tempC, rh), rh };
}

/** El mismo criterio, a partir de la humedad relativa (para pintar el mapa). */
export function iceRiskFromRH(tempC: number, rh: number): IceRisk {
  if (tempC < -10 || tempC > 32) return "low";
  if (rh >= 80) return "high";
  if (rh >= 55) return "moderate";
  return "low";
}

/** Altitud de presión (ft): 1 hPa ≈ 30 ft respecto a la atmósfera estándar (1013 hPa). */
export function pressureAltitudeFt(elevationFt: number, qnhHpa: number): number {
  return elevationFt + (1013 - qnhHpa) * 30;
}

/** Temperatura ISA (°C) a una altitud de presión: 15 °C y −2 °C por cada 1000 ft. */
export function isaTempC(pressureAltFt: number): number {
  return 15 - 2 * (pressureAltFt / 1000);
}

/** Altitud de densidad (ft): altitud de presión + 120 ft por cada °C sobre ISA. */
export function densityAltitudeFt(elevationFt: number, qnhHpa: number, oatC: number): number {
  const pa = pressureAltitudeFt(elevationFt, qnhHpa);
  return pa + 120 * (oatC - isaTempC(pa));
}

export type IgnitionVerdict = { status: "ok" | "check" | "nogo"; reasons: string[] };

/** Prueba de encendido: caída de cada circuito frente a los límites del manual. */
export function ignitionCheck(dropA: number, dropB: number, maxDrop: number | null, maxDiff: number | null): IgnitionVerdict {
  const reasons: string[] = [];
  let status: IgnitionVerdict["status"] = "ok";
  if (dropA === 0 || dropB === 0) {
    status = "nogo";
    reasons.push(`Sin caída en el circuito ${dropA === 0 ? "A" : "B"}: puede que el interruptor no corte ese circuito (encendido siempre activo).`);
  }
  if (maxDrop !== null) {
    for (const [side, drop] of [["A", dropA], ["B", dropB]] as const) {
      if (drop > maxDrop) {
        status = "nogo";
        reasons.push(`Circuito ${side}: caída de ${drop} rpm, por encima del máximo del manual (${maxDrop}).`);
      }
    }
  }
  const diff = Math.abs(dropA - dropB);
  if (maxDiff !== null && diff > maxDiff) {
    status = "nogo";
    reasons.push(`Diferencia entre circuitos de ${diff} rpm, por encima de la máxima (${maxDiff}).`);
  }
  if (maxDrop === null || maxDiff === null) {
    if (status === "ok") status = "check";
    reasons.push("Introduce los límites de tu manual para un veredicto completo.");
  }
  if (!reasons.length) reasons.push("Caídas pequeñas, parecidas entre sí y dentro de límites: es lo normal.");
  return { status, reasons };
}
