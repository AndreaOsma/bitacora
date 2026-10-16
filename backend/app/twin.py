"""Gemelo digital de la aeronave: estado de cada pieza para el modelo 3D de Mecánica.

Cada incidencia o tarea de mantenimiento se asigna a una pieza:

1. Si el usuario la eligió (campo `component`), esa manda: "propeller", "engine",
   o "engine.<subpieza>" para una pieza concreta del Rotax.
2. Si no, por palabras clave sobre el texto libre, comparando PALABRAS COMPLETAS (nunca
   subcadenas: "pala" no casa con "palanca", "taque" no casa con "ataque") y quedándose
   con la coincidencia más larga ("motor de arranque" gana a "motor"). Una palabra clave
   terminada en "*" casa como prefijo ("refrigera*" → refrigerante, refrigeración).

Cada pieza enlaza además con su tema de «Aprende» (src/content/mechanics.ts).
"""
from __future__ import annotations

import re
import unicodedata
from datetime import date
from typing import Optional

from sqlalchemy.orm import Session

from . import models

# id, nombre, tema de «Aprende», palabras clave (sin tildes, minúsculas; frases permitidas)
PARTS: list[tuple[str, str, str, tuple[str, ...]]] = [
    ("propeller", "Hélice", "propeller", ("helice", "pala", "palas", "spinner", "cono de la helice", "buje", "paso de la helice")),
    ("engine", "Motor (Rotax)", "rotax", (
        "motor", "rotax", "aceite", "cilindro*", "culata*", "compresion", "carburador*", "carburacion", "bujia*", "encendido",
        "refrigera*", "radiador", "manguito*", "escape", "termostato", "reductora", "carter", "palanca de gases", "gases",
        "acelerador", "ralenti", "rpm", "temperatura de aceite", "presion de aceite", "cht", "egt",
    )),
    ("fuel", "Combustible", "fuel", (
        "combustible", "gasolina", "deposito*", "tanque*", "bomba de combustible", "bomba de gasolina", "bomba electrica",
        "grifo", "selector de combustible", "filtro de gasolina", "filtro de combustible", "drenaje", "mogas", "avgas",
    )),
    ("electrical", "Sistema eléctrico", "electrical", (
        "bateria*", "alternador", "generador", "electric*", "fusible*", "disyuntor*", "regulador", "luz", "luces",
        "motor de arranque", "testigo de carga", "voltaje", "master",
    )),
    ("instruments", "Instrumentos y pitot", "pitot-static", (
        "instrumento*", "pitot", "estatica", "toma estatica", "anemometro", "altimetro", "variometro", "panel", "efis",
        "radio", "transponder*", "transpondedor", "gps", "brujula", "tacometro", "horimetro",
    )),
    ("controls", "Mandos de vuelo", "controls", (
        "mando*", "aleron*", "timon", "timones", "profundidad", "flap*", "cable*", "trim", "compensador", "palanca",
        "pedal*", "bisagra*", "varilla de mando",
    )),
    ("wings", "Alas y montantes", "airframe", (
        "ala", "alas", "montante*", "tela", "entelado", "revestimiento", "borde de ataque", "borde de salida", "punta de ala",
        "extrados", "intrados",
    )),
    ("gear", "Tren y frenos", "landing-gear", (
        "tren", "rueda*", "neumatico*", "freno*", "amortiguador*", "carenado*", "pata", "patas", "patin", "rueda de morro",
        "cojinete de rueda", "liquido de frenos",
    )),
    ("parachute", "Paracaídas balístico", "parachute", ("paracaidas", "balistico", "cohete", "pasador del paracaidas")),
    ("airframe", "Célula y cabina", "airframe", (
        "fuselaje", "celula", "estructura", "cola", "empenaje", "deriva", "remache*", "grieta*", "cabina", "cupula",
        "puerta*", "asiento*", "cinturon*", "arnes*", "parabrisas",
    )),
]
PART_IDS = {pid for pid, *_ in PARTS}
_RANK = {"ok": 0, "info": 1, "warn": 2, "danger": 3}
# Piezas del avión cuyo contenido puede caer dentro del Rotax (bomba de combustible del
# motor, generador y motor de arranque).
ENGINE_SCOPE = {"engine", "fuel", "electrical"}


def _tokens(text: str) -> list[str]:
    text = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode().lower()
    return re.findall(r"[a-z0-9]+", text)


def _phrase_len(tokens: list[str], phrase: str) -> int:
    """Nº de palabras de `phrase` si aparece seguida en `tokens` (palabra completa o
    prefijo si termina en *), o 0."""
    words = phrase.split()
    n = len(words)
    for i in range(len(tokens) - n + 1):
        ok = True
        for j, w in enumerate(words):
            tok = tokens[i + j]
            if w.endswith("*"):
                if not tok.startswith(w[:-1]):
                    ok = False
                    break
            elif tok != w:
                ok = False
                break
        if ok:
            return n
    return 0


def _best(text: str, table: list[tuple[str, tuple[str, ...]]]) -> Optional[str]:
    """Pieza con la coincidencia más larga; a igualdad, la primera de la tabla."""
    tokens = _tokens(text)
    best_id, best_len = None, 0
    for pid, words in table:
        length = max((_phrase_len(tokens, w) for w in words), default=0)
        if length > best_len:
            best_id, best_len = pid, length
    return best_id


def part_for(text: str) -> Optional[str]:
    return _best(text, [(pid, words) for pid, _n, _t, words in PARTS])


def _split(component: Optional[str]) -> tuple[Optional[str], Optional[str]]:
    """'engine.oil' → ('engine', 'oil'); 'gear' → ('gear', None); valores raros → (None, None)."""
    if not component:
        return None, None
    plane, _, sub = component.partition(".")
    if plane not in PART_IDS:
        return None, None
    return plane, (sub if sub in ENGINE_PART_IDS else None)


def plane_part(text: str, component: Optional[str] = None) -> Optional[str]:
    plane, _ = _split(component)
    return plane or part_for(text)


def _when(m) -> str:
    when = []
    if m.hours_left is not None:
        when.append(f"{abs(m.hours_left):g} h" + (" de retraso" if m.hours_left < 0 else " restantes"))
    if m.days_left is not None:
        when.append(f"{abs(m.days_left)} días" + (" de retraso" if m.days_left < 0 else " restantes"))
    return f" ({', '.join(when)})" if when else ""


def _entries(db: Session, aircraft_id: int, maintenance: list):
    """(texto, componente, item) de incidencias abiertas y mantenimiento vencido o próximo."""
    for sq in db.query(models.Squawk).filter(models.Squawk.aircraft_id == aircraft_id, models.Squawk.resolved_on.is_(None)):
        level = {"grounding": "danger", "limiting": "warn"}.get(sq.severity, "info")
        yield sq.description, getattr(sq, "component", None), {"kind": "squawk", "level": level, "text": sq.description[:160]}
    for m in maintenance:
        if m.status in ("overdue", "soon"):
            life = getattr(m, "kind", "recurring") == "life"
            word = ("Fin de vida" if life else "Vencido") if m.status == "overdue" else ("Fin de vida pronto" if life else "Pronto")
            yield m.title, getattr(m, "component", None), {
                "kind": "maintenance",
                "level": "warn" if m.status == "overdue" else "info",
                "text": f"{word}: {m.title}{_when(m)}",
            }


def build_twin(db: Session, aircraft_id: int, maintenance: list, today: Optional[date] = None) -> dict:
    """maintenance: los MaintenanceOut ya calculados por el resumen de mecánica."""
    items: dict[str, list[dict]] = {pid: [] for pid in PART_IDS}
    unassigned: list[dict] = []
    for text, component, item in _entries(db, aircraft_id, maintenance):
        pid = plane_part(text, component)
        (items[pid] if pid in items else unassigned).append(item)

    out = []
    for pid, name, topic, _words in PARTS:
        entries = sorted(items[pid], key=lambda e: -_RANK[e["level"]])
        status = max((e["level"] for e in entries), key=_RANK.__getitem__, default="ok")
        out.append({"id": pid, "name": name, "topic": topic, "status": status, "items": entries})
    return {"components": out, "unassigned": unassigned}


# ---------------------------------------------------------------------------
# Rotax 912 por dentro: incidencias y mantenimiento → subpiezas del motor.
# ---------------------------------------------------------------------------

ENGINE_PARTS: list[tuple[str, str, tuple[str, ...]]] = [
    ("gearbox", "Reductora y brida de la hélice", ("reductora", "caja reductora", "embrague", "slipper", "amortiguador de torsion", "brida")),
    ("carbs", "Carburadores", (
        "carburador*", "carburacion", "sincroniz*", "cuba*", "flotador*", "ralenti", "estrangulador", "starter", "choke",
        "hielo en el carburador", "calefaccion de carburador",
    )),
    ("ignition", "Doble encendido", ("bujia*", "encendido", "circuito de encendido", "modulo de encendido", "magneto*", "caida de rpm")),
    ("oil", "Lubricación por cárter seco", (
        "aceite", "carter seco", "deposito de aceite", "radiador de aceite", "presion de aceite", "temperatura de aceite",
        "filtro de aceite", "gorgoteo",
    )),
    ("cooling", "Circuito de refrigerante", (
        "refrigerante", "liquido refrigerante", "refrigeracion", "radiador", "vaso de expansion", "manguito*", "termostato",
        "cht", "temperatura de culata", "bomba de agua",
    )),
    ("heads", "Culatas", ("culata*", "junta de culata")),
    ("valvetrain", "Válvulas, varillas y balancines", ("valvula*", "varilla*", "balancin*", "taque hidraulico", "taques", "arbol de levas", "levas")),
    ("cylinders", "Cilindros", ("cilindro*", "compresion", "aletas", "egt")),
    ("pistons", "Pistones", ("piston*", "segmento*")),
    ("crank", "Cigüeñal y bielas", ("ciguenal", "biela*", "cojinete de biela", "cojinetes del ciguenal")),
    ("crankcase", "Cárter", ("carter", "bloque", "bloque motor", "respiradero del carter")),
    ("exhaust", "Escape", ("escape", "silencioso", "colector de escape")),
    ("electrical", "Arranque y generador", ("motor de arranque", "arranque", "generador", "regulador", "rectificador", "testigo de carga")),
    ("fuel", "Bomba de combustible", ("bomba de combustible", "bomba de gasolina", "bomba mecanica", "presion de combustible", "filtro de gasolina", "filtro de combustible")),
]
ENGINE_PART_IDS = {pid for pid, *_ in ENGINE_PARTS}


def engine_part_for(text: str) -> Optional[str]:
    return _best(text, [(pid, words) for pid, _n, words in ENGINE_PARTS])


def build_engine_twin(db: Session, aircraft_id: int, maintenance: list) -> dict:
    """Solo lo que es del motor: lo asignado al motor (o a combustible/eléctrico pero con
    una subpieza concreta del Rotax), nunca frenos, alas ni el resto del avión."""
    parts: dict[str, list[dict]] = {}
    for text, component, item in _entries(db, aircraft_id, maintenance):
        plane, sub = _split(component)
        plane = plane or part_for(text)
        if plane not in ENGINE_SCOPE:
            continue
        sub = sub or engine_part_for(text)
        if sub is None or (plane != "engine" and sub not in ("fuel", "electrical")):
            continue
        parts.setdefault(sub, []).append(item)
    out = {}
    for pid, entries in parts.items():
        entries.sort(key=lambda e: -_RANK[e["level"]])
        out[pid] = {"status": entries[0]["level"], "items": entries}
    return {"kind": "rotax912", "parts": out}


def component_options() -> list[dict]:
    """Opciones para el selector de pieza en incidencias y mantenimiento."""
    opts = [{"id": pid, "label": name, "group": "Avión"} for pid, name, _t, _w in PARTS]
    opts += [{"id": f"engine.{pid}", "label": name, "group": "Dentro del motor"} for pid, name, _w in ENGINE_PARTS]
    return opts
