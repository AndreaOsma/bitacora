"""Datos iniciales: requisitos de licencia, programa de vuelo y materias del teórico.

Los requisitos reflejan el RD 123/2015 (versión consolidada 12/03/2026, tras el RD
182/2026). Son editables desde la app: la normativa cambia y cada escuela puede
pedir más de lo mínimo legal. Solo se siembran si la tabla está vacía.
"""
from sqlalchemy.orm import Session

from . import models

RD = "RD 123/2015"

LICENSE_REQUIREMENTS = [
    # (group, label, metric, target, source)
    ("license", "Instrucción de vuelo total", "instruction_minutes", 15 * 60, f"{RD} art. 5.4 (10 h si es pendular/DCG)"),
    ("license", "Vuelo solo", "solo_minutes", 3 * 60, f"{RD} art. 5.4"),
    ("license", "Despegues y aterrizajes en solo", "solo_landings", 20, f"{RD} art. 5.4"),
    ("license", "Travesía solo ≥ 60 min con parada en otro aeródromo", "solo_xc_trip_minutes", 60, f"{RD} art. 5.4"),
    ("license", "Examen teórico aprobado (9 materias, validez 24 meses)", "manual", 0, f"{RD} art. 5.3 y 6.2"),
    ("license", "Curso y examen de radiofonista de ULM", "manual", 0, f"{RD} art. 12.1.b"),
    ("license", "Certificado médico (requisitos LAPL)", "manual", 0, f"{RD} art. 8.1.b"),
    ("license", "18 años cumplidos", "manual", 0, f"{RD} art. 8.1.a"),
    ("license", "Prueba de pericia con examinador", "manual", 0, f"{RD} art. 6.3"),
    ("recency", "12 h como piloto al mando en los últimos 24 meses", "pic_minutes_24m", 12 * 60, f"{RD} art. 9.2.a"),
    ("recency", "12 despegues y aterrizajes en los últimos 24 meses", "landings_24m", 12, f"{RD} art. 9.2.a"),
]

# Programa tipo para multiejes de ala fija. Orientativo: cada escuela tiene el suyo,
# se puede editar/añadir desde la app.
SYLLABUS = [
    ("Familiarización", [
        ("F1", "Aeronave, documentación y cabina"),
        ("F2", "Inspección prevuelo y puesta en marcha"),
        ("F3", "Rodaje"),
        ("F4", "Efectos de los mandos"),
        ("F5", "Vuelo recto y nivelado"),
        ("F6", "Ascensos"),
        ("F7", "Descensos"),
        ("F8", "Virajes medios"),
    ]),
    ("Maniobras", [
        ("M1", "Vuelo lento"),
        ("M2", "Pérdidas y recuperación"),
        ("M3", "Virajes escarpados"),
        ("M4", "Prevención de barrena y espiral"),
    ]),
    ("Circuito", [
        ("C1", "Despegue y ascenso inicial"),
        ("C2", "Circuito de tráfico"),
        ("C3", "Aproximación y aterrizaje normal"),
        ("C4", "Aterrizaje con viento cruzado"),
        ("C5", "Motor y al aire"),
        ("C6", "Campo corto / blando"),
        ("C7", "Fallo de motor tras el despegue"),
        ("C8", "Toma forzosa simulada"),
        ("C9", "Otras emergencias (fuego, eléctrico, radio)"),
    ]),
    ("Suelta", [
        ("S1", "Primer vuelo solo"),
        ("S2", "Circuitos en solo"),
    ]),
    ("Navegación", [
        ("N1", "Planificación: meteo, NOTAM, combustible, masa y centrado"),
        ("N2", "Navegación a estima y por referencias"),
        ("N3", "Radio y procedimientos de aeródromo"),
        ("N4", "Desvío a alternativo / desorientación"),
        ("N5", "Travesía solo con parada en otro aeródromo"),
    ]),
    ("Examen", [
        ("E1", "Vuelo de repaso pre-examen"),
        ("E2", "Prueba de pericia"),
    ]),
]

# Materias del examen teórico, art. 5.3.
THEORY_SUBJECTS = [
    ("LAW", "Derecho aéreo"),
    ("AGK", "Conocimiento general de la aeronave"),
    ("PERF", "Performance y planificación"),
    ("HPL", "Actuaciones humanas"),
    ("MET", "Meteorología"),
    ("NAV", "Navegación"),
    ("OPS", "Procedimientos operacionales"),
    ("POF", "Principios de vuelo"),
    ("COM", "Comunicaciones"),
]

DEFAULT_SETTINGS = {
    "pilot_name": "",
    "category": "MAF",
    # Totales arrastrados de un cuaderno en papel previo (minutos / aterrizajes).
    "carry_over": {"dual_minutes": 0, "solo_minutes": 0, "pic_minutes": 0, "landings": 0},
    "license_issued_on": None,
    "expiry_warning_days": 45,
}

# Pack de checklists por fase para un multieje con motor Rotax 912. Plantilla genérica:
# NO sustituye al manual de vuelo de tu avión (POH) ni a las de tu escuela. Los valores
# concretos (rpm de prueba, caídas máximas, velocidades) se remiten al manual a propósito.
def _sec(title: str, *items: tuple[str, str]) -> dict:
    return {"title": title, "items": [{"label": label, "check": check} for label, check in items]}


CHECKLIST_PACK = [
    {
        "phase": "preflight",
        "name": "Prevuelo exterior",
        "sections": [
            _sec("Documentación",
                 ("Documentación de la aeronave", "A bordo y en vigor"),
                 ("Licencia / autorización de alumno y médico", "Encima"),
                 ("Meteo, NOTAM, masa y centrado, combustible", "Revisados")),
            _sec("Cabina",
                 ("Encendidos y master", "OFF"),
                 ("Paracaídas balístico", "Pasador puesto (hasta embarcar)"),
                 ("Objetos sueltos", "Ninguno")),
            _sec("Motor y hélice",
                 ("Aceite", "Hélice a mano hasta el gorgoteo; nivel en varilla"),
                 ("Líquido refrigerante", "Nivel en vaso de expansión"),
                 ("Capós y cierres", "Asegurados"),
                 ("Hélice y cono", "Sin mellas ni grietas, fijación"),
                 ("Escape, tomas de aire, radiadores", "Libres, sin fugas")),
            _sec("Combustible",
                 ("Cantidad", "Comprobada visualmente"),
                 ("Drenajes", "Sin agua ni sedimentos"),
                 ("Tapones", "Cerrados")),
            _sec("Célula y mandos",
                 ("Alas, bordes y entelado", "Sin daños"),
                 ("Alerones, flaps, profundidad, timón", "Libres, sin holguras, bisagras y pasadores"),
                 ("Pitot y tomas estáticas", "Sin funda, libres"),
                 ("Tren, neumáticos y frenos", "Presión, desgaste, fugas"),
                 ("Antenas y luces", "Fijas / funcionan")),
        ],
    },
    {
        "phase": "before_start",
        "name": "Antes de arrancar",
        "sections": [
            _sec("Antes de arrancar",
                 ("Asientos, cinturones y arneses", "Ajustados"),
                 ("Paracaídas balístico", "Pasador FUERA"),
                 ("Cúpula / puertas", "Cerradas y blocadas"),
                 ("Frenos", "Aplicados / parking"),
                 ("Selector de combustible", "Abierto (depósito correcto)"),
                 ("Interruptores eléctricos", "OFF salvo master"),
                 ("Briefing al pasajero", "Cinturones, cúpula, paracaídas, salida")),
        ],
    },
    {
        "phase": "start",
        "name": "Arranque",
        "sections": [
            _sec("Arranque",
                 ("Master", "ON"),
                 ("Bomba de combustible eléctrica", "ON (si la hay)"),
                 ("Starter / choke", "Según temperatura del motor"),
                 ("Gases", "Ralentí"),
                 ("Zona de la hélice", "Despejada — «¡Libre hélice!»"),
                 ("Encendido", "Ambos circuitos ON"),
                 ("Motor de arranque", "Accionar"),
                 ("Presión de aceite", "Sube en pocos segundos; si no, PARAR"),
                 ("Starter / choke", "Quitar progresivamente"),
                 ("Aviónica y radio", "ON")),
        ],
    },
    {
        "phase": "taxi",
        "name": "Rodaje",
        "sections": [
            _sec("Rodaje",
                 ("Frenos", "Probados al empezar a rodar"),
                 ("Instrumentos", "Brújula y rumbo correctos en los virajes"),
                 ("Radio", "Colación en la frecuencia del campo")),
        ],
    },
    {
        "phase": "before_takeoff",
        "name": "Antes de despegar",
        "sections": [
            _sec("Prueba de motor",
                 ("Frenos", "Aplicados, morro al viento si se puede"),
                 ("Temperatura de aceite", "Mínima para despegue alcanzada"),
                 ("Gases a rpm de prueba", "Según manual"),
                 ("Encendido: cada circuito", "Caída y diferencia dentro de límites"),
                 ("Calefacción de carburador", "Prueba (si la hay)"),
                 ("Presiones y temperaturas", "En verde"),
                 ("Ralentí", "Estable")),
            _sec("Antes de entrar en pista",
                 ("Mandos", "Libres y en sentido correcto"),
                 ("Compensador", "Despegue"),
                 ("Flaps", "Despegue"),
                 ("Combustible", "Selector, cantidad, bomba ON"),
                 ("Altímetro", "Calado (QNH / elevación)"),
                 ("Cinturones, cúpula, puertas", "Cerrados"),
                 ("Transpondedor y luces", "ALT / ON"),
                 ("Briefing de despegue", "Abortar, fallo de motor: aterrizar al frente"),
                 ("Viento", "Manga comprobada"),
                 ("Pista y final", "Libres")),
        ],
    },
    {
        "phase": "takeoff",
        "name": "Despegue y ascenso",
        "sections": [
            _sec("Despegue",
                 ("Gases", "A fondo, suave"),
                 ("Rpm, presiones y temperaturas", "En verde"),
                 ("Velocidad", "Rotación a la del manual"),
                 ("Ascenso", "Vy (o Vx si hay obstáculos)")),
            _sec("Ascenso",
                 ("Flaps", "Arriba a altura segura"),
                 ("Bomba de combustible", "Según manual"),
                 ("Temperaturas", "Vigilar en ascenso")),
        ],
    },
    {
        "phase": "approach",
        "name": "Aproximación y aterrizaje",
        "sections": [
            _sec("Aproximación",
                 ("Combustible", "Selector correcto, bomba ON"),
                 ("Cinturones", "Ajustados"),
                 ("Calefacción de carburador", "Según manual"),
                 ("Velocidad", "La del manual para la aproximación"),
                 ("Flaps", "Según configuración"),
                 ("Pista", "Libre — decisión de motor y al aire tomada")),
        ],
    },
    {
        "phase": "after_landing",
        "name": "Después de aterrizar",
        "sections": [
            _sec("Libre de pista",
                 ("Flaps", "Arriba"),
                 ("Bomba de combustible", "OFF"),
                 ("Transpondedor y luces", "Según procedimiento")),
        ],
    },
    {
        "phase": "shutdown",
        "name": "Parada y asegurado",
        "sections": [
            _sec("Parada",
                 ("Motor", "Ralentí para enfriar, según manual"),
                 ("Aviónica y radio", "OFF"),
                 ("Encendido", "Ambos OFF"),
                 ("Master", "OFF"),
                 ("Paracaídas balístico", "Pasador PUESTO"),
                 ("Calzos, amarres, funda de pitot", "Colocados"),
                 ("Incidencias", "Anotadas en Bitácora → Mecánica")),
        ],
    },
    {
        "phase": "emergency",
        "name": "Fallo de motor tras el despegue",
        "sections": [
            _sec("Memoria",
                 ("Actitud", "Morro abajo: velocidad de planeo"),
                 ("Campo", "Al frente (±30°); NO virar para volver"),
                 ("Combustible", "Cerrado"),
                 ("Encendido y master", "OFF antes de tocar"),
                 ("Cúpula", "Desblocar si el manual lo indica"),
                 ("Paracaídas balístico", "Si no hay campo, según manual")),
        ],
    },
]

# Compatibilidad: la plantilla única de prevuelo de la primera versión.
CHECKLIST_TEMPLATE = CHECKLIST_PACK[0]["sections"]

# Planes de mantenimiento sugeridos por motor, como punto de partida. Los intervalos que
# no se conocen con certeza quedan vacíos: los fija el manual de mantenimiento del motor
# y de la aeronave (y la escuela). (título, horas, meses, pieza del gemelo, nota)
_COMMON_AIRFRAME = [
    ("Revisión de hélice", None, None, "propeller", "Palas, buje y apriete según el fabricante de la hélice"),
    ("Revisión de mandos y cables", None, None, "controls", ""),
    ("Neumáticos y frenos", None, None, "gear", ""),
    ("Revisión del paracaídas balístico", None, None, "parachute", "Reempaquetado y caducidad del cohete según el fabricante"),
]
_ROTAX_912 = [
    ("Inspección periódica (100 h / anual)", 100, 12, None, "Confirmar con el manual de mantenimiento"),
    ("Cambio de aceite y filtro", 100, 12, "engine.oil", "Con AVGAS 100LL de forma habitual el intervalo se acorta: ver manual Rotax"),
    ("Revisión de bujías", None, None, "engine.ignition", ""),
    ("Sincronización de carburadores", None, None, "engine.carbs", ""),
    ("Líquido refrigerante", None, None, "engine.cooling", ""),
    ("Revisión de la reductora", None, None, "engine.gearbox", ""),
]
MAINTENANCE_PLANS = {
    "rotax912": _ROTAX_912 + _COMMON_AIRFRAME,
    "rotax914": _ROTAX_912 + [("Revisión del turbo y la wastegate", None, None, "engine", "Solo 914: según el manual Rotax")] + _COMMON_AIRFRAME,
    "generic": [
        ("Inspección periódica (anual)", None, 12, None, "Confirmar con el manual de mantenimiento"),
        ("Cambio de aceite y filtro", None, None, "engine.oil", ""),
    ] + _COMMON_AIRFRAME,
}
# Componentes con vida limitada: se sustituyen al llegar a su vida (por horas o fecha).
# Sin cifras inventadas: la vida la fija cada fabricante (motor, hélice, paracaídas…).
LIFE_PLAN = [
    ("TBO del motor", None, None, "engine", "Horas y/o años hasta la revisión general: manual del motor"),
    ("Hélice: vida o revisión general", None, None, "propeller", "Según el fabricante de la hélice"),
    ("Paracaídas: reempaquetado", None, None, "parachute", "Según el fabricante del paracaídas"),
    ("Paracaídas: cohete", None, None, "parachute", "Caducidad del cohete según el fabricante"),
    ("Batería", None, None, "electrical", ""),
    ("Neumáticos", None, None, "gear", ""),
    ("Manguitos de goma (combustible y refrigerante)", None, None, "engine.cooling", "Según el manual del motor"),
]
PLAN_LABEL = {"rotax912": "Rotax 912", "rotax914": "Rotax 914", "generic": "motor sin identificar"}


def engine_kind(engine: str) -> str:
    text = (engine or "").lower()
    if "914" in text:
        return "rotax914"
    if "912" in text or "rotax" in text:
        return "rotax912"
    return "generic"


# Compatibilidad con la primera versión de /suggestions.
MAINTENANCE_SUGGESTIONS = [(t, h, m) for t, h, m, _c, _n in MAINTENANCE_PLANS["rotax912"]]


def seed(db: Session) -> None:
    if not db.query(models.Requirement).first():
        for pos, (group, label, metric, target, source) in enumerate(LICENSE_REQUIREMENTS):
            db.add(models.Requirement(group=group, label=label, metric=metric, target=target, source=source, position=pos))
    if not db.query(models.SyllabusItem).first():
        pos = 0
        for phase, items in SYLLABUS:
            for code, title in items:
                db.add(models.SyllabusItem(code=code, phase=phase, title=title, position=pos))
                pos += 1
    if not db.query(models.TheorySubject).first():
        for pos, (code, name) in enumerate(THEORY_SUBJECTS):
            db.add(models.TheorySubject(code=code, name=name, position=pos))
    for key, value in DEFAULT_SETTINGS.items():
        if db.get(models.Setting, key) is None:
            db.add(models.Setting(key=key, value=value))
    db.commit()
