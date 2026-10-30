"""Configuración leída de variables de entorno. Sin pydantic-settings: pocas claves, ad-hoc como en Soberan/Rizoma."""
import os
from pathlib import Path

APP_NAME = "Bitácora"

# Puerto Docker/self-host (distinto del puerto fijo 17891 usado en desktop/mobile/iOS, ver desktop.py).
PORT = int(os.getenv("PORT", "8080"))

CORS_ALLOW_ORIGINS = [
    origin.strip()
    for origin in os.getenv("CORS_ALLOW_ORIGINS", "").split(",")
    if origin.strip()
]

# Carpeta de datos auxiliares (caché de OurAirports, etc.). En Docker la fija la
# imagen (/data); en dev cae a ./data junto al backend.
DATA_DIR = Path(os.getenv("BITACORA_DATA_DIR", "./data")).resolve()
DATA_DIR.mkdir(parents=True, exist_ok=True)

# Límite de subida de un track GPX/IGC. Una navegación larga con un punto por
# segundo ronda 1–3 MB; 10 MB deja margen sin abrir la puerta a abusos.
MAX_TRACK_UPLOAD_BYTES = 10 * 1024 * 1024
# Puntos que se guardan por track tras el submuestreo (suficiente para pintar el mapa).
MAX_TRACK_POINTS = 1500

# Fuentes externas (solo lectura, sin credenciales).
AVIATION_WEATHER_URL = os.getenv("BITACORA_AWC_URL", "https://aviationweather.gov/api/data")
# Previsión por hora para los próximos 7 días (Open-Meteo, gratis y sin clave).
# AVIATION_WEATHER_URL ya es el de los METAR/TAF, así que esta lleva otro nombre.
OPEN_METEO_URL = os.getenv("BITACORA_OPEN_METEO_URL", "https://api.open-meteo.com/v1/forecast")
OURAIRPORTS_CSV_URL = os.getenv(
    "BITACORA_OURAIRPORTS_URL", "https://davidmegginson.github.io/ourairports-data/airports.csv"
)
# Países que se indexan del CSV de OurAirports (Iberia + vecinos para navegaciones).
OURAIRPORTS_COUNTRIES = {
    c.strip().upper() for c in os.getenv("BITACORA_OURAIRPORTS_COUNTRIES", "ES,PT,FR,AD,GI").split(",") if c.strip()
}
EXTERNAL_TIMEOUT_S = 10.0

# Avisos por ntfy (opcional): el servidor se pone en Ajustes → Avisos o, para toda la instalación,
# con BITACORA_NTFY_URL (lo de Ajustes manda). Autenticación de la instalación: BITACORA_NTFY_TOKEN
# (token de acceso "tk_…") o BITACORA_NTFY_AUTH_FILE (fichero "usuario:contraseña", p. ej. un
# secreto montado en solo lectura); la de Ajustes se guarda aparte (scheduler.NTFY_TOKEN_KEY).
NTFY_URL = os.getenv("BITACORA_NTFY_URL", "").strip()
NTFY_TOKEN = os.getenv("BITACORA_NTFY_TOKEN", "").strip()
NTFY_AUTH_FILE = os.getenv("BITACORA_NTFY_AUTH_FILE", "").strip()
# URL pública de la app: enlace que abre la notificación al tocarla (opcional).
PUBLIC_URL = os.getenv("BITACORA_PUBLIC_URL", "").strip()
