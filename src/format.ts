import type { Category, DocKind, Role } from "./api";

/** 95 → "1:35" (formato de cuaderno de vuelo: horas:minutos). */
export function hhmm(minutes: number): string {
  const sign = minutes < 0 ? "-" : "";
  const m = Math.abs(Math.round(minutes));
  return `${sign}${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}

/** "1:35" | "1.5" | "95" (min) → minutos. Devuelve null si no se entiende. */
export function parseDuration(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (!t) return null;
  const hm = t.match(/^(\d{1,2}):([0-5]\d)$/);
  if (hm) return Number(hm[1]) * 60 + Number(hm[2]);
  if (/^\d+\.\d+$/.test(t)) return Math.round(Number(t) * 60);
  if (/^\d+$/.test(t)) return Number(t);
  return null;
}

/** Diferencia entre dos "HH:MM" en minutos (cruza medianoche si hace falta). */
export function diffHHMM(start: string | null, end: string | null): number | null {
  if (!start || !end) return null;
  const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
  let d = toMin(end) - toMin(start);
  // Negativo = cruza medianoche. Cero se queda en cero (misma hora por error ≠ vuelo de 24 h).
  if (d < 0) d += 24 * 60;
  return d;
}

export const ROLE_LABEL: Record<Role, string> = {
  dual: "Doble mando",
  solo: "Solo",
  pic: "Al mando",
};

export const CATEGORY_LABEL: Record<Category, string> = {
  MAF: "Multieje de ala fija",
  DCG: "Pendular (DCG)",
  AG: "Autogiro",
  H: "Helicóptero",
  HD: "Hidroaeronave",
};

export const DOC_KIND_LABEL: Record<DocKind, string> = {
  medical: "Certificado médico",
  license: "Licencia / habilitación",
  radio: "Radiofonista",
  theory_exam: "Examen teórico",
  insurance: "Seguro",
  aircraft: "Aeronave",
  school: "Escuela",
  other: "Otro",
};

export const LEVEL_LABEL = ["Pendiente", "Visto", "Practicado", "Dominado"];

const DATE_FMT = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric" });

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return DATE_FMT.format(new Date(y, m - 1, d));
}

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function metricIsMinutes(metric: string): boolean {
  return metric.endsWith("minutes") || metric.endsWith("minutes_24m");
}

export function fmtMetric(metric: string, value: number): string {
  if (metric === "manual") return value ? "Hecho" : "Pendiente";
  return metricIsMinutes(metric) ? hhmm(value) : String(Math.round(value));
}
