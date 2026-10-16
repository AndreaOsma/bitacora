import { describe, expect, it } from "vitest";
import type { Checklist, Flight, FlightIn } from "../api";
import { diffHHMM, hhmm, parseDuration } from "../format";
import { checklistFromText, checklistToText } from "./checklistText";
import { enqueue, readOutbox, syncOutbox, type KV } from "./outbox";
import { checklistFor, suggestedChecklists } from "./phases";
import { pitotStatic } from "./pitot";
import { carbIceRisk, densityAltitudeFt, ignitionCheck, pressureAltitudeFt, relativeHumidity } from "./atmos";
import { fromEngineData, toEngineData } from "./engineParams";
import { applyAnswerKey, parseAnswerKey, parseQuestionText } from "./questionText";
import { oppositeRunway, windComponents } from "./wind";

describe("format", () => {
  it("formatea minutos como h:mm", () => {
    expect(hhmm(95)).toBe("1:35");
    expect(hhmm(0)).toBe("0:00");
    expect(hhmm(-30)).toBe("-0:30");
  });

  it("entiende h:mm, decimal y minutos", () => {
    expect(parseDuration("1:35")).toBe(95);
    expect(parseDuration("1,5")).toBe(90);
    expect(parseDuration("45")).toBe(45);
    expect(parseDuration("1:75")).toBeNull();
    expect(parseDuration("abc")).toBeNull();
  });

  it("calcula diferencias de hora cruzando medianoche", () => {
    expect(diffHHMM("10:00", "11:05")).toBe(65);
    expect(diffHHMM("23:30", "00:15")).toBe(45);
    expect(diffHHMM(null, "10:00")).toBeNull();
    expect(diffHHMM("10:00", "10:00")).toBe(0);
  });
});

describe("viento", () => {
  it("separa cara y cruzado", () => {
    const { head, cross } = windComponents(90, 120, 20);
    expect(head).toBeCloseTo(17.32, 1);
    expect(cross).toBeCloseTo(10, 5);
  });

  it("viento de cola sale negativo", () => {
    expect(windComponents(90, 270, 10).head).toBeCloseTo(-10, 5);
  });

  it("pista opuesta", () => {
    expect(oppositeRunway(9)).toBe(27);
    expect(oppositeRunway(36)).toBe(18);
    expect(oppositeRunway(18)).toBe(36);
  });
});

describe("checklists en texto", () => {
  it("ida y vuelta", () => {
    const text = "# Exterior\nCombustible — Cantidad y drenaje\nHélice\n\n# Cabina\nCinturones - Abrochados";
    const sections = checklistFromText(text);
    expect(sections).toEqual([
      { title: "Exterior", items: [{ label: "Combustible", check: "Cantidad y drenaje" }, { label: "Hélice", check: "" }] },
      { title: "Cabina", items: [{ label: "Cinturones", check: "Abrochados" }] },
    ]);
    expect(checklistFromText(checklistToText(sections))).toEqual(sections);
  });
});

describe("test pegado desde PDF", () => {
  const TEST = `
1. ¿Qué indica el QNH con el avión en tierra?
a) La altura sobre el aeródromo
b) La elevación del aeródromo *
c) El nivel de vuelo
2. Una pérdida se produce cuando
se supera
a) la velocidad máxima
b) el ángulo de ataque crítico
c) el factor de carga
`;

  it("reconoce preguntas, opciones, líneas partidas y la marca *", () => {
    const qs = parseQuestionText(TEST);
    expect(qs).toHaveLength(2);
    expect(qs[0].correct_index).toBe(1);
    expect(qs[0].options[1]).toBe("La elevación del aeródromo");
    expect(qs[1].text).toBe("Una pérdida se produce cuando se supera");
    expect(qs[1].correct_index).toBeNull();
  });

  it("aplica una clave de respuestas aparte", () => {
    const key = parseAnswerKey("1-b, 2 B");
    expect(key.get(2)).toBe(1);
    const qs = applyAnswerKey(parseQuestionText(TEST), key);
    expect(qs[1].correct_index).toBe(1);
  });

  it("descarta preguntas sin opciones", () => {
    expect(parseQuestionText("1. Solo enunciado\n2. Otro")).toEqual([]);
  });
});

describe("cola sin conexión", () => {
  const memoryStore = (): KV => {
    const m = new Map<string, string>();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
  };
  const payload = (over: Partial<FlightIn> = {}): FlightIn => ({
    date: "2026-10-09",
    aircraft_id: 1,
    departure_id: null,
    arrival_id: null,
    off_block: null,
    takeoff: "10:00",
    landing: "11:00",
    on_block: null,
    duration_min: 60,
    role: "dual",
    cross_country: false,
    landings: 3,
    instructor: "",
    instructor_signed: false,
    remarks: "",
    lesson_notes: "",
    exercises: [],
    engine_data: null,
    ...over,
  });
  const asFlight = (p: FlightIn, id: number) => ({ ...p, id }) as unknown as Flight;

  it("sube lo pendiente y vacía la cola", async () => {
    const store = memoryStore();
    enqueue(store, payload());
    enqueue(store, payload({ takeoff: "12:00", landing: "12:40", duration_min: 40 }));
    const created: FlightIn[] = [];
    const res = await syncOutbox({
      store,
      listExisting: async () => [],
      create: async (p) => {
        created.push(p);
        return asFlight(p, created.length);
      },
    });
    expect(res).toEqual({ synced: 2, remaining: 0 });
    expect(created).toHaveLength(2);
    expect(readOutbox(store)).toEqual([]);
  });

  it("no duplica un vuelo que el servidor ya tiene", async () => {
    const store = memoryStore();
    enqueue(store, payload());
    let calls = 0;
    const res = await syncOutbox({
      store,
      listExisting: async () => [asFlight(payload(), 7)],
      create: async (p) => {
        calls += 1;
        return asFlight(p, 8);
      },
    });
    expect(calls).toBe(0);
    expect(res.remaining).toBe(0);
  });

  it("se detiene sin perder nada si sigue sin red", async () => {
    const store = memoryStore();
    enqueue(store, payload());
    const offline = Object.assign(new Error("Sin conexión"), { name: "NetworkError" });
    const res = await syncOutbox({
      store,
      listExisting: async () => [],
      create: async () => {
        throw offline;
      },
    });
    expect(res.remaining).toBe(1);
    expect(res.error).toBe("Sin conexión");
  });

  it("deja en cola con el motivo los vuelos que el servidor rechaza", async () => {
    const store = memoryStore();
    enqueue(store, payload());
    const res = await syncOutbox({
      store,
      listExisting: async () => [],
      create: async () => {
        throw new Error("La fecha del vuelo no puede ser futura");
      },
    });
    expect(res.remaining).toBe(1);
    expect(readOutbox(store)[0].lastError).toContain("futura");
  });
});

describe("checklists por fase", () => {
  const mk = (id: number, phase: Checklist["phase"], aircraft_id: number | null): Checklist => ({
    id,
    phase,
    aircraft_id,
    name: `${phase}-${aircraft_id ?? "gen"}`,
    sections: [],
    position: 0,
  });
  const lists = [mk(1, "before_takeoff", null), mk(2, "before_takeoff", 7), mk(3, "taxi", null), mk(4, "shutdown", null)];

  it("prefiere la del avión y cae a la genérica", () => {
    expect(checklistFor(lists, "before_takeoff", 7)?.id).toBe(2);
    expect(checklistFor(lists, "before_takeoff", 9)?.id).toBe(1);
    expect(checklistFor(lists, "before_takeoff", null)?.id).toBe(1);
    expect(checklistFor(lists, "approach", 7)).toBeUndefined();
  });

  it("sugiere en orden de cabina según el momento del vuelo", () => {
    expect(suggestedChecklists(lists, "engine", 7).map((c) => c.id)).toEqual([3, 2]);
    expect(suggestedChecklists(lists, "landed", null).map((c) => c.id)).toEqual([4]);
  });
});

describe("simulador pitot-estática", () => {
  it("todo libre: todo correcto", () => {
    const r = pitotStatic(false, false, "climb");
    expect([r.asi.ok, r.alt.ok, r.vsi.ok]).toEqual([true, true, true]);
  });

  it("estática tapada: altímetro congelado, vario a cero, anemómetro corto al subir", () => {
    const r = pitotStatic(false, true, "climb");
    expect(r.alt.value).toBe("Congelado");
    expect(r.vsi.value).toBe("Cero");
    expect(r.asi.value).toBe("Indica menos");
    expect(pitotStatic(false, true, "descent").asi.value).toBe("Indica más");
  });

  it("pitot tapado: el anemómetro hace de altímetro", () => {
    expect(pitotStatic(true, false, "climb").asi.value).toBe("Aumenta");
    expect(pitotStatic(true, false, "descent").asi.value).toBe("Disminuye");
    expect(pitotStatic(true, false, "climb").alt.ok).toBe(true);
  });
});

describe("atmósfera y motor", () => {
  it("humedad relativa por Magnus", () => {
    expect(relativeHumidity(20, 20)).toBeCloseTo(100, 5);
    expect(relativeHumidity(20, 5)).toBeGreaterThan(35);
    expect(relativeHumidity(20, 5)).toBeLessThan(40);
  });

  it("riesgo de hielo en carburador", () => {
    expect(carbIceRisk(15, 13).risk).toBe("high"); // muy húmedo y templado
    expect(carbIceRisk(25, 12).risk).toBe("low");
    expect(carbIceRisk(40, 38).risk).toBe("low"); // fuera de rango de temperatura
  });

  it("altitud de presión y de densidad (reglas de manual)", () => {
    expect(pressureAltitudeFt(0, 1013)).toBe(0);
    expect(pressureAltitudeFt(1742, 1003)).toBe(2042);
    expect(densityAltitudeFt(0, 1013, 15)).toBe(0); // ISA a nivel del mar
    // 2000 ft PA, ISA 11 °C, OAT 31 °C → +20 °C × 120 = 2400 ft
    expect(densityAltitudeFt(2000, 1013, 31)).toBe(4400);
  });

  it("prueba de encendido", () => {
    expect(ignitionCheck(100, 110, 300, 115).status).toBe("ok");
    expect(ignitionCheck(0, 110, 300, 115).status).toBe("nogo");
    expect(ignitionCheck(350, 110, 300, 115).status).toBe("nogo");
    expect(ignitionCheck(100, 250, 300, 115).status).toBe("nogo");
    expect(ignitionCheck(100, 110, null, null).status).toBe("check");
  });
});

describe("lecturas de motor", () => {
  it("formulario ↔ datos", () => {
    expect(toEngineData({ oil_temp: "95", oil_press: "3,5", cht: "" })).toEqual({ oil_temp: 95, oil_press: 3.5 });
    expect(toEngineData({})).toBeNull();
    expect(fromEngineData({ oil_temp: 95 })).toEqual({ oil_temp: "95" });
  });
});
