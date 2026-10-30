import { Suspense, lazy, useEffect, useState } from "react";
import { api, type Aircraft } from "../api";
import { ROTAX_PARTS } from "../content/rotaxParts";
import { ErrorBox, Loading, useLoad } from "../ui";
import type { Stroke } from "./EngineScene";
import { ArrowDown, Book, ChevronsUp, CircleCheck, Flame, Icon, Info, OctagonAlert, Pause, Play, TriangleAlert, Wind, X } from "../vendor/icons";

const EngineScene = lazy(() => import("./EngineScene"));

const STROKE_ICON: Record<Stroke, string> = { admisión: ArrowDown, compresión: ChevronsUp, explosión: Flame, escape: Wind };
const LEVEL_ICON = { ok: CircleCheck, info: Info, warn: TriangleAlert, danger: OctagonAlert } as const;

type Props = {
  aircraft: Aircraft;
  refreshKey: string;
  dark: boolean;
  reducedMotion: boolean;
  onLearn: (topic: string) => void;
  initialPart?: string | null;
};

/** Rotax 912 por dentro: ciclo animado, despiece, corte y ficha de cada pieza. */
export function EngineExplorer({ aircraft, refreshKey, dark, reducedMotion, onLearn, initialPart = null }: Props) {
  const data = useLoad(() => api.mechanics.engineTwin(aircraft.id), [aircraft.id, refreshKey]);
  const [playing, setPlaying] = useState(!reducedMotion);
  const [rpm, setRpm] = useState(40);
  const [explode, setExplode] = useState(0);
  const [section, setSection] = useState(false);
  const [selected, setSelected] = useState<string | null>(initialPart);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [noWebGL, setNoWebGL] = useState(false);

  useEffect(() => setPlaying(!reducedMotion), [reducedMotion]);

  if (data.loading && !data.data) return <Loading />;
  if (data.error || !data.data) return <ErrorBox message={data.error ?? "Sin datos"} onRetry={data.reload} />;
  const { parts } = data.data;
  const statuses = Object.fromEntries(Object.entries(parts).map(([k, p]) => [k, p.status]));
  const info = selected ? ROTAX_PARTS[selected] : null;
  const live = selected ? parts[selected]?.items ?? [] : [];
  const RANKS = { danger: 0, warn: 1, info: 2, ok: 3 } as const;
  const problems = Object.entries(parts)
    .filter(([k]) => ROTAX_PARTS[k])
    .map(([k, p]) => ({ key: k, name: ROTAX_PARTS[k].name, level: p.status, text: p.items[0]?.text ?? "" }))
    .sort((a, b) => RANKS[a.level] - RANKS[b.level]);
  // Solo está modelado el Rotax 912 (y sus hermanos 914/915, de la misma arquitectura).
  const isRotax9 = /\b91[245]\b/.test(aircraft.engine ?? "");

  return (
    <div className="engine">
      <div className="engine__stage">
        {noWebGL ? (
          <p className="muted">Tu navegador no puede mostrar 3D; usa la lista de piezas.</p>
        ) : (
          <div className="engine__canvas" role="img" aria-label="Rotax 912: bóxer de 4 cilindros con reductora">
            <Suspense fallback={<Loading />}>
              <EngineScene
                kind="rotax912"
                statuses={statuses}
                selected={selected}
                playing={playing}
                rpm={rpm}
                explode={explode}
                section={section}
                dark={dark}
                onSelect={setSelected}
                onStrokes={setStrokes}
                onWebGLUnavailable={() => setNoWebGL(true)}
              />
            </Suspense>
            <div className="engine__legend">
              <div className="engine__legend-keys" aria-hidden>
                <span>
                  <i className="twin__dot twin__dot--danger" /> No apto
                </span>
                <span>
                  <i className="twin__dot twin__dot--warn" /> Atención
                </span>
                <span>
                  <i className="twin__dot twin__dot--info" /> Aviso
                </span>
              </div>
              {problems.length === 0 ? (
                <p className="engine__legend-ok"><Icon svg={CircleCheck} /> Sin nada raro en el motor</p>
              ) : (
                <ul aria-label="Piezas con algo raro">
                  {problems.map((p) => (
                    <li key={p.key}>
                      <button type="button" className={`engine__problem engine__problem--${p.level}`} onClick={() => setSelected(p.key)}>
                        <Icon svg={LEVEL_ICON[p.level]} /> <strong>{p.name}:</strong> {p.text}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {strokes.length > 0 && (
              <ol className="engine__strokes" aria-label="Tiempo de cada cilindro">
                {strokes.map((s, i) => (
                  <li key={i} className={s === "explosión" ? "stroke--power" : ""}>
                    <Icon svg={STROKE_ICON[s]} /> Cil. {i + 1}: {s}
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
        <div className="engine__controls">
          <button type="button" className="btn btn--sm btn--primary" onClick={() => setPlaying((p) => !p)} aria-pressed={playing}>
            {playing ? <><Icon svg={Pause} /> Pausa</> : <><Icon svg={Play} /> Arrancar</>}
          </button>
          <label className="range">
            <span>Velocidad</span>
            <input type="range" min={5} max={600} value={rpm} onChange={(e) => setRpm(Number(e.target.value))} aria-valuetext={`${rpm} vueltas por minuto (a cámara lenta)`} />
          </label>
          <label className="range">
            <span>Despiece</span>
            <input type="range" min={0} max={1} step={0.01} value={explode} onChange={(e) => setExplode(Number(e.target.value))} />
          </label>
          <label className="range">
            <input type="checkbox" checked={section} onChange={(e) => setSection(e.target.checked)} />
            <span>Corte en sección</span>
          </label>
        </div>
      </div>

      <div className="engine__side">
        {info ? (
          <article className="engine__info" aria-live="polite">
            <div className="engine__info-head">
              <h3>{info.name}</h3>
              <button type="button" className="btn btn--ghost btn--sm" aria-label="Cerrar ficha" onClick={() => setSelected(null)}>
                <Icon svg={X} />
              </button>
            </div>
            {live.length > 0 && (
              <ul className="twin__items">
                {live.map((it, i) => (
                  <li key={i} className={`twin__item twin__item--${it.level}`}>
                    <Icon svg={LEVEL_ICON[it.level]} /> {it.text}
                  </li>
                ))}
              </ul>
            )}
            <p>
              <strong>Qué es.</strong> {info.what}
            </p>
            <p>
              <strong>Cómo falla.</strong> {info.fails}
            </p>
            <p>
              <strong>Cuidados.</strong> {info.care}
            </p>
            {info.topic && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => onLearn(info.topic!)}>
                <Icon svg={Book} /> Aprende más
              </button>
            )}
          </article>
        ) : (
          <p className="muted small">Toca una pieza del motor o elígela abajo. Las de color tienen incidencias o mantenimiento pendiente.</p>
        )}
        <ul className="twin__list" aria-label="Piezas del motor">
          {Object.entries(ROTAX_PARTS).map(([id, p]) => {
            const st = parts[id]?.status ?? "ok";
            return (
              <li key={id}>
                <button type="button" className={`twin__part${selected === id ? " is-selected" : ""}`} aria-pressed={selected === id} onClick={() => setSelected(selected === id ? null : id)}>
                  <span className={`twin__dot twin__dot--${st}`} aria-hidden />
                  {p.name}
                </button>
              </li>
            );
          })}
        </ul>
        {!isRotax9 && (
          <p className="doc-alert doc-alert--warning">
            Tu motor es «{aircraft.engine || "sin indicar"}»: de momento solo está modelado el Rotax 912 (misma arquitectura que el 914 y el 915), y se
            muestra como referencia.
          </p>
        )}
        <p className="muted small">Modelo orientativo de un Rotax 912: los valores y procedimientos que mandan son los del manual de tu motor.</p>
      </div>
    </div>
  );
}
