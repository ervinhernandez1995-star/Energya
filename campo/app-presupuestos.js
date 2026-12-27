/* ══════════════════════════════════════════════════════════════════════════
   ENERGYA Campo · PRESUPUESTOS, ASESOR (IA + jefe) y AJUSTES
   Se carga antes del script principal: aquí sólo se DEFINEN funciones; usan
   los globales de la app ($, DB, S, hoja, toast, ir, encolar…) al llamarse.
   ══════════════════════════════════════════════════════════════════════════ */

const money2 = n => '$' + (Math.round((+n||0)*100)/100).toLocaleString('es-MX',{minimumFractionDigits:2, maximumFractionDigits:2});
const pct = n => (Math.round((+n||0)*1000)/10) + ' %';

/* ══════════ ajustes (coordinador) ══════════ */
const AJ_BASE = { emisor: Object.assign({}, EMISOR_BASE), jefeNombre:'Jefe ENERGYA', jefeTel:'5561840533', zonaDefecto:'z1', cfg:{}, zonas:{}, terminos:null, noIncluye:null };
async function ajustes(){
  const a = (await DB.get('kv','ajustes')) || {};
  const r = Object.assign({}, AJ_BASE, a); r.emisor = Object.assign({}, EMISOR_BASE, a.emisor||{}); r.cfg = Object.assign({}, CFG_BASE, a.cfg||{}); r.zonas = a.zonas||{};
  ZONAS.forEach(z=>{ const b = ZONAS_ORIG[z.id]; const o = r.zonas[z.id]||{}; z.f = o.f!=null ? +o.f : b.f; z.tr = o.tr!=null ? +o.tr : b.tr; });
  return r;
}
const ZONAS_ORIG = Object.fromEntries(ZONAS.map(z=>[z.id,{f:z.f,tr:z.tr}]));
async function catalogoActual(){
  const ov = ((await DB.get('kv','catalogo2'))||{}).items || {};
  return CATALOGO.map(c => ov[c.id] ? Object.assign({}, c, ov[c.id]) : c);
}
const telJefe = aj => '52' + String(aj.jefeTel||'').replace(/\D/g,'').slice(-10);
function waJefe(aj, texto){ window.open('https://wa.me/'+telJefe(aj)+'?text='+encodeURIComponent(texto), '_blank'); }
function llamarJefe(aj){ location.href = 'tel:+'+telJefe(aj); }

/* ══════════ migración de presupuestos de la versión anterior ══════════ */
function migrar(p){
  if(p.v===2) return p;
  const gmap = {'Eléctrico':'electrico','Cámaras':'seguridad','Redes':'redes','Plomería':'plomeria','Acabados':'obra','Servicios':'servicios'};
  p.partidas = (p.partidas||[]).map(x => partidaLibre({g:gmap[x.cat]||'electrico', titulo:x.n, u:x.u||'Pza', cant:x.cant, mat:x.mat||0, hh:(x.mo||0)/190, fijo:(x.mo||0)+(x.mat||0), inc:'Material y mano de obra del concepto.'}));
  p.sinIva = p.iva===false; p.zona = p.zona || zonaDe(p.direccion||'')?.id || 'z1'; p.v = 2; p.notasExtra = p.notas||'';
  return p;
}

/* ══════════ LISTA ══════════ */
async function vistaPresupuestos(m){
  const aj = await ajustes();
  const lista = (await DB.todos('presupuestos')).map(migrar).sort((a,b)=>(b.ts_mod||b.ts)-(a.ts_mod||a.ts));
  m.innerHTML = `<span class="tag">Cotizaciones a clientes</span><h1>Presupuestos</h1>
   <div class="grid2"><button class="btn solid" id="pNuevo"><i class="ph ph-plus"></i>Nuevo</button><button class="btn" id="pPlant">Desde plantilla</button></div>
   <div class="row wrap" style="margin-top:10px"><input class="i grow" id="pBus" placeholder="Buscar cliente o folio…" style="min-height:40px"></div>
   <div id="pLista" style="margin-top:12px"></div>`;
  $('#pNuevo').onclick = ()=>editarPresupuesto();
  $('#pPlant').onclick = ()=>elegirPlantilla();
  const pintar = ()=>{ const q = sinAcentos($('#pBus').value); const l=$('#pLista'); l.innerHTML='';
    const fl = lista.filter(p=>!q || sinAcentos(p.cliente+' '+p.folio+' '+(p.titulo||'')).includes(q));
    if(!fl.length){ l.innerHTML = '<div class="vacio"><i class="ph ph-receipt"></i>'+(lista.length?'Ningún presupuesto coincide con la búsqueda.':'Aún no hay presupuestos. Crea uno nuevo o parte de una plantilla.')+'</div>'; return; }
    fl.forEach(p=>{ const z = ZONAS.find(z=>z.id===p.zona); const c=document.createElement('div'); c.className='card click';
      c.innerHTML=`<div class="row"><div class="grow"><b>${esc(p.folio)} · ${esc(p.cliente||'Sin cliente')}</b>
        <div class="muted">${esc(p.titulo||'')}</div>
        <div class="muted">${new Date(p.ts).toLocaleDateString('es-MX')} · ${p.partidas.length} concepto(s) · ${esc(z?z.n.split(' (')[0]:'')}</div></div>
        <div style="text-align:right"><div><b>${money2(p.total)}</b></div><span class="estado e-${p.estado}">${p.estado}</span></div></div>`;
      c.onclick=()=>editarPresupuesto(p); l.appendChild(c); }); };
  $('#pBus').oninput = pintar; pintar();
}
function elegirPlantilla(){
  const sh = hoja(`<span class="tag">Plantillas</span><h1>Empezar desde plantilla</h1>
    <div class="card click" id="plClin"><b>Clínica · eléctrico + videovigilancia</b><div class="muted">17 conceptos: luminarias, centro de carga, reflectores, NVR HIKVISION, 6 cámaras, disco, UPS, alarma. Total de referencia $95,136.38.</div></div>
    <p class="muted">La plantilla conserva los precios de esa cotización. Cambia el cliente, ajusta cantidades o toca "Recalcular con el motor" para poner precios según la zona.</p>`);
  $('#plClin').onclick = async()=>{ cerrarHoja(); const p = plantillaClinica(); p.titulo += ''; await editarPresupuesto(Object.assign(await nuevoPresupuesto(), p, {cliente:''})); toast('Plantilla cargada: cambia el cliente y revisa cantidades'); };
}

async function nuevoPresupuesto(lev){
  const aj = await ajustes(); const todos = await DB.todos('presupuestos');
  const yy = String(new Date().getFullYear()).slice(2); const max = todos.reduce((m,p)=>{ const k=/EN-(\d\d)(\d{4})/.exec(p.folio||''); return k&&k[1]===yy?Math.max(m,+k[2]):m; },0);
  const dir = lev ? lev.direccion : '';
  return { id:uid('P'), v:2, folio:'EN-'+yy+String(max+1).padStart(4,'0'), ts:Date.now(), fecha:Date.now(), autor:S.yo.usuario, autorNombre:S.yo.nombre,
    cliente:lev?lev.cliente:'', telefono:lev?lev.telefono:'', direccion:dir, lat:lev?lev.lat:null, lng:lev?lev.lng:null,
    zona:(zonaDe(dir)||{}).id || aj.zonaDefecto || 'z1', titulo:'', subtitulo:'', incluyeTxt:'suministro de material y mano de obra',
    partidas:[], descuento:0, sinIva:false, urgente:false, vigencia:15, anticipo:60, notasExtra:'', estado:'borrador', levantamiento:lev?lev.id:null, autorizado:null };
}

/* ══════════ EDITOR ══════════ */
async function editarPresupuesto(p, lev){
  const aj = await ajustes(); const cat = await catalogoActual();
  p = p ? migrar(p) : await nuevoPresupuesto(lev);
  if(lev && !p.partidas.length){ p._sugerencia = [lev.inmueble, (lev.servicios||[]).join(', '), lev.notas].filter(Boolean).join('. '); }
  const m=$('#main'); S.vista='presupuestos'; tabs(); m.innerHTML='';
  let modo = 'texto';           // texto | catalogo | libre
  let interpretado = [];

  const C = ()=>calcular(p, aj.cfg);
  const guardar = async(silencio)=>{ const k=C(); p.subtotal=k.base; p.total=k.total; p.ts_mod=Date.now(); await DB.put('presupuestos',p); encolar('presupuesto',p); if(!silencio) toast('Guardado'); };

  function pintar(){
    const sc = window.scrollY; const k = C(); p.total=k.total;
    const abiertos = [...m.querySelectorAll('details')].map(d=>d.open);
    const z = ZONAS.find(z=>z.id===p.zona)||ZONAS[1];
    const zAuto = zonaDe(p.direccion||'');
    m.innerHTML = `
    <span class="tag">Presupuesto ${esc(p.folio)}</span>
    <h1>${p.cliente?esc(p.cliente):'Nuevo presupuesto'}</h1>

    <details class="card blk" ${p.cliente?'':'open'}><summary><b>1 · Cliente y obra</b><span class="muted">${esc(p.titulo||'sin título')} · ${esc(z.n.split(' (')[0])}</span></summary>
      <label class="f"><span>Cliente / negocio</span><input class="i" id="pCli" value="${esc(p.cliente)}" placeholder="Nombre como irá en el PDF"></label>
      <div class="grid2"><label class="f"><span>Teléfono (WhatsApp)</span><input class="i" id="pTel" inputmode="tel" value="${esc(p.telefono)}"></label>
        <label class="f"><span>Vigencia (días)</span><input class="i" id="pVig" inputmode="numeric" value="${p.vigencia}"></label></div>
      <label class="f"><span>Dirección de la obra</span><textarea class="i" id="pDir" style="min-height:56px" placeholder="Calle, número, colonia, alcaldía o municipio">${esc(p.direccion)}</textarea></label>
      <div class="row wrap" style="gap:8px"><button class="btn sm" id="pGps"><i class="ph ph-map-pin"></i>Usar mi ubicación</button>
      <button class="btn sm" id="pRecibo"><i class="ph ph-receipt"></i>Leer recibo de luz</button><input type="file" id="pReciboF" accept="image/*" capture="environment" hidden></div>
      <label class="f" style="margin-top:12px"><span>Zona de precios ${zAuto?'<em class="ok">· detectada: '+esc(zAuto.n.split(' (')[0])+'</em>':''}</span>
        <select class="i" id="pZona">${ZONAS.map(x=>`<option value="${x.id}" ${x.id===p.zona?'selected':''}>${esc(x.n)} · ×${x.f.toFixed(2)}</option>`).join('')}</select></label>
      <label class="f"><span>Título del trabajo (va en el PDF)</span><input class="i" id="pTit" value="${esc(p.titulo)}" placeholder="ej. Instalación eléctrica y sistema de videovigilancia"></label>
      <label class="f"><span>Áreas / alcance general</span><input class="i" id="pSub" value="${esc(p.subtitulo)}" placeholder="ej. Sala, comedor, cocina y fachada"></label>
      <label class="tgl"><input type="checkbox" id="pUrg" ${p.urgente?'checked':''}><span>Urgente, nocturno o en fin de semana <em class="muted">(+${Math.round((aj.cfg.urgencia-1)*100)} % en mano de obra)</em></span></label>
    </details>

    <div class="card blk">
      <b>2 · Agregar conceptos</b>
      <div class="seg" id="segModo">
        <button data-m="texto" class="${modo==='texto'?'on':''}">Como lo pide</button>
        <button data-m="catalogo" class="${modo==='catalogo'?'on':''}">Catálogo</button>
        <button data-m="libre" class="${modo==='libre'?'on':''}">Libre</button>
      </div>
      <div id="modoCuerpo"></div>
    </div>

    <h2>Conceptos <span class="muted">(${p.partidas.length})</span></h2>
    <div id="pPart">${p.partidas.length?'':'<p class="muted">Todavía no hay conceptos. Escribe arriba lo que pide el cliente, por ejemplo: <em>5 salidas de alumbrado en sala comedor altura 5 metros</em>.</p>'}</div>
    ${p.partidas.length?`<button class="btn sm dim" id="pRecalc" style="margin-top:6px">↻ Recalcular todo con el motor (quita precios fijos)</button>`:''}

    <div class="card blk" style="margin-top:14px">
      <b>3 · Totales</b>
      <div class="tot">
        <div class="r"><span>Subtotal</span><b>${money2(k.sub)}</b></div>
        ${k.minimo?`<div class="r"><span>Ajuste a cobro mínimo</span><b>${money2(k.minimo)}</b></div>`:''}
        <div class="r"><span>Descuento <input class="i mini" id="pDes" inputmode="decimal" value="${p.descuento||0}"> %</span><b>${k.desc?'-'+money2(k.desc):'$0'}</b></div>
        <div class="r"><span><label class="tgl in"><input type="checkbox" id="pIva" ${p.sinIva?'':'checked'}> IVA 16 %</label></span><b>${money2(k.iva)}</b></div>
        <div class="r grande"><span>TOTAL</span><b>${money2(k.total)}</b></div>
      </div>
      ${k.requiereAut && !autorizado() ? `<div class="aviso bad"><b>Este descuento necesita autorización.</b> Pasa de ${aj.cfg.descMax} % o deja a ENERGYA con menos de ${Math.round(aj.cfg.minEmp*100)} % de utilidad (queda en ${pct(k.margenEmp)}).
          <div class="row wrap" style="margin-top:8px"><button class="btn sm" id="autWa">Pedir al jefe por WhatsApp</button><button class="btn sm dim" id="autClave">Tengo la clave del jefe</button></div></div>`:''}
      ${p.autorizado && k.requiereAut ? `<div class="aviso ok">Descuento autorizado por ${esc(p.autorizado.por)}.</div>`:''}
      <details class="reparto"><summary>Cómo se reparte este presupuesto <em class="muted">(no sale en el PDF)</em></summary>
        ${barraReparto(k)}
        <div class="rr"><span>Material (compra)</span><b>${money2(k.R.mat)}</b></div>
        <div class="rr"><span>Mano de obra de la cuadrilla</span><b>${money2(k.R.mo)}</b></div>
        <div class="rr"><span>Fondo de reposición y garantía</span><b>${money2(k.R.fondo)}</b></div>
        <div class="rr"><span>Herramienta, consumibles y traslados (${k.dias} día${k.dias===1?'':'s'})</span><b>${money2(k.R.ind)}</b></div>
        <div class="rr"><span>Utilidad del asociado</span><b>${money2(k.R.uAsoc)}</b></div>
        <div class="rr"><span>Utilidad ENERGYA</span><b>${money2(k.R.uEmp)}</b></div>
        <div class="rr fuerte"><span>Tú recibes (mano de obra + tu utilidad)</span><b class="ok">${money2(k.asociadoRecibe)}</b></div>
        <p class="muted" style="margin-top:6px">Zona: ${esc(z.n)} (×${z.f.toFixed(2)} sobre mano de obra y utilidad; el material no cambia). Margen ENERGYA: ${pct(k.margenEmp)}. ${k.hhTot?'Horas de cuadrilla estimadas: '+(Math.round(k.hhTot*10)/10)+' h.':''}</p>
      </details>
    </div>

    <details class="card blk"><summary><b>4 · Condiciones y notas del PDF</b><span class="muted">anticipo ${p.anticipo} % · vigencia ${p.vigencia} días</span></summary>
      <div class="grid2"><label class="f"><span>Anticipo %</span><input class="i" id="pAnt" inputmode="numeric" value="${p.anticipo}"></label>
       <label class="f"><span>"Incluye" (encabezado)</span><input class="i" id="pInc" value="${esc(p.incluyeTxt)}"></label></div>
      <label class="f"><span>Notas propias (una por línea · usa **negritas**)</span><textarea class="i" id="pNot" placeholder="**Concepto 5°:** se habilita un solo punto de apagado…">${esc(p.notasExtra||'')}</textarea></label>
      <label class="f"><span>"No incluye" (dejar vacío = texto estándar)</span><textarea class="i" id="pNoInc" placeholder="Texto estándar de ENERGYA">${esc(p.noIncluye||'')}</textarea></label>
      <p class="muted">Las notas técnicas (altura, cámaras, disco duro, equipo) y los términos se generan solos según los conceptos.</p>
    </details>

    <div class="row wrap noprint" style="margin-top:8px"><span class="muted">Estado:</span>${['borrador','enviado','aceptado','rechazado'].map(e=>`<button class="btn sm ${p.estado===e?'solid':'dim'}" data-e="${e}">${e}</button>`).join('')}</div>
    <div class="row wrap" style="margin-top:10px">
      <button class="btn dim sm" id="pDup">Duplicar</button>
      <button class="btn dim sm" id="pJefe">Consultar al jefe</button>
      <button class="btn bad sm" id="pBorrar">Eliminar</button>
    </div>

    <div class="barTot">
      <div class="grow"><div class="k">${p.partidas.length} concepto(s) · ${esc(z.n.split(' (')[0])}</div><div class="big">${money2(k.total)}</div></div>
      <button class="btn" id="pGuardar">Guardar</button>
      <button class="btn solid" id="pPdf" ${(k.requiereAut&&!autorizado())||!p.partidas.length?'disabled':''}>PDF ▸</button>
    </div>`;
    if(abiertos.length) m.querySelectorAll('details').forEach((d,i)=>{ if(i<abiertos.length) d.open=abiertos[i]; });
    window.scrollTo(0, sc);
    pintarModo(); pintarPartidas(k);
    // eventos
    const leer = ()=>{ p.cliente=$('#pCli').value.trim(); p.telefono=$('#pTel').value.trim(); p.direccion=$('#pDir').value.trim(); p.vigencia=parseInt($('#pVig').value)||15;
      p.titulo=$('#pTit').value.trim(); p.subtitulo=$('#pSub').value.trim(); p.urgente=$('#pUrg').checked; p.zona=$('#pZona').value;
      p.descuento=Math.min(40,Math.max(0,parseFloat($('#pDes').value)||0)); p.sinIva=!$('#pIva').checked;
      p.anticipo=Math.min(100,Math.max(0,parseInt($('#pAnt').value)||60)); p.incluyeTxt=$('#pInc').value.trim(); p.notasExtra=$('#pNot').value; p.noIncluye=$('#pNoInc').value.trim(); };
    S._leerP = leer;
    ['pCli','pTel','pVig','pTit','pSub','pAnt','pInc','pNot','pNoInc'].forEach(id=>$('#'+id).onchange=leer);
    $('#pDir').onchange = ()=>{ leer(); const z2=zonaDe(p.direccion); if(z2 && z2.id!==p.zona){ p.zona=z2.id; toast('Zona: '+z2.n.split(' (')[0]); } pintar(); };
    ['pZona','pUrg','pDes','pIva'].forEach(id=>$('#'+id).onchange=()=>{ leer(); pintar(); });
    $('#pRecibo').onclick = ()=>$('#pReciboF').click();
    $('#pReciboF').onchange = async e=>{ const f=e.target.files[0]; e.target.value=''; if(f){ leer(); await leerReciboCampo(f, p, async txt=>{ p.notasExtra=(p.notasExtra?p.notasExtra.trim()+'\n':'')+txt; await guardar(true); pintar(); toast('Agregado a las notas del PDF'); }); } };
    $('#pGps').onclick = async()=>{ toast('Buscando ubicación…'); const u=await aquí(); if(!u) return toast('No se pudo leer la ubicación');
      p.lat=u.lat; p.lng=u.lng; const d=await direccionDe(u.lat,u.lng); if(d){ $('#pDir').value=d; } leer(); const z2=zonaDe(p.direccion); if(z2) p.zona=z2.id; pintar(); };
    document.querySelectorAll('#segModo button').forEach(b=>b.onclick=()=>{ leer(); modo=b.dataset.m; pintar(); });
    if($('#pRecalc')) $('#pRecalc').onclick=()=>{ if(!confirm('¿Quitar los precios fijos y calcular todo con el motor según la zona?')) return; p.partidas.forEach(L=>L.fijo=null); pintar(); };
    if($('#autWa')) $('#autWa').onclick=()=>{ leer(); waJefe(aj, `Hola, soy ${S.yo.nombre} (ENERGYA Campo). Pido autorización de descuento:\n\nPresupuesto ${p.folio} · ${p.cliente}\nZona: ${z.n}\nSubtotal: ${money2(k.sub)}\nDescuento solicitado: ${p.descuento} % (${money2(k.desc)})\nTotal con IVA: ${money2(k.total)}\nUtilidad ENERGYA quedaría en ${pct(k.margenEmp)}.\n\n¿Lo autorizas?`); };
    if($('#autClave')) $('#autClave').onclick=async()=>{ const c=prompt('Clave del jefe o contraseña de un coordinador:'); if(!c) return;
      let d={}; try{ const r=await fetch(API_BASE+'/api/campo/autorizar',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+S.yo.token},body:JSON.stringify({clave:c})});
        if(r.status===401) return sesionInvalida(); d=await r.json(); }catch(e){ return toast('Se necesita señal para validar la clave'); }
      if(!d.ok) return toast(d.error||'Clave incorrecta'); p.autorizado={por:d.por, ts:Date.now(), descuento:p.descuento}; await guardar(true); pintar(); toast('Descuento autorizado'); };
    m.querySelectorAll('[data-e]').forEach(b=>b.onclick=async()=>{ leer(); p.estado=b.dataset.e; await guardar(true); pintar(); toast('Estado: '+p.estado); });
    $('#pGuardar').onclick = async()=>{ leer(); if(!p.cliente) return toast('Escribe el nombre del cliente'); await guardar(); };
    $('#pPdf').onclick = async()=>{ leer(); if(!p.cliente) { toast('Escribe el nombre del cliente'); $('#pCli').closest('details').open=true; $('#pCli').focus(); return; } await guardar(true); hojaPDF(p, aj); };
    $('#pDup').onclick = async()=>{ leer(); const n=await nuevoPresupuesto(); const copia=JSON.parse(JSON.stringify(p)); Object.assign(copia,{id:n.id, folio:n.folio, ts:Date.now(), fecha:Date.now(), estado:'borrador', autorizado:null, ts_mod:null}); await DB.put('presupuestos',copia); toast('Duplicado como '+copia.folio); editarPresupuesto(copia); };
    $('#pJefe').onclick = ()=>{ leer(); waJefe(aj, `Hola, soy ${S.yo.nombre}. Tengo una duda con el presupuesto ${p.folio} (${p.cliente||'sin cliente'}, ${z.n}).\nTotal actual: ${money2(k.total)}\nConceptos:\n${k.lineas.map(x=>'• '+x.L.cant+' '+x.L.u+' '+textoPartida(x.L).titulo+' — '+money2(x.imp)).join('\n')}\n\nMi duda: `); };
    $('#pBorrar').onclick = async()=>{ if(!confirm('¿Eliminar este presupuesto del teléfono?')) return; await DB.del('presupuestos',p.id); toast('Eliminado'); ir('presupuestos'); };
  }
  const autorizado = ()=> S.yo.rol==='coordinador' || (p.autorizado && p.autorizado.descuento>=p.descuento);

  function pintarPartidas(k){
    const cont=$('#pPart'); if(!p.partidas.length) return;
    const secs = secciones(k); cont.innerHTML='';
    secs.forEach(s=>{ const h=document.createElement('div'); h.className='secH'; h.innerHTML=`<span>${s.letra}. ${esc(s.titulo)}</span><b>${money2(s.total)}</b>`; cont.appendChild(h);
      s.subs.forEach(sb=>{ if(sb.clave){ const hs=document.createElement('div'); hs.className='subH'; hs.textContent=sb.clave+' '+sb.titulo; cont.appendChild(hs); }
        sb.lineas.forEach(x=>{ const L=x.L; const t=textoPartida(L); const d=document.createElement('div'); d.className='pt';
          d.innerHTML=`<div class="pn">${x.num}</div>
           <div class="grow"><div class="ptT">${esc(t.titulo)}</div><div class="chips">${chips(L)}</div>
             <div class="row" style="margin-top:6px;justify-content:space-between">
               <div class="qty"><button data-a="-">−</button><input inputmode="decimal" value="${+L.cant}"><button data-a="+">+</button><span class="muted">&nbsp;${esc(L.u)}</span></div>
               <div style="text-align:right"><label class="puw" title="Toca para poner tu precio">$<input class="pu ${L.fijo!=null?'fijo':''}" inputmode="decimal" value="${(Math.round(x.pu*100)/100)}"> c/u</label>
                 ${L.fijo!=null?`<button class="lnk" data-r>↺ precio sugerido ${money2(x.puMotor)}</button>`:''}<div><b>${money2(x.imp)}</b></div></div></div></div>`;
          const idx = p.partidas.indexOf(L);
          d.querySelector('[data-a="-"]').onclick=e=>{ e.stopPropagation(); L.cant=Math.max(0,+(L.cant-1).toFixed(2)); if(!L.cant) p.partidas.splice(idx,1); pintar(); };
          d.querySelector('[data-a="+"]').onclick=e=>{ e.stopPropagation(); L.cant=+(+L.cant+1).toFixed(2); pintar(); };
          const pu=d.querySelector('input.pu'); pu.onclick=e=>{ e.stopPropagation(); pu.select(); };
          pu.onchange=e=>{ const v=parseFloat(String(e.target.value).replace(/[$,\s]/g,'')); L.fijo = isNaN(v)||v<=0 ? null : Math.round(v*100)/100; pintar(); toast(L.fijo!=null?'Precio fijado: '+money2(L.fijo)+' c/u':'Precio del motor'); };
          const rs=d.querySelector('[data-r]'); if(rs) rs.onclick=e=>{ e.stopPropagation(); L.fijo=null; pintar(); };
          const inp=d.querySelector('.qty input'); inp.onclick=e=>e.stopPropagation(); inp.onchange=e=>{ L.cant=Math.max(0,parseFloat(e.target.value)||0); if(!L.cant) p.partidas.splice(idx,1); pintar(); };
          d.onclick=()=>editarPartida(L, p, aj, false, ()=>pintar());
          cont.appendChild(d); }); }); });
  }

  /* ── modos para agregar ── */
  function pintarModo(){
    const b=$('#modoCuerpo');
    if(modo==='texto'){
      b.innerHTML = `<p class="muted" style="margin:8px 0">Escribe o dicta lo que pide el cliente. Puedes poner varios conceptos, uno por línea o separados con "y".</p>
        <textarea class="i" id="txIn" placeholder="5 salidas de alumbrado en sala comedor altura 5 metros&#10;3 contactos ocultos en cocina&#10;4 cámaras en estacionamiento a 30 metros del grabador">${esc(p._borrador||p._sugerencia||'')}</textarea>
        <div class="row wrap" style="margin-top:8px"><button class="btn solid" id="txGo"><i class="ph ph-sparkle"></i>Interpretar</button>${('webkitSpeechRecognition' in window||'SpeechRecognition' in window)?'<button class="btn dim" id="txMic">Dictar</button>':''}</div>
        <div id="txRes"></div>`;
      $('#txIn').oninput=e=>{ p._borrador=e.target.value; };
      $('#txGo').onclick=()=>{ interpretado = interpretar($('#txIn').value, cat); pintarInterpretado(); };
      if($('#txMic')) $('#txMic').onclick=()=>dictar(t=>{ $('#txIn').value = ($('#txIn').value?$('#txIn').value+'\n':'')+t; p._borrador=$('#txIn').value; });
      if(interpretado.length) pintarInterpretado();
    } else if(modo==='catalogo'){
      b.innerHTML = `<input class="i" id="ctB" placeholder="Buscar: contacto, reflector, cámara, fuga, tierra…" style="margin-top:8px">
        <div class="row wrap" style="margin:8px 0" id="ctG">${Object.entries(GRUPOS).map(([g,n])=>`<button class="chip" data-g="${g}">${esc(n.split(' ')[0])}</button>`).join('')}</div><div id="ctL" class="catl"></div>`;
      let filtro=''; const pintarC=()=>{ const q=sinAcentos($('#ctB').value); const l=$('#ctL'); l.innerHTML='';
        const items = cat.filter(c=>(!filtro||c.g===filtro) && (!q || sinAcentos(c.n+' '+c.sub+' '+(c.kw||[]).join(' ')+' '+(c.modelo||'')).includes(q)));
        let sub=''; items.slice(0, q||filtro?400:60).forEach(c=>{ if(c.sub!==sub){ sub=c.sub; const h=document.createElement('div'); h.className='subH'; h.textContent=c.sub; l.appendChild(h); }
          const pz = precioRef(c); const d=document.createElement('div'); d.className='cit';
          d.innerHTML=`${c.img&&IMG[c.img]?`<img src="${IMG[c.img]}" alt="">`:''}<div class="grow"><div>${esc(c.n)}</div><div class="muted">por ${esc(c.u)}${c.tipo==='equipo'?' · suministro':''}${c.ref?' · precio de referencia':''}</div></div><b>${money2(pz)}</b>`;
          d.onclick=()=>editarPartida(nuevaPartida(c,1,{}), p, aj, true, ()=>pintar()); l.appendChild(d); });
        if(!items.length) l.innerHTML='<p class="muted">No está en el catálogo. Usa «Libre» o pregúntale al Asesor.</p>'; };
      $('#ctB').oninput=pintarC; b.querySelectorAll('[data-g]').forEach(x=>x.onclick=()=>{ filtro=filtro===x.dataset.g?'':x.dataset.g; b.querySelectorAll('[data-g]').forEach(y=>y.classList.toggle('on',y.dataset.g===filtro)); pintarC(); }); pintarC();
    } else {
      b.innerHTML = `<p class="muted" style="margin:8px 0">Para trabajos fuera de catálogo. Pon tu costo de material y las horas de cuadrilla: el motor agrega fondo, indirectos, utilidades y zona. O fija el precio directo.</p>
        <label class="f"><span>Concepto (título)</span><input class="i" id="lbT" placeholder="ej. Reubicación de medidor y bajada a nuevo tablero"></label>
        <label class="f"><span>Descripción técnica</span><textarea class="i" id="lbD" placeholder="Qué incluye, materiales, pruebas…"></textarea></label>
        <div class="grid2"><label class="f"><span>Cantidad</span><input class="i" id="lbC" inputmode="decimal" value="1"></label>
          <label class="f"><span>Unidad</span><select class="i" id="lbU">${['Pza','Serv','m','m²','Lote','Día','Juego'].map(u=>`<option>${u}</option>`).join('')}</select></label></div>
        <div class="grid2"><label class="f"><span>Sección</span><select class="i" id="lbG">${Object.entries(GRUPOS).map(([g,n])=>`<option value="${g}">${esc(n)}</option>`).join('')}</select></label>
          <label class="f"><span>Tipo</span><select class="i" id="lbTi"><option value="trabajo">Trabajo instalado</option><option value="equipo">Equipo que se entrega</option></select></label></div>
        <div class="grid2"><label class="f"><span>Costo material c/u $</span><input class="i" id="lbM" inputmode="decimal" placeholder="0"></label>
          <label class="f"><span>Horas cuadrilla c/u</span><input class="i" id="lbH" inputmode="decimal" placeholder="0"></label></div>
        <label class="f"><span>…o precio unitario fijo $ (opcional)</span><input class="i" id="lbF" inputmode="decimal" placeholder="Déjalo vacío para que calcule el motor"></label>
        <div id="lbPrev" class="muted"></div>
        <button class="btn solid full" id="lbOk">Agregar concepto</button>`;
      const leerL=()=>partidaLibre({titulo:$('#lbT').value.trim(), desc:$('#lbD').value.trim(), cant:$('#lbC').value, u:$('#lbU').value, g:$('#lbG').value, tipo:$('#lbTi').value,
        mat:parseFloat($('#lbM').value)||0, hh:parseFloat($('#lbH').value)||0, fijo:$('#lbF').value.trim()===''?null:parseFloat($('#lbF').value)});
      const prev=()=>{ const L=leerL(); const k=calcular({...p, partidas:[L], descuento:0}, aj.cfg); $('#lbPrev').innerHTML = L.mat||L.hh||L.fijo!=null ? `Precio sugerido: <b>${money2(k.lineas[0].pu)}</b> c/u · tú recibes ${money2((k.R.mo+k.R.uAsoc)/Math.max(L.cant,1))} c/u` : ''; };
      ['lbM','lbH','lbF','lbC','lbTi'].forEach(id=>$('#'+id).oninput=prev);
      $('#lbOk').onclick=()=>{ const L=leerL(); if(!L.tBase||L.tBase==='Concepto') return toast('Escribe el concepto'); if(!L.mat&&!L.hh&&L.fijo==null) return toast('Pon costo de material, horas o un precio fijo');
        p.partidas.push(L); toast('Agregado'); pintar(); };
    }
  }
  function pintarInterpretado(){
    const r=$('#txRes'); if(!r) return; r.innerHTML='';
    if(!interpretado.length){ r.innerHTML='<p class="muted">Escribe algo primero.</p>'; return; }
    interpretado.forEach((x,i)=>{ const d=document.createElement('div'); d.className='intp'+(x.item?'':' nada');
      if(x.item){ const L=nuevaPartida(x.item, x.cant, x.params, x.area); L.texto = x.original || x.texto; L.modoTexto='propio'; x._L=L; if(x._on===undefined) x._on=true;
        const k=calcular({...p, partidas:[L], descuento:0}, aj.cfg);
        d.innerHTML=`<label class="row" style="align-items:flex-start"><input type="checkbox" ${x._on?'checked':''} data-on>
          <div class="grow"><div class="muted">"${esc(x.texto)}"</div><b>${esc(textoPartida(L).titulo)}</b><div class="chips">${chips(L)}</div>
          <div class="row" style="justify-content:space-between;margin-top:4px"><span>${+L.cant} ${esc(L.u)} × ${money2(k.lineas[0].pu)}</span><b>${money2(k.lineas[0].imp)}</b></div>
          ${x.alternativas.length?`<select class="i mini2" data-alt><option value="">¿Era otro concepto?</option>${x.alternativas.map(a=>`<option value="${a.id}">${esc(a.n)}</option>`).join('')}</select>`:''}
          <button class="btn sm dim" data-ed style="margin-top:6px">Ajustar detalles</button></div></label>`;
        d.querySelector('[data-on]').onchange=e=>{ x._on=e.target.checked; };
        const alt=d.querySelector('[data-alt]'); if(alt) alt.onchange=()=>{ const c=cat.find(c=>c.id===alt.value); if(c){ x.alternativas=[x.item,...x.alternativas.filter(a=>a!==c)]; x.item=c; pintarInterpretado(); } };
        d.querySelector('[data-ed]').onclick=e=>{ e.preventDefault(); editarPartida(L, p, aj, true, ()=>{ x._on=false; pintar(); }); };
      } else {
        d.innerHTML=`<div class="muted">"${esc(x.texto)}"</div><b>No lo encontré en el catálogo.</b>
          <div class="row wrap" style="margin-top:6px"><button class="btn sm" data-lb>Hacer concepto libre</button><button class="btn sm dim" data-ia>Preguntar al Asesor</button><button class="btn sm dim" data-jf>Consultar al jefe</button></div>`;
        d.querySelector('[data-lb]').onclick=()=>{ modo='libre'; pintar(); setTimeout(()=>{ $('#lbT').value = x.texto.replace(/^\d+\s*/,'').replace(/^./,c=>c.toUpperCase()); $('#lbC').value=x.cant||1; },30); };
        d.querySelector('[data-ia]').onclick=()=>{ S._preguntaAsesor = `¿Cómo cotizo y qué incluye este trabajo?: ${x.texto}`; ir('asesor'); };
        d.querySelector('[data-jf]').onclick=()=>waJefe(aj, `Hola, soy ${S.yo.nombre}. Un cliente pide: "${x.texto}". ¿Cómo lo cotizo?`);
      }
      r.appendChild(d); });
    const ok=document.createElement('button'); ok.className='btn solid full'; ok.style.marginTop='8px'; ok.textContent='Agregar seleccionados al presupuesto';
    ok.onclick=()=>{ const n=interpretado.filter(x=>x.item&&x._on); if(!n.length) return toast('Nada seleccionado');
      n.forEach(x=>p.partidas.push(x._L)); interpretado=[]; p._borrador=''; p._sugerencia=''; toast(n.length+' concepto(s) agregado(s)'); pintar(); };
    r.appendChild(ok);
  }
  function precioRef(c){ const L=nuevaPartida(c,1,{}); return calcular({...p, partidas:[L], descuento:0, urgente:false}, aj.cfg).lineas[0].pu; }

  pintar();
}

function chips(L){
  const P=L.params||{}; const c=[];
  if(L.area) c.push(L.area);
  if(+P.altura>0) c.push('↕ '+P.altura+' m');
  if(L.p.includes('c') && P.canal && CANAL[P.canal]) c.push(CANAL[P.canal].n);
  if(L.p.includes('s') && P.sup && SUP[P.sup]) c.push(SUP[P.sup].n);
  if(P.ext && L.p.includes('x')) c.push('Intemperie');
  if(+P.metros>0 && L.p.includes('m')) c.push('+'+P.metros+' m recorrido');
  if(P.clienteMat) c.push('Pieza del cliente');
  if(L.tipo==='equipo') c.push('Suministro');
  if(L.fijo!=null) c.push('Tu precio');
  if(L.ref) c.push('Precio de referencia');
  return c.map(x=>`<span class="chip sm">${esc(x)}</span>`).join('');
}

/* ══════════ hoja de detalle de un concepto ══════════ */
function editarPartida(L0, p, aj, esNuevo, alTerminar){
  const L = JSON.parse(JSON.stringify(L0)); L.params = L.params||{};
  const P = L.params;
  const opts = (k, arr) => `<div class="seg w" data-k="${k}">${arr.map(([v,n])=>`<button data-v="${v}" class="${String(P[k]??'')===String(v)?'on':''}">${esc(n)}</button>`).join('')}</div>`;
  const sh = hoja(`<span class="tag">${esNuevo?'Agregar':'Editar'} concepto</span><h1 style="font-size:15px">${esc(L.n)}</h1>
    <div class="grid2"><label class="f"><span>Cantidad (${esc(L.u)})</span><input class="i" id="eC" inputmode="decimal" value="${+L.cant}"></label>
      <label class="f"><span>Área / ubicación</span><input class="i" id="eA" value="${esc(L.area||'')}" placeholder="ej. sala comedor"></label></div>
    <label class="f"><span>Tu precio por ${esc(L.u)} $ <em class="muted">(vacío = precio sugerido)</em></span>
      <div class="row"><input class="i" id="eF" inputmode="decimal" value="${L.fijo??''}" placeholder="sugerido…"><button class="btn sm dim" id="eFsug" type="button">Usar sugerido</button></div></label>
    ${L.texto?`<label class="f"><span>Texto del concepto en el PDF</span>
      <div class="seg w" id="eModo"><button type="button" data-m="propio" class="${L.modoTexto==='propio'?'on':''}">Mis palabras</button><button type="button" data-m="tecnico" class="${L.modoTexto!=='propio'?'on':''}">Descripción técnica</button></div>
      <input class="i" id="eTx" value="${esc(L.texto)}" style="margin-top:6px" placeholder="Lo que pide el cliente"></label>`:''}
    ${L.p.includes('h')?`<label class="f"><span>Altura de trabajo</span>${opts('altura',[['', 'Normal ≤3 m'],[4,'4 m'],[5,'5 m'],[6,'6 m'],[8,'8 m'],[10,'10 m']])}
       <input class="i" id="eH" inputmode="decimal" placeholder="otra altura en metros" value="${P.altura&&![4,5,6,8,10].includes(+P.altura)?P.altura:''}" style="margin-top:6px"></label>`:''}
    ${L.p.includes('c')?`<label class="f"><span>Canalización</span>${opts('canal', Object.entries(CANAL).map(([k,v])=>[k,v.n]))}</label>`:''}
    ${L.p.includes('s')?`<label class="f"><span>Superficie</span>${opts('sup', [['','—'],...Object.entries(SUP).map(([k,v])=>[k,v.n])])}</label>`:''}
    ${L.p.includes('m')?`<label class="f"><span>Metros extra de recorrido por pieza (desde tablero / grabador)</span><input class="i" id="eM" inputmode="decimal" value="${P.metros||''}" placeholder="0"></label>`:''}
    <div class="row wrap">
      ${L.p.includes('x')?`<label class="tgl"><input type="checkbox" id="eX" ${P.ext?'checked':''}><span>Intemperie / exterior</span></label>`:''}
      ${L.tipo!=='equipo'?`<label class="tgl"><input type="checkbox" id="eCl" ${P.clienteMat?'checked':''}><span>La pieza la pone el cliente</span></label>`:''}
    </div>
    <div id="ePrev" class="prev"></div>
    <details class="card blk" style="margin-top:10px"><summary><b>Avanzado</b><span class="muted">editar textos del PDF a mano, costos, foto</span></summary>
      <label class="f"><span>Título en el PDF</span><input class="i" id="eT" value="${esc(L.tituloEdit||'')}" placeholder="${esc(textoPartida(L).titulo)}"></label>
      <label class="f"><span>Descripción en el PDF (usa **negritas**)</span><textarea class="i" id="eD" placeholder="${esc(textoPartida(L).desc)}">${esc(L.descEdit||'')}</textarea></label>
      <label class="f"><span>Qué material incluye (cuadro de alcance)</span><input class="i" id="eI" value="${esc(L.incEdit||'')}" placeholder="${esc(incluyePartida(L))}"></label>
      ${L.tipo==='equipo'?`<div class="grid2"><label class="f"><span>Marca</span><input class="i" id="eMa" value="${esc(L.marca)}"></label><label class="f"><span>Modelo</span><input class="i" id="eMo" value="${esc(L.modelo)}"></label></div>`:''}
      <div class="grid2"><label class="f"><span>${L.tipo==='equipo'?'Costo proveedor':'Costo material'} c/u $</span><input class="i" id="eMat" inputmode="decimal" value="${L.mat}"></label>
        ${L.tipo!=='equipo'?`<label class="f"><span>Horas cuadrilla c/u</span><input class="i" id="eHH" inputmode="decimal" value="${L.hh}"></label>`:'<span></span>'}</div>
      <label class="btn sm"><i class="ph ph-camera"></i>Foto para el PDF<input type="file" accept="image/*" id="eFoto" hidden></label> <span class="muted" id="eFotoTxt">${L.foto?'con foto':''}</span>
    </details>
    <div class="row wrap" style="margin-top:12px"><button class="btn solid" id="eOk">${esNuevo?'Agregar':'Guardar'}</button>
      ${esNuevo?'':'<button class="btn dim" id="eDup">Duplicar</button><button class="btn bad" id="eDel">Quitar</button>'}</div>`);
  const leer=()=>{ L.cant=Math.max(0,parseFloat($('#eC').value)||0); L.area=$('#eA').value.trim();
    if($('#eH') && $('#eH').value.trim()) P.altura=parseFloat($('#eH').value)||0;
    if($('#eM')) P.metros=parseFloat($('#eM').value)||0; if($('#eX')) P.ext=$('#eX').checked; if($('#eCl')) P.clienteMat=$('#eCl').checked;
    L.tituloEdit=$('#eT').value.trim()||null; L.descEdit=$('#eD').value.trim()||null; L.incEdit=$('#eI').value.trim()||null;
    if($('#eMa')){ L.marca=$('#eMa').value.trim(); L.modelo=$('#eMo').value.trim(); }
    L.mat=parseFloat($('#eMat').value)||0; if($('#eHH')) L.hh=parseFloat($('#eHH').value)||0;
    const fv=parseFloat($('#eF').value.replace(/[$,\s]/g,'')); L.fijo = $('#eF').value.trim()===''||isNaN(fv) ? null : fv;
    if($('#eTx')) L.texto=$('#eTx').value.trim()||L.texto; };
  const prev=()=>{ leer(); const k=calcular({...p, partidas:[L], descuento:0}, aj.cfg); const x=k.lineas[0];
    $('#eF').placeholder = 'sugerido ' + money2(x.puMotor);
    const tp=textoPartida(L);
    $('#ePrev').innerHTML = `<div class="muted" style="margin-bottom:6px">Así sale en el PDF:</div><div style="font-size:12.5px;line-height:1.45;margin-bottom:8px"><b>${esc(tp.titulo)}</b> ${esc(tp.desc).replace(/\*\*/g,'')}</div>
      <div class="row" style="justify-content:space-between"><span>${+L.cant} ${esc(L.u)} × <b>${money2(x.pu)}</b>${L.fijo!=null?' <em class="muted">(tu precio; sugerido '+money2(x.puMotor)+')</em>':''}</span><b class="big" style="font-size:18px">${money2(x.imp)}</b></div>
      <div class="muted">Material ${money2(x.rep.mat)} · Mano de obra ${money2(x.rep.mo)} · Tu utilidad ${money2(x.rep.uAsoc)} · ENERGYA ${money2(x.rep.uEmp)}</div>
      ${L.fijo!=null && L.tipo!=='equipo' && x.rep.uEmp < x.imp*aj.cfg.minEmp ? '<div class="aviso bad">Con este precio fijo la utilidad de ENERGYA queda muy baja.</div>':''}`; };
  sh.querySelectorAll('.seg.w').forEach(sg=>sg.querySelectorAll('button').forEach(b=>b.onclick=e=>{ e.preventDefault(); const k=sg.dataset.k; P[k]= b.dataset.v===''?null:(k==='altura'?+b.dataset.v:b.dataset.v);
    if(k==='altura' && $('#eH')) $('#eH').value=''; sg.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b)); prev(); }));
  sh.querySelectorAll('input,textarea,select').forEach(x=>x.addEventListener('input',prev));
  $('#eFsug').onclick=()=>{ $('#eF').value=''; prev(); };
  if($('#eModo')) $('#eModo').querySelectorAll('button').forEach(b=>b.onclick=e=>{ e.preventDefault(); L.modoTexto=b.dataset.m; $('#eModo').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b)); prev(); });
  $('#eFoto').onchange=async e=>{ const f=e.target.files[0]; if(!f) return; L.foto=await comprimir(f, 400); $('#eFotoTxt').textContent='con foto'; };
  $('#eOk').onclick=()=>{ leer(); if(!L.cant) return toast('Cantidad en cero');
    if(esNuevo) p.partidas.push(L); else Object.assign(L0, L); cerrarHoja(); toast(esNuevo?'Agregado':'Actualizado'); alTerminar&&alTerminar(); };
  if($('#eDup')) $('#eDup').onclick=()=>{ leer(); const c=JSON.parse(JSON.stringify(L)); c.uid=uid('L'); p.partidas.splice(p.partidas.indexOf(L0)+1,0,c); cerrarHoja(); alTerminar&&alTerminar(); };
  if($('#eDel')) $('#eDel').onclick=()=>{ p.partidas.splice(p.partidas.indexOf(L0),1); cerrarHoja(); alTerminar&&alTerminar(); };
  prev();
}

function barraReparto(k){
  const t = k.base || 1; const seg = [['mat','Material','#5b6366'],['mo','Mano de obra','#c4eef7'],['fondo','Fondo','#ffd479'],['ind','Indirectos','#8a9396'],['uAsoc','Asociado','#7ee2a8'],['uEmp','ENERGYA','#ffffff']];
  return `<div class="rbar">${seg.map(([k2,n,c])=>{ const v=Math.max(0,k.R[k2]); return v>0?`<i style="width:${(v/t*100).toFixed(1)}%;background:${c}" title="${n}"></i>`:''; }).join('')}</div>
    <div class="rleg">${seg.map(([k2,n,c])=>`<span><i style="background:${c}"></i>${n} ${Math.round(Math.max(0,k.R[k2])/t*100)}%</span>`).join('')}</div>`;
}

function dictar(ok){
  const R = window.SpeechRecognition || window.webkitSpeechRecognition; if(!R) return toast('Este teléfono no permite dictado');
  const r = new R(); r.lang='es-MX'; r.interimResults=false; r.maxAlternatives=1;
  r.onresult = e=>ok(e.results[0][0].transcript); r.onerror = e=>toast('No se pudo dictar: '+e.error); r.onstart=()=>toast('Te escucho…'); r.start();
}

/* ══════════ PDF: generar, compartir, descargar ══════════ */
async function hojaPDF(p, aj){
  if(!window.jspdf){ toast('Cargando el generador de PDF…'); await cargarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js').catch(()=>{});
    if(!window.jspdf) return toast('Se necesita señal una vez para cargar el generador de PDF'); }
  const k = calcular(p, aj.cfg);
  let doc; try{ doc = construirPDF(p, k, {emisor:aj.emisor, terminos:aj.terminos||undefined, noIncluye:aj.noIncluye||undefined, elaboro:p.autorNombre||S.yo.nombre}); }
  catch(e){ console.error(e); return toast('No se pudo armar el PDF: '+e.message); }
  const nombre = ('Presupuesto ENERGYA '+p.folio+' '+(p.cliente||'')).replace(/[^\p{L}\p{N} ._-]/gu,'').replace(/\s+/g,' ').trim()+'.pdf';
  const blob = doc.output('blob'); const url = URL.createObjectURL(blob);
  const archivo = new File([blob], nombre, {type:'application/pdf'});
  const puedeCompartir = navigator.canShare && navigator.canShare({files:[archivo]});
  const msj = `Hola${p.cliente?' '+p.cliente.split(' ')[0]:''}, le comparto el presupuesto ${p.folio} de ENERGYA por ${money2(k.total)}${p.sinIva?'':' con IVA incluido'}. Vigencia de ${p.vigencia} días. Quedo a sus órdenes para cualquier duda. — ${S.yo.nombre}, ENERGYA`;
  const sh = hoja(`<span class="tag">PDF listo</span><h1>${esc(p.folio)}</h1>
    <div class="card"><div class="row"><div class="grow"><b>${esc(nombre)}</b><div class="muted">${doc.getNumberOfPages()} página(s) · ${Math.round(blob.size/1024)} KB · plantilla oficial con marca de agua</div></div><div class="big" style="font-size:18px">${money2(k.total)}</div></div></div>
    ${puedeCompartir?'<button class="btn solid full" id="pfSh">Compartir PDF (WhatsApp, correo…)</button>':''}
    <button class="btn full" id="pfWa" style="margin-top:8px">Enviar por WhatsApp al cliente</button>
    <div class="grid2" style="margin-top:8px"><a class="btn dim" href="${url}" download="${esc(nombre)}" id="pfDl">Descargar</a><a class="btn dim" href="${url}" target="_blank">Abrir</a></div>
    <p class="muted" style="margin-top:10px">${puedeCompartir?'"Compartir" adjunta el PDF directo en WhatsApp.':'Este navegador no adjunta archivos: se descarga el PDF y se abre WhatsApp con el mensaje; adjúntalo desde Descargas.'}</p>`);
  const marcarEnviado = async()=>{ if(p.estado==='borrador'){ p.estado='enviado'; p.ts_mod=Date.now(); await DB.put('presupuestos',p); encolar('presupuesto',p); } };
  if($('#pfSh')) $('#pfSh').onclick = async()=>{ try{ await navigator.share({files:[archivo], title:nombre, text:msj}); await marcarEnviado(); toast('Compartido'); }catch(e){ if(e.name!=='AbortError') toast('No se pudo compartir'); } };
  $('#pfWa').onclick = async()=>{ const tel=(p.telefono||'').replace(/\D/g,'');
    if(puedeCompartir){ try{ await navigator.share({files:[archivo], text:msj}); await marcarEnviado(); return; }catch(e){ if(e.name==='AbortError') return; } }
    $('#pfDl').click(); window.open((tel?`https://wa.me/52${tel.slice(-10)}`:'https://wa.me/')+'?text='+encodeURIComponent(msj),'_blank'); await marcarEnviado(); };
}
function cargarScript(src){ return new Promise((ok,err)=>{ const s=document.createElement('script'); s.src=src; s.onload=ok; s.onerror=err; document.head.appendChild(s); }); }

/* ══════════ ASESOR: IA + jefe ══════════ */
async function vistaAsesor(m){
  const aj = await ajustes();
  const hist = ((await DB.get('kv','asesor'))||{}).lista || [];
  m.innerHTML = `<span class="tag">Asesor</span><h1>¿Dudas en obra?</h1>
    <div class="grid2"><button class="btn ok" id="asWa"><i class="ph ph-whatsapp-logo"></i>WhatsApp al jefe</button><button class="btn" id="asTel"><i class="ph ph-phone"></i>Llamar al jefe</button></div>
    <p class="muted" style="margin:8px 0 12px">Pregúntale primero a la IA (técnica, precios, normas). Si no queda claro, o es un descuento, un cambio de alcance o algo de seguridad, consulta a ${esc(aj.jefeNombre)}.</p>
    <div id="chat" class="chat"></div>
    <div class="row wrap" id="sugs" style="margin:8px 0">${['¿Qué calibre uso para un minisplit de 1.5 toneladas a 20 m?','¿Cuánto cobro por 5 contactos ocultos en Polanco?','¿Cómo mido una tierra física y qué valor es bueno?','El cliente pide 15 % de descuento'].map(s=>`<button class="chip">${esc(s)}</button>`).join('')}</div>
    <div class="chatIn"><textarea class="i" id="asIn" rows="1" placeholder="Escribe tu duda…"></textarea>${('webkitSpeechRecognition' in window||'SpeechRecognition' in window)?'<button class="btn dim" id="asMic" aria-label="Dictar">Dictar</button>':''}<button class="btn solid" id="asGo">Enviar</button></div>
    <button class="btn dim sm" id="asLimpiar" style="margin-top:10px">Borrar conversación</button>`;
  const chat=$('#chat');
  const burbuja=(quien, html, extra)=>{ const d=document.createElement('div'); d.className='msg '+quien; d.innerHTML=html; if(extra) d.appendChild(extra); chat.appendChild(d); d.scrollIntoView({block:'end', behavior:'smooth'}); return d; };
  const enlaces = t => esc(t).replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>').replace(/(https?:\/\/[^\s<]+)/g,'<a href="$1" target="_blank">$1</a>').replace(/\n/g,'<br>');
  const botonesJefe = (pregunta, respuesta)=>{ const r=document.createElement('div'); r.className='row wrap'; r.style.marginTop='8px';
    r.innerHTML=`<button class="btn sm ok">¿No quedó claro? WhatsApp al jefe</button><button class="btn sm dim">Llamar</button>`;
    r.children[0].onclick=()=>waJefe(aj, `Hola, soy ${S.yo.nombre} (ENERGYA Campo). Tengo una duda:\n\n"${pregunta}"${respuesta?'\n\nLa IA me dijo: '+respuesta.slice(0,500):''}\n\n¿Me ayudas?`);
    r.children[1].onclick=()=>llamarJefe(aj); return r; };
  hist.slice(-30).forEach(h=>burbuja(h.q?'yo':'ia', h.q?enlaces(h.q):enlaces(h.a)+(h.via?`<div class="via">${esc(h.via)}</div>`:'')));
  if(!hist.length) burbuja('ia', 'Hola, soy el asesor de ENERGYA. Puedo ayudarte con cálculos, materiales, normas y precios del catálogo según la zona. ¿Qué necesitas?');
  const guardarH = async(e)=>{ hist.push(e); await DB.put('kv',{id:'asesor', lista:hist.slice(-40)}); };
  async function enviar(q){
    q=q.trim(); if(!q) return; $('#asIn').value=''; burbuja('yo', enlaces(q)); await guardarH({q, ts:Date.now()});
    const n = sinAcentos(q);
    // 1) precio con el motor local (funciona sin señal)
    if(/cuanto|precio|cobr|cotiz|presupuest|vale|cuesta/.test(n)){
      const it = interpretar(q, await catalogoActual()).filter(x=>x.item);
      if(it.length){ const zona = zonaDe(q) || ZONAS.find(z=>z.id===aj.zonaDefecto) || ZONAS[1];
        const ps = {zona:zona.id, partidas: it.map(x=>nuevaPartida(x.item, x.cant, x.params, x.area)), descuento:0};
        const k = calcular(ps, aj.cfg);
        const txt = `**Precio del motor ENERGYA · ${zona.n}**\n` + k.lineas.map(x=>`• ${+x.L.cant} ${x.L.u} — ${textoPartida(x.L).titulo} → ${money2(x.pu)} c/u = **${money2(x.imp)}**`).join('\n') +
          `\nSubtotal ${money2(k.sub)}${k.minimo?' (+ ajuste a cobro mínimo '+money2(k.minimo)+')':''} · IVA ${money2(k.iva)} · **Total ${money2(k.total)}**\nTú recibirías ${money2(k.asociadoRecibe)} (mano de obra + utilidad).`;
        const ex=document.createElement('div'); ex.className='row wrap'; ex.style.marginTop='8px'; ex.innerHTML='<button class="btn sm solid">Armar presupuesto con esto</button>';
        ex.children[0].onclick=async()=>{ const np=await nuevoPresupuesto(); np.zona=zona.id; np.partidas=ps.partidas; editarPresupuesto(np); };
        burbuja('ia', enlaces(txt)+'<div class="via">motor de precios · sin IVA por concepto</div>', ex); await guardarH({a:txt, via:'motor de precios', ts:Date.now()});
        if(!/descuento|rebaja|como|porque|por que|norma|calibre/.test(n)) return;
      }
    }
    // 2) descuentos y autorizaciones: regla clara + jefe
    if(/descuento|rebaja|mas barato|regatea|autoriz/.test(n)){
      const txt = `Puedes dar hasta **${aj.cfg.descMax} %** de descuento sin pedir permiso, siempre que ENERGYA conserve al menos **${Math.round(aj.cfg.minEmp*100)} %** de utilidad (la app lo revisa sola). Más que eso lo autoriza el jefe: el botón aparece en el presupuesto. Tip: antes de bajar precio, ofrece quitar un concepto o que el cliente compre la pieza principal.`;
      burbuja('ia', enlaces(txt)+'<div class="via">reglas de ENERGYA</div>', botonesJefe(q)); await guardarH({a:txt, via:'reglas de ENERGYA', ts:Date.now()});
      return;
    }
    // 3) IA del Mando
    const pensando = burbuja('ia', '<span class="volt-txt">Consultando a la IA…</span>');
    const ctrl = new AbortController(); const to = setTimeout(()=>ctrl.abort(), 45000);
    try{
      const historial = hist.slice(-8).map(h=>h.q?{role:'user',content:h.q}:{role:'assistant',content:h.a});
      const r = await fetch(API_BASE+'/api/v1/assistant/ia', {method:'POST', headers:{'Content-Type':'application/json'}, signal:ctrl.signal,
        body: JSON.stringify({message:`[Consulta interna de un asociado de campo de ENERGYA, NO es cliente: responde como colega técnico experto, directo, con datos concretos (calibres, normas NOM-001-SEDE, materiales, pasos). Si no estás seguro, dilo y sugiere consultar al jefe.]\n${q}`, history:historial})});
      clearTimeout(to); const d = await r.json(); const a = (d.respuesta||'').trim(); if(!a) throw new Error('vacía');
      pensando.remove();
      const dudosa = d.via!=='llm' || /no estoy segur|no tengo|consult|depende/i.test(a);
      burbuja('ia', enlaces(a)+`<div class="via">${esc(d.via==='llm'?'IA ENERGYA':'respuesta rápida')}</div>`, botonesJefe(q, a)).classList.toggle('dudosa', dudosa);
      await guardarH({a, via:d.via==='llm'?'IA ENERGYA':'respuesta rápida', ts:Date.now()});
    }catch(e){
      clearTimeout(to); pensando.remove();
      burbuja('ia', 'La IA no respondió ahora (sin señal o los agentes están en reposo fuera del horario de 9 a 6). Mejor consúltalo directo:', botonesJefe(q));
    }
  }
  $('#asGo').onclick=()=>enviar($('#asIn').value);
  $('#asIn').onkeydown=e=>{ if(e.key==='Enter' && !e.shiftKey){ e.preventDefault(); enviar($('#asIn').value); } };
  $('#sugs').querySelectorAll('.chip').forEach(c=>c.onclick=()=>enviar(c.textContent));
  $('#asWa').onclick=()=>waJefe(aj, `Hola, soy ${S.yo.nombre} (ENERGYA Campo). `);
  $('#asTel').onclick=()=>llamarJefe(aj);
  if($('#asMic')) $('#asMic').onclick=()=>dictar(t=>{ $('#asIn').value=t; });
  $('#asLimpiar').onclick=async()=>{ await DB.put('kv',{id:'asesor',lista:[]}); ir('asesor'); };
  if(S._preguntaAsesor){ const q=S._preguntaAsesor; S._preguntaAsesor=null; enviar(q); }
}

/* ══════════ AJUSTES (coordinador) ══════════ */
async function editarAjustes(){
  const aj = await ajustes(); const c = aj.cfg;
  const num = (id, v, lbl, suf) => `<label class="f"><span>${lbl}</span><div class="row"><input class="i" id="${id}" inputmode="decimal" value="${v}">${suf?`<span class="muted">${suf}</span>`:''}</div></label>`;
  const sh = hoja(`<span class="tag">Coordinación</span><h1>Ajustes de precios y PDF</h1>
    <h2>Emisor del presupuesto (encabezado del PDF)</h2>
    <label class="f"><span>Nombre</span><input class="i" id="aN" value="${esc(aj.emisor.nombre)}"></label>
    <div class="grid2"><label class="f"><span>RFC</span><input class="i" id="aR" value="${esc(aj.emisor.rfc)}"></label><label class="f"><span>Teléfono</span><input class="i" id="aT" value="${esc(aj.emisor.tel)}"></label></div>
    <label class="f"><span>Web</span><input class="i" id="aW" value="${esc(aj.emisor.web)}"></label>
    <h2>Jefe / asesor que responde dudas</h2>
    <div class="grid2"><label class="f"><span>Nombre</span><input class="i" id="aJN" value="${esc(aj.jefeNombre)}"></label><label class="f"><span>WhatsApp (10 dígitos)</span><input class="i" id="aJT" inputmode="tel" value="${esc(aj.jefeTel)}"></label></div>
    <h2>Costos y márgenes</h2>
    <div class="grid2">${num('cT',c.tarifaHH,'Costo hora de cuadrilla','$/h')}${num('cMin',c.minimoServicio,'Cobro mínimo por visita','$')}</div>
    <div class="grid2">${num('cFM',c.fondoMat*100,'Fondo reposición material','%')}${num('cFO',c.fondoMO*100,'Fondo garantía mano de obra','%')}</div>
    <div class="grid2">${num('cI',c.indirectos*100,'Indirectos (herramienta, consumibles)','%')}${num('cU',(c.urgencia-1)*100,'Recargo urgente/nocturno','%')}</div>
    <div class="grid2">${num('cUA',c.uAsoc*100,'Utilidad asociado (trabajos)','% del precio')}${num('cUE',c.uEmp*100,'Utilidad ENERGYA (trabajos)','% del precio')}</div>
    <div class="grid2">${num('cEA',c.eqAsoc*100,'Utilidad asociado (equipo)','%')}${num('cEE',c.eqEmp*100,'Utilidad ENERGYA (equipo)','%')}</div>
    <div class="grid2">${num('cDM',c.descMax,'Descuento sin autorización','%')}${num('cME',c.minEmp*100,'Utilidad mínima ENERGYA','%')}</div>
    <h2>Zonas</h2><div id="aZ">${ZONAS.map(z=>`<div class="item"><div><b style="font-size:12.5px">${esc(z.n)}</b></div><div class="row"><span class="muted">×</span><input class="i mini" data-zf="${z.id}" value="${z.f}"><span class="muted">tras.$</span><input class="i mini" data-zt="${z.id}" value="${z.tr}"></div></div>`).join('')}</div>
    <h2>Términos y condiciones (uno por línea)</h2><textarea class="i" id="aTer" style="min-height:180px">${esc((aj.terminos||TERMINOS_BASE).join('\n'))}</textarea>
    <p class="muted">Variables: {vigencia} {anticipo} {resto}. Usa **negritas**.</p>
    <h2>"No incluye" estándar</h2><textarea class="i" id="aNo">${esc(aj.noIncluye||NO_INCLUYE_BASE)}</textarea>
    <div class="row wrap" style="margin-top:14px"><button class="btn solid" id="aOk">Guardar ajustes</button><button class="btn dim" id="aRes">Restaurar valores de fábrica</button></div>`);
  const v = id => parseFloat($('#'+id).value);
  $('#aOk').onclick = async()=>{
    const n = { id:'ajustes', emisor:{nombre:$('#aN').value.trim(), rfc:$('#aR').value.trim(), tel:$('#aT').value.trim(), web:$('#aW').value.trim(), lema:EMISOR_BASE.lema},
      jefeNombre:$('#aJN').value.trim()||'Jefe ENERGYA', jefeTel:$('#aJT').value.replace(/\D/g,''), zonaDefecto:aj.zonaDefecto,
      cfg:{ tarifaHH:v('cT'), minimoServicio:v('cMin'), fondoMat:v('cFM')/100, fondoMO:v('cFO')/100, indirectos:v('cI')/100, urgencia:1+v('cU')/100,
            uAsoc:v('cUA')/100, uEmp:v('cUE')/100, eqAsoc:v('cEA')/100, eqEmp:v('cEE')/100, descMax:v('cDM'), minEmp:v('cME')/100 },
      zonas:Object.fromEntries(ZONAS.map(z=>[z.id,{f:parseFloat(sh.querySelector(`[data-zf="${z.id}"]`).value)||z.f, tr:parseFloat(sh.querySelector(`[data-zt="${z.id}"]`).value)||0}])),
      terminos:$('#aTer').value.split('\n').map(s=>s.trim()).filter(Boolean), noIncluye:$('#aNo').value.trim() };
    if(n.cfg.uAsoc+n.cfg.uEmp>=0.9 || Object.values(n.cfg).some(x=>isNaN(x))) return toast('Revisa los números');
    await DB.put('kv', n); encolar('catalogo', {ajustes:n}); cerrarHoja(); toast('Ajustes guardados'); };
  $('#aRes').onclick = async()=>{ if(!confirm('¿Volver a los valores de fábrica?')) return; await DB.del('kv','ajustes'); cerrarHoja(); toast('Valores de fábrica restaurados'); };
}

async function editarCatalogo(){
  const ov = ((await DB.get('kv','catalogo2'))||{}).items || {};
  const sh = hoja(`<span class="tag">Coordinación</span><h1>Catálogo de costos</h1>
    <p class="muted">Costo de material (lo que nos cuesta comprarlo) y horas de cuadrilla por unidad. El precio al cliente lo calcula el motor con fondo, indirectos, utilidades y zona.</p>
    <input class="i" id="ccB" placeholder="Buscar…" style="margin:8px 0"><div id="cc"></div>
    <div class="row" style="margin-top:12px"><button class="btn solid" id="ccG">Guardar</button><button class="btn dim" id="ccR">Restaurar costos de fábrica</button></div>`);
  const pintar=()=>{ const q=sinAcentos($('#ccB').value); let sub='';
    $('#cc').innerHTML = CATALOGO.filter(c=>!q||sinAcentos(c.n+' '+c.sub).includes(q)).map(c=>{ const o=ov[c.id]||{}; const h = c.sub!==sub ? `<div class="subH">${esc(c.sub)}</div>` : ''; sub=c.sub;
      return h+`<div class="item"><div><b style="font-size:12px">${esc(c.n)}</b><div class="muted">${esc(c.u)}</div></div><div class="row">
        <input class="i mini" data-id="${c.id}" data-k="mat" value="${o.mat??c.mat}" title="Material $">${c.tipo==='equipo'?'':`<input class="i mini" data-id="${c.id}" data-k="hh" value="${o.hh??c.hh}" title="Horas">`}</div></div>`; }).join('');
    $('#cc').querySelectorAll('input').forEach(x=>x.onchange=()=>{ const c=CATALOGO.find(c=>c.id===x.dataset.id); const val=parseFloat(x.value);
      ov[c.id]=ov[c.id]||{}; if(isNaN(val)||val===c[x.dataset.k]) delete ov[c.id][x.dataset.k]; else ov[c.id][x.dataset.k]=val; if(!Object.keys(ov[c.id]).length) delete ov[c.id]; }); };
  $('#ccB').oninput=pintar; pintar();
  $('#ccG').onclick=async()=>{ await DB.put('kv',{id:'catalogo2', items:ov}); encolar('catalogo',{costos:ov}); cerrarHoja(); toast('Catálogo guardado'); };
  $('#ccR').onclick=async()=>{ await DB.del('kv','catalogo2'); cerrarHoja(); toast('Costos de fábrica restaurados'); };
}

function comoSeCalcula(){
  hoja(`<span class="tag">Precios</span><h1>Cómo calcula la app</h1>
   <div class="card"><b>1. Costo directo</b><p class="muted">Material + horas de cuadrilla. Se ajusta por altura (andamio arriba de 4.5 m), tipo de canalización (galvanizado, oculta, canaleta…), superficie (concreto cuesta más), intemperie y metros extra de recorrido.</p></div>
   <div class="card"><b>2. Fondo de reposición y garantía</b><p class="muted">Un porcentaje se aparta para reponer material que se daña y para regresar por garantía sin perder dinero.</p></div>
   <div class="card"><b>3. Indirectos y traslados</b><p class="muted">Herramienta, consumibles y el costo de llegar a la zona por cada día de trabajo.</p></div>
   <div class="card"><b>4. Utilidades</b><p class="muted">Se calculan como margen sobre el precio final: una parte para ti y otra para ENERGYA.</p></div>
   <div class="card"><b>5. Zona</b><p class="muted">En zonas premium (Polanco, Lomas, Pedregal, Santa Fe) sube la mano de obra y la utilidad; el material cuesta igual en todos lados.</p></div>
   <div class="card"><b>6. IVA 16 %</b><p class="muted">Se suma al final y va desglosado en el PDF.</p></div>`);
}

/* vistas que se registran en la app */
const VISTAS_EXTRA = { presupuestos: vistaPresupuestos, asesor: vistaAsesor };


/* v38 · recibo de luz del cliente leído en sitio (mismo motor que la app Mi ENERGYA) */
async function leerReciboCampo(file, p, agregar){
  toast('Daniela está leyendo el recibo…');
  let d;
  try{ const img=await new Promise(ok=>{ const im=new Image(); im.onload=()=>{ const k=Math.min(1,1700/Math.max(im.width,im.height)); const c=document.createElement('canvas');
      c.width=im.width*k; c.height=im.height*k; c.getContext('2d').drawImage(im,0,0,c.width,c.height); URL.revokeObjectURL(im.src); ok(c.toDataURL('image/jpeg',.82)); }; im.src=URL.createObjectURL(file); });
    const r=await fetch(API_BASE+'/api/campo/recibo',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+S.yo.token},body:JSON.stringify({imagen:img,cliente:p.cliente||'',telefono:p.telefono||''})});
    if(r.status===401) return sesionInvalida(); d=await r.json(); }
  catch(e){ return toast('Sin señal: no se pudo leer el recibo'); }
  if(!d.ok) return toast(d.error||'No se pudo leer el recibo');
  const g=d.diag||{}, ops=g.oportunidades||[];
  const nota=['**Recibo de luz del cliente:** '+(g.titular||'')+'.',
    g.mensual_kwh?`Consumo aprox. ${g.mensual_kwh} kWh/mes`+(g.precio_kwh?`, $${g.precio_kwh.toFixed(2)} por kWh`:'')+(g.tarifa?`, tarifa ${g.tarifa}`:'')+'.':'',
    g.limite_dac&&g.promedio12_kwh?`Promedio ${g.promedio12_kwh} kWh/mes frente al límite DAC de ${g.limite_dac}.`:'',
    ...ops.slice(0,2).map(o=>`**${o.titulo}:** ${o.detalle}`+(o.pesos_periodo?` Ahorro estimado hasta $${o.pesos_periodo.toLocaleString('es-MX')} por recibo.`:'')),
    '**Recomendación:** estudio con analizador de corrientes para medir el consumo real por circuito y confirmar estos ahorros con datos.'].filter(Boolean).join('\n');
  const sh=hoja(`<span class="tag">Recibo leído</span><h1>${esc(g.titular||'Recibo de luz')}</h1>
    <div class="row wrap" style="gap:8px;margin-top:10px">${g.mensual_kwh?`<span class="pill">${g.mensual_kwh} kWh/mes</span>`:''}${g.precio_kwh?`<span class="pill">$${g.precio_kwh.toFixed(2)} por kWh</span>`:''}${g.importe?`<span class="pill">$${Math.round(g.importe).toLocaleString('es-MX')} este recibo</span>`:''}${g.pct_dac!=null?`<span class="pill">${g.pct_dac}% del límite DAC</span>`:''}</div>
    <p style="margin-top:14px;color:var(--fg2)">${esc(d.propuesta||'')}</p>
    ${ops.map(o=>`<div class="card" style="margin-top:10px"><b>${esc(o.titulo)}</b><p class="muted" style="margin-top:4px">${esc(o.detalle)}</p></div>`).join('')}
    <div class="card" style="margin-top:10px;border-color:var(--acc,#34d17f)"><b><i class="ph ph-gauge"></i> Ofrece el estudio con analizador</b><p class="muted" style="margin-top:4px">El recibo dice cuánto paga; el analizador dice por qué. Se conecta al tablero sin cortar la luz y mide el consumo real por circuito durante horas o días. Así cada recomendación lleva datos.</p></div>
    <p class="muted" style="margin-top:12px;font-size:12px">Lectura automática; confirma con el cliente. La foto no se guarda.</p>
    <button class="btn solid full" id="rcAdd" style="margin-top:14px"><i class="ph ph-plus"></i>Agregar a las notas del PDF</button>`);
  sh.querySelector('#rcAdd').onclick=async()=>{ cerrarHoja(); await agregar(nota); };
}
