# ✈️ Bitácora

**Cuaderno de vuelo y compañero de curso para la licencia de piloto de ultraligero (ULM) en España.**

Apuntas tus vuelos desde el móvil en el propio aeródromo (incluso sin cobertura). La app calcula cuánto te falta para la licencia según la normativa vigente, te ayuda a preparar el teórico y te dice si hoy el tiempo está dentro de tus mínimos personales. Es autoalojada: tus datos viven en tu servidor, en un único archivo SQLite.

- **Backend:** FastAPI (Python 3.12) + SQLAlchemy + Alembic + SQLite
- **Frontend:** Vite + React + TypeScript + Leaflet, instalable en el móvil (PWA) y usable sin cobertura
- **Sin login en la app:** ponla detrás de tu proxy con login o de una VPN ([más abajo](#seguridad)).
- **Código:** [github.com/AndreaOsma/Bitacora](https://github.com/AndreaOsma/Bitacora)
- **Docker Hub:** [andreaosma/bitacora](https://hub.docker.com/r/andreaosma/bitacora)

<p align="center">
  <img src="docs/screenshots/panel.png" alt="Panel: horas totales, progreso hacia la licencia, semáforo de mínimos y horas por mes" width="720">
</p>

<p align="center">
  <img src="docs/screenshots/volar-movil.png" alt="Modo aeródromo en el móvil con el cronómetro de vuelo" width="230">
  &nbsp;
  <img src="docs/screenshots/vuelo-hoy-movil.png" alt="¿Vuelo hoy? comparando el METAR con los mínimos personales" width="230">
  &nbsp;
  <img src="docs/screenshots/progreso-movil.png" alt="Progreso hacia la licencia con los requisitos del RD 123/2015" width="230">
</p>

---

## 📥 Descarga rápida

| | Plataforma | |
|:---:|---|---|
| 🐳 | **Docker / self-host** | `docker run --rm -p 127.0.0.1:8080:8080 -v bitacora_data:/data andreaosma/bitacora:latest` |
| 📱 | **Móvil** | Desde tu instalación, *Añadir a pantalla de inicio* ([detalle](#movil)) |

---

## Qué hace

**En el aeródromo**
- **Modo Volar:** botones grandes para puesta en marcha, despegue, aterrizaje y parada; contador de tomas y "toma y despegue"; la pantalla no se apaga. El vuelo en curso sobrevive aunque cierres la app. Abajo, plegado, el alfabeto aeronáutico OACI (con cómo se dice cada letra y los números en inglés) y un campo para deletrear matrículas o indicativos.
- **Sin cobertura:** se instala como app (PWA) y abre con tus últimos datos. Los vuelos guardados sin red se suben solos al recuperarla, sin duplicarse.
- **Checklists en el momento justo:** al poner en marcha te ofrece la de antes de despegar; en vuelo, la de aproximación y un botón directo a la de fallo de motor tras el despegue.
- **Firma del instructor** con el dedo, en el mismo móvil, al acabar la clase.

**Tu bitácora**
- Cada vuelo con aeronave, aeródromos, calzos, despegue y aterrizaje, función (doble mando, solo o al mando), travesía, tomas, instructor, ejercicios del programa y un "qué aprendí hoy".
- **Cuaderno imprimible / PDF** con el formato del libro en papel: totales por página, suma anterior y firmas.
- Track **GPX o IGC** sobre el mapa, con perfil de altitud. Mapa con todos tus vuelos y aeródromos (OpenStreetMap).
- Totales arrastrados de un cuaderno en papel previo y exportación CSV.

**Hacia la licencia**
- **Progreso** calculado sobre tus vuelos con los mínimos legales precargados ([ver abajo](#requisitos-precargados)) y una previsión de fecha a tu ritmo actual.
- **Programa de vuelo** por fases (familiarización, maniobras, circuito, suelta, navegación, examen), con nivel visto / practicado / dominado.
- **Teoría:** las 9 materias del examen y un banco de preguntas propio con repaso espaciado (SM-2) y simulacros. Puedes pegar un test copiado de un PDF (con su clave de respuestas) o importar JSON.
- **Camino de lecciones:** la teoría en lecciones cortas, con racha diaria (con días libres), misiones y una mascota que te acompaña.

**Antes de volar**
- **¿Vuelo hoy?:** compara el METAR con las pistas de tu aeródromo y con **tus mínimos personales** (viento, rachas, cruzado, cola, visibilidad y techo), y se pone en rojo si tienes el médico u otro documento caducado.
- **Previsión 7 días:** dentro de «¿Vuelo hoy?», el semáforo por franjas (mañana, mediodía, tarde, entre orto y ocaso) de hoy y los 6 días siguientes con tus mínimos y el motivo de cada franja, con la previsión por horas de [Open-Meteo](https://open-meteo.com) (sin clave). Un dato que falta cuenta como ámbar, nunca como verde. Puedes marcar un día como «vuelo previsto» y ágora te avisa la víspera si todo está en rojo. Enlaces a NOTAM (ENAIRE INSIGNIA, AIS España); la decisión es siempre del instructor y del piloto.
- **Checklists por fase:** prevuelo, antes de arrancar, arranque, rodaje, antes de despegar, despegue, aproximación, después de aterrizar, parada y emergencia. Incluye un pack genérico para multieje con Rotax 912 que adaptas al manual de tu avión (la de tu avión manda sobre la genérica).
- METAR y TAF, calculadora de viento cruzado, masa y centrado y combustible.

**Mecánica**
- **Aprende:** el motor de 4 tiempos (animado), el Rotax 912, aceite, refrigeración, combustible, encendido, hélice, sistema eléctrico, instrumentos, mandos, tren, paracaídas, estructura y altitud de densidad. En cada tema: lo esencial, qué mirar en el prevuelo y qué hacer si notas algo raro.
- **Simuladores:** qué marcan los instrumentos si se tapa el pitot o la estática, riesgo de hielo en el carburador con el METAR de tu base, prueba de encendido con los límites de tu manual, y altitud de densidad del día.
- **Tu avión en 3D:** el avión (ala alta o baja, triciclo o patín de cola), el Rotax 912 por dentro y la hélice, el tren y los mandos en detalle, con cada pieza coloreada por sus incidencias y su mantenimiento. Las incidencias se asignan a la pieza por su texto, o eligiéndola a mano.
- **Checklists guardadas:** cada punto OK o con fallo, nota y gravedad; los fallos se convierten en incidencias de la pieza correspondiente y, desde Volar, quedan enlazadas con el vuelo.
- **Mantenimiento y vida limitada:** tareas por horas o meses, componentes con vida (TBO, paracaídas, batería…) avisados con margen, plan sugerido según el motor (Rotax 912/914) e historial de intervenciones con piezas, quién lo hizo y coste (que puede ir a Gastos).
- **Motor por vuelo:** caída de cada circuito en la prueba, temperatura y presión de aceite, culata y combustible. Con los límites numéricos del manual apuntados, avisa de lo que se sale (y crea la incidencia con un toque) y dibuja la tendencia de cada parámetro.
- **Aeronavegabilidad:** una incidencia "no apto", un mantenimiento vencido o un documento del avión caducado ponen en rojo "¿Vuelo hoy?".

**Lo demás**
- **Documentos** con caducidad (médico, radiofonista, seguro…), con avisos y exportación a calendario (.ics).
- **Gastos** del curso, con coste por hora volada y saldo de bonos.
- **Resumen diario por [ntfy](https://ntfy.sh)** (opcional): caducidades, días sin volar y preguntas pendientes.
- Copia de seguridad completa en un JSON, y copia consistente de la base cada noche.
- Tema ☀️ día / 🌙 noche / 🌘 automático, y modo mínimo o detallado.

<a id="requisitos-precargados"></a>
### Requisitos precargados

Salen del **RD 123/2015** en su versión consolidada de 12/03/2026 (tras el RD 182/2026). Son editables, porque cada escuela puede pedir más y la normativa cambia:

| Requisito | Fuente |
|---|---|
| 15 h de instrucción de vuelo (10 h en pendular/DCG) | art. 5.4 |
| 3 h de vuelo solo, con ≥ 20 despegues y aterrizajes | art. 5.4 |
| Travesía solo de ≥ 60 min con parada en otro aeródromo | art. 5.4 |
| Teórico aprobado (9 materias, validez 24 meses) | arts. 5.3 y 6.2 |
| Curso y examen de radiofonista de ULM | art. 12.1.b |
| Certificado médico con requisitos LAPL · 18 años · prueba de pericia | arts. 8.1 y 6.3 |
| **Vigencia:** 12 h al mando y 12 despegues/aterrizajes en 24 meses | art. 9.2.a |

> Comprueba siempre la normativa vigente y los requisitos de tu escuela. Bitácora es una ayuda, no un documento oficial.

---

## 🐳 Instalación con Docker

Una sola imagen (interfaz + API + SQLite) que escucha en el puerto **8080**.

```bash
git clone https://github.com/AndreaOsma/Bitacora.git bitacora
cd bitacora/deploy
cp .env.example .env      # opcional: puerto, zona horaria, ntfy…
docker compose up -d --build
```

Abre `http://127.0.0.1:8080`. Por defecto solo escucha en este equipo (`BITACORA_BIND`). Los datos quedan en el volumen `bitacora_data` (`/data/bitacora.db`).

Sin Compose:

```bash
docker build -t bitacora .
docker run -d --name bitacora -p 127.0.0.1:8080:8080 -v bitacora_data:/data --restart unless-stopped bitacora
```

### Variables de entorno

Todas son opcionales. Compose las lee de `deploy/.env` ([ejemplo](deploy/.env.example)).

| Variable | Por defecto | Para qué |
|---|---|---|
| `BITACORA_HTTP_PORT` | `8080` | Puerto en el host (solo Compose) |
| `BITACORA_BIND` | `127.0.0.1` | Interfaz donde escucha (solo Compose). `127.0.0.1` = solo este equipo; `0.0.0.0` solo con un proxy con login o una VPN delante |
| `BITACORA_TZ` | `Europe/Madrid` | Zona horaria del resumen diario y de la copia nocturna |
| `BITACORA_NTFY_URL` | *(vacío)* | Servidor ntfy para los avisos, p. ej. `https://ntfy.sh`. Vacío = sin avisos |
| `BITACORA_NTFY_TOKEN` | *(vacío)* | Token de acceso de ntfy (`tk_…`) si tu servidor lo pide |
| `BITACORA_NTFY_AUTH_FILE` | *(vacío)* | Alternativa al token: ruta a un fichero `usuario:contraseña` (p. ej. un secreto montado) |
| `BITACORA_PUBLIC_URL` | *(vacío)* | URL de tu instalación: tocar la notificación abre la app |
| `BITACORA_SCHEDULER` | `1` | `0` desactiva las tareas en segundo plano |
| `BITACORA_OPEN_METEO_URL` | `https://api.open-meteo.com/v1/forecast` | Fuente de la previsión de 7 días |
| `DATABASE_URL` | `sqlite:////data/bitacora.db` | Base de datos (SQLAlchemy) |

<a id="seguridad"></a>
### ⚠️ Seguridad: la app no tiene login

Bitácora es **de un solo usuario y no tiene autenticación propia**, igual que muchas apps autoalojadas. Si la expones fuera de tu red local, ponla detrás de un proxy con autenticación (Authelia, Authentik, Cloudflare Access…) o accede por VPN (Tailscale, WireGuard). Más detalle en [SECURITY.md](SECURITY.md).

<a id="movil"></a>
### Instalarla en el móvil

La parte sin conexión necesita **HTTPS** (es un requisito de los navegadores para los service workers). Detrás de tu proxy con certificado:

- **iPhone / iPad:** Safari → Compartir → *Añadir a pantalla de inicio*.
- **Android:** Chrome → menú → *Instalar aplicación*.

Si tu proxy pide inicio de sesión, marca **"Recordarme"**: con la sesión caducada, los vuelos pendientes esperan en el móvil hasta que vuelvas a entrar.

### Avisos por ntfy

1. Define `BITACORA_NTFY_URL` (y el token si hace falta) y reinicia el contenedor.
2. En **Ajustes → Avisos**, activa el resumen, elige la hora y el topic, y pulsa *Enviar prueba*.
3. Suscríbete a ese topic en la app de ntfy.

En `ntfy.sh` los topics son públicos: usa un nombre difícil de adivinar.

### Copias de seguridad

- **Desde la app:** *Ajustes → Copia de seguridad* descarga todo en un JSON, y *Restaurar…* lo recupera.
- **Copia nocturna automática:** a partir de las 02:00 se escribe `/data/snapshots/bitacora.snapshot.db`, una copia consistente aunque la base se esté usando. Haz copia de esa carpeta con tu herramienta habitual (restic, Borg, rsync…).
- **A mano:** `docker compose cp bitacora:/data/snapshots/bitacora.snapshot.db ./bitacora-backup.db`

### Actualizar

```bash
cd bitacora && git pull
cd deploy && docker compose up -d --build
```

Las migraciones de la base se aplican solas al arrancar.

---

## Primeros pasos en la app

1. **Flota → + Aeródromo:** búscalo en OurAirports y márcalo como *base*. Añade las pistas (`08/26`) y una estación METAR cercana (muchos campos de ULM no tienen la suya).
2. **Flota → + Aeronave:** matrícula y modelo. Si quieres usar masa y centrado y combustible, copia los datos del manual. En "Horas y límites", las horas que ya tenía el avión y los límites del motor.
3. **Prevuelo → Checklists → Añadir pack** y edítalas con el manual de tu avión y lo que te enseñe tu escuela.
4. **Ajustes:** tu categoría ULM, tus **mínimos personales** (pídeselos a tu instructor), los totales de un cuaderno en papel previo y los avisos.
5. **Documentos:** el certificado médico, la autorización de alumno y el seguro.
6. En el aeródromo, abre **Volar**.

---

## 🛠️ Desarrollo

Requisitos: Python 3.12 y Node 22.

```bash
# Backend
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8080

# Frontend (otra terminal, desde la raíz)
npm install
npm run dev        # http://localhost:5173, proxea /api al backend
```

Tests:

```bash
cd backend && pytest     # API, semáforo, avisos, copias
npm test                 # librerías del frontend (vitest)
npm run build            # comprueba los tipos y genera dist/
```

Si cambias los modelos: `cd backend && alembic revision --autogenerate -m "…"`.

### Stack

| Capa | Tecnología |
|---|---|
| API | FastAPI · SQLAlchemy 2 · Alembic · SQLite |
| Interfaz | React 18 · TypeScript · Vite · Leaflet |
| Sin conexión | Service worker propio + cola local de vuelos (`src/lib/outbox.ts`) |
| Tareas | Planificador dentro del proceso (`backend/app/scheduler.py`): resumen ntfy y copia nocturna |

### Estructura

```
backend/app/
  routers/        API por área (vuelos, flota, progreso, teoría, prevuelo, mecánica, documentos, gastos, ajustes)
  go_nogo.py      semáforo de mínimos (funciones puras)
  scheduler.py    avisos y copia nocturna
  seed.py         requisitos legales, programa de vuelo, materias del teórico y pack de checklists
src/
  pages/          una pantalla por sección
  lib/            lógica pura con tests (cola offline, parser de test, viento, checklists, pitot)
  content/        textos de Mecánica → Aprende
public/sw.js      service worker
deploy/           docker-compose y .env de ejemplo
```

---

## Fuentes de datos

Todas de solo lectura y sin credenciales:

- **METAR y TAF:** [aviationweather.gov](https://aviationweather.gov/data/api/) (NOAA), con caché de 5 minutos.
- **Aeródromos:** [OurAirports](https://ourairports.com/data/), dominio público. Se descarga una vez y se guarda filtrado a España, Portugal, Francia, Andorra y Gibraltar.
- **Mapa:** © colaboradores de [OpenStreetMap](https://www.openstreetmap.org/copyright).

## Aviso

Bitácora es una herramienta de apoyo para tu formación. **No sustituye** a la meteorología oficial (AEMET), a los NOTAM (ENAIRE ICARO), al manual de vuelo de tu aeronave, al libro de vuelo oficial ni al criterio de tu instructor. La decisión de volar es siempre del piloto al mando.

## Apoya el proyecto

Bitácora es gratis. Si te ayuda en tu curso, puedes apoyarla en [GitHub Sponsors](https://github.com/sponsors/AndreaOsma).

## Licencia

[PolyForm Noncommercial 1.0.0](LICENSE): puedes usar, estudiar, modificar y compartir el código con fines **no comerciales**. Para cualquier uso comercial, contacta con la autora.

## Comunidad

| | |
|---|---|
| Seguridad | [SECURITY.md](SECURITY.md) — avisos privados por GitHub |
| Patrocinio | [GitHub Sponsors](https://github.com/sponsors/AndreaOsma) |

© 2026 [Andrea Osma Rafael](https://andreaosma.com)
