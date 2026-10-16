"""Lecturas de motor por vuelo (el «OBD» de un ULM sin aviónica) y su comparación con los
límites del manual que el piloto apunta en la aeronave.

Funciones puras, sin BD. Los rangos de PARAMS solo sirven para rechazar erratas
(una temperatura de aceite de 900 °C), nunca como límites operativos: esos los pone el
usuario desde el manual de su motor.
"""
from __future__ import annotations

from typing import Optional

# clave, etiqueta, unidad, mínimo y máximo plausibles (validación de entrada)
PARAMS: list[tuple[str, str, str, float, float]] = [
    ("runup_rpm", "Rpm de la prueba de motor", "rpm", 0, 8000),
    ("drop_a", "Caída de rpm, circuito A", "rpm", 0, 2000),
    ("drop_b", "Caída de rpm, circuito B", "rpm", 0, 2000),
    ("oil_temp", "Temperatura de aceite", "°C", -40, 200),
    ("oil_press", "Presión de aceite", "bar", 0, 15),
    ("cht", "Temp. culata / refrigerante", "°C", -40, 250),
    ("fuel_left", "Combustible al aterrizar", "l", 0, 500),
]
# Derivado: diferencia entre las caídas de los dos circuitos.
DERIVED = [("drop_diff", "Diferencia entre circuitos", "rpm")]
# Solo para límites: la caída máxima del manual vale para los dos circuitos.
LIMIT_ALIASES = {"drop": ("drop_a", "drop_b")}

PARAM_KEYS = {k for k, *_ in PARAMS}
ALL_KEYS = PARAM_KEYS | {k for k, *_ in DERIVED} | set(LIMIT_ALIASES)
LABEL = {k: (label, unit) for k, label, unit, *_ in PARAMS} | {k: (label, unit) for k, label, unit in DERIVED}


def validate(data: Optional[dict]) -> Optional[dict]:
    """Normaliza las lecturas: solo claves conocidas, números en rango; vacío → None."""
    if not data:
        return None
    out: dict[str, float] = {}
    bounds = {k: (lo, hi) for k, _l, _u, lo, hi in PARAMS}
    for key, value in data.items():
        if key not in PARAM_KEYS:
            raise ValueError(f"Parámetro de motor desconocido: {key}")
        if value is None or value == "":
            continue
        try:
            number = float(value)
        except (TypeError, ValueError) as exc:
            raise ValueError(f"{LABEL[key][0]}: no es un número") from exc
        lo, hi = bounds[key]
        if not lo <= number <= hi:
            raise ValueError(f"{LABEL[key][0]}: {number:g} fuera de rango ({lo:g}–{hi:g} {LABEL[key][1]})")
        out[key] = number
    return out or None


def with_derived(data: Optional[dict]) -> dict[str, float]:
    values = dict(data or {})
    if "drop_a" in values and "drop_b" in values:
        values["drop_diff"] = abs(values["drop_a"] - values["drop_b"])
    return values


def numeric_limits(limits: list[dict]) -> dict[str, tuple[Optional[float], Optional[float]]]:
    """De engine_limits del avión, los que tienen parámetro y mínimo y/o máximo."""
    out = {}
    for lim in limits or []:
        param = lim.get("param")
        if param in ALL_KEYS and (lim.get("min") is not None or lim.get("max") is not None):
            for key in LIMIT_ALIASES.get(param, (param,)):
                out[key] = (lim.get("min"), lim.get("max"))
    return out


def alerts(data: Optional[dict], limits: list[dict]) -> list[dict]:
    """Lecturas fuera de los límites del manual."""
    values = with_derived(data)
    found = []
    for param, (lo, hi) in numeric_limits(limits).items():
        if param not in values:
            continue
        v = values[param]
        label, unit = LABEL[param]
        if lo is not None and v < lo:
            found.append({"param": param, "value": v, "min": lo, "max": hi, "text": f"{label}: {v:g} {unit}, por debajo del mínimo ({lo:g})"})
        elif hi is not None and v > hi:
            found.append({"param": param, "value": v, "min": lo, "max": hi, "text": f"{label}: {v:g} {unit}, por encima del máximo ({hi:g})"})
    # Sin caída al probar un circuito: posible circuito que no corta (no depende del manual).
    for side in ("a", "b"):
        if values.get(f"drop_{side}") == 0 and "runup_rpm" in values:
            found.append({
                "param": f"drop_{side}", "value": 0, "min": None, "max": None,
                "text": f"Sin caída en el circuito {side.upper()}: comprueba que el interruptor corta de verdad",
            })
    return found
