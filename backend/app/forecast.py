"""Previsión para volar: evalúa por horas la respuesta de Open-Meteo con las mismas reglas
de go_nogo.py y la agrupa en franjas (mañana, mediodía, tarde) entre orto y ocaso.
Funciones puras (sin red ni BD) para poder testearlas.

No es una herramienta de decisión operacional: la decisión es del instructor y del piloto.
Un dato que falta nunca se da por bueno: cuenta como ámbar (o "sin datos" si falta todo).
"""
from __future__ import annotations

import math
import re
from dataclasses import asdict
from datetime import date, datetime, timedelta
from typing import Optional

from .go_nogo import _ORDER, SM_TO_M, Check, evaluate, wind_components
from .schemas import Minimums

# Variable de Open-Meteo → campo de la hora. Viento en kt; presión ≈ altura (975 hPa ≈ 1000 ft, 925 hPa ≈ 2500 ft).
HOURLY = {
    "temperature_2m": "temp_c",
    "dew_point_2m": "dew_c",
    "precipitation": "precip_mm",
    "precipitation_probability": "precip_prob",
    "weather_code": "weather_code",
    "cape": "cape",
    "visibility": "visibility_m",
    "cloud_cover_low": "cloud_low",
    "wind_speed_10m": "wind_kt",
    "wind_direction_10m": "wind_dir",
    "wind_gusts_10m": "gust_kt",
    "wind_speed_975hPa": "wind_1000_kt",
    "wind_direction_975hPa": "wind_1000_dir",
    "wind_speed_925hPa": "wind_2500_kt",
    "wind_direction_925hPa": "wind_2500_dir",
}
DAILY = ("sunrise", "sunset")

# Datos sin los que no se da una hora por buena.
_REQUIRED = {
    "wind_kt": "viento", "wind_dir": "dirección del viento", "gust_kt": "rachas", "visibility_m": "visibilidad",
    "cloud_low": "nubosidad baja", "temp_c": "temperatura", "dew_c": "punto de rocío", "precip_mm": "precipitación",
    "wind_1000_kt": "viento a 1000 ft", "wind_2500_kt": "viento a 2500 ft",
}

SLOTS = (("morning", "Mañana", 0, 12), ("noon", "Mediodía", 12, 16), ("afternoon", "Tarde", 16, 24))
CLOUD_BKN_PCT = 50  # nubosidad baja desde la que hay techo
FT_PER_DEWPOINT_SPREAD_C = 410  # base de nube ≈ 125 m por cada °C de (T − Td)
STORM_CODES = (95, 96, 99)
CAPE_MARGINAL, CAPE_NOGO = 500, 1000  # J/kg
PRECIP_MARGINAL_MM, PRECIP_NOGO_MM = 0.5, 2.0  # por hora


def _num(value) -> Optional[float]:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        return None
    return float(value)


def _time(value) -> Optional[datetime]:
    try:
        return datetime.fromisoformat(value)
    except (TypeError, ValueError):
        return None


def parse_forecast(raw) -> dict:
    """Respuesta de Open-Meteo (hora local, viento en kt) → {"hours": [...], "sun": {fecha: (orto, ocaso)}}.
    Lanza ValueError si no tiene la forma esperada; lo que falta en una hora queda en None."""
    hourly = raw.get("hourly") if isinstance(raw, dict) else None
    times = hourly.get("time") if isinstance(hourly, dict) else None
    if not isinstance(times, list):
        raise ValueError("respuesta sin datos horarios")
    columns = {field: hourly.get(name) if isinstance(hourly.get(name), list) else [] for name, field in HOURLY.items()}
    hours = []
    for i, t in enumerate(times):
        when = _time(t)
        if when is None:
            continue
        hour = {"time": when}
        for field, col in columns.items():
            hour[field] = _num(col[i]) if i < len(col) else None
        hours.append(hour)
    daily = raw.get("daily") if isinstance(raw.get("daily"), dict) else {}
    sun = {}
    for d, rise, sset in zip(daily.get("time") or [], daily.get("sunrise") or [], daily.get("sunset") or []):
        day, rise, sset = _time(d), _time(rise), _time(sset)
        if day and rise and sset:
            sun[day.date()] = (rise, sset)
    return {"hours": hours, "sun": sun}


def ceiling_estimate_ft(hour: dict) -> Optional[int]:
    """Open-Meteo no da techo: se estima con T − Td si la nubosidad baja es de 5/8 o más."""
    if hour.get("cloud_low") is None or hour["cloud_low"] < CLOUD_BKN_PCT or hour.get("temp_c") is None or hour.get("dew_c") is None:
        return None
    return max(0, round((hour["temp_c"] - hour["dew_c"]) * FT_PER_DEWPOINT_SPREAD_C))


def _storm_check(hour: dict) -> Optional[Check]:
    code, cape = hour.get("weather_code"), hour.get("cape")
    if code in STORM_CODES or (cape is not None and cape >= CAPE_NOGO):
        return Check("storm", "Tormentas", "nogo", "Tormenta prevista" if code in STORM_CODES else f"CAPE {cape:.0f} J/kg")
    if cape is not None and cape >= CAPE_MARGINAL:
        return Check("storm", "Tormentas", "marginal", f"CAPE {cape:.0f} J/kg: riesgo de tormenta")
    return None if code is None and cape is None else Check("storm", "Tormentas", "go", "Sin tormentas previstas")


def _precip_check(hour: dict) -> Optional[Check]:
    mm = hour.get("precip_mm")
    if mm is None:
        return None
    if mm >= PRECIP_NOGO_MM:
        return Check("precip", "Precipitación", "nogo", f"{mm:.1f} mm/h")
    if mm >= PRECIP_MARGINAL_MM:
        return Check("precip", "Precipitación", "marginal", f"{mm:.1f} mm/h")
    return Check("precip", "Precipitación", "go", "Sin precipitación")


def evaluate_hour(hour: dict, runways: list[int], minimums: Minimums) -> dict:
    """Mismas reglas que `evaluate` (viento, rachas, cruzado, cola, visibilidad, techo) más tormenta y lluvia.
    El viento en altura solo se muestra: tus mínimos son de superficie."""
    missing = [label for key, label in _REQUIRED.items() if hour.get(key) is None]
    if hour.get("weather_code") is None and hour.get("cape") is None:
        missing.append("tormentas")
    if len(missing) == len(_REQUIRED) + 1:
        return {"status": "unknown", "checks": [asdict(Check("data", "Datos", "unknown", "Sin datos"))], "runway": None, "reason": "sin datos"}

    checks, runway = [], None
    if hour.get("wind_kt") is not None and hour.get("wind_dir") is not None:
        vis = hour.get("visibility_m")
        ceiling = ceiling_estimate_ft(hour)
        base = evaluate(
            {"wdir": hour["wind_dir"], "wspd": hour["wind_kt"], "wgst": hour.get("gust_kt"),
             "visib": None if vis is None else vis / SM_TO_M,
             "clouds": [{"cover": "BKN", "base": ceiling}] if ceiling is not None else []},
            runways, minimums,
        )
        checks = [Check(**c) for c in base["checks"]]
        runway = base["runway"]
        for c in checks:
            if c.key == "ceiling":
                c.label = "Techo de nubes (estimado)"
    checks += [c for c in (_storm_check(hour), _precip_check(hour)) if c]
    if hour.get("wind_2500_kt") is not None and hour.get("wind_2500_dir") is not None and hour.get("wind_1000_kt") is not None:
        checks.append(Check("wind_alt", "Viento en altura", "go",
                            f"{hour['wind_1000_kt']:.0f} kt a 1000 ft, {hour['wind_2500_kt']:.0f} kt de {hour['wind_2500_dir']:.0f}° a 2500 ft"))
    if missing:
        checks.append(Check("data", "Datos", "marginal", "Faltan: " + ", ".join(missing)))

    status = max((c.status for c in checks), key=lambda s: _ORDER[s], default="unknown")
    return {"status": status, "checks": [asdict(c) for c in checks], "runway": runway, "reason": _reason(checks, status, runway)}


def _phrase(c: Check, runway: Optional[int]) -> str:
    """El motivo en palabras: «rachas de 24 kt», «cruzado 12 kt en pista 09»."""
    m = re.match(r"[\d.]+", c.detail)
    n = m.group(0) if m else ""
    if c.key == "gust":
        return f"rachas de {n} kt"
    if c.key == "gust_spread":
        return f"rachas {n} kt por encima del viento medio"
    if c.key == "wind":
        return f"viento de {n} kt"
    if c.key == "crosswind":
        return f"cruzado {n} kt" + (f" en pista {runway:02d}" if runway else "")
    if c.key == "tailwind":
        return f"viento en cola de {n} kt"
    if c.key == "visibility":
        return f"visibilidad de {n} m"
    if c.key == "ceiling":
        return f"techo estimado de {n} ft"
    if c.key == "storm":
        return c.detail.lower() if c.detail.startswith("Tormenta") else "riesgo de tormenta (" + c.detail.split(":")[0] + ")"
    if c.key == "precip":
        return f"precipitación de {n} mm/h"
    if c.key == "data":
        return c.detail[0].lower() + c.detail[1:]
    return c.detail


def _reason(checks: list[Check], status: str, runway: Optional[int]) -> str:
    if status == "go":
        return "dentro de tus mínimos"
    return ", ".join(_phrase(c, runway) for c in checks if c.status == status)


def _slot_hours(hours: list[dict], sunrise: datetime, sunset: datetime, now: datetime) -> list[dict]:
    """Horas del día con luz (entre orto y ocaso) y que no han pasado ya."""
    return [h for h in hours if sunrise <= h["time"] + timedelta(hours=1) and h["time"] < sunset and h["time"] + timedelta(hours=1) > now]


def build_days(parsed: dict, runways: list[int], minimums: Minimums, now: datetime, days: int = 7) -> list[dict]:
    """Un elemento por día (hasta `days`, el primero es hoy): estado = el de su mejor franja,
    cada franja con el estado de su peor hora y el motivo. `now` es la hora local del aeródromo."""
    by_day: dict[date, list[dict]] = {}
    for h in parsed["hours"]:
        by_day.setdefault(h["time"].date(), []).append(h)
    out = []
    for day in sorted(d for d in parsed["sun"] if d >= now.date())[:days]:
        sunrise, sunset = parsed["sun"][day]
        lit = _slot_hours(by_day.get(day, []), sunrise, sunset, now)
        evaluated = [{"time": h["time"], "hour": h, **evaluate_hour(h, runways, minimums)} for h in lit]
        slots = []
        for key, label, start, end in SLOTS:
            inside = [e for e in evaluated if start <= e["time"].hour < end]
            if not inside:
                continue
            worst = max(inside, key=lambda e: _ORDER[e["status"]])  # a igualdad, la más temprana
            slots.append({
                "key": key, "label": label, "status": worst["status"],
                "reason": worst["reason"] if worst["status"] == "go" else f"{worst['reason']} a las {worst['time']:%H}h",
                "from": inside[0]["time"].strftime("%H:%M"), "to": (inside[-1]["time"] + timedelta(hours=1)).strftime("%H:%M"),
            })
        best = min(slots, key=lambda s: _ORDER[s["status"]], default=None)
        out.append({
            "date": day.isoformat(), "sunrise": sunrise.strftime("%H:%M"), "sunset": sunset.strftime("%H:%M"),
            "status": best["status"] if best else "unknown",
            "reason": best["reason"] if best else "sin franjas con luz y datos",
            "slots": slots,
            "hours": [_hour_out(e) for e in evaluated],
        })
    return out


def _hour_out(e: dict) -> dict:
    h = e["hour"]
    head = cross = None
    if e["runway"] and h["wind_dir"] is not None and h["wind_kt"] is not None:  # frontal con el viento medio, cruzado con el peor (rachas)
        head = wind_components(e["runway"], h["wind_dir"], h["wind_kt"])[0]
        cross = abs(wind_components(e["runway"], h["wind_dir"], max(h["wind_kt"], h["gust_kt"] or 0))[1])
    return {"head_kt": head, "cross_kt": cross,
        "time": e["time"].strftime("%H:%M"), "status": e["status"], "reason": e["reason"], "runway": e["runway"], "checks": e["checks"],
        "wind_kt": h["wind_kt"], "wind_dir": h["wind_dir"], "gust_kt": h["gust_kt"],
        "wind_1000_kt": h["wind_1000_kt"], "wind_2500_kt": h["wind_2500_kt"], "wind_2500_dir": h["wind_2500_dir"],
        "visibility_m": h["visibility_m"], "ceiling_ft": ceiling_estimate_ft(h),
        "precip_mm": h["precip_mm"], "temp_c": h["temp_c"], "dew_c": h["dew_c"],
    }
