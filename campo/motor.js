/* ══════════════════════════════════════════════════════════════════════════
   ENERGYA Campo · MOTOR DE PRESUPUESTOS
   ─────────────────────────────────────────────────────────────────────────
   Cómo se calcula un precio (todo en MXN, sin IVA):
     1. COSTO DIRECTO = material (costo de compra) + mano de obra
        (horas de cuadrilla × tarifa), ajustados por altura, tipo de
        canalización, superficie, intemperie y metros extra.
     2. FONDO DE REPOSICIÓN Y GARANTÍA: % sobre material y mano de obra,
        para reponer material que se daña, regresar por garantía, etc.
     3. INDIRECTOS: herramienta, consumibles y desgaste + traslados de la
        zona, prorrateados según los días de trabajo.
     4. UTILIDADES como MARGEN SOBRE EL PRECIO (no "sobre costo"):
        precio = costo / (1 − utilidad asociado − utilidad ENERGYA).
     5. ZONA: el factor de la zona multiplica todo lo que NO es material
        (el mercado de Polanco paga más por el mismo trabajo; el material
        cuesta lo mismo en todos lados).
     6. Redondeo comercial a $5 (trabajos) · equipo con centavos.
     7. IVA 16 % al final.
   El coordinador puede cambiar tarifas, márgenes y factores en Ajustes.
   ══════════════════════════════════════════════════════════════════════════ */

const CFG_BASE = {
  tarifaHH: 190,          // costo por hora de cuadrilla (técnico + ayudante)
  fondoMat: 0.08,         // reposición de material dañado / merma
  fondoMO: 0.04,          // regresos por garantía
  indirectos: 0.06,       // herramienta, consumibles, desgaste
  uAsoc: 0.10,            // utilidad del asociado (margen sobre precio)
  uEmp: 0.20,             // utilidad ENERGYA (margen sobre precio)
  eqFondo: 0.02, eqAsoc: 0.03, eqEmp: 0.15,   // equipo que se suministra
  minEmp: 0.08,
  descMax: 10,            // % de descuento que el asociado puede dar sin autorización           // utilidad mínima de ENERGYA tras descuento (si baja, pide autorización)
  urgencia: 1.25,         // trabajo urgente / nocturno / fin de semana
  minimoServicio: 650,    // cobro mínimo por visita con trabajo
  iva: 0.16,
};

/* ── zonas: factor sobre mano de obra y utilidad + traslado por día ── */
const ZONAS = [
  {id:'z0', n:'Sede · Valle de Chalco y alrededores', f:0.95, tr:0,
   kw:['valle de chalco','chalco','ixtapaluca','la paz','los reyes','tlalmanalco','amecameca','solidaridad']},
  {id:'z1', n:'Oriente y zonas populares', f:1.00, tr:180,
   kw:['iztapalapa','tlahuac','nezahualcoyotl','neza','chimalhuacan','texcoco','ecatepec','milpa alta','xochimilco','chicoloapan','tecamac','ermita','santa martha','san lorenzo',
       'cerro de la estrella','culhuacan','tezonco','meyehualco','tomatlan','aztahuacan','teotongo','tlaltenco','tulyehualco','zapotitlan','agricola oriental','pantitlan']},
  {id:'z2', n:'Zonas de nivel medio', f:1.10, tr:320,
   kw:['gustavo a. madero','gam','lindavista','azcapotzalco','iztacalco','venustiano carranza','centro historico','doctores','obrera','tlalnepantla','naucalpan','coacalco','tultitlan','cuautitlan','coapa','tlalpan','villa coapa','magdalena contreras','alvaro obregon','iztapalapa norte','balbuena','tacuba','tacubaya','portales','agricola oriental','pantitlan','aragon','zaragoza','satelite norte','izcalli']},
  {id:'z3', n:'Nivel medio-alto', f:1.25, tr:420,
   kw:['roma','condesa','del valle','narvarte','napoles','coyoacan','san angel','juarez','anzures','escandon','ciudad satelite','satelite','cuajimalpa','mixcoac','insurgentes','florida','guadalupe inn','san jeronimo','churubusco','xoco','santa ursula','periferico sur','acoxpa','echegaray','arboledas','las americas']},
  {id:'z4', n:'Premium (Polanco, Lomas, Pedregal, Santa Fe)', f:1.40, tr:550,
   kw:['polanco','lomas de chapultepec','lomas','bosques de las lomas','santa fe','interlomas','jardines del pedregal','pedregal','tecamachalco','herradura','huixquilucan','bosque real','reforma social','virreyes','palmas','chapultepec','campos eliseos','masaryk']},
  {id:'zf', n:'Foráneo (fuera de CDMX/Edomex conurbado)', f:1.15, tr:900, kw:['puebla','queretaro','cuernavaca','pachuca','toluca','morelos','hidalgo']},
];

/* ── secciones del PDF (en el orden en que aparecen) ── */
const GRUPOS = {
  electrico: 'Trabajos eléctricos e instalación',
  seguridad: 'Videovigilancia y alarma',
  redes:     'Redes y datos',
  plomeria:  'Plomería e hidráulica',
  obra:      'Obra civil ligera y acabados',
  servicios: 'Servicios, traslados y maniobras',
};

/* ── catálogo ──
   g: grupo · sub: subcategoría · n: nombre corto · t: título en el PDF ({en} = " en <área>")
   d: descripción · u: unidad · mat: costo de material por unidad · hh: horas de cuadrilla por unidad
   tipo: trabajo | equipo · p: parámetros que aplican (h altura, c canalización, s superficie, x intemperie, m metros extra)
   inc: material que incluye (cuadro de alcance) · kw: palabras con las que lo reconoce el asistente
   v: variante numérica que lo distingue (watts, circuitos, canales, TB…) */
const CATALOGO = [
 /* ═════ ELÉCTRICO · SALIDAS ═════ */
 {id:'sal-alum', g:'electrico', sub:'Salidas', n:'Salida de alumbrado (con socket y foco LED)', t:'Salida para luminaria{en}', u:'Pza', mat:210, pz:70, hh:1.3, p:'hcsxm',
  d:'cableado THW-LS cal. 14, caja, socket E27 y foco LED, con conexión y prueba de encendido.', inc:'Canalización, cajas, cableado, socket E27 y foco LED.',
  kw:['salida de alumbrado','salidas de alumbrado','alumbrado','salida de luz','salidas de luz','punto de luz','foco','focos','socket','luminaria','luminarias','lampara','lamparas','spot','apagador y foco','iluminacion']},
 {id:'sal-alum-sl', g:'electrico', sub:'Salidas', n:'Salida de alumbrado sin luminaria (preparación)', t:'Preparación de salida para luminaria{en}', u:'Pza', mat:150, hh:1.1, p:'hcsxm',
  d:'cableado THW-LS cal. 14 y caja con tapa, lista para colocar la luminaria que elija el cliente.', inc:'Canalización, caja, cableado y tapa.',
  kw:['preparacion para luminaria','preparacion de salida','dejar salida','sin luminaria','solo la salida']},
 {id:'sal-cont', g:'electrico', sub:'Salidas', n:'Salida de contacto doble polarizado', t:'Salida de contacto doble polarizado{en}', u:'Pza', mat:190, pz:55, hh:1.2, p:'hcsxm',
  d:'cableado THW-LS cal. 12 con tierra, caja, contacto dúplex polarizado y placa, con prueba de polaridad.', inc:'Canalización, caja, cableado cal. 12, contacto dúplex y placa.',
  kw:['contacto','contactos','enchufe','enchufes','tomacorriente','tomacorrientes','toma de corriente','clavija','salida de contacto','salidas de contacto','contacto doble','contactos dobles']},
 {id:'sal-cont-usb', g:'electrico', sub:'Salidas', n:'Salida de contacto con puertos USB', t:'Salida de contacto con cargador USB{en}', u:'Pza', mat:420, pz:290, hh:1.25, p:'hcsxm',
  d:'cableado THW-LS cal. 12 con tierra, caja, contacto con puertos USB-A/USB-C y placa.', inc:'Canalización, caja, cableado y contacto USB con placa.',
  kw:['usb','contacto usb','cargador usb']},
 {id:'sal-gfci', g:'electrico', sub:'Salidas', n:'Salida de contacto GFCI (baño, cocina, exterior)', t:'Salida de contacto con protección GFCI{en}', u:'Pza', mat:520, pz:380, hh:1.3, p:'hcsxm',
  d:'cableado THW-LS cal. 12 con tierra, caja y contacto con interruptor de falla a tierra (GFCI), probado con botón de prueba.', inc:'Canalización, caja, cableado y contacto GFCI con placa.',
  kw:['gfci','contra agua','falla a tierra','contacto de baño','contacto de cocina','contacto para exterior','contacto exterior']},
 {id:'sal-cont-220', g:'electrico', sub:'Salidas', n:'Salida de contacto 220 V', t:'Salida de contacto 220 V{en}', u:'Pza', mat:460, hh:1.6, p:'hcsxm',
  d:'cableado THW-LS cal. 10 con tierra, caja y receptáculo 220 V para el equipo indicado.', inc:'Canalización, caja, cableado cal. 10 y receptáculo 220 V.',
  kw:['220','contacto 220','contacto de 220','220v','220 v','bifasico','secadora','estufa electrica','horno electrico']},
 {id:'sal-cont-piso', g:'electrico', sub:'Salidas', n:'Salida de contacto en piso', t:'Salida de contacto en piso{en}', u:'Pza', mat:680, hh:2.4, p:'csm',
  d:'cableado THW-LS cal. 12 con tierra y caja de piso con tapa abatible; incluye ranurado de firme y resane.', inc:'Canalización bajo piso, caja de piso con tapa, cableado y contacto.',
  kw:['contacto en piso','contacto de piso','caja de piso','registro de piso']},
 {id:'sal-reg', g:'electrico', sub:'Salidas', n:'Salida de contacto regulado (circuito aislado)', t:'Salida de contacto regulado{en}', u:'Pza', mat:330, hh:1.4, p:'hcsm',
  d:'circuito independiente para equipo de cómputo/médico, cableado cal. 12 con tierra aislada y contacto naranja grado hospital.', inc:'Canalización, caja, cableado con tierra aislada y contacto grado hospital.',
  kw:['regulado','contacto regulado','tierra aislada','contacto naranja','grado hospital','computo']},
 {id:'sal-apag', g:'electrico', sub:'Salidas', n:'Salida de apagador sencillo', t:'Salida de apagador sencillo{en}', u:'Pza', mat:150, hh:1.0, p:'hcsxm',
  d:'cableado del regreso THW-LS cal. 14, caja, apagador y placa, con prueba de operación.', inc:'Canalización, caja, cableado del regreso, apagador y placa.',
  kw:['apagador','apagadores','switch','interruptor de luz','apagador sencillo']},
 {id:'sal-apag3', g:'electrico', sub:'Salidas', n:'Apagador de escalera (3 vías, el par)', t:'Apagadores de escalera (control desde 2 puntos){en}', u:'Par', mat:380, hh:2.2, p:'hcsxm',
  d:'2 apagadores de 3 vías, cableado de viajeros cal. 14, cajas y placas, para controlar la misma luz desde dos puntos.', inc:'Canalización, 2 cajas, cableado de viajeros, 2 apagadores de 3 vías y placas.',
  kw:['escalera','3 vias','tres vias','de escalera','dos puntos','2 puntos','apagador de escalera','conmutado']},
 {id:'sal-apag4', g:'electrico', sub:'Salidas', n:'Apagador de 4 vías (tercer punto)', t:'Apagador de 4 vías para tercer punto de control{en}', u:'Pza', mat:320, hh:1.6, p:'hcsm',
  d:'apagador de 4 vías, caja, viajeros y placa, intercalado en un circuito de escalera existente.', inc:'Canalización, caja, cableado y apagador de 4 vías.', kw:['4 vias','cuatro vias','tres puntos','3 puntos']},
 {id:'sal-dimmer', g:'electrico', sub:'Salidas', n:'Atenuador (dimmer) LED', t:'Atenuador (dimmer) compatible con LED{en}', u:'Pza', mat:520, hh:0.8, p:'h',
  d:'retiro del apagador existente, instalación del atenuador y prueba de regulación con las luminarias LED.', inc:'Atenuador LED y placa.', kw:['dimmer','atenuador','regulador de luz']},
 {id:'sal-sensor', g:'electrico', sub:'Salidas', n:'Sensor de movimiento / presencia', t:'Sensor de movimiento para encendido automático{en}', u:'Pza', mat:430, hh:1.0, p:'hx',
  d:'sensor de presencia, conexión en el circuito de alumbrado, ajuste de sensibilidad y tiempo.', inc:'Sensor de movimiento y material de conexión.', kw:['sensor','sensor de movimiento','presencia','movimiento']},
 {id:'sal-foto', g:'electrico', sub:'Salidas', n:'Fotocelda para alumbrado exterior', t:'Fotocelda para encendido automático de alumbrado exterior{en}', u:'Pza', mat:280, hh:0.9, p:'hx',
  d:'fotocelda con base, conexión al circuito exterior y prueba de encendido al oscurecer.', inc:'Fotocelda con base y material de conexión.', kw:['fotocelda','foto celda','encendido automatico']},
 {id:'sal-timbre', g:'electrico', sub:'Salidas', n:'Timbre con botón', t:'Salida para timbre con botón{en}', u:'Pza', mat:360, hh:1.4, p:'csm',
  d:'cableado, transformador/campana, botón exterior y prueba.', inc:'Canalización, cableado, timbre y botón.', kw:['timbre','campana']},
 {id:'sal-vent', g:'electrico', sub:'Salidas', n:'Instalación de ventilador de techo', t:'Instalación de ventilador de techo{en}', u:'Pza', mat:120, hh:1.8, p:'h',
  d:'armado, fijación a caja reforzada, conexión de luz y motor, balanceo y prueba. El ventilador lo proporciona el cliente.', inc:'Caja reforzada y material de conexión (ventilador del cliente).',
  kw:['ventilador','ventilador de techo','abanico']},
 {id:'sal-extr', g:'electrico', sub:'Salidas', n:'Salida para extractor de baño/cocina', t:'Salida eléctrica e instalación de extractor{en}', u:'Pza', mat:260, hh:1.8, p:'hcsm',
  d:'salida eléctrica con apagador, fijación del extractor y prueba. Extractor por parte del cliente salvo que se indique.', inc:'Canalización, cableado, apagador y fijación.', kw:['extractor','campana de cocina','ventilacion']},
 {id:'sal-minisplit', g:'electrico', sub:'Salidas', n:'Preparación eléctrica para minisplit', t:'Preparación eléctrica para minisplit{en}', u:'Pza', mat:950, pz:450, hh:3.0, p:'hcsxm',
  d:'circuito dedicado desde el centro de carga con interruptor termomagnético 2P, cable cal. 10/12 y desconectador junto al equipo.', inc:'Interruptor 2P, canalización, cableado y desconectador.',
  kw:['minisplit','mini split','aire acondicionado','clima','aire']},
 {id:'sal-circ', g:'electrico', sub:'Salidas', n:'Circuito dedicado (horno, lavadora, bomba, etc.)', t:'Circuito dedicado desde el centro de carga{en}', u:'Pza', mat:780, hh:2.8, p:'hcsxm',
  d:'interruptor termomagnético, cableado del calibre que pide el equipo y salida final, con identificación en el tablero.', inc:'Interruptor, canalización, cableado y salida.',
  kw:['circuito dedicado','circuito independiente','circuito nuevo','linea dedicada','circuito para','lavadora','refrigerador','microondas','cafetera']},

 /* ═════ ELÉCTRICO · ILUMINACIÓN ═════ */
 {id:'il-cambio', g:'electrico', sub:'Iluminación', n:'Cambio de luminaria (la pone el cliente)', t:'Cambio de luminaria{en}', u:'Pza', mat:40, hh:0.75, p:'h',
  d:'retiro de la existente, montaje de la nueva, conexión y prueba.', inc:'Material de conexión y fijación. La luminaria la proporciona el cliente.',
  kw:['cambio de luminaria','cambiar luminaria','cambiar luminarias','cambio de luminarias','cambio de lampara','cambio de lamparas','cambiar lampara','cambiar lamparas','cambio de foco','cambiar focos','reemplazo de luminaria','reemplazar lampara','reemplazar lamparas','cambiar el foco','cambiar','reemplazar']},
 {id:'il-empotrar', g:'electrico', sub:'Iluminación', n:'Luminaria LED empotrable (downlight)', t:'Suministro e instalación de luminaria LED empotrable{en}', u:'Pza', mat:290, pz:230, hh:0.9, p:'hs',
  d:'luminaria LED tipo downlight 12–18 W, perforación en plafón, conexión y prueba.', inc:'Luminaria LED empotrable y material de conexión.',
  kw:['empotrable','empotrables','downlight','spot empotrado','lampara empotrada','ojo de buey']},
 {id:'il-panel', g:'electrico', sub:'Iluminación', n:'Panel LED 60×60 en plafón', t:'Suministro e instalación de panel LED 60×60{en}', u:'Pza', mat:720, pz:650, hh:1.1, p:'h',
  d:'panel LED de 40–48 W para plafón reticular o sobreponer, conexión y prueba.', inc:'Panel LED 60×60 y material de conexión.', kw:['panel','panel led','60x60','60 x 60','plafon reticular','oficina']},
 {id:'il-tira', g:'electrico', sub:'Iluminación', n:'Tira LED con fuente (por metro)', t:'Iluminación indirecta con tira LED{en}', u:'m', mat:190, hh:0.35, p:'h',
  d:'tira LED con perfil de aluminio y difusor, fuente de alimentación y conexión.', inc:'Tira LED, perfil con difusor y parte proporcional de fuente.',
  kw:['tira led','tira de led','tiras led','manguera led','luz indirecta','cajillo','perfil led']},
 {id:'dm-brilliant', g:'electrico', sub:'Automatización', n:'Instalación y configuración de control Brilliant', t:'Instalación y configuración de control de automatización Brilliant{en}', u:'Pza', mat:90, hh:1.6, p:'h',
  d:'revisión de caja y neutro, retiro del apagador, montaje del control Brilliant, conexión, alta en la app, escenas de iluminación y enlace con asistentes de voz.', inc:'Conectores, adaptación de caja y configuración. El equipo va en su partida.',
  kw:['brilliant','domotica','automatizacion','casa inteligente','hogar inteligente','apagador inteligente','control de luces','escenas']},
 {id:'il-refl50', g:'electrico', sub:'Iluminación', n:'Reflector LED 50 W IP65', t:'Suministro e instalación de reflector LED de 50 W / IP65{en}', u:'Pza', mat:560, pz:300, hh:1.4, p:'hcsxm', v:{w:50},
  d:'Incluye el reflector, {canal}, cableado, herrajes, montaje, conexión y prueba de encendido.', inc:'Reflector 50 W IP65, canalización, cableado, herrajes y conexión.', kw:['reflector','reflectores','lampara de exterior','proyector']},
 {id:'il-refl100', g:'electrico', sub:'Iluminación', n:'Reflector LED 100 W IP65', t:'Suministro e instalación de reflector LED de 100 W / IP65{en}', u:'Pza', mat:720, pz:440, hh:1.5, p:'hcsxm', v:{w:100},
  d:'Incluye el reflector, {canal}, cableado, herrajes, montaje, conexión y prueba de encendido.', inc:'Reflector 100 W IP65, canalización, cableado, herrajes y conexión.', kw:['reflector','reflectores']},
 {id:'il-refl200', g:'electrico', sub:'Iluminación', n:'Reflector LED 200 W / 120 V / IP65', t:'Suministro e instalación de reflector de 200 W / 120 V / IP65{en}', u:'Pza', mat:940, pz:640, hh:1.5, p:'hcsxm', v:{w:200},
  d:'Incluye el reflector, {canal}, cableado, herrajes, montaje, conexión y prueba de encendido.', inc:'El reflector de 200 W / 120 V / IP65, canalización, cableado, herrajes y conexión.', kw:['reflector','reflectores']},
 {id:'il-arbot', g:'electrico', sub:'Iluminación', n:'Arbotante / luminaria de fachada', t:'Instalación de arbotante de fachada{en}', u:'Pza', mat:180, hh:1.2, p:'hcxm',
  d:'salida, fijación del arbotante a muro, sellado contra agua, conexión y prueba. Arbotante por parte del cliente salvo que se indique.', inc:'Canalización, cableado, sellado y fijación.', kw:['arbotante','arbotantes','fachada','luminaria de pared','aplique']},
 {id:'il-jardin', g:'electrico', sub:'Iluminación', n:'Luminaria de jardín / estaca', t:'Salida e instalación de luminaria de jardín{en}', u:'Pza', mat:520, pz:330, hh:1.6, p:'xm',
  d:'canalización enterrada con tubo, cable uso rudo, luminaria tipo estaca IP65, conexión y prueba.', inc:'Luminaria de jardín IP65, tubo, cable uso rudo y conexión.', kw:['jardin','estaca','luminaria de jardin','iluminacion de jardin','pasto']},
 {id:'il-poste', g:'electrico', sub:'Iluminación', n:'Poste con luminaria (estacionamiento)', t:'Suministro e instalación de poste con luminaria LED{en}', u:'Pza', mat:6200, hh:9, p:'xm',
  d:'poste metálico de 4–6 m, base de concreto con anclas, luminaria LED de 100 W, alimentación subterránea y prueba.', inc:'Poste, base de concreto, anclas, luminaria LED, tubería y cableado.', kw:['poste','postes','luminaria de poste','poste de luz','alumbrado publico','arbotante de poste']},
 {id:'il-highbay', g:'electrico', sub:'Iluminación', n:'Campana LED industrial (high bay)', t:'Suministro e instalación de campana LED industrial 150 W{en}', u:'Pza', mat:1550, pz:1250, hh:2.4, p:'hcm',
  d:'luminaria tipo UFO 150 W, montaje con cadena o soporte, canalización y conexión.', inc:'Campana LED 150 W, soportería, canalización y cableado.', kw:['campana','high bay','ufo','nave','bodega','industrial']},
 {id:'il-emerg', g:'electrico', sub:'Iluminación', n:'Lámpara de emergencia', t:'Suministro e instalación de lámpara de emergencia{en}', u:'Pza', mat:520, hh:0.8, p:'h',
  d:'lámpara de emergencia LED con batería, fijación, conexión a circuito permanente y prueba de autonomía.', inc:'Lámpara de emergencia y material de conexión.', kw:['emergencia','lampara de emergencia','luz de emergencia']},
 {id:'il-salida', g:'electrico', sub:'Iluminación', n:'Letrero de salida de emergencia', t:'Suministro e instalación de letrero "SALIDA" iluminado{en}', u:'Pza', mat:480, hh:0.8, p:'h',
  d:'letrero LED con batería, fijación y conexión.', inc:'Letrero LED y material de conexión.', kw:['letrero de salida','señal de salida','salida de emergencia']},

 /* ═════ ELÉCTRICO · TABLEROS Y PROTECCIONES ═════ */
 {id:'tb-cc2', g:'electrico', sub:'Tableros y protecciones', n:'Centro de carga 2 circuitos', t:'Instalación de centro de carga de 2 circuitos{en}', u:'Pza', mat:520, hh:2.0, v:{c:2}, p:'m',
  d:'centro de carga con interruptores, cableado e identificación de circuitos.', inc:'Centro de carga, interruptores y material de identificación.', kw:['centro de carga','tablero','caja de pastillas','breakers']},
 {id:'tb-cc4', g:'electrico', sub:'Tableros y protecciones', n:'Centro de carga 4 circuitos', t:'Instalación de centro de carga de 4 circuitos{en}', u:'Pza', mat:950, hh:3.0, v:{c:4}, p:'m',
  d:'centro de carga con interruptores, reacomodo de circuitos, cableado e identificación.', inc:'Centro de carga, interruptores, cableado y material de identificación.', kw:['centro de carga','tablero','caja de pastillas']},
 {id:'tb-cc8', g:'electrico', sub:'Tableros y protecciones', n:'Centro de carga 8 circuitos', t:'Instalación de centro de carga{en}', u:'Serv', mat:1900, hh:5.0, v:{c:8}, p:'m',
  d:'con interruptores, cableado e identificación de circuitos.', inc:'Centro de carga e interruptores, canalización, cableado y material de identificación.', kw:['centro de carga','tablero','caja de pastillas']},
 {id:'tb-cc12', g:'electrico', sub:'Tableros y protecciones', n:'Centro de carga 12 circuitos', t:'Instalación de centro de carga de 12 circuitos{en}', u:'Serv', mat:2700, hh:6.5, v:{c:12}, p:'m',
  d:'con interruptores, peinado del cableado, balanceo de fases e identificación.', inc:'Centro de carga, interruptores, cableado y material de identificación.', kw:['centro de carga','tablero']},
 {id:'tb-cc20', g:'electrico', sub:'Tableros y protecciones', n:'Centro de carga 20–24 circuitos', t:'Instalación de centro de carga de 20–24 circuitos{en}', u:'Serv', mat:4600, hh:10, v:{c:20}, p:'m',
  d:'con interruptor principal, derivados, peinado, balanceo de fases, identificación y directorio.', inc:'Centro de carga con principal, interruptores, cableado y directorio.', kw:['centro de carga','tablero']},
 {id:'tb-cc30', g:'electrico', sub:'Tableros y protecciones', n:'Tablero trifásico 30–42 circuitos', t:'Instalación de tablero trifásico de 30–42 circuitos{en}', u:'Serv', mat:11500, hh:18, v:{c:30}, p:'m',
  d:'tablero de alumbrado y fuerza con zapatas principales, interruptores derivados, balanceo y directorio de circuitos.', inc:'Tablero trifásico, interruptores, zapatas, cableado y directorio.', kw:['tablero trifasico','trifasico','nqod','tablero de distribucion','tablero']},
 {id:'tb-int1', g:'electrico', sub:'Tableros y protecciones', n:'Interruptor termomagnético 1 polo (cambio)', t:'Cambio de interruptor termomagnético de 1 polo{en}', u:'Pza', mat:190, hh:0.5, p:'',
  d:'retiro del dañado, colocación del nuevo del amperaje correcto, apriete y prueba.', inc:'Interruptor termomagnético 1P.', kw:['pastilla','pastillas','breaker','interruptor termomagnetico','termomagnetico','se bota la pastilla','se bota','cambio de pastilla','cambiar pastilla','cambiar breaker','cambiar interruptor']},
 {id:'tb-int2', g:'electrico', sub:'Tableros y protecciones', n:'Interruptor termomagnético 2 polos', t:'Suministro e instalación de interruptor termomagnético de 2 polos{en}', u:'Pza', mat:520, hh:0.7, p:'',
  d:'interruptor 2P del amperaje correcto, conexión y prueba.', inc:'Interruptor termomagnético 2P.', kw:['2 polos','dos polos','pastilla doble','breaker doble']},
 {id:'tb-id', g:'electrico', sub:'Tableros y protecciones', n:'Interruptor diferencial / falla a tierra', t:'Suministro e instalación de interruptor diferencial{en}', u:'Pza', mat:1250, hh:0.9, p:'',
  d:'protección contra fugas a tierra para el circuito indicado, conexión y prueba con botón.', inc:'Interruptor diferencial y material de conexión.', kw:['diferencial','interruptor diferencial','proteccion de fuga','fuga a tierra']},
 {id:'tb-supresor', g:'electrico', sub:'Tableros y protecciones', n:'Supresor de picos para tablero', t:'Suministro e instalación de supresor de picos (SPD) en tablero{en}', u:'Pza', mat:1900, hh:1.2, p:'',
  d:'supresor de transitorios tipo 2 conectado al tablero con su interruptor, para proteger equipos contra descargas y picos.', inc:'Supresor SPD tipo 2 e interruptor de protección.', kw:['supresor','picos','supresor de picos','spd','transitorios']},
 {id:'tb-balanceo', g:'electrico', sub:'Tableros y protecciones', n:'Balanceo de cargas y reacomodo de tablero', t:'Balanceo de cargas y reacomodo de circuitos en tablero{en}', u:'Serv', mat:150, hh:4.0, p:'',
  d:'medición de corriente por fase, redistribución de circuitos, apriete de conexiones e identificación.', inc:'Material de identificación y conexión.', kw:['balanceo','balancear','reacomodo','desbalanceo','peinado']},

 /* ═════ ELÉCTRICO · ACOMETIDA Y ALIMENTADORES ═════ */
 {id:'ac-mono', g:'electrico', sub:'Acometida y alimentadores', n:'Acometida monofásica (preparación para CFE)', t:'Preparación de acometida monofásica para CFE', u:'Serv', mat:2600, hh:7, p:'x',
  d:'mufa, tubo conduit galvanizado, base de medidor, interruptor de seguridad y tierra, conforme a lineamientos de CFE.', inc:'Mufa, tubería galvanizada, base de medidor, interruptor y tierra.', kw:['acometida','mufa','base de medidor','medidor','contrato cfe','monofasica']},
 {id:'ac-bif', g:'electrico', sub:'Acometida y alimentadores', n:'Acometida bifásica / trifásica', t:'Preparación de acometida bifásica o trifásica para CFE', u:'Serv', mat:5200, hh:10, p:'x',
  d:'mufa, tubería galvanizada, base de medidor de 4–7 terminales, interruptor de seguridad y sistema de tierra.', inc:'Mufa, tubería galvanizada, base de medidor, interruptor y tierra.', kw:['acometida trifasica','acometida bifasica','trifasica','bifasica','cambio a trifasico']},
 {id:'ac-alim6', g:'electrico', sub:'Acometida y alimentadores', n:'Alimentador cal. 6 por metro', t:'Alimentador en cable THW-LS cal. 6{en}', u:'m', mat:115, hh:0.25, p:'hcm',
  d:'cableado de fases, neutro y tierra en canalización, conectado en ambos extremos.', inc:'Cable cal. 6 (fases, neutro), tierra y canalización.', kw:['alimentador','calibre 6','cal 6','cable 6']},
 {id:'ac-alim2', g:'electrico', sub:'Acometida y alimentadores', n:'Alimentador cal. 2 por metro', t:'Alimentador en cable THW-LS cal. 2{en}', u:'m', mat:260, hh:0.35, p:'hcm',
  d:'cableado de fases, neutro y tierra en canalización, conectado con zapatas.', inc:'Cable cal. 2 (fases, neutro), tierra, canalización y zapatas.', kw:['calibre 2','cal 2','cable 2','alimentador principal']},
 {id:'ac-registro', g:'electrico', sub:'Acometida y alimentadores', n:'Registro eléctrico 40×40', t:'Construcción de registro eléctrico 40×40 cm{en}', u:'Pza', mat:650, hh:4.0, p:'x',
  d:'excavación, registro de concreto/tabique con tapa y conexión de ductos.', inc:'Registro con tapa, ductos y material de construcción.', kw:['registro','registro electrico','registros']},

 /* ═════ ELÉCTRICO · TIERRA FÍSICA ═════ */
 {id:'tf-sistema', g:'electrico', sub:'Tierra física y pararrayos', n:'Sistema de tierra física (varilla + registro + medición)', t:'Sistema de tierra física{en}', u:'Serv', mat:1900, hh:5.0, p:'m',
  d:'varilla copperweld de 3 m, conector, cable desnudo cal. 8 al tablero, registro y medición de resistencia.', inc:'Varilla copperweld, conector, cable de cobre desnudo, registro y medición.',
  kw:['tierra fisica','tierra','varilla','copperweld','aterrizar','aterrizado']},
 {id:'tf-mejorada', g:'electrico', sub:'Tierra física y pararrayos', n:'Tierra física mejorada (3 varillas + intensificador)', t:'Sistema de tierra física mejorado con intensificador{en}', u:'Serv', mat:5200, hh:9, p:'m',
  d:'arreglo de 3 varillas en delta, intensificador, soldadura exotérmica, registros y medición menor a 10 ohms.', inc:'3 varillas, intensificador, soldadura, cable, registros y medición.', kw:['tierra mejorada','intensificador','delta','resistencia de tierra','tierra para equipo medico','tierra para servidores']},
 {id:'tf-pararrayos', g:'electrico', sub:'Tierra física y pararrayos', n:'Pararrayos (punta + bajante + tierra)', t:'Sistema de pararrayos{en}', u:'Serv', mat:9500, hh:14, p:'h',
  d:'punta captadora, mástil, bajante de cobre, conectores y tierra dedicada con registro.', inc:'Punta, mástil, bajante, conectores y tierra dedicada.', kw:['pararrayos','pararayos','rayos','descargas']},

 /* ═════ ELÉCTRICO · CABLEADO Y CANALIZACIÓN ═════ */
 {id:'cb-cable12', g:'electrico', sub:'Cableado y canalización', n:'Cableado cal. 12 en canalización (por metro)', t:'Cableado THW-LS cal. 12 en canalización{en}', u:'m', mat:34, hh:0.08, p:'hcm',
  d:'línea, neutro y tierra en canalización existente o nueva.', inc:'Cable THW-LS cal. 12 (3 hilos).', kw:['cable','cableado','recablear','recableado','cable 12','calibre 12','metros de cable']},
 {id:'cb-galv', g:'electrico', sub:'Cableado y canalización', n:'Tubería conduit galvanizada (por metro)', t:'Canalización con tubería conduit galvanizada{en}', u:'m', mat:85, hh:0.22, p:'hm',
  d:'tubo conduit galvanizado pared delgada con coples, conectores y soportería.', inc:'Tubo galvanizado, coples, conectores y soportería.', kw:['tuberia galvanizada','tubo galvanizado','conduit galvanizado','galvanizada']},
 {id:'cb-pvc', g:'electrico', sub:'Cableado y canalización', n:'Tubería PVC conduit (por metro)', t:'Canalización con tubería PVC conduit{en}', u:'m', mat:32, hh:0.15, p:'hm',
  d:'tubo PVC conduit con coples, curvas y abrazaderas.', inc:'Tubo PVC, coples, curvas y abrazaderas.', kw:['tubo pvc','tuberia pvc','pvc conduit','poliducto']},
 {id:'cb-charola', g:'electrico', sub:'Cableado y canalización', n:'Charola portacables (por metro)', t:'Charola portacables tipo malla{en}', u:'m', mat:260, hh:0.4, p:'h',
  d:'charola tipo malla con soportería, uniones y aterrizaje.', inc:'Charola, soportería, uniones y tierra.', kw:['charola','charolas','portacables','escalerilla']},
 {id:'cb-canaleta', g:'electrico', sub:'Cableado y canalización', n:'Canaleta plástica (por metro)', t:'Canaleta plástica sobrepuesta{en}', u:'m', mat:38, hh:0.12, p:'h',
  d:'canaleta con adhesivo y taquete, accesorios de unión y esquinas.', inc:'Canaleta y accesorios.', kw:['canaleta','canaletas','moldura']},
 {id:'cb-ranura', g:'electrico', sub:'Cableado y canalización', n:'Ranurado de muro y resane (por metro)', t:'Ranurado de muro para canalización oculta y resane{en}', u:'m', mat:25, hh:0.35, p:'s',
  d:'ranurado con cortadora, colocación de tubo y resane con mortero (sin pintura).', inc:'Mortero de resane.', kw:['ranurado','ranurar','ranura','resane','empotrar tubo']},

 /* ═════ ELÉCTRICO · FUERZA Y RESPALDO ═════ */
 {id:'fz-bomba', g:'electrico', sub:'Fuerza y motores', n:'Alimentación y control de bomba', t:'Alimentación eléctrica y control para bomba{en}', u:'Serv', mat:1650, hh:4.0, p:'cxm',
  d:'circuito dedicado, interruptor, guardamotor o protector, control con flotador eléctrico y prueba de arranque.', inc:'Interruptor, guardamotor, flotador eléctrico, canalización y cableado.',
  kw:['bomba','alimentacion de bomba','control de bomba','flotador electrico','arrancador']},
 {id:'fz-trif', g:'electrico', sub:'Fuerza y motores', n:'Salida de fuerza trifásica 220/440 V', t:'Salida de fuerza trifásica para maquinaria{en}', u:'Pza', mat:2200, hh:4.5, p:'hcm',
  d:'interruptor de seguridad, canalización, cableado del calibre que pide el equipo y conexión con prueba de rotación.', inc:'Interruptor de seguridad, canalización, cableado y conectores.', kw:['fuerza','trifasica','maquina','maquinaria','motor','compresor','440']},
 {id:'fz-industrial', g:'electrico', sub:'Fuerza y motores', n:'Contacto industrial', t:'Salida de contacto industrial{en}', u:'Pza', mat:1350, hh:2.0, p:'hcm',
  d:'receptáculo industrial (clavija de media vuelta o similar), caja, cableado y prueba.', inc:'Receptáculo industrial, caja, canalización y cableado.', kw:['contacto industrial','media vuelta','twist lock']},
 {id:'fz-transfer', g:'electrico', sub:'Respaldo de energía', n:'Interruptor de transferencia para planta', t:'Instalación de interruptor de transferencia manual para planta de emergencia{en}', u:'Serv', mat:4800, hh:6, p:'m',
  d:'transferencia manual doble tiro, conexión a tablero y a planta, señalización y prueba.', inc:'Interruptor de transferencia, cableado y conectores.', kw:['transferencia','planta de luz','planta de emergencia','generador']},
 {id:'fz-ups', g:'electrico', sub:'Respaldo de energía', n:'Instalación de no break / regulador', t:'Instalación y conexión de no break / regulador{en}', u:'Pza', mat:60, hh:1.0, p:'',
  d:'ubicación, conexión de equipos, prueba de respaldo y configuración básica.', inc:'Material de conexión (equipo por separado).', kw:['no break','nobreak','ups','regulador']},

 /* ═════ ELÉCTRICO · DIAGNÓSTICO Y REPARACIÓN ═════ */
 {id:'dg-revision', g:'electrico', sub:'Diagnóstico y reparación', n:'Diagnóstico con equipo de medición', t:'Diagnóstico de instalación eléctrica con equipo de medición', u:'Serv', mat:0, hh:1.5, p:'',
  d:'medición de voltaje, corriente y aislamiento, revisión de tablero y reporte de hallazgos.', inc:'Revisión y reporte.', kw:['diagnostico','revision','revisar','checar','medicion','no sirve','no funciona','falla']},
 {id:'dg-corto', g:'electrico', sub:'Diagnóstico y reparación', n:'Localización y reparación de cortocircuito', t:'Localización y reparación de cortocircuito{en}', u:'Serv', mat:180, hh:3.0, p:'h',
  d:'seccionamiento del circuito, localización de la falla, reparación del tramo dañado y prueba.', inc:'Material de reparación menor (cable, conectores, cinta).', kw:['corto','cortocircuito','corto circuito','chispazo','se bota']},
 {id:'dg-falso', g:'electrico', sub:'Diagnóstico y reparación', n:'Reparación de falso contacto', t:'Reparación de falso contacto{en}', u:'Pza', mat:90, hh:0.8, p:'h',
  d:'revisión de conexiones, cambio de terminal o accesorio dañado y prueba.', inc:'Accesorio de reemplazo y material de conexión.', kw:['falso contacto','parpadea','chisporrotea','huele a quemado','se calienta']},
 {id:'dg-mant', g:'electrico', sub:'Diagnóstico y reparación', n:'Mantenimiento preventivo de tablero', t:'Mantenimiento preventivo de tablero eléctrico{en}', u:'Pza', mat:120, hh:2.0, p:'',
  d:'limpieza, apriete de conexiones, revisión de interruptores, medición por fase y reporte.', inc:'Limpiador dieléctrico y material de identificación.', kw:['mantenimiento','mantenimiento preventivo','limpieza de tablero']},
 {id:'dg-analizador', g:'electrico', sub:'Diagnóstico y reparación', n:'Estudio con analizador de corrientes (24 h + reporte)', t:'Estudio de consumo con analizador de corrientes{en}', u:'Serv', mat:250, hh:4.0, p:'',
  d:'instalación del analizador con pinzas en el tablero sin cortar la luz, registro de 24 h de voltaje, corriente, consumo por circuito, factor de potencia y picos de arranque, retiro, análisis y reporte con recomendaciones.', inc:'Uso del analizador, registro de 24 h, análisis y reporte por escrito.',
  kw:['analizador','analizador de corrientes','analizador de redes','estudio de consumo','medicion de consumo','consumo real','factor de potencia','recibo alto','calidad de energia','medicion de fases']},
 {id:'dg-analizador-dia', g:'electrico', sub:'Diagnóstico y reparación', n:'Día adicional de registro con analizador', t:'Día adicional de registro con analizador de corrientes', u:'Día', mat:120, hh:0.75, p:'',
  d:'registro continuo por 24 h adicionales para capturar turnos, fines de semana o equipos que trabajan por ciclos.', inc:'Uso del analizador y revisión de datos.', kw:['dia adicional analizador','registro adicional','mas dias de medicion']},
 {id:'dg-uvie', g:'electrico', sub:'Diagnóstico y reparación', n:'Acompañamiento de verificación UVIE', t:'Acompañamiento técnico para verificación por Unidad de Verificación (UVIE)', u:'Serv', mat:0, hh:20, p:'',
  d:'revisión previa contra NOM-001-SEDE, lista de correcciones, acompañamiento durante la visita del verificador. Los honorarios de la UVIE no están incluidos.', inc:'Revisión previa, lista de correcciones y acompañamiento.', kw:['uvie','verificacion','dictamen','nom 001','nom-001','unidad de verificacion']},

 /* ═════ SEGURIDAD · MANO DE OBRA ═════ */
 {id:'cc-canal', g:'seguridad', sub:'Cámaras · instalación', n:'Canalización para cámara (por punto)', t:'Canalización para cámara de videovigilancia{en}', u:'Pza', mat:430, hh:2.6, p:'hcsxm',
  d:'{canal}. Incluye cajas, soportería y guía para el tendido del cableado.', inc:'Tubería, cajas, soportería y guía.',
  kw:['canalizacion para camara','canalizacion de camara','canalizacion para camaras','punto de camara','tuberia para camara','canalizar camaras']},
 {id:'cc-inst', g:'seguridad', sub:'Cámaras · instalación', n:'Instalación de cámara (tendido, montaje, conexión)', t:'Instalación de cámara de videovigilancia{en}', u:'Pza', mat:120, hh:1.6, p:'hxm',
  d:'tendido de cable, ponchado, montaje y orientación de la cámara, conexión al grabador y ajuste de imagen.', inc:'Conectores, taquetes y material de fijación.',
  kw:['instalar camara','instalar camaras','instalacion de camara','instalacion de camaras','camara','camaras','camaras de seguridad','cctv','videovigilancia','colocar camaras']},
 {id:'cc-nvrconf', g:'seguridad', sub:'Cámaras · instalación', n:'Conexión y puesta en operación de NVR/DVR', t:'Conexión y puesta en operación del grabador{en}', u:'Serv', mat:250, hh:6.0, p:'',
  d:'montaje del grabador, instalación del disco duro, conexión de puertos, ponchado e identificación de enlaces, alta de cada cámara, configuración de grabación y acceso local, y pruebas de video en vivo y de reproducción.', inc:'Conectores, ponchado, identificación y material de montaje del grabador.',
  kw:['configuracion del nvr','configurar nvr','configurar dvr','puesta en operacion','conexion del nvr','configuracion de grabador','alta de camaras']},
 {id:'cc-remoto', g:'seguridad', sub:'Cámaras · instalación', n:'Acceso remoto en celular (app)', t:'Configuración de acceso remoto desde celular', u:'Serv', mat:0, hh:1.5, p:'',
  d:'alta del equipo en la nube del fabricante, configuración de la app en hasta 3 teléfonos, usuarios y notificaciones.', inc:'Configuración (no incluye servicio de internet).', kw:['acceso remoto','ver en el celular','app','celular','remoto','verlas desde el celular']},
 {id:'cc-rack', g:'seguridad', sub:'Cámaras · instalación', n:'Gabinete/rack de pared para grabador', t:'Suministro e instalación de gabinete de pared para grabador{en}', u:'Pza', mat:1900, hh:1.8, p:'h',
  d:'gabinete metálico con puerta y chapa, ventilación, fijación y organización de cables.', inc:'Gabinete, fijación y organizadores.', kw:['gabinete','rack de pared','rack']},
 {id:'cc-cable', g:'seguridad', sub:'Cámaras · instalación', n:'Tendido de cable UTP/FTP (por metro)', t:'Tendido de cable UTP/FTP para videovigilancia{en}', u:'m', mat:18, hh:0.06, p:'hm',
  d:'cable categoría 5e/6 en canalización, identificado en ambos extremos.', inc:'Cable UTP/FTP.', kw:['cable utp','utp','cable de red','metros de utp','cable para camaras']},

 /* ═════ SEGURIDAD · EQUIPO (suministro) ═════ */
 {id:'eq-brilliant1', g:'electrico', sub:'Equipo · automatización', tipo:'equipo', n:'Control Brilliant 1 apagador (referencia)', t:'Control de automatización Brilliant con pantalla táctil de 5" / 1 apagador / Wi-Fi', marca:'BRILLIANT', modelo:'BHA120USWH1', u:'Pza', mat:2899, ref:true,
  d:'', inc:'', kw:['control brilliant','brilliant','panel brilliant']},
 {id:'eq-nvr8', g:'seguridad', sub:'Equipo · grabadores y discos', tipo:'equipo', n:'NVR 8 canales 8 PoE (HIKVISION DS-7608NI-Q1/8P(E))', t:'NVR IP de 8 canales / 8 puertos PoE+ / 4K / H.265+', marca:'HIKVISION', modelo:'DS-7608NI-Q1/8P(E)', img:'nvr8', u:'Pza', mat:4641.10, v:{ch:8},
  d:'/ PoE extendido 300 m / 1 bahía para disco duro.', inc:'NVR de 8 canales con 8 puertos PoE.', kw:['nvr','grabador','nvr de 8','8 canales','dvr']},
 {id:'eq-nvr4', g:'seguridad', sub:'Equipo · grabadores y discos', tipo:'equipo', n:'NVR 4 canales 4 PoE (referencia)', t:'NVR IP de 4 canales / 4 puertos PoE / 4K / H.265+', marca:'HIKVISION', modelo:'DS-7604NI-Q1/4P', img:'nvr8', u:'Pza', mat:3050, v:{ch:4}, ref:true,
  d:'/ 1 bahía para disco duro.', inc:'NVR de 4 canales con PoE.', kw:['nvr','grabador','4 canales','nvr de 4']},
 {id:'eq-nvr16', g:'seguridad', sub:'Equipo · grabadores y discos', tipo:'equipo', n:'NVR 16 canales 16 PoE (referencia)', t:'NVR IP de 16 canales / 16 puertos PoE / 4K / H.265+', marca:'HIKVISION', modelo:'DS-7616NI-Q2/16P', img:'nvr8', u:'Pza', mat:8900, v:{ch:16}, ref:true,
  d:'/ 2 bahías para disco duro.', inc:'NVR de 16 canales con PoE.', kw:['nvr','grabador','16 canales','nvr de 16']},
 {id:'eq-hdd1', g:'seguridad', sub:'Equipo · grabadores y discos', tipo:'equipo', n:'Disco duro 1 TB videovigilancia (WD11PURZ)', t:'Disco duro para videovigilancia de 1 TB', marca:'WESTERN DIGITAL', modelo:'WD11PURZ', img:'hdd1', u:'Pza', mat:5112.06, v:{tb:1},
  d:'/ SATA III 6 Gb/s / 5400 RPM / 64 MB caché / 3.5".', inc:'Disco duro de 1 TB.', kw:['disco duro','disco','hdd','1 tb','1tb']},
 {id:'eq-hdd2', g:'seguridad', sub:'Equipo · grabadores y discos', tipo:'equipo', n:'Disco duro 2 TB videovigilancia (referencia)', t:'Disco duro para videovigilancia de 2 TB', marca:'WESTERN DIGITAL', modelo:'WD23PURZ', img:'hdd1', u:'Pza', mat:1650, v:{tb:2}, ref:true,
  d:'/ SATA III / 3.5" / línea Purple.', inc:'Disco duro de 2 TB.', kw:['disco duro','disco','2 tb','2tb']},
 {id:'eq-hdd4', g:'seguridad', sub:'Equipo · grabadores y discos', tipo:'equipo', n:'Disco duro 4 TB videovigilancia (referencia)', t:'Disco duro para videovigilancia de 4 TB', marca:'WESTERN DIGITAL', modelo:'WD43PURZ', img:'hdd1', u:'Pza', mat:2450, v:{tb:4}, ref:true,
  d:'/ SATA III / 3.5" / línea Purple.', inc:'Disco duro de 4 TB.', kw:['disco duro','disco','4 tb','4tb']},
 {id:'eq-bala6', g:'seguridad', sub:'Equipo · cámaras', tipo:'equipo', n:'Cámara bala IP 6 MP Dual Light (DS-2CD1063G2-LIU(F))', t:'Cámara bala IP de 6 MP', marca:'HIKVISION', modelo:'DS-2CD1063G2-LIU(F)', img:'bala6', u:'Pza', mat:2535.03, v:{mp:6},
  d:'/ Dual Light 30 m / AcuSense Lite / micrófono integrado / IP67 / PoE.', inc:'Cámara bala IP 6 MP.', kw:['camara bala','bala','camara de exterior','camara exterior','6 mp','6mp','camara ip']},
 {id:'eq-turret6', g:'seguridad', sub:'Equipo · cámaras', tipo:'equipo', n:'Cámara turret IP 6 MP Dual Light (DS-2CD1363G2-LIU(F))', t:'Cámara turret IP de 6 MP', marca:'HIKVISION', modelo:'DS-2CD1363G2-LIU(F)', img:'turret6', u:'Pza', mat:2560.84, v:{mp:6},
  d:'/ Dual Light 30 m / lente 2.8 mm / 105° / micrófono integrado / IP67 / PoE.', inc:'Cámara turret IP 6 MP.', kw:['turret','camara turret','domo','camara domo','camara de interior','camara interior','6 mp']},
 {id:'eq-bala4', g:'seguridad', sub:'Equipo · cámaras', tipo:'equipo', n:'Cámara bala IP 4 MP (referencia)', t:'Cámara bala IP de 4 MP', marca:'HIKVISION', modelo:'DS-2CD1043G2-LIUF', img:'bala6', u:'Pza', mat:1450, v:{mp:4}, ref:true,
  d:'/ Dual Light / micrófono / IP67 / PoE.', inc:'Cámara bala IP 4 MP.', kw:['camara bala','bala','4 mp','4mp']},
 {id:'eq-turret4', g:'seguridad', sub:'Equipo · cámaras', tipo:'equipo', n:'Cámara turret IP 4 MP (referencia)', t:'Cámara turret IP de 4 MP', marca:'HIKVISION', modelo:'DS-2CD1343G2-LIUF', img:'turret6', u:'Pza', mat:1480, v:{mp:4}, ref:true,
  d:'/ Dual Light / lente 2.8 mm / micrófono / PoE.', inc:'Cámara turret IP 4 MP.', kw:['turret','domo','4 mp','4mp']},
 {id:'eq-ptz', g:'seguridad', sub:'Equipo · cámaras', tipo:'equipo', n:'Cámara PTZ 4 MP 25× (referencia)', t:'Cámara PTZ IP de 4 MP con zoom óptico 25×', marca:'HIKVISION', modelo:'DS-2DE4425IW-DE', u:'Pza', mat:9800, ref:true,
  d:'/ IR 100 m / seguimiento / IP66 / PoE+.', inc:'Cámara PTZ con soporte.', kw:['ptz','camara ptz','zoom','motorizada','robotica']},
 {id:'eq-ups1200', g:'seguridad', sub:'Equipo · energía y cableado', tipo:'equipo', n:'UPS 1200 VA (EPCOM EPU1200LCD)', t:'UPS de 1200 VA / 720 W', marca:'EPCOM POWERLINE', modelo:'EPU1200LCD', img:'ups1200', u:'Pza', mat:2901.60,
  d:'/ línea interactiva con pantalla LCD / 120 Vca / 6 tomas NEMA 5-15R.', inc:'No break 1200 VA.', kw:['ups','no break','nobreak','respaldo']},
 {id:'eq-cat5ext', g:'seguridad', sub:'Equipo · energía y cableado', tipo:'equipo', n:'Bobina Cat5e FTP exterior 152 m (LINKEDPRO)', t:'Bobina de cable Cat5e FTP blindado', marca:'LINKEDPRO BY EPCOM', modelo:'PRO-CAT-5-EXT/500', img:'cat5ext', u:'Pza', mat:2224.18,
  d:'/ 152 m / exterior UV / PoE / 100 % cobre.', inc:'Bobina de cable Cat5e FTP exterior.', kw:['bobina','bobina de cable','cat5e','cable exterior','ftp']},
 {id:'eq-caja55', g:'seguridad', sub:'Equipo · energía y cableado', tipo:'equipo', n:'Caja de derivación IP55 100×100 (PRECISION)', t:'Caja de derivación IP55', marca:'PRECISION', modelo:'PST-1010-ER', img:'caja_ip55', u:'Pza', mat:81.24,
  d:'/ 7 glándulas de goma recortables / 100 × 100 × 54 mm.', inc:'Caja de derivación IP55.', kw:['caja de derivacion','caja ip55','caja estanca']},
 {id:'eq-switch8', g:'seguridad', sub:'Equipo · energía y cableado', tipo:'equipo', n:'Switch PoE 8 puertos (referencia)', t:'Switch PoE de 8 puertos + 2 uplink', marca:'HIKVISION', modelo:'DS-3E0510P-E', u:'Pza', mat:1750, ref:true,
  d:'/ 10/100 / presupuesto PoE 58 W.', inc:'Switch PoE.', kw:['switch poe','switch','poe']},
 {id:'eq-sirena', g:'seguridad', sub:'Equipo · alarma y acceso', tipo:'equipo', n:'Sirena 118 dB con gabinete (SFIRE SF581AGAB)', t:'Sirena de alarma', marca:'SFIRE', modelo:'SF581AGAB', img:'sirena', u:'Pza', mat:645.22,
  d:'/ 2 tonos / 118 dB / 30 W / 12 VCC / gabinete para exterior incluido.', inc:'Sirena con gabinete.', kw:['sirena','alarma sonora','bocina de alarma']},
 {id:'eq-rfrx', g:'seguridad', sub:'Equipo · alarma y acceso', tipo:'equipo', n:'Receptor RF 2 relevadores (ACCESSPRO PROR400)', t:'Receptor de RF', marca:'ACCESSPRO', modelo:'PROR400', img:'rf_rx', u:'Pza', mat:460.95,
  d:'/ 2 relevadores / 433.92 MHz / 50 m / 12-24 VCD.', inc:'Receptor de radiofrecuencia.', kw:['receptor','receptor rf','radiofrecuencia']},
 {id:'eq-rfctrl', g:'seguridad', sub:'Equipo · alarma y acceso', tipo:'equipo', n:'Control remoto RF (ACCESSPRO PROT400)', t:'Control remoto adicional', marca:'ACCESSPRO', modelo:'PROT400', img:'rf_ctrl', u:'Pza', mat:149.96,
  d:'/ hasta 30 dispositivos / batería FPD009 incluida.', inc:'Control remoto con batería.', kw:['control remoto','controles','control','llavero']},

 /* ═════ SEGURIDAD · ALARMA, ACCESO Y PERÍMETRO (instalados) ═════ */
 {id:'al-panel', g:'seguridad', sub:'Alarma', n:'Panel de alarma con teclado instalado', t:'Suministro e instalación de panel de alarma con teclado{en}', u:'Serv', mat:3900, hh:6, p:'m',
  d:'panel, teclado, batería de respaldo, programación de zonas y usuarios, y prueba.', inc:'Panel, teclado, batería y cableado.', kw:['panel de alarma','alarma','sistema de alarma']},
 {id:'al-sensor', g:'seguridad', sub:'Alarma', n:'Sensor de alarma (movimiento o magnético)', t:'Suministro e instalación de sensor de alarma{en}', u:'Pza', mat:420, hh:1.0, p:'hm',
  d:'sensor de movimiento PIR o contacto magnético, cableado o enlace inalámbrico y prueba de zona.', inc:'Sensor y material de conexión.', kw:['sensor de alarma','magnetico','pir','sensor de puerta','sensor de ventana']},
 {id:'al-sirena', g:'seguridad', sub:'Alarma', n:'Instalación de sirena y receptor RF', t:'Instalación de sirena con receptor RF y controles{en}', u:'Serv', mat:180, hh:3.0, p:'hm',
  d:'montaje de sirena exterior, receptor RF, fuente, cableado, programación de controles y prueba.', inc:'Fuente, cableado y fijación (equipo por separado).', kw:['instalar sirena','instalacion de sirena','sirena con control']},
 {id:'ca-video', g:'seguridad', sub:'Control de acceso', n:'Videoportero instalado', t:'Suministro e instalación de videoportero{en}', u:'Pza', mat:2800, hh:4.0, p:'m',
  d:'frente de calle, monitor interior, cableado y prueba de audio, video y apertura.', inc:'Videoportero (frente y monitor), cableado y fijación.', kw:['videoportero','interfon','interphone','portero']},
 {id:'ca-chapa', g:'seguridad', sub:'Control de acceso', n:'Chapa eléctrica / electroimán', t:'Suministro e instalación de chapa eléctrica o electroimán{en}', u:'Pza', mat:1350, hh:2.5, p:'m',
  d:'chapa o electroimán de 600 lb con fuente, botón de salida y conexión al control.', inc:'Chapa/electroimán, fuente, botón de salida y cableado.', kw:['chapa electrica','electroiman','cerradura electrica','chapa']},
 {id:'ca-bio', g:'seguridad', sub:'Control de acceso', n:'Control de acceso biométrico completo', t:'Suministro e instalación de control de acceso biométrico{en}', u:'Pza', mat:4200, hh:5.0, p:'m',
  d:'lector de huella/rostro/tarjeta, electroimán, fuente con respaldo, botón de salida, alta de usuarios y prueba.', inc:'Lector, electroimán, fuente, botón y cableado.', kw:['biometrico','control de acceso','huella','reconocimiento facial','tarjeta de acceso','checador']},
 {id:'pr-cerca', g:'seguridad', sub:'Perímetro', n:'Cerca electrificada (por metro lineal)', t:'Cerca electrificada perimetral{en}', u:'m', mat:160, hh:0.35, p:'hx',
  d:'postes, aisladores, alambre de acero, señalización; el energizador se cotiza por separado.', inc:'Postes, aisladores, alambre y señalización.', kw:['cerca electrica','cerca electrificada','electrificada','cerca']},
 {id:'pr-energiz', g:'seguridad', sub:'Perímetro', n:'Energizador para cerca', t:'Suministro e instalación de energizador para cerca{en}', u:'Pza', mat:3200, hh:3.0, p:'',
  d:'energizador con batería de respaldo, tierra dedicada, sirena de aviso y prueba de voltaje.', inc:'Energizador, batería, tierra y sirena.', kw:['energizador','pulsador']},
 {id:'pr-motor', g:'seguridad', sub:'Perímetro', n:'Motor para portón (corredizo o abatible)', t:'Suministro e instalación de motor para portón{en}', u:'Pza', mat:7800, hh:8, p:'',
  d:'motor, cremallera o brazos, fotoceldas de seguridad, 2 controles y programación.', inc:'Motor, cremallera/brazos, fotoceldas y 2 controles.', kw:['motor','porton','motor de porton','puerta automatica','zaguan']},

 /* ═════ REDES ═════ */
 {id:'rd-nodo', g:'redes', sub:'Cableado estructurado', n:'Nodo de red Cat 6 certificado', t:'Nodo de red categoría 6{en}', u:'Pza', mat:290, hh:1.4, p:'hcsm',
  d:'cable Cat 6, jack, placa, ponchado en patch panel, etiquetado y prueba de continuidad.', inc:'Cable Cat 6, jack, placa y canalización.', kw:['nodo','nodos','nodo de red','punto de red','red','ethernet','internet cableado']},
 {id:'rd-ap', g:'redes', sub:'WiFi', n:'Punto de acceso WiFi instalado', t:'Suministro e instalación de punto de acceso WiFi{en}', u:'Pza', mat:1750, hh:1.6, p:'hm',
  d:'access point de techo con PoE, cableado y configuración de red y contraseña.', inc:'Access point, cableado y configuración.', kw:['access point','wifi','wi-fi','repetidor','internet','señal']},
 {id:'rd-rack', g:'redes', sub:'Cableado estructurado', n:'Rack de pared con patch panel', t:'Suministro e instalación de rack de pared con patch panel{en}', u:'Pza', mat:2400, hh:3.0, p:'',
  d:'rack de 9–12 U, patch panel de 24 puertos, organizadores, multicontacto y peinado.', inc:'Rack, patch panel, organizadores y multicontacto.', kw:['rack','patch panel','gabinete de red','site']},

 /* ═════ PLOMERÍA ═════ */
 {id:'pl-salida', g:'plomeria', sub:'Hidráulica', n:'Salida hidráulica (fría o caliente)', t:'Salida hidráulica{en}', u:'Pza', mat:380, hh:2.0, p:'sm',
  d:'tubería de CPVC/PPR, conexiones, llave de paso y prueba de presión.', inc:'Tubería, conexiones, llave de paso y prueba.', kw:['salida hidraulica','salida de agua','toma de agua','agua fria','agua caliente','tuberia de agua']},
 {id:'pl-sanit', g:'plomeria', sub:'Sanitaria', n:'Salida sanitaria (drenaje)', t:'Salida sanitaria{en}', u:'Pza', mat:420, hh:2.4, p:'sm',
  d:'tubería de PVC sanitario, conexiones, pendiente correcta y prueba de flujo.', inc:'Tubo PVC sanitario y conexiones.', kw:['salida sanitaria','drenaje','desague','coladera']},
 {id:'pl-fuga', g:'plomeria', sub:'Reparación', n:'Detección y reparación de fuga', t:'Detección y reparación de fuga{en}', u:'Serv', mat:350, hh:3.0, p:'s',
  d:'prueba de presión, localización, reparación del tramo dañado y verificación. No incluye resane de acabados finos.', inc:'Material de reparación del tramo dañado.', kw:['fuga','fugas','gotea','humedad','se sale el agua','perdida de agua']},
 {id:'pl-destape', g:'plomeria', sub:'Reparación', n:'Destape de drenaje', t:'Destape de drenaje{en}', u:'Serv', mat:80, hh:1.8, p:'',
  d:'destape con guía mecánica, limpieza y prueba de flujo.', inc:'Uso de guía y material de limpieza.', kw:['destape','tapado','tapada','destapar','no baja el agua']},
 {id:'pl-wc', g:'plomeria', sub:'Muebles', n:'Instalación de WC', t:'Instalación de WC{en}', u:'Pza', mat:180, hh:1.8, p:'',
  d:'cuello de cera, pijas, manguera de alimentación, sellado y prueba. El mueble lo proporciona el cliente.', inc:'Cuello de cera, manguera, pijas y sellador.', kw:['wc','taza','inodoro','escusado','excusado','bano']},
 {id:'pl-lavabo', g:'plomeria', sub:'Muebles', n:'Instalación de lavabo o tarja con llave', t:'Instalación de lavabo/tarja con llave mezcladora{en}', u:'Pza', mat:260, hh:2.0, p:'',
  d:'colocación, mangueras, cespol, sellado y prueba. Mueble y llave por parte del cliente.', inc:'Mangueras, cespol y sellador.', kw:['lavabo','tarja','fregadero','mezcladora','llave de lavabo']},
 {id:'pl-regadera', g:'plomeria', sub:'Muebles', n:'Instalación de regadera / mezcladora', t:'Instalación de regadera y mezcladora{en}', u:'Pza', mat:220, hh:2.2, p:'',
  d:'cambio o instalación de mezcladora y regadera, sellado y prueba. Accesorios por parte del cliente.', inc:'Material de sellado y conexión.', kw:['regadera','ducha','mezcladora de regadera']},
 {id:'pl-boiler', g:'plomeria', sub:'Agua caliente', n:'Instalación de calentador (boiler)', t:'Instalación de calentador de agua{en}', u:'Pza', mat:650, hh:3.5, p:'',
  d:'conexión de agua fría/caliente, gas o eléctrica según modelo, válvula de alivio y prueba. Calentador por parte del cliente.', inc:'Conexiones, válvula de alivio y material de instalación.', kw:['boiler','calentador','calentador de agua','calentador de paso','bóiler']},
 {id:'pl-tinaco', g:'plomeria', sub:'Almacenamiento', n:'Instalación de tinaco', t:'Instalación de tinaco{en}', u:'Pza', mat:850, hh:4.0, p:'h',
  d:'base, flotador, jarro de aire, conexiones de llenado y distribución. Tinaco por parte del cliente.', inc:'Flotador, jarro de aire y conexiones.', kw:['tinaco','tinacos','rotoplas']},
 {id:'pl-bomba', g:'plomeria', sub:'Bombeo', n:'Bomba de cisterna 1/2 HP instalada', t:'Suministro e instalación de bomba de 1/2 HP con flotador{en}', u:'Pza', mat:2600, hh:4.0, p:'',
  d:'bomba periférica, check, pichancha, tubería de succión y descarga, flotador eléctrico y prueba.', inc:'Bomba, check, pichancha, tubería y flotador.', kw:['bomba de agua','bomba de cisterna','bomba 1/2','cisterna','subir agua','bomba']},
 {id:'pl-presu', g:'plomeria', sub:'Bombeo', n:'Presurizador instalado', t:'Suministro e instalación de presurizador{en}', u:'Pza', mat:3800, hh:4.0, p:'',
  d:'equipo presurizador, conexiones con tuerca unión, bypass y prueba de presión.', inc:'Presurizador, conexiones y bypass.', kw:['presurizador','poca presion','baja presion','sin presion','hidroneumatico']},

 /* ═════ OBRA LIGERA Y ACABADOS ═════ */
 {id:'ob-muro', g:'obra', sub:'Tablaroca', n:'Muro de tablaroca (una cara, m²)', t:'Muro de tablaroca{en}', u:'m²', mat:230, hh:0.9, p:'h',
  d:'bastidor metálico, placa de yeso, cinta, compuesto y lijado listo para pintar.', inc:'Perfiles, placa de yeso, cinta y compuesto.', kw:['muro de tablaroca','tablaroca','drywall','muro']},
 {id:'ob-plafon', g:'obra', sub:'Tablaroca', n:'Plafón de tablaroca (m²)', t:'Plafón corrido de tablaroca{en}', u:'m²', mat:250, hh:1.0, p:'h',
  d:'suspensión metálica, placa de yeso, cinta, compuesto y lijado.', inc:'Suspensión, placa, cinta y compuesto.', kw:['plafon','techo falso','falso plafon','cielo raso']},
 {id:'ob-pintura', g:'obra', sub:'Pintura', n:'Pintura vinílica 2 manos (m²)', t:'Pintura vinílica a dos manos{en}', u:'m²', mat:38, hh:0.22, p:'h',
  d:'preparación de superficie, sellador y dos manos de pintura vinílica.', inc:'Sellador y pintura vinílica.', kw:['pintura','pintar','pintado']},
 {id:'ob-resane', g:'obra', sub:'Resanes', n:'Resane de muro (m²)', t:'Resane de muro{en}', u:'m²', mat:45, hh:0.6, p:'',
  d:'retiro de material suelto, aplicación de mortero o pasta y afinado.', inc:'Mortero o pasta de resane.', kw:['resane','resanar','aplanado','repellado']},
 {id:'ob-perfo', g:'obra', sub:'Perforaciones', n:'Perforación en losa o muro de concreto', t:'Perforación en concreto con broca de diamante{en}', u:'Pza', mat:60, hh:1.0, p:'h',
  d:'perforación de hasta 4" para paso de tubería, sellado del paso.', inc:'Uso de broca y sellador.', kw:['perforacion','perforar','barrenar','barreno','pasar losa','atravesar losa']},

 /* ═════ SERVICIOS ═════ */
 {id:'sv-visita', g:'servicios', sub:'Visitas', n:'Visita técnica de revisión', t:'Visita técnica de revisión y levantamiento', u:'Serv', mat:0, hh:1.0, p:'',
  d:'revisión en sitio, medición y propuesta. Se bonifica si se contrata el trabajo.', inc:'Visita y reporte.', kw:['visita','visita tecnica','levantamiento','cotizar en sitio']},
 {id:'sv-andamio', g:'servicios', sub:'Maniobras', n:'Renta de andamio (por día)', t:'Renta, traslado y armado de andamio', u:'Día', mat:420, hh:0.8, p:'',
  d:'andamio tubular con plataforma y rodajas, armado y desarmado.', inc:'Andamio con plataforma.', kw:['andamio','andamios','altura']},
 {id:'sv-plataforma', g:'servicios', sub:'Maniobras', n:'Renta de plataforma de elevación (por día)', t:'Renta de plataforma de elevación tipo tijera', u:'Día', mat:2800, hh:1.0, p:'',
  d:'plataforma de tijera de 6–8 m con flete y operación.', inc:'Plataforma con flete.', kw:['plataforma','tijera','elevador','genie','canastilla']},
 {id:'sv-flete', g:'servicios', sub:'Maniobras', n:'Flete y retiro de escombro', t:'Retiro de escombro y material sobrante', u:'Viaje', mat:650, hh:1.5, p:'',
  d:'carga, traslado y disposición del escombro generado por los trabajos.', inc:'Flete y disposición.', kw:['escombro','retiro de escombro','flete','cascajo']},
];

/* ══════════ utilidades de texto ══════════ */
const sinAcentos = s => String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const PALNUM = {un:1,una:1,uno:1,dos:2,tres:3,cuatro:4,cinco:5,seis:6,siete:7,ocho:8,nueve:9,diez:10,once:11,doce:12,trece:13,catorce:14,quince:15,
  dieciseis:16,diecisiete:17,dieciocho:18,diecinueve:19,veinte:20,veinticinco:25,treinta:30,cuarenta:40,cincuenta:50,sesenta:60,setenta:70,ochenta:80,noventa:90,cien:100,
  par:2,docena:12,'media docena':6};
function numerosEnPalabras(t){
  return t.replace(/\bmedia docena\b/g,'6').replace(/\b(un par|par) de\b/g,'2').replace(/\buna docena de\b/g,'12')
    .replace(/\b(un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieciseis|diecisiete|dieciocho|diecinueve|veinte|veinticinco|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien)\b/g, w=>String(PALNUM[w]));
}
const ESPACIOS = ['sala comedor','sala-comedor','sala','comedor','cocina','recamara principal','recamara','recamaras','habitacion','cuarto de servicio','cuarto','bano','banos','medio bano',
  'cochera','garage','garaje','estacionamiento','patio','jardin','azotea','terraza','balcon','fachada','pasillo','pasillos','escalera','escaleras','vestibulo','lobby','recepcion',
  'oficina','oficinas','sala de juntas','consultorio','consultorios','auditorio','bodega','almacen','local','area de ventas','mostrador','caja','cocina industrial','comedor de empleados',
  'nave','area de produccion','sotano','cuarto de maquinas','site','estudio','vestidor','alberca','perimetro','entrada','acceso','porton','barda','salon','salon de eventos','aula','aulas','quirofano','sala de espera'];

/* ══════════ INTÉRPRETE: "5 salidas eléctricas de alumbrado en sala comedor altura 5 metros" ══════════ */
function interpretar(texto, catalogo){
  catalogo = catalogo || CATALOGO;
  const crudo = String(texto||'').trim(); if(!crudo) return [];
  let t = numerosEnPalabras(sinAcentos(crudo)).replace(/(\d),(\d)/g,'$1.$2');
  // separa varios conceptos: líneas, ";" o " y "/"," seguidos de una cantidad
  const partes = t.split(/\n|;|,\s*(?=\d+\s+[a-z])|\s+y\s+(?=\d+\s+[a-z])|\s+mas\s+(?=\d+\s+[a-z])/).map(s=>s.trim()).filter(Boolean);
  // las mismas partes, pero con las palabras originales del asociado (acentos, mayúsculas)
  const NUM='(?:\\d+|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte|media docena|una docena)';
  const rx = new RegExp('\\n|;|,\\s*(?='+NUM+'\\s+\\p{L})|\\s+y\\s+(?='+NUM+'\\s+\\p{L})|\\s+m[aá]s\\s+(?='+NUM+'\\s+\\p{L})','iu');
  const originales = crudo.split(rx).map(s=>(s||'').trim()).filter(Boolean);
  return partes.map((p,i)=>{ const r=interpretarUno(p, catalogo); if(r) r.original = originales.length===partes.length ? originales[i] : null; return r; }).filter(Boolean);
}

/* ── "tus palabras": el concepto en el PDF respeta lo que escribió el asociado.
   Sólo se pule (mayúscula, acentos comunes, unidades, punto final) y se quita la cantidad
   del inicio porque ya va en la columna Cant. No se agregan materiales. ── */
const ACENTOS = {electrica:'eléctrica',electricas:'eléctricas',electrico:'eléctrico',electricos:'eléctricos',camara:'cámara',camaras:'cámaras',instalacion:'instalación',
  instalaciones:'instalaciones',tuberia:'tubería',canalizacion:'canalización',iluminacion:'iluminación',recamara:'recámara',recamaras:'recámaras',bano:'baño',banos:'baños',
  jardin:'jardín',porton:'portón',energia:'energía',area:'área',areas:'áreas',bodega:'bodega',sotano:'sótano',fachada:'fachada',azotea:'azotea',reparacion:'reparación',
  revision:'revisión',conexion:'conexión',proteccion:'protección',deteccion:'detección',cocina:'cocina',salon:'salón',pasillo:'pasillo',lampara:'lámpara',lamparas:'lámparas',
  hidraulica:'hidráulica',hidraulico:'hidráulico',trifasica:'trifásica',monofasica:'monofásica',termomagnetico:'termomagnético',estacion:'estación',tambien:'también',
  metalica:'metálica',plafon:'plafón',ultima:'última',minimo:'mínimo',maximo:'máximo',electricista:'electricista',acometida:'acometida',transicion:'transición',
  ubicacion:'ubicación',automatico:'automático',automatica:'automática',estetica:'estética',clinica:'clínica',oficina:'oficina',almacen:'almacén',transformacion:'transformación'};
function pulirFrase(txt){
  let s = String(txt||'').trim().replace(/\s+/g,' ');
  s = s.replace(/^(?:\d+(?:[.,]\d+)?|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte|media docena|una docena)\s+(?:pzas?\.?|piezas?|unidades|servicios?\s+de\s+)?/i,'');
  s = s.replace(/\b(\p{L}+)\b/gu, w=>{ const k=w.toLowerCase(); const r=ACENTOS[k]; if(!r) return w; return w[0]===w[0].toUpperCase()&&w[0]!==w[0].toLowerCase() ? r[0].toUpperCase()+r.slice(1) : r; });
  s = s.replace(/(\d)\s*(?:mts?|metros?)\b/gi,'$1 m').replace(/(\d)\s*(?:mm)\b/gi,'$1 mm').replace(/(\d)\s*w\b/gi,'$1 W').replace(/\s+,/g,',');
  s = s.replace(/\s+(altura|alto)\s+(?=\d)/i, ', $1 de ').replace(/\s+a\s+(\d+(?:\.\d+)?\s*m)\s+de\s+altura/i,', a $1 de altura');
  if(s) s = s[0].toUpperCase()+s.slice(1);
  if(s && !/[.:!?]$/.test(s)) s += '.';
  return s;
}
function interpretarUno(t, catalogo){
  const r = {params:{}, area:'', cant:1, texto:t};
  // altura
  let m = t.match(/(?:altura|alto|elevad[oa]s?|a una altura)\s*(?:de|:)?\s*(\d+(?:\.\d+)?)\s*(?:m\b|mts?\b|metros?)?/) || t.match(/(\d+(?:\.\d+)?)\s*(?:m|mts?|metros?)\s*de\s*(?:altura|alto)/) || t.match(/\ba\s+(\d+(?:\.\d+)?)\s*(?:m|mts?|metros?)\b(?!\s*del?\s)/);
  if(m){ r.params.altura = parseFloat(m[1]); t = t.replace(m[0],' '); }
  else if(/doble altura/.test(t)) r.params.altura = 5.5;
  else if(/triple altura/.test(t)) r.params.altura = 8;
  // distancia al tablero / grabador
  m = t.match(/a\s*(\d+(?:\.\d+)?)\s*(?:m|mts?|metros?)\s*(?:del?|desde el?|hasta el?)\s*(?:tablero|centro de carga|registro|nvr|grabador|dvr|cisterna|medidor|rack|modem)/) ||
      t.match(/(?:recorrido|distancia)\s*(?:de)?\s*(\d+(?:\.\d+)?)\s*(?:m|mts?|metros?)/);
  if(m){ r.params.metros = parseFloat(m[1]); t = t.replace(m[0],' '); }
  // variantes numéricas
  const vw = t.match(/(\d+)\s*(?:w|watts?)\b/), vc = t.match(/(\d+)\s*(?:circuitos|polos|espacios)/), vch = t.match(/(\d+)\s*canales/),
        vtb = t.match(/(\d+)\s*tb\b/), vmp = t.match(/(\d+)\s*(?:mp|megapixeles?)\b/);
  const v = {w:vw&&+vw[1], c:vc&&+vc[1], ch:vch&&+vch[1], tb:vtb&&+vtb[1], mp:vmp&&+vmp[1]};
  // canalización / superficie / intemperie / material del cliente
  if(/ocult|empotrad|ranur|por dentro|dentro del muro|ahogad/.test(t)) r.params.canal='oculta';
  else if(/galvaniz/.test(t)) r.params.canal='conduit_galv';
  else if(/canaleta/.test(t)) r.params.canal='canaleta';
  else if(/aparente|visible|sobrepuest|por fuera|pvc/.test(t)) r.params.canal='aparente_pvc';
  else if(/\bexistente|aprovechando|ya hay tubo|ya tiene tubo|misma tuberia/.test(t)) r.params.canal='existente';
  if(/concreto|losa/.test(t)) r.params.sup='concreto'; else if(/tablaroca|drywall/.test(t)) { r.params.sup='tablaroca'; if(!r.params.canal) r.params.canal='tablaroca'; }
  else if(/tabique|block|ladrillo/.test(t)) r.params.sup='tabique';
  if(/exterior|intemperie|fachada|jardin|patio|azotea|perimetro|barda|a la calle|estacionamiento/.test(t)) r.params.ext=true;
  if(/(lo|la|las|los) (pone|proporciona|compra|trae) el cliente|material del cliente|del cliente|ya (la|las|lo|los) tiene|cliente (ya )?(tiene|compro)|sin material|solo mano de obra/.test(t)) r.params.clienteMat=true;
  // área ("en sala comedor", "del auditorio")
  for(const e of ESPACIOS.slice().sort((a,b)=>b.length-a.length)){
    const rx = new RegExp('\\b(?:en|del|de la|de los|de las|para|al|en el|en la|en los|en las)\\s+(?:el\\s+|la\\s+|los\\s+|las\\s+)?(' + e.replace(/ /g,'\\s+') + ')\\b(\\s+\\d+)?');
    const mm = t.match(rx); if(mm){ let a = e.replace('-',' ') + (mm[2]||'');
      const sig = t.slice(t.indexOf(mm[0])+mm[0].length).match(/^\s+y\s+(?:el\s+|la\s+)?([a-z ]+?)(\s+\d+)?(?=\s*(?:,|$|\s+a\s|\s+con\s|\s+de\s|\s+altura))/);
      if(sig && ESPACIOS.includes(sig[1].trim())) a += ' y ' + sig[1].trim() + (sig[2]||'');
      r.area = titulo(a); break; }
  }
  // cantidad: el primer número que no sea medida
  const limpio = t.replace(/(\d+(?:\.\d+)?)\s*(?:w|watts?|tb|mp|megapixeles?|canales|circuitos|polos|hp|v|volts?|a|amperes?|mm|cm|pulgadas|")\b/g,' ');
  const mc = limpio.match(/(\d+(?:\.\d+)?)/);
  // búsqueda del concepto
  let mejor=null, puntos=0, alternativas=[];
  const tk = (' '+t+' ').replace(/\s\d+(?:\.\d+)?\s/g,' ').replace(/\s+/g,' ');   // sin cantidades sueltas: "cambiar 2 lamparas" ≈ "cambiar lamparas"
  const puntuados = catalogo.map(c=>{ let s=0;
    for(const k of (c.kw||[])){ const kk=sinAcentos(k); const rk=new RegExp('\\b'+kk.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b'); if(rk.test(t)||rk.test(tk)) s += 2 + kk.split(' ').length*1.5; }
    if(s && c.v){ const vv=c.v; if(vv.w&&v.w) s += vv.w===v.w?6:-4; if(vv.c&&v.c) s += Math.abs(vv.c-v.c)<=2||(v.c>=20&&vv.c===20)||(v.c>=30&&vv.c===30)?6:-3;
      if(vv.ch&&v.ch) s += vv.ch===v.ch?6:-4; if(vv.tb&&v.tb) s += vv.tb===v.tb?6:-4; if(vv.mp&&v.mp) s += vv.mp===v.mp?4:-2; }
    // preferencias: si no pidió suministro de equipo, favorece trabajos
    if(s && c.tipo==='equipo' && /instal|canaliz|configur|poner|colocar/.test(t) && !/suministr|incluye equipo|con equipo/.test(t)) s -= 3;
    return {c,s}; }).filter(x=>x.s>0).sort((a,b)=>b.s-a.s);
  if(puntuados.length){ mejor=puntuados[0].c; puntos=puntuados[0].s; alternativas=puntuados.slice(1,4).map(x=>x.c); }
  if(!mejor) return {...r, item:null, cant: mc?parseFloat(mc[1]):1, alternativas:[], confianza:0};
  let cant = mc ? parseFloat(mc[1]) : 1;
  if(mejor.u==='m' || mejor.u==='m²'){ const mm2 = t.match(/(\d+(?:\.\d+)?)\s*(?:m2|m²|metros cuadrados|metros?|mts?|ml|metros lineales)\b/); if(mm2) cant=parseFloat(mm2[1]); }
  return {...r, item:mejor, cant, alternativas, confianza: Math.min(1, puntos/10)};
}
const titulo = s => s.replace(/\b([a-z])/g,(x)=>x.toUpperCase()).replace(/\bBano\b/,'Baño').replace(/\bRecamara\b/,'Recámara').replace(/\bJardin\b/,'Jardín')
  .replace(/\bSotano\b/,'Sótano').replace(/\bAlmacen\b/,'Almacén').replace(/\bRecepcion\b/,'Recepción').replace(/\bArea\b/,'Área').replace(/\bProduccion\b/,'Producción')
  .replace(/\bVestibulo\b/,'Vestíbulo').replace(/\bPerimetro\b/,'Perímetro').replace(/\bMaquinas\b/,'Máquinas').replace(/\bSalon\b/,'Salón').replace(/\bQuirofano\b/,'Quirófano').replace(/\bBalcon\b/,'Balcón').replace(/\bHabitacion\b/,'Habitación').replace(/ Y /g,' y ');

/* ══════════ ZONA desde dirección ══════════ */
function zonaDe(direccion){
  const d = ' '+sinAcentos(direccion)+' ';
  let mejor=null, largo=0;
  for(const z of ZONAS) for(const k of z.kw){ const kk=' '+k+' '; if(d.includes(k) && k.length>largo && new RegExp('\\b'+k.replace(/[.]/g,'\\.')+'\\b').test(d)){ mejor=z; largo=k.length; } }
  return mejor;
}

/* ══════════ PARTIDA a partir de catálogo + parámetros ══════════ */
const CANAL = {
  aparente_pvc: {n:'Aparente con PVC conduit', mat:1.00, hh:1.00, txt:'Canalización aparente con tubo PVC tipo conduit'},
  conduit_galv: {n:'Conduit galvanizado', mat:1.55, hh:1.30, txt:'Canalización con tubería conduit galvanizada'},
  oculta:       {n:'Oculta (ranurado y resane)', mat:1.05, hh:1.45, txt:'Canalización oculta con ranurado de muro, poliducto y resane básico'},
  tablaroca:    {n:'Oculta en tablaroca', mat:1.00, hh:1.15, txt:'Canalización oculta en tablaroca con tubo flexible'},
  canaleta:     {n:'Canaleta sobrepuesta', mat:0.90, hh:0.85, txt:'Canalización con canaleta plástica sobrepuesta'},
  existente:    {n:'Usa la canalización existente', mat:0.70, hh:0.70, txt:'Aprovechando la canalización existente'},
};
const SUP = { tabique:{n:'Tabique / block', hh:1.0}, concreto:{n:'Concreto / losa', hh:1.3}, tablaroca:{n:'Tablaroca', hh:0.9}, madera:{n:'Madera', hh:0.95} };
function factorAltura(h){ h=+h||0; if(h<=3) return 1; if(h<=4.5) return 1.2; if(h<=6) return 1.45; if(h<=8) return 1.8; return 2.2; }
function extraAltura(h){ h=+h||0; if(h<=4.5) return 0; if(h<=6) return 120; if(h<=8) return 260; return 420; }   // andamio/maniobra prorrateado por pieza

function nuevaPartida(item, cant, params, area){
  params = Object.assign({}, params||{});
  if(item.p && item.p.includes('c') && !params.canal) params.canal = item.id.startsWith('cc-canal') ? 'conduit_galv' : 'aparente_pvc';
  return { uid:'L'+Date.now().toString(36)+Math.random().toString(36).slice(2,6), id:item.id, cat:item.id, g:item.g, tipo:item.tipo||'trabajo',
    n:item.n, tBase:item.t||item.n, dBase:item.d||'', incBase:item.inc||'', marca:item.marca||'', modelo:item.modelo||'', img:item.img||'',
    u:item.u||'Pza', cant: +cant||1, mat:item.mat||0, pz:item.pz||0, hh:item.hh||0, p:item.p||'', ref:!!item.ref, params, area:area||'', fijo:null, nota:'' };
}
function partidaLibre(o){
  return { uid:'L'+Date.now().toString(36)+Math.random().toString(36).slice(2,6), id:'libre', cat:'libre', g:o.g||'electrico', tipo:o.tipo||'trabajo',
    n:o.titulo||'Concepto', tBase:o.titulo||'Concepto', dBase:o.desc||'', incBase:o.inc||'Material y mano de obra descritos.', marca:o.marca||'', modelo:o.modelo||'', img:'',
    u:o.u||'Pza', cant:+o.cant||1, mat:+o.mat||0, hh:+o.hh||0, p:'', ref:false, params:{}, area:o.area||'', fijo:o.fijo!=null&&o.fijo!==''?+o.fijo:null, nota:'' };
}

/* textos que van al PDF */
function textoPartida(L){
  const P=L.params||{}, en = L.area ? ' en '+L.area.toLowerCase() : '';
  if(L.modoTexto==='propio' && L.texto && !L.tituloEdit && !L.descEdit){
    const t = pulirFrase(L.texto);
    const d = L.tipo==='equipo' ? '' : (P.clienteMat && !/cliente/i.test(L.texto) ? 'Incluye mano de obra, conexión y pruebas. La pieza principal la proporciona el cliente.' : 'Incluye mano de obra, conexión y pruebas de funcionamiento.');
    return {titulo:t, desc:d};
  }
  let titulo = (L.tituloEdit || L.tBase.replace('{en}', en)).trim(); if(!/[.:]$/.test(titulo)) titulo += L.tipo==='equipo' ? '' : '.';
  if(L.descEdit) return {titulo, desc:L.descEdit};
  let d = L.dBase;
  const ct = (L.p.includes('c') && P.canal && CANAL[P.canal]) ? CANAL[P.canal].txt : '';
  if(d.includes('{canal}')) d = ct ? d.replace(/^\{canal\}/, ct).replace('{canal}', ct[0].toLowerCase()+ct.slice(1)) : d.replace(/^\{canal\}\.\s*/,'').replace(/,?\s*\{canal\}/,'');
  else if(ct) d = ct + ', ' + (d ? d[0].toLowerCase()+d.slice(1) : '');
  if(d && L.tipo!=='equipo') d = d[0].toUpperCase()+d.slice(1);
  if(L.tipo!=='equipo'){
    if(+P.altura>3) d += ` Trabajo a ${(+P.altura).toFixed(1).replace('.0','')} m de altura${+P.altura>4.5?', con andamio y maniobras incluidos':', con escalera de extensión'}.`;
    if(P.ext && L.p.includes('x')) d += ' Material y conexiones para intemperie.';
    if(+P.metros>0 && L.p.includes('m')) d += ` Incluye hasta ${+P.metros} m de recorrido por pieza desde el punto de alimentación.`;
    if(P.clienteMat) d += ' La pieza principal la proporciona el cliente.';
    if(P.sup==='concreto' && L.p.includes('s')) d += ' Fijación y perforación en concreto.';
  }
  return {titulo, desc:d.replace(/\s+/g,' ').trim()};
}
function incluyePartida(L){
  if(L.incEdit) return L.incEdit;
  if(L.modoTexto==='propio' && L.texto) return L.params&&L.params.clienteMat ? 'Material de conexión y fijación; la pieza principal la proporciona el cliente.' : 'Material y mano de obra necesarios para lo descrito en el concepto.';
  const P=L.params||{};
  let s = L.incBase;
  if(L.p.includes('c') && P.canal==='conduit_galv') s = s.replace(/^Canalización/,'Tubería conduit galvanizada');
  if(P.clienteMat) s = 'Material de conexión y fijación. La pieza principal la proporciona el cliente.';
  if(+P.altura>4.5 && L.tipo!=='equipo') s += ' Andamio y maniobras.';
  return s;
}

/* ══════════ CÁLCULO ══════════ */
function costoUnitario(L, cfg, ctx){
  const P=L.params||{};
  let mat=L.mat||0, hh=L.hh||0, extra=0;
  if(L.tipo==='equipo') return {mat, mo:0, extra:0, hh:0};
  const c = (L.p.includes('c') && P.canal && CANAL[P.canal]) || {mat:1,hh:1};
  let pz = Math.min(L.pz||0, mat); mat -= pz;                // pieza principal (reflector, contacto…): no la afecta la canalización
  mat *= c.mat; hh *= c.hh;
  if(L.p.includes('s') && P.sup && SUP[P.sup]) hh *= SUP[P.sup].hh;
  if(L.p.includes('h')){ hh *= factorAltura(P.altura); extra += extraAltura(P.altura); }
  if(L.p.includes('x') && P.ext){ mat *= 1.15; hh *= 1.1; }
  if(L.p.includes('m') && +P.metros>0){ mat += +P.metros * 38 * (c.mat||1); hh += +P.metros * 0.08; }
  if(P.clienteMat){ if(pz) pz = 0; else mat *= 0.15; }
  mat += pz;
  if(ctx && ctx.urgente) hh *= cfg.urgencia;
  return {mat, mo: hh*cfg.tarifaHH, extra, hh};
}
const redondear5 = x => Math.ceil(x/5)*5;
const r2 = x => Math.round(x*100)/100;

function calcular(p, cfg, catalogo){
  cfg = Object.assign({}, CFG_BASE, cfg||{});
  const zona = ZONAS.find(z=>z.id===p.zona) || ZONAS[1];
  const ctx = {urgente: !!p.urgente};
  const lineas = p.partidas.map(L=>({L, c:costoUnitario(L,cfg,ctx)}));
  // traslados: días de trabajo × costo de la zona, prorrateado según mano de obra
  const hhTot = lineas.reduce((s,x)=>s+x.c.hh*x.L.cant,0);
  const dias = hhTot>0 ? Math.max(1, Math.ceil(hhTot/8)) : (p.partidas.length?1:0);
  const traslado = dias * zona.tr;
  const moTot = lineas.reduce((s,x)=>s+x.c.mo*x.L.cant,0) || 1;
  const out = [];
  for(const {L,c} of lineas){
    let pu, rep;
    if(L.tipo==='equipo'){
      const base = c.mat*(1+cfg.eqFondo);
      const precio = base/(1-cfg.eqAsoc-cfg.eqEmp);
      const puM = r2(precio); pu = L.fijo!=null ? L.fijo : puM;
      rep = {mat:c.mat, mo:0, fondo:c.mat*cfg.eqFondo, ind:0, uAsoc:0, uEmp:0};
      const util = pu - c.mat - rep.fondo;
      rep.uAsoc = util * cfg.eqAsoc/(cfg.eqAsoc+cfg.eqEmp); rep.uEmp = util - rep.uAsoc;
    } else {
      const fondo = c.mat*cfg.fondoMat + c.mo*cfg.fondoMO;
      const tras = traslado * (c.mo*L.cant/moTot) / Math.max(L.cant,0.0001);
      const ind = (c.mat+c.mo)*cfg.indirectos + c.extra + tras;
      const costo = c.mat + c.mo + fondo + ind;
      const precio = costo/(1-cfg.uAsoc-cfg.uEmp);
      const pz = c.mat + (precio - c.mat)*zona.f;             // la zona no infla el material
      var puM2 = redondear5(pz); pu = L.fijo!=null ? L.fijo : puM2;
      rep = {mat:c.mat, mo:c.mo, fondo, ind};
      const util = pu - costo;
      rep.uAsoc = util * cfg.uAsoc/(cfg.uAsoc+cfg.uEmp); rep.uEmp = util - rep.uAsoc;
    }
    const imp = r2(pu*L.cant);
    out.push({L, pu, puMotor: L.tipo==='equipo' ? r2(c.mat*(1+cfg.eqFondo)/(1-cfg.eqAsoc-cfg.eqEmp)) : puM2, imp, rep:Object.fromEntries(Object.entries(rep).map(([k,v])=>[k, v*L.cant])), costoU:c});
  }
  const sub = r2(out.reduce((s,x)=>s+x.imp,0));
  let minimo = 0;
  if(sub>0 && sub<cfg.minimoServicio && out.some(x=>x.L.tipo!=='equipo')) minimo = r2(cfg.minimoServicio - sub);
  const desc = r2((sub+minimo) * (Math.min(40,Math.max(0,+p.descuento||0))/100));
  const base = r2(sub + minimo - desc);
  const iva = p.sinIva ? 0 : r2(base*cfg.iva);
  const total = r2(base+iva);
  // reparto interno
  const R = {mat:0,mo:0,fondo:0,ind:0,uAsoc:0,uEmp:0};
  out.forEach(x=>Object.keys(R).forEach(k=>R[k]+=x.rep[k]||0));
  R.uEmp += minimo;
  // el descuento sale de las utilidades, primero de ENERGYA y del asociado en proporción
  const uTot = R.uAsoc+R.uEmp;
  if(desc>0 && uTot>0){ const k = Math.max(0,(uTot-desc))/uTot; R.uAsoc*=k; R.uEmp*=k; if(desc>uTot){ R.fondo -= (desc-uTot); } }
  const margenEmp = base>0 ? R.uEmp/base : 0;
  const requiereAut = (+p.descuento||0)>0 && ((+p.descuento||0) > cfg.descMax || margenEmp < cfg.minEmp);
  return {lineas:out, sub, minimo, desc, base, iva, total, R, dias, traslado, zona, margenEmp, requiereAut, hhTot,
    asociadoRecibe: R.mo + R.uAsoc, energyaRecibe: R.uEmp, reserva: R.fondo};
}

/* agrupa partidas en secciones A, B, C… y sub-secciones (mano de obra / suministro) como en la plantilla */
function secciones(calc){
  const orden = Object.keys(GRUPOS); const grupos = {};
  calc.lineas.forEach(x=>{ (grupos[x.L.g] = grupos[x.L.g] || []).push(x); });
  const letras = 'ABCDEFGH'; let i=0, n=0; const res=[];
  for(const g of orden){ const ls = grupos[g]; if(!ls||!ls.length) continue;
    const trabajo = ls.filter(x=>x.L.tipo!=='equipo'), equipo = ls.filter(x=>x.L.tipo==='equipo');
    const letra = letras[i++]; const sec = {letra, g, titulo:GRUPOS[g], subs:[], total:0};
    if(trabajo.length && equipo.length){
      sec.subs.push({clave:letra+'.1', titulo:'Mano de obra e instalación', etiqueta:'trabajo a cargo de ENERGYA', lineas:trabajo});
      sec.subs.push({clave:letra+'.2', titulo:'Suministro de equipo', etiqueta:'material entregado al cliente', lineas:equipo});
    } else sec.subs.push({clave:'', titulo:'', lineas: trabajo.length?trabajo:equipo, soloEquipo: !trabajo.length});
    sec.subs.forEach(s=>{ s.lineas.forEach(x=>x.num=++n); s.total = r2(s.lineas.reduce((a,x)=>a+x.imp,0)); });
    sec.total = r2(sec.subs.reduce((a,s)=>a+s.total,0));
    res.push(sec);
  }
  return res;
}


/* ══════════ PLANTILLA PRECARGADA: Presupuesto Clínica (2 dic 2026) ══════════
   Reproduce exactamente el presupuesto de referencia (precios fijos de esa cotización).
   Sirve como punto de partida: se duplica, se cambia el cliente y se ajusta. */
function plantillaClinica(){
  const C = id => CATALOGO.find(c=>c.id===id);
  const ed = (L, o) => Object.assign(L, o);
  const P = [];
  P.push(ed(nuevaPartida(C('sal-alum'),6,{canal:'conduit_galv'},'Auditorio'),{fijo:1350, tituloEdit:'Salida para luminaria en auditorio.', descEdit:'Canalización con tubería conduit galvanizada, cableado, socket E27 y foco LED, con conexión y prueba de encendido.', incEdit:'Tubería conduit galvanizada, cajas, cableado, **socket E27 y foco LED**.'}));
  P.push(ed(nuevaPartida(C('tb-cc8'),1,{}),{fijo:4760, tituloEdit:'Instalación de centro de carga', descEdit:'para alimentación de **alarma, circuito cerrado de televisión** e **iluminación exterior**, con interruptores, cableado e identificación de circuitos.', incEdit:'**Centro de carga e interruptores**, canalización, cableado y material de identificación.'}));
  P.push(ed(nuevaPartida(C('il-cambio'),3,{clienteMat:true},'baño y consultorio 1'),{fijo:275, tituloEdit:'Cambio de luminaria en baño y consultorio 1.', descEdit:'Retiro de la existente, montaje de la nueva, conexión y prueba.', incEdit:'Material de conexión y fijación. **La luminaria la proporciona el cliente**, por ser elemento de diseño y acabado a su elección.'}));
  P.push(ed(nuevaPartida(C('il-refl200'),6,{canal:'conduit_galv',ext:true}),{fijo:2500, tituloEdit:'Suministro e instalación de reflector de 200 W / 120 V / IP65.', descEdit:'**Incluye el reflector,** canalización con tubería conduit galvanizada, cableado, herrajes, montaje, conexión y prueba de encendido.', incEdit:'**El reflector de 200 W / 120 V / IP65**, tubería conduit galvanizada, cableado, herrajes y conexión.'}));
  P.push(partidaLibre({g:'electrico', titulo:'Corte de apagador para los 6 reflectores del perímetro e instalación de 2 soportes.', u:'Serv', cant:1, mat:420, hh:4, fijo:1850,
    desc:'Comprende el **corte y habilitación de un punto de apagado** que controla los seis reflectores perimetrales —ranurado, caja, canalización, cableado del regreso y colocación del apagador— y la **fabricación y montaje de 2 bases** para dos de esos seis reflectores, donde no existe apoyo. Incluye fijación, nivelación y prueba.',
    inc:'Apagador y placa, caja, canalización, cableado y el **material de las 2 bases** fabricadas.'}));
  P.push(ed(nuevaPartida(C('cc-canal'),6,{canal:'conduit_galv'}),{fijo:1200, tituloEdit:'Canalización para cámara de videovigilancia con tubería conduit galvanizada:', descEdit:'3 en interior y 3 a intemperie. Incluye cajas, soportería y guía para el tendido del cableado.', incEdit:'Tubería conduit galvanizada, cajas, soportería y guía.'}));
  P.push(ed(nuevaPartida(C('cc-nvrconf'),1,{}),{fijo:4400, tituloEdit:'Conexión y puesta en operación del NVR de 8 canales.', descEdit:'Montaje del grabador, instalación del disco duro, conexión de los 8 puertos PoE, ponchado e identificación de los enlaces de las 6 cámaras, direccionamiento, alta de cada cámara, configuración de grabación y acceso local, y pruebas de video en vivo y de reproducción.'}));
  [['eq-nvr8',1,5772.98],['eq-bala6',3,3153.28],['eq-turret6',3,3185.38],['eq-hdd1',1,6358.79],['eq-ups1200',1,3609.30],['eq-cat5ext',1,2766.66],['eq-caja55',6,101.06],['eq-sirena',1,802.62],['eq-rfrx',1,573.37],['eq-rfctrl',2,186.53]]
    .forEach(([id,c,pu])=>P.push(ed(nuevaPartida(C(id),c,{}),{fijo:pu})));
  return { plantilla:'clinica', titulo:'Instalación eléctrica y sistema de videovigilancia', subtitulo:'Auditorio, consultorios, áreas exteriores y perímetro de la clínica',
    incluyeTxt:'suministro de equipo, material y mano de obra', vigencia:15, anticipo:60, zona:'z0', partidas:P, descuento:0,
    notasExtra:'**Concepto 5°:** se habilita **un solo punto de apagado** para los seis reflectores del perímetro. De los seis, únicamente **dos** requieren base fabricada; los otros cuatro se montan sobre el apoyo existente.' };
}

if(typeof module!=='undefined') module.exports = {pulirFrase, plantillaClinica, CFG_BASE, ZONAS, GRUPOS, CATALOGO, CANAL, SUP, interpretar, zonaDe, nuevaPartida, partidaLibre, textoPartida, incluyePartida, calcular, secciones, sinAcentos};
