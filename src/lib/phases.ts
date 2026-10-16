import type { Checklist, ChecklistPhase } from "../api";

export const PHASE_LABEL: Record<ChecklistPhase, string> = {
  preflight: "Prevuelo",
  before_start: "Antes de arrancar",
  start: "Arranque",
  taxi: "Rodaje",
  before_takeoff: "Antes de despegar",
  takeoff: "Despegue",
  cruise: "Crucero",
  approach: "Aproximación",
  after_landing: "Después de aterrizar",
  shutdown: "Parada",
  emergency: "Emergencia",
  other: "Otras",
};

export const PHASE_ORDER = Object.keys(PHASE_LABEL) as ChecklistPhase[];

/** Momento del modo Volar → checklists que tocan, en orden. */
export type AirfieldPhase = "idle" | "engine" | "airborne" | "landed" | "stopped";

export const PHASES_FOR: Record<AirfieldPhase, ChecklistPhase[]> = {
  idle: ["preflight", "before_start", "start"],
  engine: ["taxi", "before_takeoff", "takeoff"],
  airborne: ["approach", "cruise"],
  landed: ["after_landing", "shutdown"],
  stopped: ["shutdown"],
};

/** La checklist de una fase para un avión: la suya si existe; si no, la genérica. */
export function checklistFor(lists: Checklist[], phase: ChecklistPhase, aircraftId: number | null): Checklist | undefined {
  const ofPhase = lists.filter((c) => c.phase === phase);
  return ofPhase.find((c) => aircraftId !== null && c.aircraft_id === aircraftId) ?? ofPhase.find((c) => c.aircraft_id === null);
}

/** Checklists sugeridas para el momento actual, en orden de cabina. */
export function suggestedChecklists(lists: Checklist[], at: AirfieldPhase, aircraftId: number | null): Checklist[] {
  return PHASES_FOR[at].map((p) => checklistFor(lists, p, aircraftId)).filter((c): c is Checklist => Boolean(c));
}
