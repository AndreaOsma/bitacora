import { useEffect, useRef, useState } from "react";

const W = 600;
const H = 220;

/** Lienzo de firma con dedo/ratón/lápiz. Devuelve un PNG (data URL) con fondo transparente
 * y trazo oscuro, que se ve bien impreso y en ambos temas (se muestra sobre blanco). */
export function SignaturePad({ onSave, onCancel, busy }: { onSave: (png: string) => void; onCancel: () => void; busy?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [empty, setEmpty] = useState(true);

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0f1d33";
  }, []);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * W, y: ((e.clientY - rect.top) / rect.height) * H };
  };

  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    last.current = point(e);
  };

  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || !last.current) return;
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const p = point(e);
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
    if (empty) setEmpty(false);
  };

  const up = () => {
    drawing.current = false;
    last.current = null;
  };

  const clear = () => {
    const ctx = canvas.current?.getContext("2d");
    ctx?.clearRect(0, 0, W, H);
    setEmpty(true);
  };

  return (
    <div className="signature-pad">
      <p className="muted small">Que firme el instructor con el dedo dentro del recuadro.</p>
      <canvas
        ref={canvas}
        width={W}
        height={H}
        className="signature-pad__canvas"
        aria-label="Zona de firma"
        role="img"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={up}
      />
      <div className="form-actions">
        <button type="button" className="btn btn--ghost" onClick={onCancel}>
          Cancelar
        </button>
        <button type="button" className="btn btn--ghost" onClick={clear} disabled={empty}>
          Borrar
        </button>
        <button type="button" className="btn btn--primary" disabled={empty || busy} onClick={() => canvas.current && onSave(canvas.current.toDataURL("image/png"))}>
          {busy ? "Guardando…" : "Guardar firma"}
        </button>
      </div>
    </div>
  );
}
