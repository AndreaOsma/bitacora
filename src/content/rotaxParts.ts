/** Fichas de las piezas del Rotax 912 (visor «Motor por dentro»).
 * Conocimiento general: los valores, intervalos y procedimientos que mandan son los del
 * manual de operación y de mantenimiento de Rotax para tu versión del motor. */

export type EnginePartInfo = { name: string; what: string; fails: string; care: string; topic?: string };

export const ROTAX_PARTS: Record<string, EnginePartInfo> = {
  crankcase: {
    name: "Cárter",
    what: "Las dos mitades del cárter alojan el cigüeñal y el árbol de levas central; en él se apoyan los cuatro cilindros opuestos dos a dos (bóxer).",
    fails: "Fugas de aceite por juntas o retenes; muy rara vez daños estructurales.",
    care: "Revisar fugas y manchas de aceite en cada prevuelo y en las inspecciones.",
    topic: "rotax",
  },
  crank: {
    name: "Cigüeñal y bielas",
    what: "Convierte el empuje de los cuatro pistones en giro. Al ser un bóxer, los pistones opuestos se mueven a la vez hacia fuera y hacia dentro, lo que hace al motor muy equilibrado.",
    fails: "Desgaste de cojinetes por falta de aceite: ruidos metálicos y caída de la presión de aceite.",
    care: "Presión y temperatura de aceite dentro de límites; arranques suaves sin acelerar en frío.",
    topic: "four-stroke",
  },
  pistons: {
    name: "Pistones",
    what: "Reciben la presión de la combustión. El orden de encendido de este motor es 1-4-2-3.",
    fails: "Pérdida de compresión por segmentos gastados; detonación si se usa un combustible de octanaje insuficiente.",
    care: "Combustible del octanaje que indica Rotax; la prueba de compresión diferencial lo vigila en las revisiones.",
    topic: "four-stroke",
  },
  cylinders: {
    name: "Cilindros (refrigerados por aire)",
    what: "Las aletas disipan el calor con el aire de impacto. Los cilindros se refrigeran por aire y las culatas por líquido.",
    fails: "Aletas rotas o deflectores mal colocados: el cilindro se calienta más que los demás.",
    care: "Revisar aletas y deflectores; vigilar que las temperaturas de los cilindros no difieran mucho.",
    topic: "cooling",
  },
  heads: {
    name: "Culatas (refrigeradas por líquido)",
    what: "Forman la cámara de combustión y alojan las válvulas y las dos bujías de cada cilindro. Las recorre el refrigerante.",
    fails: "Temperatura de culata (CHT) alta: falta de refrigerante, radiador obstruido o subida prolongada.",
    care: "Nivel del refrigerante en cada prevuelo; vigilar la CHT en ascenso.",
    topic: "cooling",
  },
  valvetrain: {
    name: "Válvulas, varillas y balancines",
    what: "Un árbol de levas central mueve, mediante taqués hidráulicos y varillas, los balancines que abren las válvulas de cada culata.",
    fails: "Ruido de taqués tras un arranque o con aceite bajo; los hidráulicos necesitan presión de aceite.",
    care: "Aceite correcto y a su nivel; tras mucho tiempo parado, revisar el manual antes de arrancar.",
    topic: "four-stroke",
  },
  carbs: {
    name: "Carburadores",
    what: "Dos carburadores de depresión constante, uno por lado, cada uno alimenta dos cilindros; un tubo de equilibrio los comunica.",
    fails: "Desincronización: vibraciones y ralentí irregular. Hielo en el carburador con aire húmedo, aunque no haga frío.",
    care: "Sincronización neumática y mecánica en las revisiones; conocer los síntomas del hielo y usar la calefacción del carburador si tu instalación la tiene.",
    topic: "carb-ice",
  },
  ignition: {
    name: "Doble encendido",
    what: "Dos circuitos de encendido independientes (A y B), cada uno con su bujía en cada cilindro: si uno falla, el motor sigue funcionando con el otro.",
    fails: "Caída de rpm excesiva o desigual en la prueba de encendidos: bujía sucia, cable o módulo con fallo.",
    care: "Prueba de encendidos antes de cada despegue y cambio de bujías según el plan.",
    topic: "ignition",
  },
  gearbox: {
    name: "Reductora y brida de la hélice",
    what: "Engranajes que reducen las vueltas del motor para que la hélice gire más despacio (la relación depende de la versión). Según el modelo puede llevar embrague de sobrecarga y amortiguador de torsión.",
    fails: "Ruidos o juego anormal en la hélice; tras un golpe de hélice hay que inspeccionarla según el manual.",
    care: "Revisiones de la reductora en el plan de mantenimiento; nunca girar la hélice con el encendido conectado.",
    topic: "propeller",
  },
  oil: {
    name: "Lubricación por cárter seco",
    what: "El aceite vive en un depósito separado; la bomba lo envía al motor y lo devuelve. Pasa por un radiador de aceite.",
    fails: "Medir el nivel sin el procedimiento correcto da lecturas falsas; aceite bajo o presión baja es motivo para no volar.",
    care: "Antes de medir el nivel, girar la hélice a mano (con el encendido desconectado) hasta que el aceite vuelva al depósito, como indica Rotax. Cambio de aceite y filtro según el plan.",
    topic: "oil",
  },
  cooling: {
    name: "Circuito de refrigerante",
    what: "Bomba, manguitos, vaso de expansión y radiador que mantienen las culatas a temperatura.",
    fails: "Fugas en manguitos o abrazaderas; nivel bajo en el vaso de expansión.",
    care: "Comprobar el nivel en cada prevuelo y el estado de los manguitos.",
    topic: "cooling",
  },
  exhaust: {
    name: "Escape",
    what: "Cuatro tubos recogen los gases de cada culata y los llevan al silencioso.",
    fails: "Grietas o muelles de sujeción sueltos: ruido, vibraciones y riesgo de monóxido de carbono en cabina.",
    care: "Revisar grietas y muelles en el prevuelo; un detector de CO en cabina es buena idea.",
    topic: "rotax",
  },
  electrical: {
    name: "Arranque y generador",
    what: "Motor de arranque eléctrico y generador integrado, que carga la batería a través del regulador.",
    fails: "Arranque lento con batería baja; testigo de carga por fallo del regulador.",
    care: "Vigilar la tensión de la batería en vuelo.",
    topic: "electrical",
  },
  fuel: {
    name: "Bomba de combustible",
    what: "Bomba mecánica en el motor (a menudo con una eléctrica auxiliar en la instalación) que lleva el combustible a los carburadores.",
    fails: "Presión de combustible baja o fluctuante: filtros obstruidos, aire en el circuito o bomba gastada.",
    care: "Purgar el combustible en el prevuelo y cambiar los filtros según el plan.",
    topic: "fuel",
  },
};
