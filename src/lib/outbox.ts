/**
 * Cola de vuelos pendientes de subir (modo aeródromo sin cobertura).
 *
 * Vive en localStorage: son pocos registros pequeños y así sobreviven a cerrar la app.
 * Antes de reenviar se comprueba si el servidor ya tiene el mismo vuelo (fecha, horas,
 * duración, avión): si la respuesta se perdió tras guardarlo, no se duplica.
 */
import type { Flight, FlightIn } from "../api";

export type PendingFlight = { localId: string; createdAt: string; payload: FlightIn; lastError?: string };

export interface KV {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KEY = "bitacora-outbox-v1";

export function readOutbox(store: KV): PendingFlight[] {
  try {
    const raw = store.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as PendingFlight[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function write(store: KV, list: PendingFlight[]) {
  try {
    store.setItem(KEY, JSON.stringify(list));
  } catch {
    /* almacenamiento lleno o bloqueado: el vuelo sigue en memoria de la pantalla */
  }
}

export function enqueue(store: KV, payload: FlightIn, now = new Date()): PendingFlight {
  const item: PendingFlight = {
    localId: `${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: now.toISOString(),
    payload,
  };
  write(store, [...readOutbox(store), item]);
  return item;
}

export function remove(store: KV, localId: string) {
  write(
    store,
    readOutbox(store).filter((p) => p.localId !== localId)
  );
}

/** Mismo vuelo = misma fecha, horas y duración (lo que el usuario no repite por error). */
export function sameFlight(a: FlightIn, b: Pick<Flight, "date" | "takeoff" | "landing" | "duration_min" | "aircraft_id">): boolean {
  return (
    a.date === b.date &&
    (a.takeoff ?? null) === (b.takeoff ?? null) &&
    (a.landing ?? null) === (b.landing ?? null) &&
    a.duration_min === b.duration_min &&
    (a.aircraft_id ?? null) === (b.aircraft_id ?? null)
  );
}

export type SyncDeps = {
  store: KV;
  create: (payload: FlightIn) => Promise<Flight>;
  listExisting: () => Promise<Flight[]>;
};

export type SyncResult = { synced: number; remaining: number; error?: string };

/** Sube la cola en orden. Para en el primer error de red (seguirá sin cobertura). */
export async function syncOutbox({ store, create, listExisting }: SyncDeps): Promise<SyncResult> {
  const pending = readOutbox(store);
  if (!pending.length) return { synced: 0, remaining: 0 };
  let existing: Flight[];
  try {
    existing = await listExisting();
  } catch (e) {
    return { synced: 0, remaining: pending.length, error: e instanceof Error ? e.message : String(e) };
  }
  let synced = 0;
  for (const item of pending) {
    if (!existing.some((f) => sameFlight(item.payload, f))) {
      try {
        existing.push(await create(item.payload));
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        if ((e as Error)?.name === "NetworkError") {
          return { synced, remaining: readOutbox(store).length, error: message };
        }
        // Error de validación: se queda en cola con el motivo para corregirlo a mano.
        write(
          store,
          readOutbox(store).map((p) => (p.localId === item.localId ? { ...p, lastError: message } : p))
        );
        continue;
      }
    }
    remove(store, item.localId);
    synced += 1;
  }
  return { synced, remaining: readOutbox(store).length };
}
