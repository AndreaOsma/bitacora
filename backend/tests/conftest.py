import os
import tempfile
from pathlib import Path

import pytest

# La base y el directorio de datos se fijan ANTES de importar la app: main.py migra
# y siembra al importarse.
_TMP = Path(tempfile.mkdtemp(prefix="bitacora-tests-"))
os.environ["DATABASE_URL"] = f"sqlite:///{_TMP / 'test.db'}"
os.environ["BITACORA_DATA_DIR"] = str(_TMP / "data")
os.environ["BITACORA_SCHEDULER"] = "0"

from fastapi.testclient import TestClient  # noqa: E402

from app import models  # noqa: E402
from app.database import SessionLocal  # noqa: E402
from app.main import app  # noqa: E402
from app.seed import seed  # noqa: E402

USER_TABLES = [
    models.LearnBlock,
    models.LearnDay,
    models.LearnProfile,
    models.Squawk,
    models.MaintenanceItem,
    models.Expense,
    models.FlightDay,
    models.FlightExercise,
    models.Flight,
    models.Checklist,
    models.Aircraft,
    models.Aerodrome,
    models.Document,
    models.TheoryTopic,
    models.TheoryQuestion,
    models.Requirement,
    models.SyllabusItem,
    models.TheorySubject,
    models.Setting,
]


@pytest.fixture()
def client():
    with SessionLocal() as db:
        for model in USER_TABLES:
            db.query(model).delete()
        db.commit()
        seed(db)
    return TestClient(app)
