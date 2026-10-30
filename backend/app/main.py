"""Punto de entrada de FastAPI: migra el esquema, siembra los datos iniciales, arranca
el planificador (avisos + snapshot), monta la API y sirve el frontend estático si lo
encuentra (Docker/desktop)."""
import asyncio
import contextlib
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import config, scheduler
from .database import SessionLocal
from .desktop import mount_desktop_static, resolve_static_dir
from .routers import documents, expenses, fleet, flights, forecast, learn, mechanics, preflight, progress, settings, theory
from .security_headers import SecurityHeadersMiddleware
from .seed import seed


def _run_migrations() -> None:
    from alembic import command
    from alembic.config import Config

    backend_dir = Path(__file__).resolve().parent.parent
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    command.upgrade(cfg, "head")


_run_migrations()
with SessionLocal() as _db:
    seed(_db)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    task = asyncio.create_task(scheduler.run_forever()) if scheduler.enabled() else None
    try:
        yield
    finally:
        if task:
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await task


app = FastAPI(title=config.APP_NAME, lifespan=lifespan)
app.add_middleware(SecurityHeadersMiddleware)

if config.CORS_ALLOW_ORIGINS:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=config.CORS_ALLOW_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )


@app.get("/health")
def health():
    return {"status": "ok", "app": config.APP_NAME}


for _router in (fleet, flights, progress, documents, theory, learn, preflight, forecast, settings, expenses, mechanics):
    app.include_router(_router.router)

# Asistentes (ágora): /agent/v1, apagada sin BITACORA_AGENT_TOKEN.
from .agent_api.fastapi import create_agent_router  # noqa: E402
from .agent_tools import agent  # noqa: E402
from .database import get_db  # noqa: E402

app.include_router(create_agent_router(agent, get_db))


_static_dir = resolve_static_dir()
if _static_dir:
    mount_desktop_static(app, _static_dir)
