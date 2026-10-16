import { useEffect, useState } from "react";
import { AppearanceToggle, type DayNightMode } from "./components/AppearanceToggle";
import { OutboxBadge } from "./components/OutboxBadge";
import { Airfield } from "./pages/Airfield";
import { Dashboard } from "./pages/Dashboard";
import { Expenses } from "./pages/Expenses";
import { Documents } from "./pages/Documents";
import { FlightDetail } from "./pages/FlightDetail";
import { FlightForm } from "./pages/FlightForm";
import { Flights } from "./pages/Flights";
import { Fleet } from "./pages/Fleet";
import { MapPage } from "./pages/MapPage";
import { Mechanics } from "./pages/Mechanics";
import { Preflight } from "./pages/Preflight";
import { PrintLogbook } from "./pages/PrintLogbook";
import { Progress } from "./pages/Progress";
import { SettingsPage } from "./pages/Settings";
import { Theory } from "./pages/Theory";
import { pathFor, useRoute, type Route } from "./router";
import { readStored, UiModeContext, writeStored, type UiMode } from "./ui";

// primary: barra inferior en móvil. desktop: fija en la barra superior (el resto, en "Más").
type NavItem = { route: Route; label: string; icon: string; primary?: boolean; desktop?: boolean };

const NAV: NavItem[] = [
  { route: { name: "home" }, desktop: true, label: "Panel", icon: "🧭", primary: true },
  { route: { name: "flights" }, desktop: true, label: "Vuelos", icon: "📒", primary: true },
  { route: { name: "airfield" }, desktop: true, label: "Volar", icon: "🛫", primary: true },
  { route: { name: "theory" }, desktop: true, label: "Teoría", icon: "📚", primary: true },
  { route: { name: "progress" }, desktop: true, label: "Progreso", icon: "🎯" },
  { route: { name: "preflight" }, desktop: true, label: "Prevuelo", icon: "🌤️" },
  { route: { name: "documents" }, label: "Documentos", icon: "🪪" },
  { route: { name: "map" }, label: "Mapa", icon: "🗺️" },
  { route: { name: "mechanics" }, desktop: true, label: "Mecánica", icon: "🔧" },
  { route: { name: "fleet" }, label: "Flota", icon: "🛩️" },
  { route: { name: "expenses" }, label: "Gastos", icon: "💶" },
  { route: { name: "settings" }, label: "Ajustes", icon: "⚙️" },
];

function sectionOf(route: Route): Route["name"] {
  if (route.name.startsWith("flight") || route.name === "print") return "flights";
  return route.name;
}

export default function App() {
  const { route, navigate } = useRoute();
  const [moreOpen, setMoreOpen] = useState(false);

  const [dayNightMode, setDayNightMode] = useState<DayNightMode>(() =>
    readStored("bitacora-daynight", "auto", ["day", "night", "auto"] as const)
  );
  const [uiMode, setUiMode] = useState<UiMode>(() => readStored("bitacora-uimode", "minimal", ["minimal", "detailed"] as const));
  const [systemDark, setSystemDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);

  useEffect(() => writeStored("bitacora-daynight", dayNightMode), [dayNightMode]);
  useEffect(() => writeStored("bitacora-uimode", uiMode), [uiMode]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => setSystemDark(mq.matches);
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const effectiveDark = dayNightMode === "night" ? true : dayNightMode === "day" ? false : systemDark;

  useEffect(() => {
    document.documentElement.dataset.theme = effectiveDark ? "dark" : "light";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", effectiveDark ? "#0b1220" : "#eef3fa");
  }, [effectiveDark]);

  useEffect(() => setMoreOpen(false), [route]);

  const current = sectionOf(route);
  const go = (r: Route) => (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    navigate(r);
  };

  const navLink = (item: NavItem, className: string) => (
    <a
      key={item.route.name}
      href={pathFor(item.route)}
      className={`${className}${current === item.route.name ? " is-active" : ""}`}
      aria-current={current === item.route.name ? "page" : undefined}
      onClick={go(item.route)}
    >
      <span aria-hidden className={`${className}__icon`}>
        {item.icon}
      </span>
      <span className={`${className}__label`}>{item.label}</span>
    </a>
  );

  return (
    <UiModeContext.Provider value={uiMode}>
      <div className={`app-shell ${effectiveDark ? "theme-dark" : "theme-light"} mode-${uiMode}`}>
        <a href="#main" className="skip-link">
          Saltar al contenido
        </a>
        <header className="app-header">
          <a href="/" className="app-header__brand" onClick={go({ name: "home" })}>
            <span aria-hidden>✈︎</span> Bitácora
          </a>
          <nav className="top-nav" aria-label="Secciones">
            {NAV.filter((n) => n.desktop).map((item) => navLink(item, "top-nav__link"))}
            <details className={`top-nav__more${NAV.some((n) => !n.desktop && n.route.name === current) ? " is-active" : ""}`}>
              <summary className="top-nav__link">
                <span className="top-nav__link__label">Más</span> ▾
              </summary>
              <div className="top-nav__menu" onClick={(e) => (e.currentTarget.parentElement as HTMLDetailsElement).removeAttribute("open")}>
                {NAV.filter((n) => !n.desktop).map((item) => navLink(item, "more-sheet__link"))}
              </div>
            </details>
          </nav>
          <div className="app-header__controls">
            <OutboxBadge onOpen={() => navigate({ name: "airfield" })} />
            <div className="segmented" role="group" aria-label="Densidad de la interfaz">
              {(["minimal", "detailed"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={uiMode === m ? "is-active" : ""}
                  aria-pressed={uiMode === m}
                  onClick={() => setUiMode(m)}
                >
                  {m === "minimal" ? "Mínimo" : "Detalle"}
                </button>
              ))}
            </div>
            <AppearanceToggle value={dayNightMode} onChange={setDayNightMode} />
          </div>
        </header>

        <main id="main" className="app-main">
          {route.name === "home" && <Dashboard navigate={navigate} />}
          {route.name === "flights" && <Flights navigate={navigate} />}
          {route.name === "flight-new" && <FlightForm navigate={navigate} />}
          {route.name === "flight-edit" && <FlightForm navigate={navigate} flightId={route.id} />}
          {route.name === "flight" && <FlightDetail navigate={navigate} flightId={route.id} dark={effectiveDark} />}
          {route.name === "progress" && <Progress />}
          {route.name === "theory" && <Theory />}
          {route.name === "preflight" && <Preflight />}
          {route.name === "documents" && <Documents />}
          {route.name === "map" && <MapPage navigate={navigate} dark={effectiveDark} />}
          {route.name === "fleet" && <Fleet />}
          {route.name === "settings" && <SettingsPage />}
          {route.name === "airfield" && <Airfield navigate={navigate} />}
          {route.name === "expenses" && <Expenses />}
          {route.name === "print" && <PrintLogbook navigate={navigate} />}
          {route.name === "mechanics" && <Mechanics navigate={navigate} />}
        </main>

        <footer className="app-footer muted">
          © {new Date().getFullYear()}{" "}
          <a href="https://andreaosma.com" target="_blank" rel="noreferrer">
            Andrea Osma Rafael
          </a>
        </footer>

        <nav className="bottom-nav" aria-label="Secciones principales">
          {NAV.filter((n) => n.primary).map((item) => navLink(item, "bottom-nav__link"))}
          <button
            type="button"
            className={`bottom-nav__link${!NAV.find((n) => n.primary && n.route.name === current) ? " is-active" : ""}`}
            aria-expanded={moreOpen}
            aria-controls="more-sheet"
            onClick={() => setMoreOpen((v) => !v)}
          >
            <span aria-hidden className="bottom-nav__link__icon">
              ☰
            </span>
            <span className="bottom-nav__link__label">Más</span>
          </button>
        </nav>
        {moreOpen && (
          <>
            <div className="sheet-backdrop" onClick={() => setMoreOpen(false)} aria-hidden />
            <div id="more-sheet" className="more-sheet" role="menu">
              {NAV.filter((n) => !n.primary).map((item) => navLink(item, "more-sheet__link"))}
            </div>
          </>
        )}
      </div>
    </UiModeContext.Provider>
  );
}
