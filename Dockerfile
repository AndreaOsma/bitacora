# Bitácora — imagen única: frontend (Vite) + API (FastAPI) + SQLite, puerto 8080.
#
#   docker build -t bitacora .
#   docker run -p 8080:8080 -v bitacora_data:/data bitacora
#
# Todos los datos viven en /data (monta un volumen ahí).

# Stage 1: build frontend
FROM node:22-alpine AS build-frontend
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# Stage 2: runtime
FROM python:3.12-slim

LABEL org.opencontainers.image.title="Bitácora" \
      org.opencontainers.image.description="Cuaderno de vuelo y compañero de curso para la licencia de piloto ULM" \
      org.opencontainers.image.authors="Andrea Osma Rafael" \
      org.opencontainers.image.licenses="PolyForm-Noncommercial-1.0.0"

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

# Paquetes del sistema al día (parches de seguridad de Debian) — la imagen base
# no siempre trae las últimas revisiones de util-linux/bsdutils/etc. El daemon Docker de
# la CI es compartido entre apps: sin invalidar esta capa reutilizaría un upgrade viejo y
# Trivy bloquearía por CVEs ya parcheados. La CI pasa la fecha del día como SECURITY_REFRESH.
# Usuario sin privilegios (uid 10001) para uvicorn: startup.sh solo usa root para darle /data y los secretos.
ARG SECURITY_REFRESH=0
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/* \
 && useradd --system --uid 10001 --user-group --home /app app

# Solo dependencias de ejecución (pytest y compañía van en requirements-dev.txt).
COPY backend/requirements.txt .
RUN pip install -r requirements.txt

COPY backend/app ./app
COPY backend/alembic ./alembic
COPY backend/alembic.ini .
COPY backend/startup.sh .
RUN chmod +x startup.sh

COPY --from=build-frontend /app/dist ./static

ENV BITACORA_STATIC_DIR=/app/static \
    BITACORA_DATA_DIR=/data \
    DATABASE_URL=sqlite:////data/bitacora.db \
    BITACORA_TZ=Europe/Madrid \
    PORT=8080

VOLUME ["/data"]
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/health')" || exit 1

CMD ["./startup.sh"]
