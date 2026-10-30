import { Battery, Compass, Construction, Droplets, Fuel, Joystick, Parachute, RadioTower, Settings, Snowflake, Thermometer, Tornado, Tyre, Wrench, Zap } from "../vendor/icons";
/**
 * Contenido de "Mecánica → Aprende". Conocimiento general de la aeronave para el curso
 * ULM (materia AGK del teórico). Deliberadamente sin cifras que dependan del modelo:
 * rpm, temperaturas, presiones y velocidades salen SIEMPRE del manual de tu motor y avión.
 */
export type Symptom = { sign: string; meaning: string; action: string };

export type Topic = {
  id: string;
  icon: string;
  title: string;
  summary: string;
  body: string[];
  keyPoints: string[];
  preflight?: string[];
  symptoms?: Symptom[];
  interactive?: "fourstroke" | "pitot" | "carbice" | "ignition" | "density";
};

export const TOPICS: Topic[] = [
  {
    id: "four-stroke",
    icon: Settings,
    title: "El motor de 4 tiempos",
    summary: "Admisión, compresión, explosión y escape: cómo sale la potencia.",
    interactive: "fourstroke",
    body: [
      "Casi todos los ULM llevan un motor de pistón de cuatro tiempos, igual en esencia que el de un coche. Cada cilindro repite un ciclo de cuatro carreras del pistón, que ocupan dos vueltas completas del cigüeñal.",
      "Solo uno de los cuatro tiempos produce trabajo (la explosión); los otros tres los mueve la inercia del cigüeñal y el empuje de los demás cilindros. Por eso los motores de varios cilindros funcionan más suaves: siempre hay alguno en su tiempo de potencia.",
    ],
    keyPoints: [
      "Admisión: baja el pistón, se abre la válvula de admisión y entra mezcla de aire y combustible.",
      "Compresión: sube el pistón con las dos válvulas cerradas y comprime la mezcla.",
      "Explosión (expansión): la bujía inflama la mezcla y los gases empujan el pistón hacia abajo. Es el único tiempo que da potencia.",
      "Escape: sube el pistón, se abre la válvula de escape y salen los gases quemados.",
      "Un ciclo completo = 2 vueltas de cigüeñal.",
    ],
  },
  {
    id: "rotax",
    icon: Wrench,
    title: "El Rotax 912",
    summary: "El motor de la mayoría de los ULM: bóxer, refrigeración mixta y doble encendido.",
    body: [
      "La familia Rotax 912 es, con diferencia, la más habitual en los ULM multieje. Las versiones más comunes son la 912 UL (80 cv) y la 912 ULS (100 cv).",
      "Tiene detalles que lo distinguen de un motor de avioneta clásico y que conviene conocer porque cambian cómo se comprueba y se maneja. Si tu avión lleva otro motor, el manual manda.",
    ],
    keyPoints: [
      "Cuatro cilindros horizontales opuestos (bóxer), cuatro tiempos.",
      "Refrigeración mixta: las culatas por líquido (radiador) y los cilindros por aire.",
      "Lubricación por cárter seco, con un depósito de aceite aparte.",
      "Doble encendido electrónico: dos circuitos independientes y dos bujías por cilindro.",
      "Dos carburadores, uno por cada lado del motor.",
      "Reductora entre el motor y la hélice: la hélice gira bastante más despacio que el cigüeñal.",
    ],
    preflight: [
      "Aceite: con encendidos en OFF, gira la hélice a mano en su sentido de giro hasta oír el «gorgoteo» en el depósito; solo entonces la varilla marca bien. Si no haces esto, el nivel puede parecer bajo y acabarás echando aceite de más.",
      "Líquido refrigerante: nivel en el vaso de expansión, con el motor frío.",
      "Fugas de aceite, combustible o refrigerante bajo el capó.",
    ],
    symptoms: [
      { sign: "Arranque en frío difícil", meaning: "Falta enriquecer la mezcla", action: "Usa el starter (choke) como indica el manual y quítalo progresivamente." },
      { sign: "Temperatura de aceite baja al ir a despegar", meaning: "Motor sin calentar", action: "Espera a la temperatura mínima del manual antes de dar potencia de despegue." },
    ],
  },
  {
    id: "oil",
    icon: Droplets,
    title: "Lubricación y aceite",
    summary: "El aceite lubrica, refrigera, limpia y sella. Su presión es vital.",
    body: [
      "El aceite reduce el rozamiento entre piezas metálicas, se lleva parte del calor, arrastra la suciedad hasta el filtro y ayuda a que los segmentos sellen contra el cilindro.",
      "En un cárter seco, una bomba aspira el aceite del motor y lo devuelve a un depósito separado, desde donde se vuelve a bombear a presión. Por eso el nivel se mira en el depósito, no en el motor.",
    ],
    keyPoints: [
      "Tras el arranque, la presión de aceite debe subir en pocos segundos (el manual da el máximo). Si no sube: motor parado.",
      "Presión baja con temperatura alta suele indicar falta de aceite o un problema serio.",
      "Usa solo el tipo de aceite que indica el fabricante del motor.",
    ],
    symptoms: [
      { sign: "Presión de aceite cae o fluctúa en vuelo", meaning: "Falta de aceite, fuga o fallo de bomba/sensor", action: "Trátalo como fallo de motor inminente: reduce potencia, busca campo y aterriza en cuanto puedas." },
      { sign: "Temperatura de aceite sube por encima del verde", meaning: "Poca refrigeración (ascenso largo y lento), falta de aceite", action: "Más velocidad y menos ascenso; si no baja, aterriza." },
    ],
  },
  {
    id: "cooling",
    icon: Thermometer,
    title: "Refrigeración",
    summary: "Aire y líquido para mantener culatas y cilindros dentro de límites.",
    body: [
      "El motor convierte en calor buena parte de la energía del combustible. Ese calor sale por el escape, por el aceite y por el sistema de refrigeración.",
      "En un motor de refrigeración mixta, el líquido circula por las culatas impulsado por una bomba hasta el radiador; los cilindros se enfrían con el aire que entra bajo el capó. Los dos dependen de la velocidad: a poca velocidad y mucha potencia (ascenso largo y lento) el motor se calienta más.",
    ],
    keyPoints: [
      "Ascensos largos: vigila temperaturas y, si suben, baja el morro para ganar velocidad.",
      "Las entradas de aire y el radiador deben estar libres (insectos, bolsas, nidos).",
      "Nunca abras el vaso de expansión con el motor caliente.",
    ],
    preflight: ["Nivel de refrigerante en frío.", "Radiador y tomas de aire libres.", "Manguitos sin grietas ni fugas."],
  },
  {
    id: "fuel",
    icon: Fuel,
    title: "Combustible",
    summary: "Depósitos, ventilación, filtros, bombas y drenajes.",
    body: [
      "El combustible va de los depósitos al motor por un selector o grifo, uno o varios filtros y una bomba mecánica movida por el propio motor. Muchos ULM añaden una bomba eléctrica auxiliar para el despegue y el aterrizaje.",
      "Cada depósito necesita un respiradero: al consumir combustible entra aire para ocupar su lugar. Si el respiradero se tapa, se hace vacío en el depósito y el motor puede pararse aunque quede combustible.",
      "Los Rotax admiten gasolina de automoción (con el octanaje mínimo del manual) o AVGAS 100LL. Con 100LL el plomo obliga a un mantenimiento más frecuente.",
    ],
    keyPoints: [
      "Comprueba la cantidad mirando el depósito, no solo el indicador.",
      "Drena antes del primer vuelo del día y después de repostar: el agua se va al fondo (burbujas) y los sedimentos también.",
      "Selector siempre en un depósito con combustible; si cambias de depósito, hazlo a una altura segura.",
    ],
    preflight: ["Cantidad comprobada visualmente.", "Drenajes sin agua ni sedimentos.", "Tapones cerrados y respiraderos libres."],
    symptoms: [
      { sign: "El motor tose o se para tras cambiar de depósito", meaning: "Selector mal colocado o depósito vacío", action: "Vuelve al depósito anterior, bomba eléctrica ON." },
      { sign: "Presión de combustible baja", meaning: "Bomba, filtro o falta de combustible", action: "Bomba eléctrica ON, comprueba el selector y prepárate para un aterrizaje de precaución." },
    ],
  },
  {
    id: "carb-ice",
    icon: Snowflake,
    title: "Carburador y hielo",
    summary: "Puede formarse hielo en el carburador incluso con temperaturas suaves.",
    interactive: "carbice",
    body: [
      "En el carburador, el aire se acelera en un estrechamiento (venturi), donde baja la presión y se aspira el combustible. Esa expansión y la evaporación de la gasolina enfrían mucho el aire.",
      "Con humedad alta, ese enfriamiento puede formar hielo en el carburador incluso con temperaturas exteriores de 20–30 °C, sobre todo a baja potencia (descensos). El hielo estrecha el paso de mezcla y el motor pierde potencia.",
    ],
    keyPoints: [
      "Riesgo alto: humedad alta (temperatura y punto de rocío próximos) y potencia reducida.",
      "Si tu avión tiene calefacción de carburador, úsala como indique el manual. Al aplicarla, las rpm bajan un poco; si luego suben, había hielo.",
      "Fíjate en el METAR: temperatura y punto de rocío muy cercanos = mucha humedad.",
    ],
    symptoms: [
      { sign: "Caída lenta de rpm con gases fijos y motor algo irregular", meaning: "Posible hielo en el carburador", action: "Calefacción de carburador (si la hay) y mantenla; no la quites a la primera mejora." },
    ],
  },
  {
    id: "ignition",
    icon: Zap,
    title: "Encendido",
    summary: "Dos circuitos independientes y dos bujías por cilindro: redundancia.",
    interactive: "ignition",
    body: [
      "La chispa de las bujías se genera por un sistema de encendido independiente de la batería. En los Rotax es electrónico y tiene su propio generador. Por eso, si falla el sistema eléctrico del avión, el motor sigue funcionando.",
      "Hay dos circuitos completos, cada uno con su bujía en cada cilindro. Si falla uno, el motor sigue con el otro, algo más bajo de rpm. Con los dos, la combustión es más rápida y completa.",
    ],
    keyPoints: [
      "En la prueba de motor, al dejar cada circuito solo, es normal una pequeña caída de rpm. Una caída excesiva, mucha diferencia entre circuitos o un motor áspero son motivo para no despegar. Los límites están en el manual.",
      "Si al probar un circuito no hay ninguna caída, sospecha que el interruptor no corta: el circuito podría estar siempre activo.",
      "Trata la hélice siempre como si el motor pudiera arrancar: un cable de corte suelto deja el encendido activo con el interruptor en OFF.",
    ],
    symptoms: [
      { sign: "Motor áspero en vuelo", meaning: "Bujía, circuito de encendido o carburación", action: "Prueba cada circuito por separado; si con uno va mejor, déjalo en ese y aterriza en cuanto puedas." },
    ],
  },
  {
    id: "propeller",
    icon: Tornado,
    title: "Hélice",
    summary: "Convierte la potencia del motor en tracción. Y produce efectos secundarios.",
    body: [
      "Cada pala es un ala que gira: produce tracción hacia delante. El ángulo de la pala cambia de la raíz a la punta (torsión) porque la punta va mucho más rápida.",
      "Puede ser de paso fijo, ajustable en tierra o de paso variable en vuelo. En la mayoría de los ULM de escuela es fija o ajustable en tierra.",
      "La hélice provoca efectos que notarás en el despegue: par motor, estela helicoidal sobre el timón, efecto giroscópico y factor P (asimetría de tracción). Según el sentido de giro de tu hélice, el avión tenderá a guiñar hacia un lado y lo corregirás con el pie.",
    ],
    keyPoints: [
      "Una mella o grieta en la pala es motivo para no volar: consúltalo antes.",
      "Nunca te acerques al arco de la hélice con el motor en marcha.",
    ],
    preflight: ["Palas sin mellas, grietas ni delaminación.", "Cono y tornillería bien fijados.", "Holgura nula en el buje."],
  },
  {
    id: "electrical",
    icon: Battery,
    title: "Sistema eléctrico",
    summary: "Generador, regulador, batería, master y protecciones.",
    body: [
      "El motor mueve un generador que, a través de un regulador, carga la batería y alimenta radio, transpondedor, instrumentos electrónicos, bomba de combustible y luces.",
      "El master conecta la batería al avión. Fusibles o disyuntores protegen cada circuito: si uno salta, rearmarlo una vez puede valer; si vuelve a saltar, déjalo.",
    ],
    keyPoints: [
      "El encendido del motor no depende de la batería (ver Encendido).",
      "Si el generador falla, la batería aguanta un tiempo limitado: apaga lo que no necesites y aterriza.",
    ],
    symptoms: [
      { sign: "Luz de carga encendida o voltaje bajando", meaning: "El generador no carga", action: "Reduce consumo (luces, equipos), avisa por radio mientras puedas y aterriza." },
    ],
  },
  {
    id: "pitot-static",
    icon: Compass,
    title: "Instrumentos: pitot y estática",
    summary: "Anemómetro, altímetro y variómetro. Qué pasa si se tapan las tomas.",
    interactive: "pitot",
    body: [
      "Tres instrumentos básicos funcionan con la presión del aire. El tubo pitot recoge la presión total (estática + dinámica, la del aire que choca de frente). La toma estática recoge solo la presión del aire en reposo.",
      "El anemómetro compara pitot y estática para medir la velocidad. El altímetro y el variómetro usan solo la estática: el altímetro convierte la presión en altitud (por eso hay que calarlo con el QNH) y el variómetro mide lo rápido que cambia.",
    ],
    keyPoints: [
      "Anemómetro: pitot + estática.",
      "Altímetro: estática (calado a QNH → altitud sobre el nivel del mar).",
      "Variómetro: estática (ritmo de cambio).",
      "Quita siempre la funda del pitot en el prevuelo: un pitot tapado te deja sin velocidad.",
    ],
    preflight: ["Funda del pitot quitada.", "Tomas estáticas limpias, sin cinta ni suciedad."],
  },
  {
    id: "engine-instruments",
    icon: RadioTower,
    title: "Instrumentos de motor",
    summary: "Rpm, aceite, temperaturas, combustible y horas.",
    body: [
      "Te dicen cómo está el motor antes de que lo notes. Revísalos en cada fase: tras el arranque, en la prueba de motor, al dar potencia de despegue y periódicamente en vuelo.",
      "Las marcas de colores (verde normal, amarillo precaución, rojo límite) o los valores del manual son los que mandan. En Flota puedes apuntar los de tu avión para tenerlos a mano.",
    ],
    keyPoints: [
      "Tacómetro (rpm).",
      "Presión y temperatura de aceite.",
      "Temperatura de culata o del refrigerante.",
      "Presión de combustible.",
      "Horímetro: las horas de motor que cuentan para el mantenimiento.",
    ],
  },
  {
    id: "controls",
    icon: Joystick,
    title: "Mandos de vuelo",
    summary: "Alerones, profundidad, timón, compensador y flaps.",
    body: [
      "Alerones: alabeo, sobre el eje longitudinal. Mando a la derecha: el alerón derecho sube y el izquierdo baja.",
      "Timón de profundidad: cabeceo, sobre el eje transversal. Mando atrás: el timón de profundidad sube y el morro también.",
      "Timón de dirección (pedales): guiñada, sobre el eje vertical.",
      "El compensador quita la fuerza que tendrías que hacer sobre el mando. Los flaps aumentan sustentación y resistencia para volar más despacio en despegue y aterrizaje.",
      "Efectos secundarios: al alabear aparece una guiñada contraria al viraje (guiñada adversa), que se corrige con el pie. Al pisar timón, el avión acaba alabeando hacia ese lado.",
    ],
    keyPoints: [
      "Antes de despegar: mandos libres en todo su recorrido y en el sentido correcto.",
      "Busca holguras, pasadores y frenados en las articulaciones durante el prevuelo.",
    ],
    preflight: ["Superficies sin daños y bisagras firmes.", "Tirantes, cables y pasadores en su sitio.", "Movimiento completo y libre."],
  },
  {
    id: "landing-gear",
    icon: Tyre,
    title: "Tren de aterrizaje y frenos",
    summary: "Triciclo o patín de cola, amortiguación y frenos.",
    body: [
      "En el tren triciclo, la rueda delantera mantiene el avión estable en tierra. En el convencional (patín de cola), el centro de gravedad queda detrás de las ruedas principales: es más inestable en rodaje y en la carrera de aterrizaje, y exige más pie.",
      "Los frenos suelen ser hidráulicos y, en muchos aviones, diferenciales (cada pie frena su rueda), lo que ayuda a girar en tierra.",
    ],
    keyPoints: ["Prueba los frenos nada más empezar a rodar.", "Neumáticos con la presión correcta y sin cortes."],
    preflight: ["Neumáticos: presión, desgaste y cortes.", "Fugas de líquido de frenos.", "Patas y amortiguadores sin daños."],
  },
  {
    id: "parachute",
    icon: Parachute,
    title: "Paracaídas balístico",
    summary: "Baja todo el avión colgando de un paracaídas. Su pasador salva vidas en tierra.",
    body: [
      "Muchos ULM llevan un paracaídas de rescate que se dispara con un cohete y baja el avión entero. Es el último recurso: pérdida de control, fallo estructural o fallo de motor sin ningún campo posible.",
      "En tierra es peligroso: el cohete puede herir gravemente a quien esté cerca. El pasador de seguridad se quita justo antes de volar y se pone al acabar.",
    ],
    keyPoints: [
      "Pasador fuera antes de rodar y puesto al parar el motor.",
      "Si algún día lo usas, avisa a los servicios de rescate de que puede haber un cohete sin disparar.",
      "El fabricante fija las revisiones (reempaquetado del paracaídas y caducidad del cohete).",
    ],
  },
  {
    id: "airframe",
    icon: Construction,
    title: "Célula y estructura",
    summary: "Tubo y tela, composite o metal: qué buscar en el prevuelo.",
    body: [
      "La célula es la estructura del avión: fuselaje, alas y empenaje. En ULM es habitual el tubo de aluminio con tela, el composite (fibra de vidrio o de carbono) o la chapa de aluminio.",
      "En cada tipo, el prevuelo busca cosas distintas: en la tela, rasgones y tensión; en el composite, grietas en la pintura, zonas blandas o delaminación (sonido hueco al golpear suave); en el metal, abolladuras, grietas y remaches flojos.",
    ],
    keyPoints: [
      "Tornillería con frenado (pasadores, alambre o tuerca autoblocante) en mandos y uniones.",
      "Cualquier daño estructural: no vueles y anótalo como incidencia.",
    ],
    preflight: ["Recorrido completo alrededor del avión, siempre en el mismo orden.", "Uniones ala-fuselaje y tirantes.", "Antenas, luces y carenados fijos."],
  },
  {
    id: "density-altitude",
    icon: Thermometer,
    title: "Altitud de densidad",
    summary: "Calor, altura y presión baja: el avión rinde como si el campo estuviera más alto.",
    interactive: "density",
    body: [
      "El motor, la hélice y el ala dependen de la densidad del aire. Con calor, a más altura o con presión baja, el aire es menos denso: el motor (atmosférico) da menos potencia, la hélice tira menos y el ala necesita más velocidad para sustentar lo mismo.",
      "La altitud de densidad es la altitud de la atmósfera estándar que tendría esa misma densidad. Un día de verano en un campo a 1700 ft puede comportarse como si estuviera a 4000 o 5000 ft: carrera de despegue más larga y ascenso más pobre, justo cuando más se nota con el avión cargado.",
    ],
    keyPoints: [
      "Altitud de presión: elevación corregida por QNH (≈ 30 ft por cada hPa por debajo de 1013).",
      "Altitud de densidad: altitud de presión + ≈ 120 ft por cada °C por encima de la temperatura ISA.",
      "ISA: 15 °C a nivel del mar y 2 °C menos por cada 1000 ft.",
      "Las distancias de despegue y aterrizaje reales salen de las tablas de performance del manual, con la masa del día.",
    ],
    preflight: ["Temperatura y QNH del día.", "Masa del avión (dos personas y depósitos llenos cambian mucho).", "Longitud y estado de la pista, y obstáculos al final."],
    symptoms: [
      { sign: "El avión tarda en despegar y sube poco en un día caluroso", meaning: "Altitud de densidad alta (y quizá masa alta)", action: "Aborta a tiempo si no alcanzas la velocidad donde la planificaste; vuela a primera hora o con menos carga." },
    ],
  },
];
