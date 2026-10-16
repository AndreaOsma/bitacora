"""Parseo de tracks GPX (apps de navegación, móvil) e IGC (registradores de vuelo).

El XML se parsea con defusedxml: un GPX lo sube el usuario pero puede venir de
cualquier app, así que no se confía en él (entidades externas, billion laughs).
"""
from __future__ import annotations

import math
import re
from dataclasses import dataclass
from typing import Optional

from defusedxml import ElementTree as SafeET

from . import config


class TrackError(ValueError):
    pass


@dataclass
class ParsedTrack:
    points: list[list[Optional[float]]]  # [lat, lon, alt_m|None]
    distance_km: float
    max_alt_m: Optional[float]


def _haversine_km(a: list, b: list) -> float:
    lat1, lon1, lat2, lon2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * 6371.0 * math.asin(math.sqrt(h))


def _parse_gpx(data: bytes) -> list[list[Optional[float]]]:
    try:
        root = SafeET.fromstring(data)
    except Exception as exc:  # defusedxml lanza varias clases distintas
        raise TrackError("GPX no válido") from exc
    points: list[list[Optional[float]]] = []
    # Ignora el namespace (GPX 1.0 / 1.1 / extensiones de cada app).
    for el in root.iter():
        tag = el.tag.rsplit("}", 1)[-1]
        if tag not in ("trkpt", "rtept"):
            continue
        try:
            lat, lon = float(el.attrib["lat"]), float(el.attrib["lon"])
        except (KeyError, ValueError):
            continue
        alt = None
        for child in el:
            if child.tag.rsplit("}", 1)[-1] == "ele" and child.text:
                try:
                    alt = float(child.text)
                except ValueError:
                    pass
        points.append([lat, lon, alt])
    return points


_IGC_B = re.compile(r"^B\d{6}(\d{2})(\d{5})([NS])(\d{3})(\d{5})([EW])[AV](\d{5}|-\d{4})(\d{5}|-\d{4})")


def _parse_igc(text: str) -> list[list[Optional[float]]]:
    points: list[list[Optional[float]]] = []
    for line in text.splitlines():
        m = _IGC_B.match(line.strip())
        if not m:
            continue
        lat = int(m[1]) + int(m[2]) / 60000
        lon = int(m[4]) + int(m[5]) / 60000
        if m[3] == "S":
            lat = -lat
        if m[6] == "W":
            lon = -lon
        gps_alt = int(m[8])
        points.append([lat, lon, float(gps_alt) if gps_alt else float(int(m[7]))])
    return points


def parse_track(filename: str, data: bytes) -> ParsedTrack:
    name = filename.lower()
    if name.endswith(".igc"):
        points = _parse_igc(data.decode("ascii", errors="ignore"))
    elif name.endswith(".gpx") or data.lstrip()[:5] == b"<?xml":
        points = _parse_gpx(data)
    else:
        raise TrackError("Formato no soportado: sube un .gpx o un .igc")

    points = [p for p in points if -90 <= p[0] <= 90 and -180 <= p[1] <= 180]
    if len(points) < 2:
        raise TrackError("El track no tiene suficientes puntos")

    distance = sum(_haversine_km(points[i - 1], points[i]) for i in range(1, len(points)))
    alts = [p[2] for p in points if p[2] is not None]

    if len(points) > config.MAX_TRACK_POINTS:
        step = len(points) / config.MAX_TRACK_POINTS
        sampled = [points[int(i * step)] for i in range(config.MAX_TRACK_POINTS)]
        sampled[-1] = points[-1]
        points = sampled

    rounded = [[round(p[0], 5), round(p[1], 5), round(p[2]) if p[2] is not None else None] for p in points]
    return ParsedTrack(points=rounded, distance_km=round(distance, 1), max_alt_m=max(alts) if alts else None)
