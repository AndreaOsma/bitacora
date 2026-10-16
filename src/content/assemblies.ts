/** Conjuntos de la aeronave en detalle (hélice, tren, mandos): fichas y palabras clave
 * para asignar incidencias y mantenimiento a cada pieza. Conocimiento general: manda el
 * manual de tu avión y de cada componente. */
import type { Assembly } from "../components/AssemblyScene";

export type PartInfo = { name: string; what: string; fails: string; care: string; keywords?: string[] };
export type AssemblyInfo = { title: string; topic: string; fallback: string; parts: Record<string, PartInfo> };

export const ASSEMBLIES: Partial<Record<Assembly, AssemblyInfo>> = {
  propeller: {
    title: "Hélice por dentro",
    topic: "propeller",
    fallback: "blades",
    parts: {
      blades: {
        name: "Palas",
        what: "Cada pala es un ala que gira: su perfil y su torsión (más paso en la raíz que en la punta) generan la tracción.",
        fails: "Muescas, grietas o delaminación por piedras y gravilla; desequilibrio que se nota como vibración.",
        care: "Inspección visual de bordes de ataque en cada prevuelo; las reparaciones, según el fabricante de la hélice.",
        keywords: ["pala", "muesca", "grieta", "vibraci"],
      },
      hub: {
        name: "Buje",
        what: "Sujeta las palas y fija su paso (ajustable en tierra en muchas hélices de ULM).",
        fails: "Palas con holgura o paso desigual entre ellas.",
        care: "Comprobar el apriete y que el paso de todas las palas es el mismo.",
        keywords: ["buje", "paso"],
      },
      bolts: {
        name: "Tornillos de la hélice",
        what: "Unen el buje a la brida de la reductora con un par de apriete concreto.",
        fails: "Pérdida de apriete (sobre todo en palas de madera, que cambian con la humedad).",
        care: "Revisar el par de apriete según el fabricante; frenado de seguridad en su sitio.",
        keywords: ["tornillo", "par de apriete", "apriete"],
      },
      spinner: {
        name: "Cono (spinner)",
        what: "Carenado aerodinámico del buje; también ayuda a dirigir el aire de refrigeración.",
        fails: "Grietas en el cono o en su placa de soporte.",
        care: "Revisar grietas y tornillos en el prevuelo.",
        keywords: ["spinner", "cono"],
      },
      flange: {
        name: "Brida de la reductora",
        what: "Salida de la reductora del motor a la que se atornilla la hélice.",
        fails: "Ruidos o holgura en la reductora; tras un golpe de hélice hay que inspeccionarla.",
        care: "Seguir el procedimiento de Rotax tras cualquier golpe de hélice.",
        keywords: ["brida", "reductora", "golpe de hélice", "golpe de helice"],
      },
    },
  },
  landing_gear: {
    title: "Tren de aterrizaje por dentro",
    topic: "landing-gear",
    fallback: "leg",
    parts: {
      leg: {
        name: "Pata principal (ballesta)",
        what: "Lámina de acero o composite que se flexiona para absorber el aterrizaje.",
        fails: "Grietas o deformación tras aterrizajes duros; anclajes al fuselaje flojos.",
        care: "Revisar grietas y anclajes tras un aterrizaje duro.",
        keywords: ["pata", "ballesta", "tren principal"],
      },
      tyre: {
        name: "Neumático",
        what: "Rueda de baja presión adecuada a pistas de tierra o hierba.",
        fails: "Presión baja, desgaste o cortes; reventón en el aterrizaje.",
        care: "Presión según el manual y estado de la banda en cada prevuelo.",
        keywords: ["neumático", "neumatico", "presión", "pinchazo"],
      },
      wheel: {
        name: "Llanta y rodamientos",
        what: "La llanta gira sobre rodamientos en el eje.",
        fails: "Rodamientos con holgura o ruido.",
        care: "Engrase y revisión de rodamientos en el plan de mantenimiento.",
        keywords: ["llanta", "rodamiento"],
      },
      axle: {
        name: "Eje",
        what: "Une la rueda a la pata.",
        fails: "Deformación tras un aterrizaje duro.",
        care: "Revisar la alineación de las ruedas.",
        keywords: ["eje"],
      },
      brake_disc: {
        name: "Disco de freno",
        what: "Disco unido a la rueda que la pinza aprieta.",
        fails: "Desgaste y corrosión.",
        care: "Revisar el espesor en el mantenimiento.",
        keywords: ["disco"],
      },
      brake_caliper: {
        name: "Pinza de freno",
        what: "Aprieta el disco cuando accionas el freno (normalmente hidráulico).",
        fails: "Pastillas gastadas, fugas o freno que no suelta.",
        care: "Comprobar la frenada en el rodaje y las pastillas en el mantenimiento.",
        keywords: ["pinza", "pastilla", "freno"],
      },
      brake_line: {
        name: "Tubo de freno",
        what: "Lleva el líquido desde la bomba de freno hasta la pinza.",
        fails: "Fugas, aire en el circuito (freno esponjoso).",
        care: "Revisar fugas y el nivel del líquido de frenos.",
        keywords: ["líquido de frenos", "liquido de frenos", "esponjoso", "tubo de freno"],
      },
      fairing: {
        name: "Carenado de rueda",
        what: "Reduce la resistencia aerodinámica de la rueda.",
        fails: "Grietas; barro o hierba acumulados que frenan la rueda.",
        care: "Limpiar por dentro tras operar en pistas de tierra o hierba.",
        keywords: ["carenado"],
      },
      nose_leg: {
        name: "Pata delantera",
        what: "Pata del morro con amortiguación (muelle o elastómeros) y, a menudo, dirección con los pedales.",
        fails: "Amortiguación agotada, shimmy (vibración de la rueda delantera), holguras.",
        care: "No cargar el morro en el rodaje por terreno irregular; revisar holguras.",
        keywords: ["delantera", "morro", "shimmy"],
      },
    },
  },
  flight_controls: {
    title: "Mandos de vuelo por dentro",
    topic: "controls",
    fallback: "cables",
    parts: {
      stick: {
        name: "Palanca",
        what: "Mueve los alerones (a izquierda y derecha) y la profundidad (adelante y atrás).",
        fails: "Holguras o roces en el recorrido.",
        care: "Comprobar el recorrido libre y correcto de todos los mandos en el prevuelo.",
        keywords: ["palanca", "mando"],
      },
      pedals: {
        name: "Pedales",
        what: "Mueven el timón de dirección y, a menudo, la rueda delantera y los frenos.",
        fails: "Holgura o dureza.",
        care: "Revisar el recorrido en el prevuelo.",
        keywords: ["pedal"],
      },
      cables: {
        name: "Cables y varillas",
        what: "Transmiten el movimiento de los mandos a las superficies.",
        fails: "Cables deshilachados, tensión incorrecta o varillas con holgura.",
        care: "Inspección de cables, tensores y frenados en el mantenimiento.",
        keywords: ["cable", "varilla", "tensor"],
      },
      pulleys: {
        name: "Poleas",
        what: "Guían los cables por el fuselaje.",
        fails: "Poleas gastadas o cables fuera de su guía.",
        care: "Revisar en las inspecciones periódicas.",
        keywords: ["polea"],
      },
      ailerons: {
        name: "Alerones",
        what: "Se mueven en sentidos opuestos para inclinar el avión (alabeo).",
        fails: "Holgura en bisagras, superficie dañada.",
        care: "Revisar bisagras y que no haya juego anormal.",
        keywords: ["alerón", "aleron", "bisagra"],
      },
      elevator: {
        name: "Timón de profundidad",
        what: "Sube o baja el morro (cabeceo).",
        fails: "Holguras o roces.",
        care: "Revisar el recorrido completo en el prevuelo.",
        keywords: ["profundidad"],
      },
      rudder: {
        name: "Timón de dirección",
        what: "Mueve el morro a izquierda y derecha (guiñada) y coordina los virajes.",
        fails: "Holgura en bisagras o cables.",
        care: "Revisar el recorrido y las bisagras.",
        keywords: ["timón de dirección", "timon de direccion", "timón", "timon"],
      },
      trim: {
        name: "Compensador (trim)",
        what: "Pequeña superficie que descarga la fuerza en la palanca.",
        fails: "Trim que se mueve solo o sin recorrido.",
        care: "Comprobar que está en posición de despegue antes de despegar.",
        keywords: ["trim", "compensador"],
      },
    },
  },
};

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function partForText(info: AssemblyInfo, text: string): string {
  const t = norm(text);
  for (const [id, p] of Object.entries(info.parts)) {
    if (p.keywords?.some((k) => t.includes(norm(k)))) return id;
  }
  return info.fallback;
}
