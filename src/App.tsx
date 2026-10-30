import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
import { readStored, UiModeContext, writeStored } from "./ui";
import { ChevronDown, CloudSun, Compass, Euro, Icon, IdCard, Library, Map, Menu, NotebookTabs, Plane, PlaneTakeoff, Settings, Target, Wrench } from "./vendor/icons";

// primary: barra inferior en móvil. desktop: primero en la barra superior, que enseña todo lo que
// quepa y solo lo demás va a «Más» (sin «Más» si cabe todo).
type NavItem = { route: Route; label: string; icon: string; primary?: boolean; desktop?: boolean };

// densidad: no aplica — en una bitácora de vuelo todo es dato de uso diario (decisión de Andrea,
// 2026-10-30): sin selector mínimo/detalle, siempre todo visible.
const UI_MODE = "detailed" as const;

/** Cuántos enlaces caben en la barra (el resto, a «Más»). Mide una copia invisible de los enlaces
 *  y vuelve a medir al cambiar el ancho. */
function usePriorityNav(count: number) {
  const navRef = useRef<HTMLElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(count);
  useLayoutEffect(() => {
    const nav = navRef.current;
    const measure = measureRef.current;
    if (!nav || !measure) return;
    const calc = () => {
      const widths = Array.from(measure.children).map((c) => (c as HTMLElement).getBoundingClientRect().width);
      const more = widths.pop() ?? 0; // la última copia es «Más»
      const gap = parseFloat(getComputedStyle(nav).columnGap) || 0;
      const avail = nav.clientWidth;
      const total = widths.reduce((sum, w, i) => sum + w + (i ? gap : 0), 0);
      if (total <= avail) return setVisible(widths.length);
      let used = 0;
      let k = 0;
      for (; k < widths.length; k++) {
        const next = used + widths[k] + (k ? gap : 0);
        if (next + gap + more > avail) break;
        used = next;
      }
      setVisible(k);
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(nav);
    return () => ro.disconnect();
  }, [count]);
  return { navRef, measureRef, visible };
}

const NAV: NavItem[] = [
  { route: { name: "home" }, desktop: true, label: "Panel", icon: Compass, primary: true },
  { route: { name: "flights" }, desktop: true, label: "Vuelos", icon: NotebookTabs, primary: true },
  { route: { name: "airfield" }, desktop: true, label: "Volar", icon: PlaneTakeoff, primary: true },
  { route: { name: "theory" }, desktop: true, label: "Teoría", icon: Library, primary: true },
  { route: { name: "progress" }, desktop: true, label: "Progreso", icon: Target },
  { route: { name: "preflight" }, desktop: true, label: "Prevuelo", icon: CloudSun },
  { route: { name: "documents" }, label: "Documentos", icon: IdCard },
  { route: { name: "map" }, label: "Mapa", icon: Map },
  { route: { name: "mechanics" }, desktop: true, label: "Mecánica", icon: Wrench },
  { route: { name: "fleet" }, label: "Flota", icon: Plane },
  { route: { name: "expenses" }, label: "Gastos", icon: Euro },
  { route: { name: "settings" }, label: "Ajustes", icon: Settings },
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
  const [systemDark, setSystemDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);

  useEffect(() => writeStored("bitacora-daynight", dayNightMode), [dayNightMode]);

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
  const nav = NAV;
  const topOrder = [...nav.filter((n) => n.desktop), ...nav.filter((n) => !n.desktop)];
  const { navRef, measureRef, visible } = usePriorityNav(topOrder.length);
  const topShown = topOrder.slice(0, visible);
  const topMore = topOrder.slice(visible);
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
        <Icon svg={item.icon} />
      </span>
      <span className={`${className}__label`}>{item.label}</span>
    </a>
  );

  return (
    <UiModeContext.Provider value={UI_MODE}>
      <div className={`app-shell ${effectiveDark ? "theme-dark" : "theme-light"} mode-${UI_MODE}`}>
        <a href="#main" className="skip-link">
          Saltar al contenido
        </a>
        <header className="app-header">
          <a href="/" className="app-header__brand ds-display" onClick={go({ name: "home" })}>
            <span aria-hidden><Icon svg={Plane} />︎</span> Bitácora
          </a>
          <nav className="top-nav" aria-label="Secciones" ref={navRef}>
            {topShown.map((item) => navLink(item, "top-nav__link"))}
            {topMore.length > 0 && (
              <details className={`top-nav__more${topMore.some((n) => n.route.name === current) ? " is-active" : ""}`}>
                <summary className="top-nav__link">
                  <span className="top-nav__link__label">Más</span> <Icon svg={ChevronDown} />
                </summary>
                <div className="top-nav__menu" onClick={(e) => (e.currentTarget.parentElement as HTMLDetailsElement).removeAttribute("open")}>
                  {topMore.map((item) => navLink(item, "more-sheet__link"))}
                </div>
              </details>
            )}
            {/* Copia invisible para medir (no se lee ni se enfoca). */}
            <div className="top-nav__measure" ref={measureRef} aria-hidden="true">
              {topOrder.map((item) => (
                <span key={item.route.name} className="top-nav__link">
                  <span className="top-nav__link__icon"><Icon svg={item.icon} /></span>
                  <span className="top-nav__link__label">{item.label}</span>
                </span>
              ))}
              <span className="top-nav__link"><span className="top-nav__link__label">Más</span> <Icon svg={ChevronDown} /></span>
            </div>
          </nav>
          <div className="app-header__controls">
            <OutboxBadge onOpen={() => navigate({ name: "airfield" })} />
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
          {nav.filter((n) => n.primary).map((item) => navLink(item, "bottom-nav__link"))}
          <button
            type="button"
            className={`bottom-nav__link${!nav.find((n) => n.primary && n.route.name === current) ? " is-active" : ""}`}
            aria-expanded={moreOpen}
            aria-controls="more-sheet"
            onClick={() => setMoreOpen((v) => !v)}
          >
            <span aria-hidden className="bottom-nav__link__icon">
              <Icon svg={Menu} />
            </span>
            <span className="bottom-nav__link__label">Más</span>
          </button>
        </nav>
        {moreOpen && (
          <>
            <div className="sheet-backdrop" onClick={() => setMoreOpen(false)} aria-hidden />
            <div id="more-sheet" className="more-sheet" role="menu">
              {nav.filter((n) => !n.primary).map((item) => navLink(item, "more-sheet__link"))}
            </div>
          </>
        )}
      </div>
    </UiModeContext.Provider>
  );
}
