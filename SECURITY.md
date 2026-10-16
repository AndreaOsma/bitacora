# Seguridad

Bitácora es una app autoalojada **de un solo usuario y sin autenticación propia**. El perímetro lo pones
tú: proxy con SSO (Authelia, Authentik, Cloudflare Access…) o VPN (Tailscale, WireGuard). No la expongas a
Internet sin algo delante: contiene datos personales (certificado médico, licencia, gastos).

`deploy/docker-compose.yml` publica el puerto **solo en 127.0.0.1** por defecto (`BITACORA_BIND`).

## Puntos de atención

- **Entradas validadas en el backend:** toda la API pasa por esquemas Pydantic con límites de longitud,
  rango y formato.
- **Cabeceras:** `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`
  (las teselas de OpenStreetMap exigen un Referer; solo se envía el origen) y, en las páginas, una CSP sin
  scripts en línea ni más origen externo que esas teselas (`backend/app/security_headers.py`).
- **Tracks GPX:** se parsean con `defusedxml` (sin entidades externas ni expansión). Máximo 10 MB; los puntos
  se submuestrean antes de guardarse.
- **Firma del instructor:** solo se acepta un PNG real (se comprueba la cabecera del fichero tras
  decodificarlo), en data URL y como máximo de 300 KB. Nada de SVG ni HTML.
- **Restaurar copia:** sustituye todos los datos. Solo acepta copias de Bitácora con la versión de formato
  esperada, de 50 MB como máximo, y se aplica en una transacción (si falla, se deshace).
- **Llamadas salientes:** solo a aviationweather.gov, OurAirports y, si lo configuras, a tu servidor ntfy.
  Los códigos OACI que acaban en una URL se validan antes con una expresión regular.
- **Credenciales de ntfy:** por variable (`BITACORA_NTFY_TOKEN`) o por fichero
  (`BITACORA_NTFY_AUTH_FILE`, pensado para un secreto montado en solo lectura). Nunca se guardan en la base
  de datos ni se envían al navegador.
- **Datos en el móvil:** la PWA guarda en la caché del navegador las últimas respuestas de la API y, sin
  conexión, los vuelos pendientes de subir. Quedan en ese dispositivo; bórralos desde los ajustes del
  navegador si lo dejas de usar.

## Reportar un problema

Usa el aviso privado de vulnerabilidades de GitHub (*Security → Report a vulnerability* en el repositorio)
en vez de abrir un issue público.
