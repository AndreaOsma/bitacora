import { useCallback, useEffect, useState } from "react";
import { api, NetworkError, type Flight, type FlightIn } from "./api";
import { enqueue, readOutbox, remove, syncOutbox, type KV, type PendingFlight, type SyncResult } from "./lib/outbox";

/** localStorage que nunca lanza (modo privado, almacenamiento bloqueado…). */
const memory = new Map<string, string>();
export const safeStore: KV = {
  getItem(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return memory.get(key) ?? null;
    }
  },
  setItem(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      memory.set(key, value);
    }
  },
};

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/** Guarda en el servidor o, si no hay red / la sesión caducó, en la cola local. */
export async function saveFlightOrQueue(payload: FlightIn): Promise<{ flight?: Flight; queued?: PendingFlight }> {
  try {
    return { flight: await api.flights.create(payload) };
  } catch (e) {
    if (e instanceof NetworkError) {
      const queued = enqueue(safeStore, payload);
      notify();
      return { queued };
    }
    throw e;
  }
}

export function discardPending(localId: string) {
  remove(safeStore, localId);
  notify();
}

let syncing: Promise<SyncResult> | null = null;

export function syncNow(): Promise<SyncResult> {
  if (!syncing) {
    syncing = syncOutbox({ store: safeStore, create: api.flights.create, listExisting: api.flights.list }).finally(() => {
      syncing = null;
      notify();
    });
  }
  return syncing;
}

export function useOutbox() {
  const [pending, setPending] = useState<PendingFlight[]>(() => readOutbox(safeStore));
  const [last, setLast] = useState<SyncResult | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const update = () => setPending(readOutbox(safeStore));
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);

  const sync = useCallback(async () => {
    setBusy(true);
    try {
      setLast(await syncNow());
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!pending.length) return;
    const onOnline = () => void sync();
    window.addEventListener("online", onOnline);
    const timer = window.setInterval(() => navigator.onLine && void sync(), 60_000);
    if (navigator.onLine) void sync();
    return () => {
      window.removeEventListener("online", onOnline);
      window.clearInterval(timer);
    };
  }, [pending.length, sync]);

  return { pending, sync, busy, last };
}
