"""Semáforo "¿vuelo hoy?": cruza el METAR con los mínimos personales y las pistas del
aeródromo. Funciones puras (sin red ni BD) para poder testearlas.

No es una herramienta de decisión operacional: es un recordatorio de tus propios
límites. La decisión final es del piloto y del instructor.
"""
from __future__ import annotations

import math
import re
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from typing import Literal, Optional

from .schemas import Minimums

Status = Literal["go", "marginal", "nogo", "unknown"]
_ORDER = {"go": 0, "unknown": 1, "marginal": 2, "nogo": 3}

# Fracción del límite a partir de la cual algo pasa a "marginal".
MARGIN_MAX = 0.8  # para límites máximos (viento): > 80 % del máximo
MARGIN_MIN = 1.3  # para mínimos (visibilidad, techo): < 130 % del mínimo

SM_TO_M = 1609.344
METAR_STALE_MIN = 90


@dataclass
class Check:
    key: str
    label: str
    status: Status
    detail: str


def parse_runways(text: str) -> list[int]:
    """"09/27 asfalto, 18L/36R" → [9, 27, 18, 36]. Solo números de pista (01–36)."""
    found: list[int] = []
    for a, b in re.findall(r"\b(\d{2})[LRC]?\s*/\s*(\d{2})[LRC]?\b", text or ""):
        for n in (int(a), int(b)):
            if 1 <= n <= 36 and n not in found:
                found.append(n)
    return found


def wind_components(runway: int, wind_dir: float, wind_kt: float) -> tuple[float, float]:
    """(viento en cara, cruzado) en kt para una pista. Cara negativa = cola."""
    angle = math.radians(wind_dir - runway * 10)
    return wind_kt * math.cos(angle), wind_kt * math.sin(angle)


def visibility_m(visib) -> Optional[float]:
    """aviationweather.gov da la visibilidad en millas terrestres: 6+, 10, 0.5, "1/2"…"""
    if visib is None:
        return None
    if isinstance(visib, (int, float)):
        return float(visib) * SM_TO_M
    text = str(visib).strip().rstrip("+")
    try:
        if " " in text:
            whole, frac = text.split(" ", 1)
            num, den = frac.split("/")
            return (int(whole) + int(num) / int(den)) * SM_TO_M
        if "/" in text:
            num, den = text.split("/")
            return int(num) / int(den) * SM_TO_M
        return float(text) * SM_TO_M
    except (ValueError, ZeroDivisionError):
        return None


def ceiling_ft(clouds) -> Optional[int]:
    """Techo = base de la capa BKN/OVC/VV más baja. None = sin techo (o sin datos)."""
    bases = [
        c.get("base")
        for c in (clouds or [])
        if isinstance(c, dict) and c.get("cover") in ("BKN", "OVC", "OVX", "VV") and c.get("base") is not None
    ]
    return min(bases) if bases else None


def _max_check(key: str, label: str, value: float, limit: Optional[int], unit: str = "kt") -> Optional[Check]:
    if limit is None:
        return None
    if value > limit:
        return Check(key, label, "nogo", f"{value:.0f} {unit} > tu límite de {limit} {unit}")
    if limit > 0 and value > limit * MARGIN_MAX:
        return Check(key, label, "marginal", f"{value:.0f} {unit}, cerca de tu límite de {limit} {unit}")
    return Check(key, label, "go", f"{value:.0f} {unit} (límite {limit} {unit})")


def _min_check(key: str, label: str, value: Optional[float], limit: Optional[int], unit: str, none_is_ok: str) -> Optional[Check]:
    if limit is None:
        return None
    if value is None:
        return Check(key, label, "go", none_is_ok)
    if value < limit:
        return Check(key, label, "nogo", f"{value:.0f} {unit} < tu mínimo de {limit} {unit}")
    if value < limit * MARGIN_MIN:
        return Check(key, label, "marginal", f"{value:.0f} {unit}, justo sobre tu mínimo de {limit} {unit}")
    return Check(key, label, "go", f"{value:.0f} {unit} (mínimo {limit} {unit})")


def evaluate(metar: Optional[dict], runways: list[int], minimums: Minimums, now: Optional[datetime] = None) -> dict:
    """`metar` es un registro JSON de aviationweather.gov (wdir, wspd, wgst, visib, clouds, reportTime)."""
    checks: list[Check] = []
    best_runway: Optional[int] = None

    if not metar:
        return {
            "status": "unknown",
            "checks": [asdict(Check("metar", "METAR", "unknown", "Sin METAR para esta estación"))],
            "runway": None,
        }

    now = now or datetime.now(timezone.utc)
    report = metar.get("reportTime")
    if report:
        try:
            age_min = (now - datetime.fromisoformat(report.replace("Z", "+00:00"))).total_seconds() / 60
            if age_min > METAR_STALE_MIN:
                checks.append(Check("age", "Actualidad", "marginal", f"METAR de hace {age_min / 60:.1f} h"))
        except ValueError:
            pass

    wdir = metar.get("wdir")
    wspd = float(metar.get("wspd") or 0)
    gust = float(metar.get("wgst") or 0)

    c = _max_check("wind", "Viento medio", wspd, minimums.max_wind_kt)
    if c:
        checks.append(c)
    if gust:
        c = _max_check("gust", "Rachas", gust, minimums.max_gust_kt)
        if c:
            checks.append(c)
        c = _max_check("gust_spread", "Diferencia de rachas", gust - wspd, minimums.max_gust_spread_kt)
        if c:
            checks.append(c)

    if wspd <= 2:
        checks.append(Check("crosswind", "Cruzado", "go", "Viento en calma"))
    elif not runways:
        checks.append(Check("crosswind", "Cruzado", "unknown", "Añade las pistas del aeródromo (p. ej. 09/27) para calcularlo"))
    else:
        worst_speed = max(wspd, gust)
        if not isinstance(wdir, (int, float)):
            # Viento variable: peor caso, todo cruzado y sin componente de cara.
            cross, head = worst_speed, 0.0
        else:
            best_runway = max(runways, key=lambda r: wind_components(r, wdir, wspd)[0])
            head, _ = wind_components(best_runway, wdir, wspd)
            _, cross = wind_components(best_runway, wdir, worst_speed)
        label = f"Cruzado (pista {best_runway:02d})" if best_runway else "Cruzado (viento variable)"
        c = _max_check("crosswind", label, abs(cross), minimums.max_crosswind_kt)
        if c:
            checks.append(c)
        if head < 0:
            c = _max_check("tailwind", "Viento en cola", -head, minimums.max_tailwind_kt)
            if c:
                checks.append(c)

    c = _min_check("visibility", "Visibilidad", visibility_m(metar.get("visib")), minimums.min_visibility_m, "m", "Sin dato de visibilidad")
    if c:
        checks.append(c)
    c = _min_check("ceiling", "Techo de nubes", ceiling_ft(metar.get("clouds")), minimums.min_ceiling_ft, "ft", "Sin techo (nubes dispersas o despejado)")
    if c:
        checks.append(c)

    status: Status = max((c.status for c in checks), key=lambda s: _ORDER[s], default="go")
    return {"status": status, "checks": [asdict(c) for c in checks], "runway": best_runway}
