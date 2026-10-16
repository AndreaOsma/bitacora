import { useCallback, useEffect, useState } from "react";

export type Route =
  | { name: "home" }
  | { name: "flights" }
  | { name: "flight-new" }
  | { name: "flight"; id: number }
  | { name: "flight-edit"; id: number }
  | { name: "progress" }
  | { name: "theory" }
  | { name: "preflight" }
  | { name: "documents" }
  | { name: "map" }
  | { name: "fleet" }
  | { name: "settings" }
  | { name: "airfield" }
  | { name: "expenses" }
  | { name: "print" }
  | { name: "mechanics" };

const STATIC: Record<string, Route> = {
  "/": { name: "home" },
  "/vuelos": { name: "flights" },
  "/vuelos/nuevo": { name: "flight-new" },
  "/progreso": { name: "progress" },
  "/teoria": { name: "theory" },
  "/prevuelo": { name: "preflight" },
  "/documentos": { name: "documents" },
  "/mapa": { name: "map" },
  "/flota": { name: "fleet" },
  "/ajustes": { name: "settings" },
  "/volar": { name: "airfield" },
  "/gastos": { name: "expenses" },
  "/vuelos/imprimir": { name: "print" },
  "/mecanica": { name: "mechanics" },
};

function parsePath(pathname: string): Route {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (STATIC[clean]) return STATIC[clean];
  const flight = clean.match(/^\/vuelos\/(\d+)(\/editar)?$/);
  if (flight) {
    const id = Number(flight[1]);
    return flight[2] ? { name: "flight-edit", id } : { name: "flight", id };
  }
  return { name: "home" };
}

export function pathFor(route: Route): string {
  switch (route.name) {
    case "flight":
      return `/vuelos/${route.id}`;
    case "flight-edit":
      return `/vuelos/${route.id}/editar`;
    default:
      return Object.entries(STATIC).find(([, r]) => r.name === route.name)?.[0] ?? "/";
  }
}

export type Navigate = (route: Route) => void;

export function useRoute() {
  const [route, setRoute] = useState<Route>(() => parsePath(window.location.pathname));

  useEffect(() => {
    const onPopState = () => setRoute(parsePath(window.location.pathname));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const navigate = useCallback<Navigate>((next) => {
    const path = pathFor(next);
    if (path !== window.location.pathname) {
      window.history.pushState({}, "", path);
    }
    setRoute(next);
    window.scrollTo({ top: 0 });
  }, []);

  return { route, navigate };
}
