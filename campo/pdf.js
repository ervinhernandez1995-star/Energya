/* ══════════════════════════════════════════════════════════════════════════
   ENERGYA Campo · PDF de presupuesto para el cliente
   Réplica de la plantilla oficial (Presupuesto Clínica, dic-2026):
   encabezado con logo y datos del emisor, tabla por partidas (A, B.1, B.2…),
   resumen + IVA, alcance por concepto, notas, términos, firmas,
   pie de página y marca de agua en cada hoja.
   Necesita jsPDF (window.jspdf) e IMG (imagenes.js).
   ══════════════════════════════════════════════════════════════════════════ */

const TERMINOS_BASE = [
 '**Vigencia:** {vigencia} días naturales a partir de la fecha. Después, los precios del equipo suministrado se revisan contra lista vigente antes de confirmar.',
 '**Anticipo y pago:** **{anticipo} % de anticipo** a la aceptación y **{resto} % contra entrega** y pruebas. El equipo se solicita al distribuidor **sólo después de recibido el anticipo**; los tiempos de entrega corren desde ese momento y dependen del distribuidor. Pago por transferencia a nombre del emisor.',
 '**Garantía de mano de obra: 6 (seis) meses** a partir de la entrega. Cubre la correcta ejecución de lo instalado por ENERGYA: conexiones, canalización, fijación y puesta en operación.',
 '**Garantía de materiales: 1 (un) año** sobre los materiales que ENERGYA suministra e instala (cable, tubería, cajas, accesorios, contactos, apagadores, centros de carga y similares).',
 '**Garantía de equipos:** cámaras, grabadores, discos duros, UPS, reflectores, bombas y demás equipos quedan cubiertos por la **garantía de cada marca**, en sus términos y plazos, y se tramita **con el proveedor**. ENERGYA apoya en el trámite y entrega facturas y comprobantes.',
 '**Exclusiones de garantía:** no aplica ante variaciones de tensión, descargas atmosféricas, fallas del suministro, humedad o filtraciones ajenas a la instalación, mal uso, o intervención de personal distinto a ENERGYA.',
 '**Material del cliente:** cuando el cliente proporcione material o equipo, ENERGYA no responde por fallas, incompatibilidad o defectos de ese material, ni por el tiempo perdido si no está en sitio el día programado.',
 '**Accesos y servicios:** el cliente facilita acceso, un punto de energía y agua, y lugar seguro para resguardar material y herramienta. Los tiempos muertos por accesos no otorgados, cierres o suspensiones ajenas a ENERGYA no se consideran atraso.',
 '**Suspensiones de energía:** algunos conceptos requieren suspender temporalmente el suministro eléctrico. Se agendan de común acuerdo y se restablece el mismo día.',
 '**Cambios de alcance:** todo concepto adicional, cambio de cantidades o modificación durante la obra se cotiza por separado y se autoriza **por escrito** antes de ejecutarse.',
 '**Entrega:** al término se realizan pruebas en presencia del responsable designado por el cliente y se levanta la constancia de entrega.',
 '**Facturación:** precios con **IVA desglosado al 16 %**. Para el CFDI se requieren razón social, RFC, régimen fiscal, uso de CFDI, código postal del domicilio fiscal y correo de recepción.',
 '**Cancelación:** si el cliente cancela antes de iniciar, se reembolsa el anticipo descontando sólo el costo comprobable del material o equipo ya adquirido que no pueda devolverse, el cual se le entrega.',
 '**Pagos seguros:** ENERGYA nunca solicita pagos a cuentas personales de sus técnicos. Ante cualquier solicitud distinta, comuníquese a nuestros teléfonos oficiales.',
 '**Datos personales:** se tratan conforme al aviso de privacidad publicado en energya.vercel.app/legal/privacidad/. Términos generales del servicio en energya.vercel.app/legal/terminos/.',
 '**Aceptación:** la firma de este documento o el pago del anticipo constituyen la aceptación de conceptos, cantidades, precios y condiciones aquí descritos.',
];
const NO_INCLUYE_BASE = '**No incluye** (por no formar parte del alcance contratado): servicio de internet, enlace de datos, IP pública, licencias de software, aplicaciones móviles, almacenamiento en la nube ni monitoreo; obra civil mayor, demolición, resane, aplanado y pintura de muros; andamios o maniobras especiales en altura no indicados; trámites ante la compañía suministradora de energía; ni trabajos no descritos en este documento.';
const EMISOR_BASE = {nombre:'Luis Jiménez Reyes', rfc:'JIRL781209IS1', tel:'55 1615 3503', web:'https://energya.vercel.app/', lema:'CALIDAD, ORDEN Y CONFIABILIDAD EN CADA TRABAJO'};

/* jsPDF con fuentes estándar sólo admite Latin-1/WinAnsi: limpiamos lo demás */
function pdfTxt(s){ return String(s==null?'':s).replace(/Ω/g,' ohms').replace(/[≤]/g,'<=').replace(/[≥]/g,'>=').replace(/[→]/g,'->').replace(/[“”]/g,'"').replace(/[‘’]/g,"'")
  .replace(/[\u2009\u202f]/g,' ').replace(/[^\x00-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/g,''); }
const $$m = n => '$' + (Math.round((+n||0)*100)/100).toLocaleString('en-US',{minimumFractionDigits:2, maximumFractionDigits:2});
const fechaLarga = ts => new Date(ts).toLocaleDateString('es-MX',{day:'numeric', month:'long', year:'numeric'});

function construirPDF(p, calc, opciones){
  const o = Object.assign({emisor:EMISOR_BASE, terminos:TERMINOS_BASE, noIncluye:NO_INCLUYE_BASE, elaboro:''}, Object.fromEntries(Object.entries(opciones||{}).filter(([k,v])=>v!=null && v!=='')));
  const E = Object.assign({}, EMISOR_BASE, o.emisor||{});
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({unit:'pt', format:'letter', compress:true});
  const W=612, H=792, ML=36, MR=576, ABAJO=748;
  const C = {negro:[17,17,17], gris:[110,110,110], grisC:[160,160,160], linea:[215,215,215], fondo:[240,240,240], fondo2:[226,226,226], amarillo:[247,214,64]};
  const col = {num:[36,50], img:[50,84], con:[86,408], un:[408,434], cant:[434,458], pu:[458,514], imp:[514,576]};
  let y = 0;
  const color = c => doc.setTextColor(c[0],c[1],c[2]);
  const fill = c => doc.setFillColor(c[0],c[1],c[2]);
  const draw = c => doc.setDrawColor(c[0],c[1],c[2]);
  const font = (b,sz) => { doc.setFont('helvetica', b?'bold':'normal'); if(sz) doc.setFontSize(sz); };
  const T = (t,x,yy,opt) => doc.text(pdfTxt(t), x, yy, opt);

  /* texto enriquecido: "**negritas** y normal", con ajuste de línea */
  function runs(md){ const out=[]; String(md||'').split(/(\*\*[^*]+\*\*)/).forEach(seg=>{ if(!seg) return; const b=/^\*\*.*\*\*$/.test(seg); const t=b?seg.slice(2,-2):seg;
      t.split(/(\s+)/).forEach(w=>{ if(w) out.push({t:pdfTxt(w), b}); }); }); return out; }
  function partir(md, ancho, sz){
    // palabras = runs pegados sin espacio entre ellos (p. ej. "**marca**," no se separa de su coma)
    const rs = runs(md); const palabras=[]; let actual=null;
    for(const r of rs){ if(/^\s+$/.test(r.t)){ actual=null; continue; } if(!actual){ actual=[]; palabras.push(actual); } actual.push(r); }
    const ancho_ = (seg)=>{ font(seg.b, sz); return doc.getTextWidth(seg.t); };
    const lineas=[]; let linea=[], w=0;
    for(const pal of palabras){
      const segs = pal.map(r=>({t:r.t, b:r.b, w:ancho_(r)})); const pw = segs.reduce((a,x)=>a+x.w,0);
      font(false, sz); const sp = doc.getTextWidth(' ');
      if(linea.length && w + sp + pw > ancho){ lineas.push(linea); linea=[]; w=0; }
      if(linea.length){ linea.push({t:' ', b:segs[0].b && linea[linea.length-1].b, w:sp, esp:true}); w+=sp; }
      segs.forEach(x=>linea.push(x)); w+=pw;
    }
    if(linea.length) lineas.push(linea);
    return lineas;
  }
  function pintarLineas(lineas, x, yy, sz, lh, c, justificar, ancho){
    lineas.forEach((l,i)=>{
      const usado=l.reduce((s,r)=>s+r.w,0); const huecos=l.filter(r=>r.esp).length;
      const extra = (justificar && i<lineas.length-1 && huecos) ? (ancho-usado)/huecos : 0;
      let xx=x;
      if(!extra){ // une segmentos del mismo estilo para que el espaciado sea natural
        const grupos=[]; l.forEach(r=>{ const g=grupos[grupos.length-1]; if(g && g.b===r.b) g.t+=r.t; else grupos.push({t:r.t,b:r.b}); });
        grupos.forEach(g=>{ font(g.b,sz); color(g.b?C.negro:(c||[55,55,55])); doc.text(g.t, xx, yy+i*lh); xx+=doc.getTextWidth(g.t); });
      } else {
        l.forEach(r=>{ if(r.esp){ xx+=r.w+extra; return; } font(r.b,sz); color(r.b?C.negro:(c||[55,55,55])); doc.text(r.t, xx, yy+i*lh); xx+=r.w; });
      }
    });
    return yy + lineas.length*lh;
  }
  function parrafo(md, x, ancho, sz=7.3, lh=9.6, c, justificar=true){ const ls=partir(md, ancho, sz); saltoSi(ls.length*lh+2); y = pintarLineas(ls, x, y, sz, lh, c, justificar, ancho); return y; }

  /* marca de agua + pie */
  function marcaAgua(){
    try{ doc.addImage(IMG.marca_agua, 'JPEG', W/2-150, 250, 300, 300*0.854, 'wm', 'FAST'); }catch(e){}
    font(true, 46); doc.setTextColor(243,243,240); doc.text('ENERGYA', W/2, 560, {align:'center', charSpace:6});
    font(false, 12); doc.setTextColor(244,244,241); doc.text('QUALITY AND RELIABILITY', W/2, 582, {align:'center', charSpace:3});
  }
  function nuevaPagina(conCabezaTabla){ doc.addPage(); marcaAgua(); y = 40; if(conCabezaTabla) cabezaTabla(); }
  function saltoSi(alto, conCabezaTabla){ if(y + alto > ABAJO) nuevaPagina(conCabezaTabla); }

  /* ── encabezado (página 1) ── */
  marcaAgua();
  try{ doc.addImage(IMG.logo, 'PNG', ML, 30, 34, 29); }catch(e){}
  font(true,17); color(C.negro); doc.text('ENERGYA', 78, 47, {charSpace:3.2});
  font(false,5.6); color(C.gris); doc.text(pdfTxt(E.lema||EMISOR_BASE.lema), 78, 57, {charSpace:1.1});
  draw([60,60,60]); doc.setLineWidth(0.9); doc.line(396, 30, 396, 80);
  font(true,7.6); color(C.negro); T((E.nombre||'').toUpperCase(), 404, 39);
  const fila=(k,v,yy)=>{ font(false,6.6); color(C.grisC); T(k,404,yy); color([60,60,60]); T(v,430,yy); };
  let yy=50; if(E.rfc){ fila('RFC',E.rfc,yy); yy+=9; } if(E.tel){ fila('Tel.',E.tel,yy); yy+=9; } if(E.web){ fila('Web',E.web,yy); }
  draw(C.negro); doc.setLineWidth(1.8); doc.line(ML, 90, MR, 90);
  font(true,21); color(C.negro); doc.text('PRESUPUESTO', W/2, 118, {align:'center', charSpace:5.5});
  y = 134;
  if(p.titulo){ font(true,9); T(p.titulo, W/2, y, {align:'center'}); y += 11; }
  if(p.subtitulo){ font(false,7.4); color([80,80,80]); doc.splitTextToSize(pdfTxt(p.subtitulo), 460).forEach(l=>{ doc.text(l, W/2, y, {align:'center'}); y+=9; }); }
  y += 6;
  // línea de datos
  const meta = [['Fecha:', fechaLarga(p.fecha||p.ts||Date.now())], ['Vigencia:', (p.vigencia||15)+' días naturales'], ['Moneda:', 'MXN'], ['Incluye:', p.incluyeTxt||'suministro de equipo, material y mano de obra']];
  const meta2 = [['Folio:', p.folio||''], ['Cliente:', p.cliente||''], ['Ubicación:', p.direccion||'']].filter(x=>x[1]);
  const pintarMeta = (m, yy) => { let tot=0; m.forEach(([k,v])=>{ font(true,7); tot+=doc.getTextWidth(pdfTxt(k))+3; font(false,7); tot+=doc.getTextWidth(pdfTxt(v))+16; });
    let x = Math.max(ML, W/2 - tot/2); m.forEach(([k,v])=>{ font(true,7); color(C.negro); T(k,x,yy); x+=doc.getTextWidth(pdfTxt(k))+3; font(false,7); color([70,70,70]);
      let vv = pdfTxt(v); while(doc.getTextWidth(vv) > 300) vv = vv.slice(0,-2); if(vv!==pdfTxt(v)) vv+='…'; doc.text(vv,x,yy); x+=doc.getTextWidth(vv)+16; }); };
  pintarMeta(meta, y); y += 11;
  if(meta2.length){ pintarMeta(meta2, y); y += 11; }
  y += 8;

  /* ── tabla de conceptos ── */
  function cabezaTabla(){
    fill(C.fondo); doc.rect(ML, y-9, MR-ML, 14, 'F'); draw([40,40,40]); doc.setLineWidth(0.6); doc.line(ML, y+5, MR, y+5);
    font(true,6.8); color(C.negro);
    T('N°', col.num[0]+2, y); T('Imagen', col.img[0]+1, y); T('Concepto / Descripción', col.con[0], y);
    T('Un.', col.un[0]+2, y); T('Cant.', col.cant[0]+1, y); T('P. Unitario', col.pu[1]-2, y, {align:'right'}); T('Importe', col.imp[1]-2, y, {align:'right'});
    y += 7;
  }
  cabezaTabla();
  const secs = secciones(calc);
  const barraSeccion = (txt) => { saltoSi(40, true); fill([20,20,20]); doc.rect(ML, y, MR-ML, 14, 'F'); font(true,7.6); doc.setTextColor(255,255,255); T(txt.toUpperCase(), ML+4, y+9.6, {charSpace:1.1}); y += 14; };
  const barraSub = (clave, titulo, etiqueta) => { saltoSi(36, true); fill(C.fondo2); doc.rect(ML, y, MR-ML, 13, 'F'); font(true,7.3); color(C.negro);
    T(clave, ML+8, y+9); T(titulo, ML+26, y+9); const w = doc.getTextWidth(pdfTxt(titulo));
    if(etiqueta){ font(false,5.8); const we=doc.getTextWidth(pdfTxt(etiqueta))+8; fill([120,120,120]); doc.roundedRect(ML+30+w, y+3, we, 7.5, 3.5, 3.5, 'F'); doc.setTextColor(255,255,255); T(etiqueta, ML+34+w, y+8.4); }
    y += 13; };
  const filaSubtotal = (txt, imp, fuerte) => { saltoSi(16, true); fill(fuerte?C.fondo2:C.fondo); doc.rect(ML, y, MR-ML, 13, 'F'); font(true,7.3); color(C.negro);
    T(txt, ML+(fuerte?4:8), y+9); T($$m(imp), col.imp[1]-2, y+9, {align:'right'}); y += 13; };
  function filaConcepto(x){
    const L=x.L; const {titulo, desc} = textoPartida(L);
    const ancho = col.con[1]-col.con[0];
    const md = '**'+titulo+'**' + (desc ? (L.tipo==='equipo'?' ':' ') + desc : '');
    const ls = partir(md, ancho, 7.2);
    const lineaMarca = (L.marca||L.modelo) ? 1 : 0;
    const alto = Math.max(ls.length*9.4 + lineaMarca*9 + 8, L.img||L.foto ? 34 : 0);
    saltoSi(alto, true);
    const y0 = y + 9;
    font(false,6.8); color(C.grisC); T(String(x.num), col.num[0]+3, y0);
    const im = L.foto || (L.img && IMG[L.img]);
    if(im){ try{ doc.addImage(im, im.startsWith('data:image/png')?'PNG':'JPEG', col.img[0]+2, y+3, 28, 28); }catch(e){} }
    pintarLineas(ls, col.con[0], y0, 7.2, 9.4, [55,55,55], false, ancho);
    if(lineaMarca){ font(false,6.2); color(C.grisC); T([L.marca, L.modelo].filter(Boolean).join(' · '), col.con[0], y0 + ls.length*9.4); }
    font(false,7); color([50,50,50]); T(L.u, col.un[0]+3, y0); T(String(+L.cant), col.cant[0]+10, y0, {align:'center'});
    T($$m(x.pu), col.pu[1]-2, y0, {align:'right'}); font(true,7); color(C.negro); T($$m(x.imp), col.imp[1]-2, y0, {align:'right'});
    y += alto; draw(C.linea); doc.setLineWidth(0.4); doc.line(ML, y, MR, y);
  }
  for(const s of secs){
    barraSeccion(s.letra+'. '+s.titulo);
    for(const sub of s.subs){
      if(sub.clave) barraSub(sub.clave, sub.titulo, sub.etiqueta);
      sub.lineas.forEach(filaConcepto);
      filaSubtotal('Subtotal '+(sub.clave||s.letra), sub.total);
    }
    if(s.subs.length>1) filaSubtotal('Subtotal partida '+s.letra, s.total, true);
  }

  /* ── resumen + totales ── */
  const resumen = [];
  secs.forEach(s=>{ if(s.subs.length>1) s.subs.forEach(sb=>resumen.push([sb.clave+' '+s.titulo.split(' ')[0]+' — '+sb.titulo.toLowerCase(), sb.total]));
    else resumen.push([s.letra+'. '+s.titulo, s.total]); });
  const totTrab = calc.lineas.filter(x=>x.L.tipo!=='equipo').reduce((a,x)=>a+x.imp,0), totEq = calc.lineas.filter(x=>x.L.tipo==='equipo').reduce((a,x)=>a+x.imp,0);
  const altoRes = 16 + resumen.length*11 + (totTrab&&totEq?22:0) + 10;
  y += 10; saltoSi(Math.max(altoRes, 80));
  const yR = y;
  fill(C.fondo); doc.rect(ML, y, 274, 13, 'F'); font(true,6.9); color(C.negro); T('Resumen por partida', ML+4, y+9); T('Importe', ML+270, y+9, {align:'right'}); y+=13;
  resumen.forEach(([k,v])=>{ font(false,6.9); color([50,50,50]); T(k, ML+4, y+8.5); font(true,6.9); color(C.negro); T($$m(v), ML+270, y+8.5, {align:'right'});
    draw(C.linea); doc.setLineWidth(0.4); doc.line(ML, y+11, ML+274, y+11); y+=11; });
  if(totTrab && totEq){ [['Trabajos — mano de obra y material de instalación', totTrab], ['Equipo suministrado — precio de venta', totEq]].forEach(([k,v])=>{
    fill(C.fondo); doc.rect(ML, y, 274, 11, 'F'); font(true,6.9); color(C.negro); T(k, ML+4, y+8); T($$m(v), ML+270, y+8, {align:'right'}); y+=11; }); }
  if(calc.minimo>0){ font(false,6.9); color([50,50,50]); T('Cargo mínimo por servicio', ML+4, y+8.5); font(true,6.9); T($$m(calc.minimo), ML+270, y+8.5, {align:'right'}); y+=11; }
  const yFinRes = y;
  // caja de totales
  let yt = yR; const X0=330;
  const filaT = (k,v,b)=>{ draw([60,60,60]); doc.setLineWidth(b?0.8:0.4); doc.line(X0, yt, MR, yt); font(b,7.3); color(C.negro); T(k, X0+6, yt+10); T(v, MR-4, yt+10, {align:'right'}); yt+=15; };
  filaT('SUBTOTAL', $$m(calc.sub+calc.minimo), true);
  if(calc.desc>0){ filaT('Descuento '+(+p.descuento)+' %', '-'+$$m(calc.desc)); filaT('Subtotal con descuento', $$m(calc.base), true); }
  if(!p.sinIva) filaT('IVA 16 %', $$m(calc.iva));
  fill([12,12,12]); doc.rect(X0, yt, MR-X0, 26, 'F'); font(true,12); doc.setTextColor(255,255,255); T('TOTAL', X0+8, yt+17); T($$m(calc.total), MR-6, yt+17, {align:'right'}); yt+=26;
  if(p.sinIva){ font(false,6.2); color(C.gris); T('Precios sin IVA.', MR-4, yt+9, {align:'right'}); yt+=10; }
  y = Math.max(yFinRes, yt) + 18;

  /* ── alcance ── */
  const titSec = (t)=>{ saltoSi(40); font(true,7.8); color(C.negro); T(t, ML, y, {charSpace:1.2}); draw(C.negro); doc.setLineWidth(0.7); doc.line(ML, y+4, MR, y+4); y += 15; };
  titSec('ALCANCE — QUÉ INCLUYE CADA CONCEPTO');
  const conEquipo = calc.lineas.some(x=>x.L.tipo==='equipo');
  const delCliente = calc.lineas.filter(x=>x.L.params&&x.L.params.clienteMat);
  parrafo(`Este presupuesto es **con material incluido**. ${delCliente.length?'Salvo las excepciones que se indican más abajo, cada':'Cada'} concepto comprende el **material, ${conEquipo?'el equipo ':''}y la mano de obra** necesarios para dejarlo terminado, probado y en operación. El siguiente cuadro detalla qué material cubre cada concepto.`, ML, MR-ML);
  y += 5;
  const tablaAlc = [];
  secs.forEach(s=>s.subs.forEach(sb=>{
    const trab = sb.lineas.filter(x=>x.L.tipo!=='equipo'), eq = sb.lineas.filter(x=>x.L.tipo==='equipo');
    trab.forEach(x=>{ const L=x.L; const nombre = (L.modoTexto==='propio' && L.texto && !L.tituloEdit) ? textoPartida(L).titulo.replace(/[.:]\s*$/,'') : L.tituloEdit ? L.tituloEdit.replace(/[.:]\s*$/,'') : (L.n.replace(/\s*\(.*?\)\s*/g,' ').trim() + (L.area?' en '+L.area.toLowerCase():''));
      tablaAlc.push([x.num+'° '+nombre, incluyePartida(L)]); });
    if(eq.length){ const a=eq[0].num, b=eq[eq.length-1].num;
      const marcas=[...new Set(eq.map(x=>x.L.marca).filter(Boolean))];
      tablaAlc.push([(a===b?a+'°':a+'° a '+b+'°')+' Equipo suministrado', '**Todo el equipo listado:** '+eq.map(x=>textoPartida(x.L).titulo.replace(/\.$/,'').split(' / ')[0]).join(', ')+(marcas.length?' ('+marcas.join(', ')+')':'')+'.']); }
  }));
  fill(C.fondo); doc.rect(ML, y, MR-ML, 13, 'F'); font(true,6.9); color(C.negro); T('Concepto', ML+4, y+9); T('Material y equipo que incluye', ML+160, y+9); y+=13;
  tablaAlc.forEach(([k,v])=>{ const lk = partir(k, 150, 6.8), lv = partir(v, MR-ML-166, 6.8); const alto = Math.max(lk.length, lv.length)*8.8+5;
    saltoSi(alto); pintarLineas(lk, ML+4, y+8, 6.8, 8.8, [50,50,50], false); pintarLineas(lv, ML+160, y+8, 6.8, 8.8, [50,50,50], false);
    y+=alto; draw(C.linea); doc.setLineWidth(0.4); doc.line(ML, y, MR, y); });
  y += 9;
  if(delCliente.length) parrafo(`Las únicas excepciones de material son: **(1)** ${delCliente.map(x=>'el concepto '+x.num+'°').join(', ')}, cuya pieza principal **proporciona el cliente**, por ser elemento de diseño y acabado a su elección; y **(2)** cualquier accesorio o equipo que el cliente decida comprar por su cuenta y nos entregue para instalar.`, ML, MR-ML);
  else parrafo('La única excepción de material es cualquier accesorio o equipo que el cliente decida comprar por su cuenta y nos entregue para instalar.', ML, MR-ML);
  y += 3; parrafo(p.noIncluye || o.noIncluye, ML, MR-ML);
  if(calc.lineas.some(x=>x.L.g==='seguridad')){ y += 3; parrafo('**Configuración del sistema:** el equipo se entrega instalado, energizado y grabando, con acceso local configurado y pruebas de video en vivo y reproducción. La configuración avanzada (acceso remoto, usuarios, reglas de analítica, integración con terceros) se cotiza por separado, salvo que aparezca como concepto.', ML, MR-ML); }
  y += 14;

  /* ── notas ── */
  const notas = notasAuto(p, calc, secs).concat((p.notasExtra||'').split('\n').map(s=>s.trim()).filter(Boolean));
  if(notas.length){
    const anchoC = (MR-ML-30)/2;
    { const bl0 = notas.map(n=>partir('• '+n, anchoC-8, 7)); const m0=Math.ceil(bl0.length/2);
      const h0 = Math.max(bl0.slice(0,m0).reduce((s,b)=>s+b.length*9.2+5,0), bl0.slice(m0).reduce((s,b)=>s+b.length*9.2+5,0)) + 30;
      if(h0 < ABAJO-60) saltoSi(h0); }
    titSec('NOTAS SOBRE LOS CONCEPTOS');
    const bloques = notas.map(n=>partir('• '+n, anchoC-8, 7));
    const mitad = Math.ceil(bloques.length/2);
    const colA = bloques.slice(0,mitad), colB = bloques.slice(mitad);
    const altoCol = c => c.reduce((s,b)=>s+b.length*9.2+5,0);
    const alto = Math.max(altoCol(colA), altoCol(colB)) + 14;
    if(alto < ABAJO-60) saltoSi(alto);
    fill([243,243,243]); doc.rect(ML, y-4, MR-ML, Math.min(alto, ABAJO-y+4), 'F');
    let ya=y+8, yb=y+8;
    colA.forEach(b=>{ pintarLineas(b, ML+10, ya, 7, 9.2, [55,55,55], false); ya += b.length*9.2+5; });
    colB.forEach(b=>{ pintarLineas(b, ML+anchoC+28, yb, 7, 9.2, [55,55,55], false); yb += b.length*9.2+5; });
    y = Math.max(ya,yb) + 10;
  }

  /* ── términos ── */
  y += 6; titSec('TÉRMINOS Y CONDICIONES');
  const ant = Math.min(100, Math.max(0, +p.anticipo||60));
  const terms = (p.terminos && p.terminos.length ? p.terminos : o.terminos).map(t=>t.replace('{vigencia}', p.vigencia||15).replace('{anticipo}', ant).replace('{resto}', 100-ant));
  const anchoC = (MR-ML-24)/2;
  const bl = terms.map(t=>partir('• '+t, anchoC, 6.9));
  // reparto en dos columnas balanceadas
  const total = bl.reduce((s,b)=>s+b.length,0); let acc=0, corte=bl.length;
  for(let i=0;i<bl.length;i++){ acc+=bl[i].length; if(acc>=total/2){ corte=i+1; break; } }
  const cA=bl.slice(0,corte), cB=bl.slice(corte);
  const hA=cA.reduce((s,b)=>s+b.length*9+3,0), hB=cB.reduce((s,b)=>s+b.length*9+3,0);
  if(Math.max(hA,hB) < ABAJO-60) saltoSi(Math.max(hA,hB));
  let ya=y, yb=y;
  cA.forEach(b=>{ if(ya + b.length*9 > ABAJO){ nuevaPagina(); ya=y; yb=y; } ya = pintarLineas(b, ML, ya, 6.9, 9, [55,55,55], false)+3; });
  cB.forEach(b=>{ if(yb + b.length*9 > ABAJO){ yb = ya; } yb = pintarLineas(b, ML+anchoC+24, yb, 6.9, 9, [55,55,55], false)+3; });
  y = Math.max(ya,yb) + 30;

  /* ── firmas ── */
  saltoSi(50);
  draw([90,90,90]); doc.setLineWidth(0.6); doc.line(ML+4, y, ML+250, y); doc.line(MR-250, y, MR-4, y);
  font(true,7); color(C.negro); T((o.elaboro||E.nombre)+'   ', ML+127, y+10, {align:'center'});
  font(false,7); color([90,90,90]); T('ENERGYA · Elaboró', ML+127, y+19, {align:'center'});
  font(false,7); color(C.negro); T('Nombre y firma', MR-127, y+10, {align:'center'}); color([90,90,90]); T('Cliente — Acepta de conformidad', MR-127, y+19, {align:'center'});
  if(p.firmaCliente){ try{ doc.addImage(p.firmaCliente, 'PNG', MR-200, y-42, 140, 40); }catch(e){} }

  /* ── pie en todas las hojas ── */
  const n = doc.getNumberOfPages();
  for(let i=1;i<=n;i++){ doc.setPage(i); font(false,6.4); color(C.grisC);
    T(`ENERGYA · ${E.nombre} · Tel. ${E.tel}`, ML, 772); T(`Presupuesto ${p.folio?p.folio+' ':''}· ${fechaLarga(p.fecha||p.ts||Date.now())}`, W/2, 772, {align:'center'}); T(`Página ${i} / ${n}`, MR, 772, {align:'right'}); }
  return doc;
}

function notasAuto(p, calc, secs){
  const N=[]; const L = calc.lineas.map(x=>x.L);
  secs.forEach(s=>{ if(s.subs.length>1) N.push(`**Partida ${s.letra}:** el **${s.letra}.1 es trabajo nuestro** y el **${s.letra}.2 es equipo que se entrega al cliente**. Se presentan por separado para que quede clara la diferencia entre lo que se ejecuta y lo que se suministra.`); });
  const alto = calc.lineas.filter(x=>x.L.tipo!=='equipo' && +(x.L.params||{}).altura>4.5);
  if(alto.length) N.push(`**Trabajos en altura:** ${alto.length===1?'el concepto '+alto[0].num+'° incluye':'los conceptos '+alto.map(x=>x.num+'°').join(', ')+' incluyen'} andamio y maniobras. Si en sitio se requiere plataforma de elevación, se informa antes de ejecutarlo.`);
  if(L.some(x=>x.tipo==='equipo')) N.push('**Precios del equipo:** son **firmes durante la vigencia** de esta cotización; el riesgo por tipo de cambio y por revisión de lista del proveedor lo absorbe ENERGYA dentro de ese plazo. Quedan sujetos a **existencia** al momento del pedido: si el proveedor reporta faltante o descontinuación, se propone un modelo **equivalente o superior** antes de comprar, sin costo adicional para el cliente.');
  const cams = calc.lineas.filter(x=>/^eq-(bala|turret|ptz)/.test(x.L.cat)); const nCam = cams.reduce((s,x)=>s+(+x.L.cant),0);
  const nvr = calc.lineas.find(x=>/^eq-nvr/.test(x.L.cat));
  if(nCam && nvr){ const marcas = new Set([...cams, nvr].map(x=>x.L.marca)); if(marcas.size===1) N.push(`**Una sola marca:** el grabador y las ${nCam} cámaras son **${[...marcas][0]}**, de la misma línea, para que operen bajo la misma plataforma, la misma aplicación y una sola garantía.`); }
  if(nCam){ const tipos = cams.map(x=>`${+x.L.cant} ${/bala/.test(x.L.cat)?'bala':/turret/.test(x.L.cat)?'turret':'PTZ'}`).join(' y ');
    let s = `**Cámaras:** son **${nCam} en total** —${tipos}—.`; const ch = nvr && (CATALOGO.find(c=>c.id===nvr.L.cat)||{}).v; if(ch && ch.ch>nCam) s += ` El NVR de ${ch.ch} canales deja **${ch.ch-nCam} puertos libres** para crecimiento futuro.`; N.push(s); }
  const hdd = calc.lineas.find(x=>/^eq-hdd/.test(x.L.cat));
  if(hdd){ const tb=((CATALOGO.find(c=>c.id===hdd.L.cat)||{}).v||{}).tb; N.push(`**Disco duro:** ${tb||''} TB. Los días de grabación dependen de la resolución, los cuadros por segundo y el movimiento en escena. Si se requiere un periodo de retención específico, conviene confirmarlo antes de comprar.`); }
  if(calc.lineas.some(x=>x.L.g==='plomeria')) N.push('**Plomería:** las pruebas de presión y de flujo se hacen en presencia del cliente. Muebles, llaves y calentadores los proporciona el cliente salvo que aparezcan como suministro.');
  if(calc.lineas.some(x=>(x.L.params||{}).canal==='oculta')) N.push('**Canalización oculta:** incluye ranurado y resane básico con mortero; el acabado final (pasta, pintura o azulejo) no está incluido salvo que aparezca como concepto.');
  N.push('**Cantidades:** corresponden al levantamiento realizado y se confirman en la visita previa. Si en sitio resultan mayores, **se informa antes de ejecutarlas**.');
  return N;
}

if(typeof module!=='undefined') module.exports = {construirPDF, notasAuto, TERMINOS_BASE, NO_INCLUYE_BASE, EMISOR_BASE, pdfTxt};
