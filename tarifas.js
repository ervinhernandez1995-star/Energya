/* ═══════════════════════════════════════════════════════════════════════════
   tarifas.js — MOTOR DE PRECIOS "PRECIO JUSTO POR ZONA" · ENERGYA
   ───────────────────────────────────────────────────────────────────────────
   Lo usan el cotizador de la página (/) y la app del cliente (/mi/).
   Un solo lugar para cambiar precios, zonas y promociones.

   CÓMO SE CALCULA (en este orden, siempre visible para el cliente):
     1. Precio base del servicio: arranque + precio por unidad, con
        descuento automático por volumen.
     2. Tipo de inmueble (casa, negocio, plaza, nave…).
     3. Urgencia (programada, en 72 h, emergencia).
     4. Factor logístico de la zona (interno, no se muestra).
     5. Promociones opcionales (hoy desactivadas en la página y la app).
   Todos los montos son MXN SIN IVA y solo de referencia: el precio en firme
   se da por escrito después de la visita (que no cuesta).

   ⚠️ Los precios de abajo son una propuesta inicial de mercado CDMX 2026.
      Ajústalos aquí cuando tengas tus costos reales; todo lo demás se adapta.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';

  /* ── 1 · SERVICIOS ─────────────────────────────────────────────────────── */
  var SERVICIOS = {
    electrico: {
      nombre: 'Electricidad', corto: 'ELÉCTRICO', icono: '⚡',
      desc: 'Contactos, apagadores, lámparas, centros de carga, cortos, UVIE',
      unidad: 'punto', plural: 'puntos', arranque: 450, porUnidad: 330, dias: 0.25,
      ayuda: '1 punto = 1 contacto, apagador, lámpara o salida. ¿Una casa típica? 8 a 15 puntos.',
      def: 6, max: 400
    },
    cctv: {
      nombre: 'Cámaras de seguridad', corto: 'CÁMARAS', icono: '📹',
      desc: 'Cámaras HD con app en tu celular, grabador, control de acceso',
      unidad: 'cámara', plural: 'cámaras', arranque: 1400, porUnidad: 1650, dias: 0.35,
      ayuda: 'Incluye cámara HD, cableado y configuración en tu celular. Lo más común: 4 cámaras.',
      def: 4, max: 64
    },
    plomeria: {
      nombre: 'Plomería', corto: 'PLOMERÍA', icono: '🚰',
      desc: 'Fugas, tinacos, bombas, calentadores, muebles de baño',
      unidad: 'salida', plural: 'salidas', arranque: 450, porUnidad: 520, dias: 0.3,
      ayuda: '1 salida = 1 llave, WC, lavabo, regadera, calentador o bomba.',
      def: 3, max: 120
    },
    redes: {
      nombre: 'Internet y redes', corto: 'REDES', icono: '📶',
      desc: 'Nodos de red, WiFi en toda la casa o negocio, racks',
      unidad: 'nodo', plural: 'nodos', arranque: 550, porUnidad: 590, dias: 0.25,
      ayuda: '1 nodo = 1 salida de red (computadora, TV, punto de acceso WiFi).',
      def: 4, max: 200
    },
    mantenimiento: {
      nombre: 'Mantenimiento', corto: 'MANTENIMIENTO', icono: '🛠️',
      desc: 'Preventivo para negocios, plazas y condominios',
      unidad: 'm²', plural: 'm²', arranque: 900, porUnidad: 26, dias: 0.012,
      ayuda: 'Superficie aproximada a revisar. Un local chico: 40 a 80 m².',
      def: 60, max: 20000, paso: 10
    },
    acabados: {
      nombre: 'Tablaroca y acabados', corto: 'ACABADOS', icono: '🧱',
      desc: 'Muros, plafones, pintura, carpintería',
      unidad: 'm²', plural: 'm²', arranque: 900, porUnidad: 360, dias: 0.06,
      ayuda: 'Metros cuadrados de muro o plafón. Un muro de cuarto: unos 10 m².',
      def: 12, max: 5000, paso: 2
    },
    /* v45 · precios calculados con el motor de Campo (zona oriente, factor 1.00): material + cuadrilla a
       $190/h + fondos + utilidad del asociado 10 % + ENERGYA 20 %. Referencias de mercado dic-2026:
       contacto instalado $180-$600 (Cronoshare CDMX), control Brilliant $2,899 (Cyberpuerta). */
    iluminacion: {
      nombre: 'Iluminación LED decorativa', corto: 'ILUMINACIÓN LED', icono: '💡',
      desc: 'Tiras LED con perfil y difusor, luz indirecta, nichos y fachadas',
      unidad: 'metro', plural: 'metros', arranque: 650, porUnidad: 395, dias: 0.05,
      ayuda: 'Metros lineales de tira con perfil de aluminio y fuente. Un plafón de sala: 10 a 15 m.',
      def: 10, max: 500
    },
    automatizacion: {
      nombre: 'Automatización Brilliant', corto: 'BRILLIANT', icono: '🏠',
      desc: 'Controles Brilliant con pantalla, escenas y control desde el celular',
      unidad: 'control', plural: 'controles', arranque: 600, porUnidad: 3950, dias: 0.25,
      ayuda: '1 control = 1 apagador Brilliant con pantalla, con el equipo incluido. Lo más común: 1 a 3 controles.',
      def: 1, max: 20
    },
    analizador: {
      nombre: 'Estudio con analizador de corrientes', corto: 'ANALIZADOR', icono: '📈',
      desc: 'Medición del consumo real por circuito, sin cortar la luz, con reporte',
      unidad: 'día', plural: 'días', arranque: 1250, porUnidad: 600, dias: 0.15,
      ayuda: 'Días de registro. Para una casa o local basta 1 día (24 h); negocios con turnos: 3 a 7 días.',
      def: 1, max: 7
    }
  };

  /* ── 2 · PAQUETES DE PRECIO CERRADO (los "trabajos frecuentes") ─────────── */
  var PAQUETES = [
    { id: 'revision', servicio: 'electrico', nombre: 'Revisión eléctrica completa', precio: 690,
      incluye: 'Revisamos tablero, contactos y tierra física. Si contratas la reparación, se te descuenta.', unidades: 0 },
    { id: 'pastilla', servicio: 'electrico', nombre: '“Se bota la pastilla” · diagnóstico y reparación', precio: 890,
      incluye: 'Encontramos el corto y lo reparamos (material menor incluido).', unidades: 0 },
    { id: 'centro', servicio: 'electrico', nombre: 'Centro de carga nuevo (hasta 8 circuitos)', precio: 3490,
      incluye: 'Gabinete, pastillas termomagnéticas, conexión y pruebas.', unidades: 0 },
    { id: 'kit4', servicio: 'cctv', nombre: 'Kit 4 cámaras HD instalado', precio: 6490,
      incluye: '4 cámaras, grabador, disco, cableado y app en tu celular.', unidades: 4 },
    { id: 'fuga', servicio: 'plomeria', nombre: 'Detección y reparación de fuga', precio: 790,
      incluye: 'Ubicamos la fuga y la reparamos (material menor incluido).', unidades: 0 },
    { id: 'bomba', servicio: 'plomeria', nombre: 'Instalación de bomba o presurizador', precio: 1390,
      incluye: 'Mano de obra, conexión hidráulica y eléctrica. El equipo lo pones tú o te lo conseguimos.', unidades: 0 },
    { id: 'wifi', servicio: 'redes', nombre: 'WiFi en toda la casa (2 puntos de acceso)', precio: 2490,
      incluye: 'Cableado a 2 puntos, configuración y prueba de cobertura.', unidades: 2 }
  ];

  /* ── 3 · INMUEBLE Y URGENCIA ───────────────────────────────────────────── */
  var INMUEBLES = {
    casa:        { nombre: 'Casa', factor: 0.92 },
    depa:        { nombre: 'Departamento', factor: 0.95 },
    negocio:     { nombre: 'Negocio o local', factor: 1.0 },
    condominio:  { nombre: 'Condominio (áreas comunes)', factor: 1.0 },
    oficina:     { nombre: 'Oficina o plaza', factor: 1.1 },
    industrial:  { nombre: 'Nave industrial', factor: 1.25 }
  };
  var URGENCIAS = {
    programada: { nombre: 'Cuando me acomode', factor: 1.0, ventana: 'Tú eliges el día' },
    pronto:     { nombre: 'En menos de 72 h', factor: 1.1, ventana: 'Menos de 72 horas' },
    emergencia: { nombre: 'Es una emergencia', factor: 1.35, ventana: 'Mismo día' }
  };

  /* ── 4 · TARIFAS DE ZONA ───────────────────────────────────────────────── */
  // Factores logísticos por zona (uso interno; no se muestran al cliente).
  var TARIFAS = {
    t1:    { factor: 0.88 },
    t2:   { factor: 0.94 },
    t3:    { factor: 1.00 },
    t4: { factor: 1.08 },
    t5:      { factor: 1.12 }
  };

  // Alcaldías de la CDMX y municipios del Estado de México que atendemos.
  var MUNICIPIOS = [
    // CDMX · 16 alcaldías
    ['Iztapalapa', 'CDMX', 't1'], ['Tláhuac', 'CDMX', 't1'], ['Milpa Alta', 'CDMX', 't2'],
    ['Xochimilco', 'CDMX', 't2'], ['Iztacalco', 'CDMX', 't2'], ['Venustiano Carranza', 'CDMX', 't2'],
    ['Coyoacán', 'CDMX', 't3'], ['Benito Juárez', 'CDMX', 't3'], ['Cuauhtémoc', 'CDMX', 't3'],
    ['Gustavo A. Madero', 'CDMX', 't3'], ['Azcapotzalco', 'CDMX', 't3'], ['Tlalpan', 'CDMX', 't3'],
    ['Álvaro Obregón', 'CDMX', 't3'], ['La Magdalena Contreras', 'CDMX', 't3'],
    ['Miguel Hidalgo', 'CDMX', 't3'], ['Cuajimalpa', 'CDMX', 't5'],
    // Estado de México · oriente (base)
    ['Valle de Chalco Solidaridad', 'Edomex', 't1'], ['Chalco', 'Edomex', 't1'], ['Ixtapaluca', 'Edomex', 't1'],
    ['La Paz (Los Reyes)', 'Edomex', 't1'], ['Chicoloapan', 'Edomex', 't1'], ['Chimalhuacán', 'Edomex', 't1'],
    ['Nezahualcóyotl', 'Edomex', 't1'], ['Temamatla', 'Edomex', 't1'], ['Cocotitlán', 'Edomex', 't1'],
    ['Tlalmanalco', 'Edomex', 't2'], ['Texcoco', 'Edomex', 't2'], ['Amecameca', 'Edomex', 't2'],
    ['Juchitepec', 'Edomex', 't2'], ['Ayapango', 'Edomex', 't2'], ['Chiconcuac', 'Edomex', 't2'],
    ['Atenco', 'Edomex', 't2'],
    // Estado de México · norte y poniente
    ['Ecatepec', 'Edomex', 't3'], ['Tlalnepantla', 'Edomex', 't3'], ['Naucalpan', 'Edomex', 't3'],
    ['Coacalco', 'Edomex', 't3'], ['Tecámac', 'Edomex', 't4'], ['Tultitlán', 'Edomex', 't4'],
    ['Cuautitlán Izcalli', 'Edomex', 't4'], ['Cuautitlán', 'Edomex', 't4'], ['Atizapán de Zaragoza', 'Edomex', 't4'],
    ['Nicolás Romero', 'Edomex', 't4'], ['Huixquilucan', 'Edomex', 't5'], ['Tultepec', 'Edomex', 't4'],
    ['Zumpango', 'Edomex', 't4'], ['Acolman', 'Edomex', 't4'], ['Teotihuacán', 'Edomex', 't4']
  ];

  // Colonias y barrios conocidos → su alcaldía/municipio. Las de la lista
  // Un sufijo "|tN" ajusta el factor de esa colonia respecto a su alcaldía.
  // (Si una colonia no aparece, el cliente elige su alcaldía y listo.)
  var COLONIAS = {
    'Iztapalapa': 'Cerro de la Estrella, Santa Cruz Meyehualco, San Lorenzo Tezonco, Ermita Zaragoza, Culhuacán, San Andrés Tomatlán, Los Reyes Culhuacán, Santa María Aztahuacán, Santa Martha Acatitla, San Miguel Teotongo, Desarrollo Urbano Quetzalcóatl, Lomas de San Lorenzo, Unidad Vicente Guerrero, Juan Escutia, Leyes de Reforma, Escuadrón 201, Granjas Esmeralda, El Vergel, Lomas Estrella, Iztapalapa Centro, Barrio San Lucas, San Juan Xalpa, Santa Catarina, Paraje San Juan, Purísima, Constitución de 1917, Agrícola Oriental, Jardines de Churubusco, Sector Popular, Mexicaltzingo, Apatlaco, Tepalcates, Ejército de Oriente, Ejército Constitucionalista, Chinampac de Juárez, Buenavista, San Sebastián Tecoloxtitla, Xalpa, Citlalli, Santa Isabel Industrial, Central de Abasto',
    'Tláhuac': 'San Francisco Tlaltenco, Santiago Zapotitlán, San Juan Ixtayopan, San Pedro Tláhuac, Santa Catarina Yecahuizotl, Del Mar, La Nopalera, Miguel Hidalgo, Los Olivos, Zapotitla, Granjas Cabrera, Las Arboledas, Selene, La Draga',
    'Milpa Alta': 'Villa Milpa Alta, San Antonio Tecómitl, San Pedro Atocpan, San Pablo Oztotepec, San Salvador Cuauhtenco, Santa Ana Tlacotenco',
    'Xochimilco': 'Xochimilco Centro, San Gregorio Atlapulco, Santiago Tulyehualco, Santa Cruz Acalpixca, Huichapan, Bosque Residencial del Sur, Tepepan, Santa María Nativitas, Ampliación Tepepan, Potrero de San Bernardino, La Noria, Ciénega Grande, Nativitas',
    'Iztacalco': 'Agrícola Oriental, Agrícola Pantitlán, Granjas México, Viaducto Piedad, Militar Marte, Reforma Iztaccíhuatl, Santa Anita, Ramos Millán, Juventino Rosas, Infonavit Iztacalco, Gabriel Ramos Millán, Barrio Santa Cruz, Campamento 2 de Octubre, Pantitlán',
    'Venustiano Carranza': 'Jardín Balbuena, Moctezuma, Romero Rubio, Morelos, Merced Balbuena, Aquiles Serdán, Federal, Peñón de los Baños, Arenal, Pensador Mexicano, Simón Bolívar, Valentín Gómez Farías, Primero de Mayo, Aeropuerto, Ignacio Zaragoza, Puebla, 20 de Noviembre, Lorenzo Boturini',
    'Coyoacán': 'Coyoacán Centro|t5, Del Carmen|t5, Santa Catarina|t5, Barrio de La Concepción|t5, Romero de Terreros|t5, Copilco, Ciudad Universitaria, Santo Domingo, Ajusco, Pedregal de Santo Domingo, Ciudad Jardín, El Rosedal, Educación, Campestre Churubusco, Country Club Churubusco, Petrolera Taxqueña, Coapa, CTM Culhuacán, Los Girasoles, Prado Churubusco, Avante, Paseos de Taxqueña, Xotepingo, Viejo Ejido de Santa Úrsula, Santa Úrsula Coapa, Pedregal de San Francisco, Atlántida',
    'Benito Juárez': 'Del Valle|t5, Nápoles|t5, Insurgentes Mixcoac|t5, Actipan|t5, Narvarte, Narvarte Poniente, Narvarte Oriente, Portales, Portales Norte, Portales Sur, Álamos, Moderna, Postal, Letrán Valle, Mixcoac, San Pedro de los Pinos, Ciudad de los Deportes, Noche Buena, Xoco, General Anaya, Santa Cruz Atoyac, Iztaccíhuatl, Villa de Cortés, Niños Héroes, Albert, San Simón Ticumac, Independencia, Josefa Ortiz de Domínguez',
    'Cuauhtémoc': 'Roma Norte|t5, Roma Sur|t5, Condesa|t5, Hipódromo|t5, Hipódromo Condesa|t5, Juárez|t5, Zona Rosa|t5, Cuauhtémoc|t5, Centro Histórico, Doctores, Obrera, Santa María la Ribera, San Rafael, Tabacalera, Guerrero, Morelos, Tlatelolco, Buenavista, Peralvillo, Atlampa, Algarín, Asturias, Tránsito, Esperanza, Vista Alegre, Paulino Navarro, Ex Hipódromo de Peralvillo, Valle Gómez, Maza, Felipe Pescador',
    'Gustavo A. Madero': 'Lindavista, Lindavista Sur, Tepeyac Insurgentes, Industrial, Guadalupe Tepeyac, Aragón, San Juan de Aragón, Bondojito, Nueva Atzacoalco, Gertrudis Sánchez, Villa de Aragón, Cuautepec, Cuautepec Barrio Alto, Cuautepec Barrio Bajo, Campestre Aragón, La Villa, Vallejo, Valle del Tepeyac, Zacatenco, Ticomán, Santa Isabel Tola, Martín Carrera, Estrella, Gabriel Hernández, Juan González Romero, Constitución de la República, Salvador Díaz Mirón, Providencia',
    'Azcapotzalco': 'Azcapotzalco Centro, Clavería, Nueva Santa María, San Álvaro, Electricistas, El Rosario, Santa Bárbara, Industrial Vallejo, Pasteros, Prohogar, Ampliación del Gas, San Juan Tlihuaca, Santa Catarina, Ángel Zimbrón, Unidad El Rosario, Petrolera, Victoria de las Democracias, Santo Tomás',
    'Tlalpan': 'Tlalpan Centro, Villa Coapa, Coapa, Toriello Guerra, Isidro Fabela, Pedregal de San Nicolás, Héroes de Padierna, San Andrés Totoltepec, San Pedro Mártir, Miguel Hidalgo, Ajusco, Fuentes del Pedregal|t5, Jardines en la Montaña|t5, Club de Golf México|t5, Tlalcoligia, Lomas de Padierna, Topilejo, Santa Úrsula Xitla, Granjas Coapa, Arboledas del Sur, Ejidos de Huipulco, Narciso Mendoza, Villa Lázaro Cárdenas, Magisterial',
    'Álvaro Obregón': 'San Ángel|t5, San Ángel Inn|t5, Jardines del Pedregal|t5, Santa Fe|t5, Lomas de Santa Fe|t5, Chimalistac|t5, Tlacopac|t5, Florida|t5, Guadalupe Inn|t5, Mixcoac, Tacubaya, Olivar de los Padres, Las Águilas, Molino de Rosas, Merced Gómez, Alpes, Santa María Nonoalco, Tetelpan, Jalalpa, Barrio Norte, Presidentes, Bellavista, Torres de Potrero, Lomas de Plateros, Unidad Plateros, Puerta Grande, San Bartolo Ameyalco, Corpus Christi',
    'La Magdalena Contreras': 'San Jerónimo Lídice|t5, San Jerónimo Aculco|t5, Contreras Centro, San Bernabé Ocotepec, Barranca Seca, Lomas Quebradas, Pueblo Nuevo, La Malinche, Héroes de Padierna, El Tanque, Las Cruces, San Nicolás Totolapan',
    'Miguel Hidalgo': 'Polanco|t5, Polanco Chapultepec|t5, Lomas de Chapultepec|t5, Anzures|t5, Granada|t5, Ampliación Granada|t5, Bosques de Chapultepec|t5, Lomas de Virreyes|t5, Lomas de Reforma|t5, Irrigación, Verónica Anzures, Tacuba, Tacubaya, Escandón, Pensil, Popotla, Argentina, Anáhuac, Legaria, San Miguel Chapultepec, Daniel Garza, América, Huichapan, Torre Blanca, Agricultura, Ventura Pérez de Alba',
    'Cuajimalpa': 'Bosques de las Lomas|t5, Santa Fe Cuajimalpa|t5, Cuajimalpa Centro, El Contadero, San Mateo Tlaltenango, San Lorenzo Acopilco, Contadero, Lomas de Vista Hermosa|t5, Granjas Palo Alto, Navidad, Jesús del Monte',
    'Valle de Chalco Solidaridad': 'Xico, Darío Martínez, Avándaro, Alfredo del Mazo, Concepción, Del Carmen, Guadalupana, Independencia, María Isabel, San Miguel Xico, Santa Cruz, Niños Héroes, El Triunfo, Providencia, San Isidro, Jacalones, Santiago, Américas, Cerro del Marqués',
    'Chalco': 'Chalco Centro, San Martín Cuautlalpan, San Mateo Huitzilzingo, Santa Catarina Ayotzingo, San Pablo Atlazalpan, San Gregorio Cuautzingo, Culturas de México, Casco de San Juan, Jardines de Chalco, Pueblo Nuevo, Covadonga, Tlapacoya',
    'Ixtapaluca': 'Ixtapaluca Centro, San Buenaventura, Ayotla, Tlalpizáhuac, Hacienda Las Palmas, Los Héroes Ixtapaluca, Geovillas, Santa Bárbara, Cuatro Vientos, Coatepec, Río Frío, Rancho El Carmen, El Tejolote, San Francisco Acuautla, Valle Verde',
    'La Paz (Los Reyes)': 'Los Reyes Acaquilpan, San Sebastián Chimalpa, Ancón de Los Reyes, Valle de los Reyes, Lomas de San Sebastián, Magdalena Atlicpac, Santa Isabel, El Pino, Floresta, Jardines de la Paz',
    'Chicoloapan': 'Chicoloapan Centro, San Vicente Chicoloapan, Geo Hogares, Arboledas, Revolución, Los Pinos, Lomas de San Isidro',
    'Chimalhuacán': 'Chimalhuacán Centro, San Agustín Atlapulco, Xochiaca, Barrio San Pablo, Barrio Xochitenco, Acuitlapilco, San Lorenzo, Tlatel Xochitenco, Copalera',
    'Nezahualcóyotl': 'Ciudad Nezahualcóyotl Centro, Benito Juárez, Evolución, Metropolitana, Aurora, Las Águilas, Reforma, Esperanza, Impulsora, Juárez Pantitlán, Maravillas, El Sol, Vicente Villada, Estado de México, Virgencitas, Bosques de Aragón',
    'Texcoco': 'Texcoco Centro, San Miguel Tocuila, Huexotla, San Diego, Chapingo, Montecillo, Tulantongo, Santiago Cuautlalpan',
    'Ecatepec': 'Ciudad Azteca, San Cristóbal Centro, Jardines de Morelos, Las Américas, Valle de Aragón, Granjas Valle de Guadalupe, Santa Clara Coatitla, Guadalupe Victoria, Ruiz Cortines, Ojo de Agua, Héroes Ecatepec, Sagitario, San Agustín, Laderas del Peñón, Tulpetlac',
    'Tlalnepantla': 'Tlalnepantla Centro, Valle Dorado, Viveros de la Loma|t5, Lomas de Valle Dorado, San Juan Ixhuatepec, Los Reyes Iztacala, La Romana, Industrial Tlaxcolpan, El Rosario, Jardines de Santa Mónica',
    'Naucalpan': 'Ciudad Satélite|t5, Lomas Verdes|t5, La Florida|t5, Echegaray|t5, Naucalpan Centro, San Bartolo Naucalpan, El Molinito, Industrial Alce Blanco, Las Américas, San Mateo Nopala, Bosques de Echegaray|t5',
    'Huixquilucan': 'Interlomas|t5, Bosques de la Herradura|t5, La Herradura|t5, Lomas Anáhuac|t5, Huixquilucan Centro|t3, San Fernando|t5',
    'Coacalco': 'Villa de las Flores, San Francisco Coacalco, Bosques del Valle, Parque Residencial Coacalco, Unidad Coacalco, Los Héroes Coacalco',
    'Cuautitlán Izcalli': 'Cumbria, Arcos del Alba, Bosques del Lago, Ensueños, Infonavit Norte, Infonavit Sur, Izcalli Centro, Jardines del Alba, Valle Esmeralda',
    'Atizapán de Zaragoza': 'Ciudad López Mateos, Lomas de Atizapán, Condado de Sayavedra|t5, Las Alamedas, Jardines de Atizapán, Club de Golf Bellavista|t5',
    'Tecámac': 'Tecámac Centro, Los Héroes Tecámac, Ojo de Agua, Sierra Hermosa, Real del Sol, Villa del Real'
  };

  /* ── 5 · PROMOCIONES ───────────────────────────────────────────────────── */
  var PROMOS = {};            // sin promociones activas
  var TOPE_DESCUENTO = 0.22;   // ningún precio baja más de 22% en total
  var BENEFICIOS = [
    'Visita técnica y diagnóstico sin costo',
    'Presupuesto por escrito antes de empezar: no pagas nada que no hayas aprobado',
    'Garantía por escrito: 6 meses en mano de obra y 1 año en materiales',
    'Técnico identificado: te enviamos su nombre y foto antes de la visita'
  ];
  // Aviso legal del estimado (lo muestran la página y la app).
  var AVISO_PRECIO = 'Estimado de referencia, no es una oferta ni un precio fijo. El monto final depende de los materiales y equipos que elijas, de las condiciones del lugar y del precio vigente de los materiales, que cambia según la temporada y el proveedor. Se confirma por escrito después de la visita técnica, que no tiene costo.';

  /* ── 5b · PLANES DE MANTENIMIENTO (modelo híbrido) ──────────────────────
     No se venden en frío: se desbloquean después del primer servicio, o
     cuando ENERGYA invita al cliente desde el CRM. Precios = propuesta. */
  var PLANES = [
    { id: 'hogar', nombre: 'Cuidado Hogar', para: 'Casas y departamentos', mensual: 299, icono: '🏠',
      incluye: ['1 revisión preventiva al año (eléctrica y plomería)', 'Visitas sin costo, siempre',
                '10% de descuento en cualquier reparación', 'Atención prioritaria: menos de 72 h',
                'Recordatorios de mantenimiento (cisterna, tierra física, cámaras)'] },
    { id: 'negocio', nombre: 'Negocio Protege', para: 'Locales, consultorios, restaurantes', mensual: 699, icono: '🏪', destacado: true,
      incluye: ['2 revisiones preventivas al año (eléctrica, cámaras y plomería)', 'Reporte con fotos útil para Protección Civil y aseguradoras',
                '15% de descuento en reparaciones', 'Atención prioritaria: menos de 24 h',
                'Diagnóstico de tu recibo de luz cada año'] },
    { id: 'condominio', nombre: 'Condominio Total', para: 'Condominios y administraciones', mensual: 1890, desde: true, icono: '🏢',
      incluye: ['Revisión trimestral de áreas comunes: bombas, iluminación, cámaras y portón', 'Reporte para la administración y los condóminos',
                '15% de descuento en reparaciones (también para cada departamento)', 'Urgencias con prioridad máxima',
                'Un solo contacto para todo el edificio'] }
  ];
  var PLAN_ANUAL_MESES_GRATIS = 2;   // pagando el año: 2 meses gratis

  /* ── Utilidades ────────────────────────────────────────────────────────── */
  function sinAcentos(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }
  var INDICE = null;
  function indice() {
    if (INDICE) return INDICE;
    INDICE = [];
    var porMun = {};
    MUNICIPIOS.forEach(function (m) {
      porMun[m[0]] = m;
      INDICE.push({ tipo: 'municipio', nombre: m[0], municipio: m[0], entidad: m[1], tarifa: m[2],
                    clave: sinAcentos(m[0]) });
    });
    Object.keys(COLONIAS).forEach(function (mun) {
      var m = porMun[mun]; if (!m) return;
      COLONIAS[mun].split(',').forEach(function (c) {
        var partes = c.trim().split('|'), nom = partes[0].trim();
        if (!nom) return;
        INDICE.push({ tipo: 'colonia', nombre: nom, municipio: mun, entidad: m[1],
                      tarifa: partes[1] || m[2], clave: sinAcentos(nom + ' ' + mun) });
      });
    });
    return INDICE;
  }
  function buscarZona(texto, max) {
    var q = sinAcentos(texto); if (q.length < 2) return [];
    var palabras = q.split(/\s+/);
    var res = indice().filter(function (z) {
      return palabras.every(function (p) { return z.clave.indexOf(p) >= 0; });
    });
    res.sort(function (a, b) {
      var ia = a.clave.indexOf(q) === 0 ? 0 : 1, ib = b.clave.indexOf(q) === 0 ? 0 : 1;
      if (ia !== ib) return ia - ib;
      if (a.tipo !== b.tipo) return a.tipo === 'municipio' ? -1 : 1;
      return a.nombre.localeCompare(b.nombre);
    });
    return res.slice(0, max || 8);
  }
  function redondea(n) { return Math.max(0, Math.round(n / 10) * 10); }

  /* ── 6 · EL CÁLCULO ────────────────────────────────────────────────────── */
  // o = { servicio, unidades, paquete, inmueble, urgencia, zona:{tarifa,...},
  //       promos:{} }
  function cotizar(o) {
    var s = SERVICIOS[o.servicio] || SERVICIOS.electrico;
    var paq = o.paquete ? PAQUETES.filter(function (p) { return p.id === o.paquete; })[0] : null;
    var u = Math.max(1, Math.min(s.max || 9999, parseInt(o.unidades, 10) || 1));
    var base;
    if (paq) base = paq.precio;
    else {
      var volumen = Math.max(0.85, 1 - Math.log10(Math.max(1, u)) * 0.06);   // hasta −15% por volumen
      base = s.arranque + s.porUnidad * u * volumen;
    }
    var inm = INMUEBLES[o.inmueble] || INMUEBLES.casa;
    var urg = URGENCIAS[o.urgencia] || URGENCIAS.programada;
    var bruto = base * inm.factor * urg.factor;

    var tar = TARIFAS[(o.zona && o.zona.tarifa) || 't3'] || TARIFAS.t3;
    var conZona = bruto * tar.factor;
    var ajusteZona = conZona - bruto;

    // promociones (hoy ninguna)
    var lineas = [], pct = 0, P = o.promos || {};
    Object.keys(PROMOS).forEach(function (k) {
      if (!P[k]) return;
      if (k === 'flexible' && o.urgencia !== 'programada') return;
      pct += PROMOS[k].pct; lineas.push({ id: k, nombre: PROMOS[k].nombre, pct: PROMOS[k].pct });
    });
    var topado = pct > TOPE_DESCUENTO; pct = Math.min(pct, TOPE_DESCUENTO);
    var descuento = conZona * pct;
    var final = conZona - descuento;
    var ahorro = Math.max(0, bruto - final);   // contra precio ciudad sin promociones

    var rango = paq ? [final, final * 1.08] : [final * 0.9, final * 1.15];
    var dias = Math.max(1, Math.ceil((paq ? 0.5 : s.dias * u) * (o.urgencia === 'emergencia' ? 0.8 : 1)));
    return {
      servicio: s, paquete: paq, unidades: u, inmueble: inm, urgencia: urg, tarifa: tar,
      base: redondea(bruto), ajusteZona: redondea(ajusteZona), promos: lineas, topado: topado,
      descuento: redondea(descuento), final: redondea(final), ahorro: redondea(ahorro),
      min: redondea(rango[0]), max: redondea(rango[1]), dias: dias
    };
  }
  function dinero(n) { return '$' + Math.round(n).toLocaleString('es-MX'); }

  root.ENERGYA_TARIFAS = {
    SERVICIOS: SERVICIOS, PAQUETES: PAQUETES, INMUEBLES: INMUEBLES, URGENCIAS: URGENCIAS,
    TARIFAS: TARIFAS, MUNICIPIOS: MUNICIPIOS, PROMOS: PROMOS, BENEFICIOS: BENEFICIOS,
    TOPE_DESCUENTO: TOPE_DESCUENTO, AVISO_PRECIO: AVISO_PRECIO, PLANES: PLANES, PLAN_ANUAL_MESES_GRATIS: PLAN_ANUAL_MESES_GRATIS, buscarZona: buscarZona, cotizar: cotizar, dinero: dinero,
    sinAcentos: sinAcentos, indice: indice
  };
})(typeof window !== 'undefined' ? window : this);
