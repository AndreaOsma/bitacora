import { useEffect, useRef, useState } from "react";
import { Icon, Pause, Play } from "../vendor/icons";

const STROKES = [
  { name: "Admisión", detail: "Baja el pistón · admisión abierta · entra mezcla", intake: true, exhaust: false, down: true },
  { name: "Compresión", detail: "Sube el pistón · válvulas cerradas", intake: false, exhaust: false, down: false },
  { name: "Explosión", detail: "Chispa · los gases empujan el pistón (potencia)", intake: false, exhaust: false, down: true },
  { name: "Escape", detail: "Sube el pistón · escape abierto · salen los gases", intake: false, exhaust: true, down: false },
] as const;

const STROKE_MS = 1400;

/** Ciclo de 4 tiempos animado: pistón, válvulas, chispa y mezcla. */
export function FourStroke() {
  const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const [playing, setPlaying] = useState(!reduce);
  const [t, setT] = useState(0); // 0..4 (tiempo + fracción)
  const last = useRef<number | null>(null);

  useEffect(() => {
    if (!playing) {
      last.current = null;
      return;
    }
    let raf = 0;
    const tick = (now: number) => {
      if (last.current !== null) setT((v) => (v + (now - last.current!) / STROKE_MS) % 4);
      last.current = now;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const index = Math.floor(t) % 4;
  const frac = t - Math.floor(t);
  const s = STROKES[index];
  // Posición del pistón: 0 = punto muerto superior, 1 = inferior (movimiento sinusoidal).
  const ease = (1 - Math.cos(Math.PI * frac)) / 2;
  const pos = s.down ? ease : 1 - ease;
  // Carrera = 2 × radio de la manivela (26), para que la biela no cambie de longitud.
  const pistonY = 70 + pos * 52;
  const crankAngle = (t * 180) % 360; // 2 vueltas por ciclo
  const spark = index === 2 && frac < 0.18;
  const gas = index === 0 ? "var(--fs-mix)" : index === 1 ? "var(--fs-mix)" : index === 2 ? "var(--fs-burn)" : "var(--fs-exhaust)";
  const rodX = 110 + 26 * Math.sin((crankAngle * Math.PI) / 180);
  const rodY = 220 - 26 * Math.cos((crankAngle * Math.PI) / 180);

  return (
    <div className="fourstroke">
      <svg viewBox="0 0 220 260" role="img" aria-label={`Tiempo ${index + 1} de 4: ${s.name}. ${s.detail}`}>
        {/* Cámara: gas */}
        <rect x="70" y="40" width="80" height={pistonY - 40} className="fourstroke__gas" style={{ fill: gas }} />
        {/* Cilindro */}
        <path d="M66 40 V160 M154 40 V160" className="fourstroke__wall" />
        <path d="M60 36 H96 M124 36 H160" className="fourstroke__wall" />
        {/* Válvulas */}
        <g transform={`translate(0 ${s.intake ? 10 : 0})`}>
          <line x1="84" y1="6" x2="84" y2="34" className="fourstroke__stem" />
          <rect x="74" y="32" width="20" height="5" rx="2" className={`fourstroke__valve${s.intake ? " is-open" : ""}`} />
        </g>
        <g transform={`translate(0 ${s.exhaust ? 10 : 0})`}>
          <line x1="136" y1="6" x2="136" y2="34" className="fourstroke__stem" />
          <rect x="126" y="32" width="20" height="5" rx="2" className={`fourstroke__valve${s.exhaust ? " is-open" : ""}`} />
        </g>
        <text x="84" y="16" textAnchor="end" dx="-14" className="fourstroke__lbl">Adm.</text>
        <text x="136" y="16" dx="14" className="fourstroke__lbl">Esc.</text>
        {/* Bujía */}
        <rect x="106" y="22" width="8" height="16" rx="2" className="fourstroke__plug" />
        {spark && <circle cx="110" cy="44" r="7" className="fourstroke__spark" />}
        {/* Pistón y biela */}
        <rect x="70" y={pistonY} width="80" height="26" rx="3" className="fourstroke__piston" />
        <line x1="110" y1={pistonY + 18} x2={rodX} y2={rodY} className="fourstroke__rod" />
        <circle cx="110" cy="220" r="30" className="fourstroke__crank" />
        <circle cx={rodX} cy={rodY} r="5" className="fourstroke__pin" />
      </svg>
      <div className="fourstroke__info">
        <ol className="fourstroke__steps">
          {STROKES.map((st, i) => (
            <li key={st.name} className={i === index ? "is-active" : ""} aria-current={i === index ? "step" : undefined}>
              <strong>
                {i + 1}. {st.name}
              </strong>
              <span className="muted small">{st.detail}</span>
            </li>
          ))}
        </ol>
        <div className="toolbar">
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setPlaying((p) => !p)} aria-pressed={playing}>
            {playing ? <><Icon svg={Pause} /> Pausa</> : <><Icon svg={Play} /> Animar</>}
          </button>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => {
              setPlaying(false);
              setT((v) => (Math.floor(v) + 1) % 4);
            }}
          >
            Siguiente tiempo →
          </button>
        </div>
      </div>
    </div>
  );
}
