/** Componentes del viento para una pista (rumbo en grados). Cara negativa = cola;
 * cruzado positivo = desde la derecha. */
export function windComponents(runwayDeg: number, windDir: number, windKt: number) {
  const angle = ((windDir - runwayDeg) * Math.PI) / 180;
  return { head: windKt * Math.cos(angle), cross: windKt * Math.sin(angle) };
}

/** Pista opuesta: 09 → 27, 36 → 18. */
export function oppositeRunway(n: number): number {
  return ((n + 17) % 36) + 1;
}
