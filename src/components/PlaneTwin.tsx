import { Suspense, lazy, useEffect, useState } from "react";
import { api, type Aircraft, type TwinPart } from "../api";
import { Card, ErrorBox, Loading, Modal, readStored, useLoad, useUiMode, writeStored } from "../ui";
import { AssemblyExplorer } from "./AssemblyExplorer";
import type { Assembly } from "./AssemblyScene";
import { EngineExplorer } from "./EngineExplorer";
import { Ban, Book, Check, CircleCheck, Icon, Info, OctagonAlert, Search, TriangleAlert, X } from "../vendor/icons";

const PlaneScene = lazy(() => import("./PlaneScene"));

const LEVEL = {
  ok: { icon: Check, label: "Bien" },
  info: { icon: Info, label: "Aviso" },
  warn: { icon: TriangleAlert, label: "Atención" },
  danger: { icon: OctagonAlert, label: "No apto" },
} as const;
const RANK = { danger: 0, warn: 1, info: 2, ok: 3 } as const;
// Piezas del avión desde las que tiene sentido abrir el motor por dentro.
const ENGINE_IDS = new Set(["engine", "fuel", "electrical"]);
// Piezas que, al tocarlas en el avión, abren el Rotax directamente.
const OPEN_ENGINE: Record<string, string | null> = { engine: null };
// Pieza del Rotax que se preselecciona al abrirlo desde otra pieza del avión.
const ENGINE_FOCUS: Record<string, string | null> = { engine: null, fuel: "fuel", electrical: "electrical" };
// Piezas que abren su conjunto en detalle.
const OPEN_ASSEMBLY: Record<string, Assembly> = { propeller: "propeller", gear: "landing_gear", controls: "flight_controls" };
const ASSEMBLY_TITLE: Record<string, string> = { propeller: "Hélice", landing_gear: "Tren de aterrizaje", flight_controls: "Mandos de vuelo" };

function useDarkTheme() {
  const read = () => document.documentElement.dataset.theme === "dark";
  const [dark, setDark] = useState(read);
  useEffect(() => {
    const mo = new MutationObserver(() => setDark(read()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => mo.disconnect();
  }, []);
  return dark;
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(mq.matches);
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return reduced;
}

type Props = { aircraft: Aircraft; refreshKey: string; onLearn: (topic: string) => void };

/** Gemelo digital de la aeronave: modelo 3D con cada pieza coloreada por su estado. */
export function PlaneTwin({ aircraft, refreshKey, onLearn }: Props) {
  const twin = useLoad(() => api.mechanics.twin(aircraft.id), [aircraft.id, refreshKey]);
  const [selected, setSelected] = useState<string | null>(null);
  const [noWebGL, setNoWebGL] = useState(false);
  const [engineOpen, setEngineOpen] = useState(false);
  const [enginePart, setEnginePart] = useState<string | null>(null);
  const openEngine = (part: string | null) => {
    setEnginePart(part);
    setEngineOpen(true);
  };
  const [assembly, setAssembly] = useState<Assembly | null>(null);
  // Tocar el motor, la hélice, el tren o los mandos en el avión abre esa pieza por dentro.
  const select = (id: string | null) => {
    setSelected(id);
    if (id && id in OPEN_ENGINE) openEngine(OPEN_ENGINE[id]);
    else if (id && id in OPEN_ASSEMBLY) setAssembly(OPEN_ASSEMBLY[id]);
  };
  const [mode, setMode] = useState(() => readStored<"xray" | "exterior">("bitacora-twin-mode", "xray", ["xray", "exterior"]));
  const dark = useDarkTheme();
  const reducedMotion = useReducedMotion();
  const uiMode = useUiMode();

  if (twin.loading && !twin.data) return <Loading />;
  if (twin.error || !twin.data) return <ErrorBox message={twin.error ?? "Sin datos"} onRetry={twin.reload} />;
  const data = twin.data;
  const statuses = Object.fromEntries(data.components.map((c) => [c.id, c.status]));
  const sorted = [...data.components].sort((a, b) => RANK[a.status] - RANK[b.status] || a.name.localeCompare(b.name));
  const withProblems = sorted.filter((c) => c.status !== "ok");
  const listed = uiMode === "detailed" ? sorted : withProblems;
  const current: TwinPart | undefined = data.components.find((c) => c.id === selected);
  const changeMode = (m: "xray" | "exterior") => {
    setMode(m);
    writeStored("bitacora-twin-mode", m);
  };

  return (
    <Card
      title="Tu avión por dentro"
      className="twin"
      actions={
        noWebGL ? undefined : (
          <div className="segmented" role="group" aria-label="Vista del avión">
            <button type="button" aria-pressed={mode === "xray"} className={mode === "xray" ? "is-active" : ""} onClick={() => changeMode("xray")}>
              Rayos X
            </button>
            <button type="button" aria-pressed={mode === "exterior"} className={mode === "exterior" ? "is-active" : ""} onClick={() => changeMode("exterior")}>
              Exterior
            </button>
          </div>
        )
      }
    >
      <button type="button" className="btn btn--ghost btn--sm engine-cta" onClick={() => openEngine(null)}>
        <Icon svg={Search} /> Rotax 912 por dentro: pistones, válvulas, carburadores, reductora…
      </button>
      <Modal open={engineOpen} title={`Motor de ${aircraft.registration}: ${aircraft.engine || "Rotax 912"}`} onClose={() => setEngineOpen(false)} wide>
        <EngineExplorer
          aircraft={aircraft}
          refreshKey={refreshKey}
          dark={dark}
          reducedMotion={reducedMotion}
          initialPart={enginePart}
          onLearn={(t) => {
            setEngineOpen(false);
            onLearn(t);
          }}
        />
      </Modal>
      <Modal open={assembly !== null} title={`${assembly ? ASSEMBLY_TITLE[assembly] : ""} de ${aircraft.registration} por dentro`} onClose={() => setAssembly(null)} wide>
        {assembly && (
          <AssemblyExplorer
            key={assembly}
            assembly={assembly}
            items={data.components.find((c) => OPEN_ASSEMBLY[c.id] === assembly)?.items ?? []}
            reducedMotion={reducedMotion}
            onLearn={(t) => {
              setAssembly(null);
              onLearn(t);
            }}
          />
        )}
      </Modal>
      <div className="twin__layout">
        {!noWebGL && (
          <div
            className="twin__canvas"
            role="img"
            aria-label={`Modelo 3D de ${aircraft.registration}: ${withProblems.length ? withProblems.map((c) => `${c.name} (${LEVEL[c.status].label})`).join(", ") : "todas las piezas bien"}`}
          >
            <Suspense fallback={<Loading />}>
              <PlaneScene
                registration={aircraft.registration}
                shape={{ wing: aircraft.wing_position, gear: aircraft.gear_type }}
                statuses={statuses}
                selected={selected}
                dark={dark}
                reducedMotion={reducedMotion}
                mode={mode}
                onSelect={select}
                onWebGLUnavailable={() => setNoWebGL(true)}
              />
            </Suspense>
          </div>
        )}
        <div className="twin__side">
          {current ? (
            <div className="twin__detail" aria-live="polite">
              <div className="twin__detail-head">
                <h3>
                  <span className={`twin__dot twin__dot--${current.status}`} aria-hidden /> {current.name}
                </h3>
                <button type="button" className="btn btn--ghost btn--sm" aria-label="Cerrar detalle" onClick={() => setSelected(null)}>
                  <Icon svg={X} />
                </button>
              </div>
              {current.items.length === 0 ? (
                <p className="muted small">Sin incidencias ni mantenimiento pendiente en esta pieza.</p>
              ) : (
                <ul className="twin__items">
                  {current.items.map((it, i) => (
                    <li key={i} className={`twin__item twin__item--${it.level}`}>
                      <Icon svg={LEVEL[it.level].icon} /> {it.text}
                    </li>
                  ))}
                </ul>
              )}
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => onLearn(current.topic)}>
                <Icon svg={Book} /> Aprende cómo funciona
              </button>
              {ENGINE_IDS.has(current.id) && (
                <button type="button" className="btn btn--primary btn--sm" onClick={() => openEngine(ENGINE_FOCUS[current.id] ?? null)}>
                  <Icon svg={Search} /> Ver el Rotax por dentro
                </button>
              )}
              {current.id in OPEN_ASSEMBLY && (
                <button type="button" className="btn btn--primary btn--sm" onClick={() => setAssembly(OPEN_ASSEMBLY[current.id])}>
                  <Icon svg={Search} /> Ver por dentro
                </button>
              )}
            </div>
          ) : withProblems.length === 0 ? (
            <p className="doc-alert doc-alert--ok"><Icon svg={CircleCheck} /> Ninguna pieza con incidencias ni mantenimiento pendiente.</p>
          ) : (
            <p className="muted small">Toca una pieza en el avión o en la lista para ver qué le pasa.</p>
          )}
          {listed.length > 0 && (
            <ul className="twin__list" aria-label="Piezas">
              {listed.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className={`twin__part${selected === c.id ? " is-selected" : ""}`}
                    aria-pressed={selected === c.id}
                    onClick={() => select(selected === c.id ? null : c.id)}
                  >
                    <span className={`twin__dot twin__dot--${c.status}`} aria-hidden />
                    {c.name}
                    <span className="sr-only">: {LEVEL[c.status].label}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {uiMode === "detailed" && data.unassigned.length > 0 && (
            <div>
              <p className="small muted">Sin pieza reconocida:</p>
              <ul className="twin__items">
                {data.unassigned.map((it, i) => (
                  <li key={i} className={`twin__item twin__item--${it.level}`}>
                    <Icon svg={LEVEL[it.level].icon} /> {it.text}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
