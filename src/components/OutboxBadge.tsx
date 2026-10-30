import { useOutbox } from "../useOutbox";
import { CloudUpload, Icon } from "../vendor/icons";

/** Aviso en la cabecera: vuelos guardados sin conexión que aún no se han subido. */
export function OutboxBadge({ onOpen }: { onOpen: () => void }) {
  const { pending } = useOutbox();
  if (!pending.length) return null;
  return (
    <button type="button" className="outbox-badge" onClick={onOpen} title="Vuelos pendientes de subir">
      <Icon svg={CloudUpload} /> <span className="sr-only">Vuelos pendientes de subir:</span>
      {pending.length}
    </button>
  );
}
