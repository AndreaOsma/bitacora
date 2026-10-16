import { useOutbox } from "../useOutbox";

/** Aviso en la cabecera: vuelos guardados sin conexión que aún no se han subido. */
export function OutboxBadge({ onOpen }: { onOpen: () => void }) {
  const { pending } = useOutbox();
  if (!pending.length) return null;
  return (
    <button type="button" className="outbox-badge" onClick={onOpen} title="Vuelos pendientes de subir">
      📮 <span className="sr-only">Vuelos pendientes de subir:</span>
      {pending.length}
    </button>
  );
}
