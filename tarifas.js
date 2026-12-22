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
     4. Tarifa de zona: más barato cerca de nuestra base (Valle de Chalco),
        precio normal en la ciudad y un ajuste en zonas donde operar cuesta
        más (estacionamiento, reglamentos de edificio, traslado).
     5. Promociones que se acumulan hasta un tope.
   Todos los montos son MXN SIN IVA, rango preliminar; el precio en firme se
   da por escrito después de la visita (que no cuesta).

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
  var TARIFAS = {
    vecino:    { nombre: 'Tarifa Vecino',    ajuste: -0.12, color: '#13deb9',
                 porque: 'Estamos a pocos minutos: menos traslado, mejor precio para ti.' },
    cercana:   { nombre: 'Tarifa Cercana',   ajuste: -0.06, color: '#7fe3c0',
                 porque: 'Llegamos rápido a tu zona y te lo reflejamos en el precio.' },
    ciudad:    { nombre: 'Tarifa Ciudad',    ajuste: 0,     color: '#c4eef7',
                 porque: 'Precio base, sin cargos ocultos por traslado.' },
    extendida: { nombre: 'Tarifa Extendida', ajuste: 0.08,  color: '#ffd24d',
                 porque: 'Incluye el traslado largo; sin cobrarte casetas ni viáticos aparte.' },
    plus:      { nombre: 'Tarifa Zona Plus', ajuste: 0.12,  color: '#ffae1f',
                 porque: 'Incluye estacionamiento, logística de edificio y horarios de administración.' }
  };

  // Alcaldías de la CDMX y municipios del Estado de México que atendemos.
  var MUNICIPIOS = [
    // CDMX · 16 alcaldías
    ['Iztapalapa', 'CDMX', 'vecino'], ['Tláhuac', 'CDMX', 'vecino'], ['Milpa Alta', 'CDMX', 'cercana'],
    ['Xochimilco', 'CDMX', 'cercana'], ['Iztacalco', 'CDMX', 'cercana'], ['Venustiano Carranza', 'CDMX', 'cercana'],
    ['Coyoacán', 'CDMX', 'ciudad'], ['Benito Juárez', 'CDMX', 'ciudad'], ['Cuauhtémoc', 'CDMX', 'ciudad'],
    ['Gustavo A. Madero', 'CDMX', 'ciudad'], ['Azcapotzalco', 'CDMX', 'ciudad'], ['Tlalpan', 'CDMX', 'ciudad'],
    ['Álvaro Obregón', 'CDMX', 'ciudad'], ['La Magdalena Contreras', 'CDMX', 'ciudad'],
    ['Miguel Hidalgo', 'CDMX', 'ciudad'], ['Cuajimalpa', 'CDMX', 'plus'],
    // Estado de México · oriente (base)
    ['Valle de Chalco Solidaridad', 'Edomex', 'vecino'], ['Chalco', 'Edomex', 'vecino'], ['Ixtapaluca', 'Edomex', 'vecino'],
    ['La Paz (Los Reyes)', 'Edomex', 'vecino'], ['Chicoloapan', 'Edomex', 'vecino'], ['Chimalhuacán', 'Edomex', 'vecino'],
    ['Nezahualcóyotl', 'Edomex', 'vecino'], ['Temamatla', 'Edomex', 'vecino'], ['Cocotitlán', 'Edomex', 'vecino'],
    ['Tlalmanalco', 'Edomex', 'cercana'], ['Texcoco', 'Edomex', 'cercana'], ['Amecameca', 'Edomex', 'cercana'],
    ['Juchitepec', 'Edomex', 'cercana'], ['Ayapango', 'Edomex', 'cercana'], ['Chiconcuac', 'Edomex', 'cercana'],
    ['Atenco', 'Edomex', 'cercana'],
    // Estado de México · norte y poniente
    ['Ecatepec', 'Edomex', 'ciudad'], ['Tlalnepantla', 'Edomex', 'ciudad'], ['Naucalpan', 'Edomex', 'ciudad'],
    ['Coacalco', 'Edomex', 'ciudad'], ['Tecámac', 'Edomex', 'extendida'], ['Tultitlán', 'Edomex', 'extendida'],
    ['Cuautitlán Izcalli', 'Edomex', 'extendida'], ['Cuautitlán', 'Edomex', 'extendida'], ['Atizapán de Zaragoza', 'Edomex', 'extendida'],
    ['Nicolás Romero', 'Edomex', 'extendida'], ['Huixquilucan', 'Edomex', 'plus'], ['Tultepec', 'Edomex', 'extendida'],
    ['Zumpango', 'Edomex', 'extendida'], ['Acolman', 'Edomex', 'extendida'], ['Teotihuacán', 'Edomex', 'extendida']
  ];

  // Colonias y barrios conocidos → su alcaldía/municipio. Las de la lista
  // "plus" o "vecino" cambian la tarifa respecto a su alcaldía.
  // (Si una colonia no aparece, el cliente elige su alcaldía y listo.)
  var COLONIAS = {
    'Iztapalapa': 'Cerro de la Estrella, Santa Cruz Meyehualco, San Lorenzo Tezonco, Ermita Zaragoza, Culhuacán, San Andrés Tomatlán, Los Reyes Culhuacán, Santa María Aztahuacán, Santa Martha Acatitla, San Miguel Teotongo, Desarrollo Urbano Quetzalcóatl, Lomas de San Lorenzo, Unidad Vicente Guerrero, Juan Escutia, Leyes de Reforma, Escuadrón 201, Granjas Esmeralda, El Vergel, Lomas Estrella, Iztapalapa Centro, Barrio San Lucas, San Juan Xalpa, Santa Catarina, Paraje San Juan, Purísima, Constitución de 1917, Agrícola Oriental, Jardines de Churubusco, Sector Popular, Mexicaltzingo, Apatlaco, Tepalcates, Ejército de Oriente, Ejército Constitucionalista, Chinampac de Juárez, Buenavista, San Sebastián Tecoloxtitla, Xalpa, Citlalli, Santa Isabel Industrial, Central de Abasto',
    'Tláhuac': 'San Francisco Tlaltenco, Santiago Zapotitlán, San Juan Ixtayopan, San Pedro Tláhuac, Santa Catarina Yecahuizotl, Del Mar, La Nopalera, Miguel Hidalgo, Los Olivos, Zapotitla, Granjas Cabrera, Las Arboledas, Selene, La Draga',
    'Milpa Alta': 'Villa Milpa Alta, San Antonio Tecómitl, San Pedro Atocpan, San Pablo Oztotepec, San Salvador Cuauhtenco, Santa Ana Tlacotenco',
    'Xochimilco': 'Xochimilco Centro, San Gregorio Atlapulco, Santiago Tulyehualco, Santa Cruz Acalpixca, Huichapan, Bosque Residencial del Sur, Tepepan, Santa María Nativitas, Ampliación Tepepan, Potrero de San Bernardino, La Noria, Ciénega Grande, Nativitas',
    'Iztacalco': 'Agrícola Oriental, Agrícola Pantitlán, Granjas México, Viaducto Piedad, Militar Marte, Reforma Iztaccíhuatl, Santa Anita, Ramos Millán, Juventino Rosas, Infonavit Iztacalco, Gabriel Ramos Millán, Barrio Santa Cruz, Campamento 2 de Octubre, Pantitlán',
    'Venustiano Carranza': 'Jardín Balbuena, Moctezuma, Romero Rubio, Morelos, Merced Balbuena, Aquiles Serdán, Federal, Peñón de los Baños, Arenal, Pensador Mexicano, Simón Bolívar, Valentín Gómez Farías, Primero de Mayo, Aeropuerto, Ignacio Zaragoza, Puebla, 20 de Noviembre, Lorenzo Boturini',
    'Coyoacán': 'Coyoacán Centro|plus, Del Carmen|plus, Santa Catarina|plus, Barrio de La Concepción|plus, Romero de Terreros|plus, Copilco, Ciudad Universitaria, Santo Domingo, Ajusco, Pedregal de Santo Domingo, Ciudad Jardín, El Rosedal, Educación, Campestre Churubusco, Country Club Churubusco, Petrolera Taxqueña, Coapa, CTM Culhuacán, Los Girasoles, Prado Churubusco, Avante, Paseos de Taxqueña, Xotepingo, Viejo Ejido de Santa Úrsula, Santa Úrsula Coapa, Pedregal de San Francisco, Atlántida',
    'Benito Juárez': 'Del Valle|plus, Nápoles|plus, Insurgentes Mixcoac|plus, Actipan|plus, Narvarte, Narvarte Poniente, Narvarte Oriente, Portales, Portales Norte, Portales Sur, Álamos, Moderna, Postal, Letrán Valle, Mixcoac, San Pedro de los Pinos, Ciudad de los Deportes, Noche Buena, Xoco, General Anaya, Santa Cruz Atoyac, Iztaccíhuatl, Villa de Cortés, Niños Héroes, Albert, San Simón Ticumac, Independencia, Josefa Ortiz de Domínguez',
    'Cuauhtémoc': 'Roma Norte|plus, Roma Sur|plus, Condesa|plus, Hipódromo|plus, Hipódromo Condesa|plus, Juárez|plus, Zona Rosa|plus, Cuauhtémoc|plus, Centro Histórico, Doctores, Obrera, Santa María la Ribera, San Rafael, Tabacalera, Guerrero, Morelos, Tlatelolco, Buenavista, Peralvillo, Atlampa, Algarín, Asturias, Tránsito, Esperanza, Vista Alegre, Paulino Navarro, Ex Hipódromo de Peralvillo, Valle Gómez, Maza, Felipe Pescador',
    'Gustavo A. Madero': 'Lindavista, Lindavista Sur, Tepeyac Insurgentes, Industrial, Guadalupe Tepeyac, Aragón, San Juan de Aragón, Bondojito, Nueva Atzacoalco, Gertrudis Sánchez, Villa de Aragón, Cuautepec, Cuautepec Barrio Alto, Cuautepec Barrio Bajo, Campestre Aragón, La Villa, Vallejo, Valle del Tepeyac, Zacatenco, Ticomán, Santa Isabel Tola, Martín Carrera, Estrella, Gabriel Hernández, Juan González Romero, Constitución de la República, Salvador Díaz Mirón, Providencia',
    'Azcapotzalco': 'Azcapotzalco Centro, Clavería, Nueva Santa María, San Álvaro, Electricistas, El Rosario, Santa Bárbara, Industrial Vallejo, Pasteros, Prohogar, Ampliación del Gas, San Juan Tlihuaca, Santa Catarina, Ángel Zimbrón, Unidad El Rosario, Petrolera, Victoria de las Democracias, Santo Tomás',
    'Tlalpan': 'Tlalpan Centro, Villa Coapa, Coapa, Toriello Guerra, Isidro Fabela, Pedregal de San Nicolás, Héroes de Padierna, San Andrés Totoltepec, San Pedro Mártir, Miguel Hidalgo, Ajusco, Fuentes del Pedregal|plus, Jardines en la Montaña|plus, Club de Golf México|plus, Tlalcoligia, Lomas de Padierna, Topilejo, Santa Úrsula Xitla, Granjas Coapa, Arboledas del Sur, Ejidos de Huipulco, Narciso Mendoza, Villa Lázaro Cárdenas, Magisterial',
    'Álvaro Obregón': 'San Ángel|plus, San Ángel Inn|plus, Jardines del Pedregal|plus, Santa Fe|plus, Lomas de Santa Fe|plus, Chimalistac|plus, Tlacopac|plus, Florida|plus, Guadalupe Inn|plus, Mixcoac, Tacubaya, Olivar de los Padres, Las Águilas, Molino de Rosas, Merced Gómez, Alpes, Santa María Nonoalco, Tetelpan, Jalalpa, Barrio Norte, Presidentes, Bellavista, Torres de Potrero, Lomas de Plateros, Unidad Plateros, Puerta Grande, San Bartolo Ameyalco, Corpus Christi',
    'La Magdalena Contreras': 'San Jerónimo Lídice|plus, San Jerónimo Aculco|plus, Contreras Centro, San Bernabé Ocotepec, Barranca Seca, Lomas Quebradas, Pueblo Nuevo, La Malinche, Héroes de Padierna, El Tanque, Las Cruces, San Nicolás Totolapan',
    'Miguel Hidalgo': 'Polanco|plus, Polanco Chapultepec|plus, Lomas de Chapultepec|plus, Anzures|plus, Granada|plus, Ampliación Granada|plus, Bosques de Chapultepec|plus, Lomas de Virreyes|plus, Lomas de Reforma|plus, Irrigación, Verónica Anzures, Tacuba, Tacubaya, Escandón, Pensil, Popotla, Argentina, Anáhuac, Legaria, San Miguel Chapultepec, Daniel Garza, América, Huichapan, Torre Blanca, Agricultura, Ventura Pérez de Alba',
    'Cuajimalpa': 'Bosques de las Lomas|plus, Santa Fe Cuajimalpa|plus, Cuajimalpa Centro, El Contadero, San Mateo Tlaltenango, San Lorenzo Acopilco, Contadero, Lomas de Vista Hermosa|plus, Granjas Palo Alto, Navidad, Jesús del Monte',
    'Valle de Chalco Solidaridad': 'Xico, Darío Martínez, Avándaro, Alfredo del Mazo, Concepción, Del Carmen, Guadalupana, Independencia, María Isabel, San Miguel Xico, Santa Cruz, Niños Héroes, El Triunfo, Providencia, San Isidro, Jacalones, Santiago, Américas, Cerro del Marqués',
    'Chalco': 'Chalco Centro, San Martín Cuautlalpan, San Mateo Huitzilzingo, Santa Catarina Ayotzingo, San Pablo Atlazalpan, San Gregorio Cuautzingo, Culturas de México, Casco de San Juan, Jardines de Chalco, Pueblo Nuevo, Covadonga, Tlapacoya',
    'Ixtapaluca': 'Ixtapaluca Centro, San Buenaventura, Ayotla, Tlalpizáhuac, Hacienda Las Palmas, Los Héroes Ixtapaluca, Geovillas, Santa Bárbara, Cuatro Vientos, Coatepec, Río Frío, Rancho El Carmen, El Tejolote, San Francisco Acuautla, Valle Verde',
    'La Paz (Los Reyes)': 'Los Reyes Acaquilpan, San Sebastián Chimalpa, Ancón de Los Reyes, Valle de los Reyes, Lomas de San Sebastián, Magdalena Atlicpac, Santa Isabel, El Pino, Floresta, Jardines de la Paz',
    'Chicoloapan': 'Chicoloapan Centro, San Vicente Chicoloapan, Geo Hogares, Arboledas, Revolución, Los Pinos, Lomas de San Isidro',
    'Chimalhuacán': 'Chimalhuacán Centro, San Agustín Atlapulco, Xochiaca, Barrio San Pablo, Barrio Xochitenco, Acuitlapilco, San Lorenzo, Tlatel Xochitenco, Copalera',
    'Nezahualcóyotl': 'Ciudad Nezahualcóyotl Centro, Benito Juárez, Evolución, Metropolitana, Aurora, Las Águilas, Reforma, Esperanza, Impulsora, Juárez Pantitlán, Maravillas, El Sol, Vicente Villada, Estado de México, Virgencitas, Bosques de Aragón',
    'Texcoco': 'Texcoco Centro, San Miguel Tocuila, Huexotla, San Diego, Chapingo, Montecillo, Tulantongo, Santiago Cuautlalpan',
    'Ecatepec': 'Ciudad Azteca, San Cristóbal Centro, Jardines de Morelos, Las Américas, Valle de Aragón, Granjas Valle de Guadalupe, Santa Clara Coatitla, Guadalupe Victoria, Ruiz Cortines, Ojo de Agua, Héroes Ecatepec, Sagitario, San Agustín, Laderas del Peñón, Tulpetlac',
    'Tlalnepantla': 'Tlalnepantla Centro, Valle Dorado, Viveros de la Loma|plus, Lomas de Valle Dorado, San Juan Ixhuatepec, Los Reyes Iztacala, La Romana, Industrial Tlaxcolpan, El Rosario, Jardines de Santa Mónica',
    'Naucalpan': 'Ciudad Satélite|plus, Lomas Verdes|plus, La Florida|plus, Echegaray|plus, Naucalpan Centro, San Bartolo Naucalpan, El Molinito, Industrial Alce Blanco, Las Américas, San Mateo Nopala, Bosques de Echegaray|plus',
    'Huixquilucan': 'Interlomas|plus, Bosques de la Herradura|plus, La Herradura|plus, Lomas Anáhuac|plus, Huixquilucan Centro|ciudad, San Fernando|plus',
    'Coacalco': 'Villa de las Flores, San Francisco Coacalco, Bosques del Valle, Parque Residencial Coacalco, Unidad Coacalco, Los Héroes Coacalco',
    'Cuautitlán Izcalli': 'Cumbria, Arcos del Alba, Bosques del Lago, Ensueños, Infonavit Norte, Infonavit Sur, Izcalli Centro, Jardines del Alba, Valle Esmeralda',
    'Atizapán de Zaragoza': 'Ciudad López Mateos, Lomas de Atizapán, Condado de Sayavedra|plus, Las Alamedas, Jardines de Atizapán, Club de Golf Bellavista|plus',
    'Tecámac': 'Tecámac Centro, Los Héroes Tecámac, Ojo de Agua, Sierra Hermosa, Real del Sol, Villa del Real'
  };

  /* ── 5 · PROMOCIONES ───────────────────────────────────────────────────── */
  var PROMOS = {
    bienvenida: { nombre: 'Bienvenida ENERGYA', pct: 0.10, desc: '10% en tu primer servicio con nosotros.' },
    flexible:   { nombre: 'Día flexible', pct: 0.05, desc: 'Nos dejas elegir el día dentro de la semana: −5%.' },
    vecinos:    { nombre: 'Vecinos ENERGYA', pct: 0.05, desc: 'Tú y un vecino que contrate en 30 días: −5% cada uno.' }
  };
  var TOPE_DESCUENTO = 0.22;   // ningún precio baja más de 22% en total
  var BENEFICIOS = [
    'Visita y diagnóstico sin costo',
    'Presupuesto por escrito: no pagas nada que no hayas aprobado',
    'Precio respetado 15 días',
    'Garantía por escrito: 6 meses mano de obra, 1 año materiales',
    'Técnico identificado: te mandamos su nombre y foto antes de llegar'
  ];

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
  //       promos:{bienvenida:true, flexible:false, vecinos:false} }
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

    var tar = TARIFAS[(o.zona && o.zona.tarifa) || 'ciudad'] || TARIFAS.ciudad;
    var ajusteZona = bruto * tar.ajuste;
    var conZona = bruto + ajusteZona;

    // promociones (no aplican a emergencias, salvo bienvenida)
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
    TOPE_DESCUENTO: TOPE_DESCUENTO, PLANES: PLANES, PLAN_ANUAL_MESES_GRATIS: PLAN_ANUAL_MESES_GRATIS, buscarZona: buscarZona, cotizar: cotizar, dinero: dinero,
    sinAcentos: sinAcentos, indice: indice
  };
})(typeof window !== 'undefined' ? window : this);
