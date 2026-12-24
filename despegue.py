"""
despegue.py — v43 · DESPEGUE POR ETAPAS (modo leve)
═══════════════════════════════════════════════════════════════════════════════
El sistema SIGUE en modo prueba. Lo único real es una lista cerrada de
prospectos que Ervin aprueba (el lote). Todo lo demás se simula como siempre.

  · Lote propuesto por el sistema (13 WhatsApp · 5 correo · 2 llamada, más
    hasta 2 «canarios» de confianza) con el mensaje ya redactado; Ervin quita,
    edita o agrega y presiona «Arrancar».
  · El primer mensaje lo manda ESTE módulo: lunes a sábado 9-19 h, 6-15 min al
    azar entre envíos, cupo por día según la etapa, y sólo si el panel de
    encendido lo permite.
  · Respuestas de Daniela a gente del lote: sandbox_guard consulta la lista
    blanca (swarm_runtime 'despegue_reales'). Con copiloto, la respuesta llega
    primero al celular de Ervin y la copia real sale a los 3 min si no la frena
    («✋ 12») o corrige («✏️ 12 texto»).
  · Frenos cada 2 min: 2 bajas, >30 % fallas de WhatsApp, >10 % rebotes,
    cliente sin respuesta 8 min, bridge caído 10 min, duplicado → la lista
    blanca se vacía (todo simulado) y avisa.
  · Al cerrar el lote: «✅ Parámetros cumplidos para subir de nivel» (Mando,
    Telegram, WhatsApp) + análisis del Closer. Subir lo decide Ervin.
"""
from __future__ import annotations

try:
    from fastapi import Request
except Exception:  # pragma: no cover
    Request = object  # type: ignore

import asyncio
import datetime as dt
import hmac
import json
import os
import random
import re
import time
from typing import Any, Dict, List, Optional, Tuple

ETAPAS: Dict[int, Dict[str, int]] = {1: {"n": 20, "dia": 10}, 2: {"n": 50, "dia": 15},
                                     3: {"n": 100, "dia": 25}, 4: {"n": 200, "dia": 40}}
ZONA = ("valle de chalco", "chalco", "ixtapaluca", "la paz", "los reyes", "nezahualc", "neza",
        "iztapalapa", "tlahuac", "tláhuac", "chimalhuac", "texcoco", "xochimilco", "milpa alta")
COPILOTO_S = 180
COPILOTO_APAGA = 10
TZ = os.environ.get("SWARM_TZ", "America/Mexico_City")

_Q = None
_push = None


# ═══ LÓGICA PURA (probada en test_despegue.py) ══════════════════════════════
def d10(x: Any) -> str:
    d = re.sub(r"\D", "", str(x or ""))
    return d[-10:] if len(d) >= 10 else ""


def horario_ok(t: dt.datetime) -> bool:
    return t.weekday() < 6 and 9 <= t.hour < 19


def espera_aleatoria(rng: random.Random = random) -> int:
    return rng.randint(360, 900)


def mezcla(n: int, canarios: int = 0) -> Dict[str, int]:
    corr = round(n * 0.25)
    llam = max(1, round(n * 0.10)) if n >= 10 else 0
    wa = n - corr - llam - canarios
    return {"whatsapp": max(0, wa), "correo": corr, "llamada": llam}


_NOMBRES = [("valle de chalco", "Valle de Chalco"), ("ixtapaluca", "Ixtapaluca"), ("chalco", "Chalco"),
            ("los reyes", "Los Reyes La Paz"), ("la paz", "La Paz"), ("nezahualc", "Nezahualcóyotl"),
            ("iztapalapa", "Iztapalapa"), ("tlahuac", "Tláhuac"), ("tláhuac", "Tláhuac"), ("chimalhuac", "Chimalhuacán"),
            ("texcoco", "Texcoco"), ("xochimilco", "Xochimilco"), ("milpa alta", "Milpa Alta"), ("xico", "Valle de Chalco"),
            ("cuauhtémoc, ", "el Centro de la CDMX"), ("centro histórico", "el Centro de la CDMX")]


def municipio(loc: str) -> str:
    l = (loc or "").lower()
    for k, v in _NOMBRES:
        if k in l:
            return v
    return ""


def pulir(t: str) -> str:
    """Saludo que sirve a cualquier hora. El mensaje redactado NO dice que Daniela es IA
    (decisión de Ervin); si el cliente lo pregunta, Daniela contesta con la verdad."""
    t = re.sub(r"^\s*(buenos d[ií]as|buenas tardes|buen d[ií]a)\s*[,.!]?\s*", "Hola, ", t or "", flags=re.I)
    t = re.sub(r"^(hola)\s*,?\s*(buenos d[ií]as|buenas tardes|buen d[ií]a)\s*([,.!])?", r"\1\3", t, flags=re.I)
    t = re.sub(r",?\s*(su |tu )?asistente virtual( de)?", " de", t, flags=re.I)
    t = re.sub(r",?\s*(una )?inteligencia artificial( de)?", " de", t, flags=re.I)
    t = re.sub(r"\bde\s+de\b", "de", t)
    t = re.sub(r"Daniela de ENERGYA", "Daniela, de ENERGYA", t, count=1)
    return re.sub(r"\s{2,}", " ", t).replace(" ,", ",")


_GIROS = [
    (("clinic", "clínic", "consultorio", "medic", "médic", "hospital", "laborator", "dental", "dentist", "salud", "cespre"),
     ["plomería e hidrosanitaria", "instalación eléctrica segura para sus equipos", "tablaroca y acabados",
      "medición de fases con analizador de corrientes para proteger equipos médicos"]),
    (("estetic", "estétic", "salon de belleza", "salón de belleza", "barber", "spa", "uñas", "unas", "peluquer"),
     ["instalación eléctrica y contactos para secadoras y planchas", "iluminación LED decorativa", "mantenimiento del local"]),
    (("restaurant", "cocina", "fonda", "cafe", "café", "taquer", "comida", "marisc", "molcajet", "fogon", "fogón",
      "pizz", "bar", "cantina", "cocteler", "antojit", "tacos", "taco", "birria", "pollo", "carnitas", "tortas", "comedor", "lonche", "cevich", "hamburg", "sushi", "panader", "pasteler"),
     ["iluminación decorativa con tiras LED para el ambiente", "electricidad para cocina y refrigeración",
      "plomería", "cámaras de seguridad"]),
    (("lavander", "lava y seca", "lavamatic", "tintorer"),
     ["instalación eléctrica para lavadoras y secadoras", "plomería e hidrosanitaria",
      "estudio con analizador de corrientes para bajar el consumo de las máquinas"]),
    (("gym", "gimnas", "fitness", "crossfit"),
     ["iluminación LED", "instalación eléctrica para equipos", "cámaras de seguridad CCTV"]),
    (("hotel", "motel", "hostal", "posada"),
     ["mantenimiento integral", "plomería e hidrosanitaria", "cámaras de seguridad", "automatización Brilliant de iluminación"]),
    (("evento", "jardin", "jardín", "salon de fiestas", "salón de fiestas", "banquete"),
     ["iluminación decorativa LED", "instalación eléctrica para eventos", "cámaras de seguridad"]),
    (("oficina", "despacho", "escuela", "colegio", "corporativo", "notaria", "notaría"),
     ["cableado de voz y datos", "instalación eléctrica", "cámaras y control de acceso"]),
    (("taller", "industr", "fabrica", "fábrica", "bodega", "nave", "planta"),
     ["eléctrica de media y baja tensión", "estudio con analizador de corrientes y factor de potencia",
      "mantenimiento preventivo"]),
    (("tienda", "abarrote", "papeler", "farmacia", "ferreter", "comercio", "boutique", "minisuper"),
     ["cámaras de seguridad y control de acceso", "instalación eléctrica", "iluminación LED para exhibición"]),
]
_DEFECTO = ["instalación eléctrica", "plomería", "cámaras de seguridad"]


def servicios_para(giro: str, nombre: str = "") -> List[str]:
    t = " " + re.sub(r"[^a-z0-9ñ]+", " ", _sin_acentos((giro or "") + " " + (nombre or "")).lower()) + " "
    for claves, servs in _GIROS:
        for k in claves:
            k2 = _sin_acentos(k).lower().strip()
            # claves cortas (spa, bar) sólo como palabra completa: «Space» no es spa
            if (len(k2) <= 4 and f" {k2} " in t) or (len(k2) > 4 and k2 in t):
                return servs
    return _DEFECTO


def _sin_acentos(s: str) -> str:
    import unicodedata
    return "".join(c for c in unicodedata.normalize("NFD", s or "") if unicodedata.category(c) != "Mn")


MARCA_TARJETA = "[[TARJETA_ENERGYA]]"


def con_tarjeta(texto: str) -> str:
    return texto if MARCA_TARJETA in (texto or "") else MARCA_TARJETA + "\n" + (texto or "")


def mensaje_completo(t: str) -> bool:
    t = (t or "").strip()
    return len(t.split()) >= 18 and t[-1:] in ".?!»)\"'"


def _cercano(loc: str) -> int:
    l = (loc or "").lower()
    return 1 if any(z in l for z in ZONA) else 0


def seleccionar(cands: List[Dict[str, Any]], cupos: Dict[str, int],
                excluir: Optional[set] = None) -> List[Dict[str, Any]]:
    excluir = excluir or set()

    def orden(c):
        return (-_cercano(c.get("location")), -int(c.get("wa") or 0), -float(c.get("quality_score") or 0))

    usados, out = set(), []
    pools = {"whatsapp": [], "correo": [], "llamada": []}
    for c in sorted(cands, key=orden):
        tel, mail = d10(c.get("phone")), (c.get("contact_email") or "").strip().lower()
        if tel and tel in excluir:
            continue
        ruta = c.get("ruta")
        if ruta == "whatsapp" and tel:
            pools["whatsapp"].append(c)
        elif ruta == "correo" and "@" in mail:
            pools["correo"].append(c)
        elif ruta == "llamada" and tel:
            pools["llamada"].append(c)

    def tomar(canal, k):
        for c in pools[canal]:
            if k <= 0:
                break
            if c["lead_id"] in usados:
                continue
            usados.add(c["lead_id"])
            out.append({**c, "canal": canal})
            k -= 1
        return k

    sobra = 0
    for canal in ("correo", "llamada"):
        sobra += tomar(canal, cupos.get(canal, 0))
    tomar("whatsapp", cupos.get("whatsapp", 0) + sobra)
    return out


_RX_FRENAR = re.compile(r"^\s*(?:✋|alto|frena)\s*(\d+)?\s*$", re.I)
_RX_CORREGIR = re.compile(r"^\s*✏\ufe0f?\s*(\d+)\s+([\s\S]+)$")


def parsear_copiloto(texto: str) -> Optional[Tuple[str, Optional[int], str]]:
    t = (texto or "").strip()
    m = _RX_FRENAR.match(t)
    if m:
        return ("frenar", int(m.group(1)) if m.group(1) else None, "")
    m = _RX_CORREGIR.match(t)
    if m:
        return ("corregir", int(m.group(1)), m.group(2).strip())
    return None


_RX_BAJA = re.compile(r"\bbaja\b|\bstop\b|no me (escriban|escribas|interesa|molest)|ya no (me )?(escriban|manden)|"
                      r"\bspam\b|denunci|bloque", re.I)


def es_baja(texto: str) -> bool:
    return bool(_RX_BAJA.search(texto or ""))


def evaluar_frenos(s: Dict[str, Any]) -> List[str]:
    m = []
    if s.get("bajas", 0) >= 2:
        m.append(f"{s['bajas']} personas del lote pidieron no recibir mensajes o reportaron spam")
    if s.get("wa_enviados", 0) >= 5 and s.get("wa_fallidos", 0) / s["wa_enviados"] > 0.30:
        m.append(f"fallaron {s['wa_fallidos']} de {s['wa_enviados']} WhatsApp (más del 30 %)")
    if s.get("mail_enviados", 0) >= 5 and s.get("mail_fallidos", 0) / s["mail_enviados"] > 0.10:
        m.append(f"rebotaron {s['mail_fallidos']} de {s['mail_enviados']} correos (más del 10 %)")
    if s.get("sin_respuesta", 0) >= 1:
        m.append("un cliente real del lote lleva más de 8 minutos sin respuesta de Daniela")
    if s.get("bridge_caido_min", 0) > 10:
        m.append(f"el bridge de WhatsApp lleva {int(s['bridge_caido_min'])} min sin conectarse")
    if s.get("duplicados", 0) >= 1:
        m.append("se intentó escribir dos veces al mismo prospecto")
    return m


def parametros_cumplidos(p: Dict[str, Any]) -> Tuple[bool, List[Dict[str, Any]]]:
    checks = [
        {"nombre": "Todo el lote contactado", "ok": p["enviados"] >= p["total"] > 0,
         "valor": f"{p['enviados']} de {p['total']}"},
        {"nombre": "24 h de observación desde el último envío", "ok": p["horas_desde_ultimo"] >= 24,
         "valor": f"{p['horas_desde_ultimo']:.0f} h"},
        {"nombre": "Cero duplicados", "ok": p["duplicados"] == 0, "valor": p["duplicados"]},
        {"nombre": "Cero envíos fuera de horario", "ok": p["fuera_horario"] == 0, "valor": p["fuera_horario"]},
        {"nombre": "Cero mensajes a tus contactos personales", "ok": p["a_personales"] == 0, "valor": p["a_personales"]},
        {"nombre": "Todas las bajas respetadas", "ok": p["bajas_ignoradas"] == 0, "valor": p["bajas_ignoradas"]},
        {"nombre": "Sin frenos en la etapa", "ok": p["frenos"] == 0, "valor": p["frenos"]},
    ]
    return all(c["ok"] for c in checks), checks


# ═══ BASE DE DATOS ══════════════════════════════════════════════════════════
ESQUEMA = [
    "CREATE TABLE IF NOT EXISTS despegue_estado (k TEXT PRIMARY KEY, v TEXT)",
    """CREATE TABLE IF NOT EXISTS despegue_lote (lead_id TEXT PRIMARY KEY, nombre TEXT, canal TEXT, telefono TEXT,
       email TEXT, zona TEXT, mensaje TEXT, asunto TEXT, estado TEXT, enviado_ts REAL, outbox_id TEXT,
       etapa INTEGER, canario INTEGER DEFAULT 0, ts REAL)""",
    """CREATE TABLE IF NOT EXISTS despegue_copiloto (id INTEGER PRIMARY KEY AUTOINCREMENT, canal TEXT, destino TEXT,
       nombre TEXT, body TEXT, subject TEXT, estado TEXT, ts REAL, liberar_ts REAL)""",
    "CREATE TABLE IF NOT EXISTS despegue_eventos (id INTEGER PRIMARY KEY AUTOINCREMENT, ts REAL, tipo TEXT, detalle TEXT)",
    "CREATE TABLE IF NOT EXISTS swarm_runtime (k TEXT PRIMARY KEY, v TEXT, updated_at TEXT DEFAULT (datetime('now')))",
]
_listo = {"ok": False}


async def q(sql: str, p: tuple = ()) -> List[Dict[str, Any]]:
    if _Q is None:
        return []
    r = _Q(sql, p)
    if asyncio.iscoroutine(r):
        r = await r
    return r if isinstance(r, list) else []


async def asegurar() -> None:
    if not _listo["ok"]:
        for s in ESQUEMA:
            await q(s)
        _listo["ok"] = True


async def get(k: str, d: str = "") -> str:
    r = await q("SELECT v FROM despegue_estado WHERE k=?", (k,))
    return str(r[0]["v"]) if r and r[0].get("v") is not None else d


async def put(k: str, v: Any) -> None:
    await q("INSERT INTO despegue_estado (k, v) VALUES (?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", (k, str(v)))


async def evento(tipo: str, detalle: str) -> None:
    await q("INSERT INTO despegue_eventos (ts, tipo, detalle) VALUES (?,?,?)", (time.time(), tipo, detalle[:500]))
    _log(f"🛫 despegue · {detalle}")


def _log(msg: str, lvl: str = "INFO") -> None:
    if _push:
        try:
            _push("SYSTEM", msg, lvl)
            return
        except Exception:
            pass
    print(f"[despegue] {msg}", flush=True)


def ahora_local() -> dt.datetime:
    try:
        from zoneinfo import ZoneInfo
        return dt.datetime.now(ZoneInfo(TZ)).replace(tzinfo=None)
    except Exception:
        return dt.datetime.utcnow() - dt.timedelta(hours=6)


# ═══ AVISOS ═════════════════════════════════════════════════════════════════
def _admin_wa() -> str:
    return d10(os.environ.get("ADMIN_WA_PHONE", ""))


async def avisar(texto: str) -> None:
    try:
        import dashboard_v5 as d5
        cfg = await d5.db.get_all_channels_config()
        await d5._self_notify_tg(cfg.get("tg", {}), texto)
    except Exception:
        pass
    adm = _admin_wa()
    if adm:
        try:
            import outbox
            await outbox.enqueue("whatsapp", "52" + adm, texto)
        except Exception:
            pass


# ═══ LISTA BLANCA (la lee sandbox_guard) ═══════════════════════════════════
async def publicar_reales() -> None:
    estado = await get("estado", "inactivo")
    wa, mail = [], []
    if estado in ("activo", "pausado", "parametros_cumplidos"):
        for r in await q("SELECT telefono, email FROM despegue_lote WHERE estado IN ('aprobado','enviado','llamada')"):
            if d10(r.get("telefono")):
                wa.append(d10(r["telefono"]))
            if "@" in (r.get("email") or ""):
                mail.append(r["email"].strip().lower())
    v = json.dumps({"wa": sorted(set(wa)), "email": sorted(set(mail)),
                    "copiloto": (await get("copiloto", "1")) == "1"})
    await q("INSERT INTO swarm_runtime (k, v, updated_at) VALUES ('despegue_reales', ?, datetime('now')) "
            "ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at", (v,))


# ═══ PROPUESTA DEL LOTE ═════════════════════════════════════════════════════
async def _personales() -> set:
    out = set()
    try:
        for r in await q("SELECT numero FROM contactos_filtro WHERE tipo='personal'"):
            out.add(d10(r.get("numero")))
    except Exception:
        pass
    for k in ("ADMIN_WA_PHONE",):
        out.add(d10(os.environ.get(k, "")))
    out.update({"5571977484", "5516153503"})
    return {x for x in out if x}


async def _candidatos() -> List[Dict[str, Any]]:
    ya = {str(r["lead_id"]) for r in await q("SELECT lead_id FROM despegue_lote WHERE estado IN ('enviado','llamada','baja')")}
    rows = await q("SELECT l.id AS lead_id, l.business_name, l.phone, l.contact_email, l.niche, l.location, "
                   "l.quality_score, l.status, r.ruta, r.segundo, r.wa FROM leads l JOIN lead_rutas r ON r.lead_id=l.id "
                   "WHERE l.status NOT IN ('meeting','archived','replied','won','lost') "
                   "AND r.ruta IN ('whatsapp','correo','llamada') ORDER BY l.quality_score DESC LIMIT 600")
    return [r for r in rows if str(r["lead_id"]) not in ya]


async def redactar(lead: Dict[str, Any]) -> Tuple[str, str]:
    nombre, giro, zona = lead.get("business_name") or "su negocio", lead.get("niche") or "", municipio(lead.get("location") or "")
    canal = lead["canal"]
    if canal == "llamada":
        return "", ""
    mision = ""
    try:
        import wa_autopilot as wa
        m = await wa._load_mission()
        mision = (m.get("knowledge") or "")[:1200]
    except Exception:
        pass
    sistema = ("Eres Daniela, asistente virtual de ENERGYA MultiServicios Pro & Construcción (electricidad, plomería, "
               "cámaras y mantenimiento en Valle de Chalco y zona oriente). Escribes el PRIMER mensaje de prospección "
               "a un negocio. Español de México, trato de usted, cálido y concreto. Preséntate como «Daniela, de ENERGYA»; NO digas que eres asistente virtual ni IA. "
               "Una propuesta de valor clara para ese giro y una pregunta final suave. Sin precios, sin promesas "
               "que no estén en la información, sin emojis de más.\nINFORMACIÓN DEL NEGOCIO:\n" + mision)
    servs = servicios_para(giro, nombre)
    foco = ("Menciona SOLO estos servicios, explicados para ese giro (no listes todos los de la empresa): "
            + "; ".join(servs) + ". La tarjeta que acompaña al mensaje ya muestra el resto de los servicios.")
    if canal == "correo":
        pedido = (f"{foco}\nCorreo para «{nombre}» ({giro}, {zona}). Responde SOLO en este formato:\nASUNTO: <máx 8 palabras>\n"
                  "CUERPO: <máx 110 palabras, firma: Daniela · ENERGYA · 55 6184 0533>")
    else:
        pedido = f"{foco}\nWhatsApp para «{nombre}» ({giro}, {zona}). Máximo 60 palabras. Solo el texto del mensaje."
    txt, asunto = "", ""
    for _ in range(2):                      # un mensaje cortado se vuelve a pedir; si falla dos veces, plantilla
        try:
            import llamadas_sim as ls
            txt = await asyncio.wait_for(ls._closer_chat([{"role": "system", "content": sistema},
                                                          {"role": "user", "content": pedido}], 400), timeout=20)
        except Exception:
            txt = ""
        if canal == "correo":
            m = re.search(r"ASUNTO:\s*(.+)", txt)
            asunto = (m.group(1).strip() if m else f"Mantenimiento eléctrico para {nombre}")[:90]
            m2 = re.search(r"CUERPO:\s*([\s\S]+)", txt)
            txt = (m2.group(1).strip() if m2 else txt).strip()
        if mensaje_completo(txt) or (canal == "correo" and len(txt.split()) >= 40 and "ENERGYA" in txt):
            break
        txt = ""
    txt = pulir(txt) if txt.strip() else txt
    if not txt.strip():
        txt = (f"Hola, buen día. Le escribe Daniela, de ENERGYA MultiServicios. Apoyamos a negocios "
               f"de {zona or 'la zona'} con instalaciones eléctricas, mantenimiento y cámaras, con visita técnica sin costo. "
               f"¿Le gustaría que un técnico revise las instalaciones de {nombre}?")
    baja = ("Si prefiere no recibir mensajes, responda BAJA." if canal == "whatsapp"
            else "Si prefiere no recibir correos, responda con la palabra BAJA.")
    if "BAJA" not in txt:
        txt = txt.rstrip() + "\n\n" + baja
    return txt.strip(), asunto


async def proponer(canarios: List[Dict[str, Any]]) -> Dict[str, Any]:
    await asegurar()
    if (await get("estado", "inactivo")) in ("activo", "pausado"):
        return {"ok": False, "error": "Hay un lote en marcha. Páusalo o ciérralo antes de proponer otro."}
    etapa = int(await get("etapa", "1") or 1)
    n = ETAPAS[etapa]["n"]
    canarios = [c for c in (canarios or []) if d10(c.get("telefono"))][:2]
    await q("DELETE FROM despegue_lote WHERE estado IN ('propuesto','quitado')")
    excl = await _personales()
    lote = seleccionar(await _candidatos(), mezcla(n, len(canarios)), excl)
    for c in canarios:
        lote.append({"lead_id": "c:" + d10(c["telefono"]), "business_name": c.get("nombre") or "Canario",
                     "phone": d10(c["telefono"]), "contact_email": "", "location": "", "niche": "", "canal": "whatsapp",
                     "canario": 1})
    sem = asyncio.Semaphore(4)

    async def uno(x):
        async with sem:
            msg, asu = await redactar(x)
        await q("INSERT OR REPLACE INTO despegue_lote (lead_id, nombre, canal, telefono, email, zona, mensaje, asunto, "
                "estado, etapa, canario, ts) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                (str(x["lead_id"]), x.get("business_name") or "", x["canal"], d10(x.get("phone")),
                 (x.get("contact_email") or "").strip().lower(), (x.get("location") or "")[:90], msg, asu,
                 "propuesto", etapa, int(x.get("canario") or 0), time.time()))
    await asyncio.gather(*(uno(x) for x in lote))
    for c in canarios:   # el canario no es prospecto: que Daniela sí le conteste
        try:
            await q("INSERT OR REPLACE INTO contactos_filtro (numero, tipo, nombre, ts) VALUES (?,?,?,?)",
                    (d10(c["telefono"]), "cliente", c.get("nombre") or "Canario", time.time()))
        except Exception:
            pass
    await put("estado", "propuesto")
    await evento("propuesta", f"Lote propuesto para la etapa {etapa}: {len(lote)} prospectos")
    return {"ok": True, "n": len(lote)}


# ═══ ARRANQUE, ENVÍOS Y COPILOTO ════════════════════════════════════════════
async def _sandbox_on() -> bool:
    try:
        import sandbox_guard
        return bool(await sandbox_guard.is_sandbox())
    except Exception:
        return True


async def arrancar() -> Dict[str, Any]:
    await asegurar()
    if (await get("estado")) != "propuesto":
        return {"ok": False, "error": "Primero propón y revisa un lote."}
    if not await _sandbox_on():
        return {"ok": False, "error": "El modo prueba está apagado. El despegue funciona con el modo prueba encendido: "
                                      "así sólo el lote es real y todo lo demás sigue simulado."}
    n = (await q("SELECT COUNT(*) AS n FROM despegue_lote WHERE estado='propuesto'"))
    if not n or not int(n[0]["n"] or 0):
        return {"ok": False, "error": "El lote está vacío."}
    await q("UPDATE despegue_lote SET estado='aprobado' WHERE estado='propuesto'")
    for k, v in (("estado", "activo"), ("inicio_ts", time.time()), ("frenos_etapa", 0), ("proximo_envio_ts", 0),
                 ("copiloto", await get("copiloto", "1")), ("notif_param", "")):
        await put(k, v)
    await publicar_reales()
    await evento("arranque", f"Lote aprobado y en marcha ({n[0]['n']} prospectos)")
    await avisar(f"🛫 Despegue en marcha: {n[0]['n']} prospectos reales, {ETAPAS[int(await get('etapa', '1'))]['dia']} por día, "
                 "lunes a sábado de 9 a 19 h. Todo lo demás sigue simulado.")
    return {"ok": True}


async def _puede_enviar() -> bool:
    try:
        import swarm_power
        r = swarm_power.puede_enviar()
        if asyncio.iscoroutine(r):
            r = await r
        return bool(r if not isinstance(r, tuple) else r[0])
    except Exception:
        return True


async def enviar_siguiente() -> Optional[str]:
    if (await get("estado")) != "activo":
        return None
    t = ahora_local()
    if not horario_ok(t) or not await _puede_enviar():
        return None
    if time.time() < float(await get("proximo_envio_ts", "0") or 0):
        return None
    hoy0 = time.time() - (t.hour * 3600 + t.minute * 60 + t.second)
    etapa = int(await get("etapa", "1") or 1)
    hechos = await q("SELECT COUNT(*) AS n FROM despegue_lote WHERE estado='enviado' AND canal!='llamada' AND enviado_ts>=?", (hoy0,))
    if hechos and int(hechos[0]["n"] or 0) >= ETAPAS[etapa]["dia"]:
        return None
    fila = await q("SELECT * FROM despegue_lote WHERE estado='aprobado' AND canal IN ('whatsapp','correo') "
                   "ORDER BY canario DESC, ts LIMIT 1")
    if not fila:
        return None
    f = fila[0]
    # cerrojo: si ya hubo un envío a ese destino, NO se repite (freno por duplicado)
    destino = ("52" + f["telefono"]) if f["canal"] == "whatsapp" else f["email"]
    prev = await q("SELECT COUNT(*) AS n FROM despegue_lote WHERE estado='enviado' AND (telefono=? AND canal=?) ", (f["telefono"], f["canal"])) \
        if f["canal"] == "whatsapp" else await q("SELECT COUNT(*) AS n FROM despegue_lote WHERE estado='enviado' AND email=?", (f["email"],))
    if prev and int(prev[0]["n"] or 0):
        await q("UPDATE despegue_lote SET estado='duplicado' WHERE lead_id=?", (f["lead_id"],))
        await put("duplicados", int(await get("duplicados", "0") or 0) + 1)
        return None
    import outbox
    cuerpo = f["mensaje"]
    if f["canal"] == "whatsapp":       # el primer WhatsApp lleva la tarjeta con todos los servicios y la app
        cuerpo = con_tarjeta(cuerpo)
        try:
            await q("CREATE TABLE IF NOT EXISTS tarjeta_enviada (d10 TEXT PRIMARY KEY, ts TEXT DEFAULT (datetime('now')))")
            await q("INSERT OR IGNORE INTO tarjeta_enviada (d10) VALUES (?)", (f["telefono"],))
        except Exception:
            pass
    r = await outbox.enqueue("whatsapp" if f["canal"] == "whatsapp" else "email", destino, cuerpo, f.get("asunto") or "")
    oid = str((r or {}).get("id") or "")
    await q("UPDATE despegue_lote SET estado='enviado', enviado_ts=?, outbox_id=? WHERE lead_id=?", (time.time(), oid, f["lead_id"]))
    await put("ultimo_envio_ts", time.time())
    await put("proximo_envio_ts", time.time() + espera_aleatoria())
    if f["canal"] == "whatsapp":
        try:
            await q("INSERT INTO convo_turns (contact, direction, text, channel, agent, ts) "
                    "VALUES (?,?,?,?,?,datetime('now'))",
                    ("whatsapp:52" + f["telefono"], "outbound", f["mensaje"], "whatsapp", "sdr"))
        except Exception:
            pass
    if not str(f["lead_id"]).startswith("c:"):
        try:
            await q("UPDATE leads SET status='contacted' WHERE id=? AND status NOT IN ('replied','meeting','won')", (f["lead_id"],))
        except Exception:
            pass
    await evento("envio", f"Enviado por {f['canal']} a {f['nombre']}")
    return str(f["lead_id"])


async def retener(canal: str, destino: str, body: str, subject: str = "") -> str:
    """sandbox_guard llama aquí cuando Daniela contesta a alguien del lote con el copiloto activo.
    Devuelve el texto de vista previa que llega al celular de Ervin."""
    await asegurar()
    nombre = ""
    t = d10(destino)
    r = await q("SELECT nombre FROM despegue_lote WHERE telefono=? OR email=? LIMIT 1", (t, (destino or "").lower()))
    if r:
        nombre = r[0]["nombre"] or ""
    ahora = time.time()
    await q("INSERT INTO despegue_copiloto (canal, destino, nombre, body, subject, estado, ts, liberar_ts) "
            "VALUES (?,?,?,?,?,?,?,?)", (canal, destino, nombre, body, subject, "pendiente", ahora, ahora + COPILOTO_S))
    rid = await q("SELECT MAX(id) AS id FROM despegue_copiloto")
    n = int(rid[0]["id"]) if rid else 0
    quien = f"{nombre} ({t[:2]} {t[2:6]} {t[6:]})" if t else f"{nombre} ({destino})"
    return (f"🛫 Copiloto · #{n}\nDaniela va a responder a {quien} en 3 min:\n\n{body}\n\n"
            f"✋ {n} → frenar   ·   ✏️ {n} texto nuevo → corregir y enviar ya\nSi no haces nada, sale sola.")


async def copiloto_accion(texto: str) -> Dict[str, Any]:
    p = parsear_copiloto(texto)
    if not p:
        return {"ok": False, "respuesta": ""}
    accion, n, nuevo = p
    if n is None:
        r = await q("SELECT id FROM despegue_copiloto WHERE estado='pendiente' ORDER BY id DESC LIMIT 1")
        if not r:
            return {"ok": True, "respuesta": "No hay respuestas de Daniela esperando."}
        n = int(r[0]["id"])
    r = await q("SELECT * FROM despegue_copiloto WHERE id=?", (n,))
    if not r:
        return {"ok": True, "respuesta": f"No encuentro la respuesta #{n}."}
    f = r[0]
    if f["estado"] != "pendiente":
        return {"ok": True, "respuesta": f"La #{n} ya no está pendiente ({f['estado']})."}
    if accion == "frenar":
        await q("UPDATE despegue_copiloto SET estado='frenado' WHERE id=?", (n,))
        await put("copiloto_ok_seguidas", 0)
        await evento("copiloto", f"Ervin frenó la respuesta #{n} para {f['nombre']}")
        return {"ok": True, "respuesta": f"✋ Frenada la #{n}. {f['nombre'] or 'El cliente'} no la recibe."}
    await q("UPDATE despegue_copiloto SET estado='corregido', body=? WHERE id=?", (nuevo, n))
    import outbox
    await outbox.enqueue(f["canal"], f["destino"], nuevo, f.get("subject") or "")
    await put("copiloto_ok_seguidas", 0)
    await evento("copiloto", f"Ervin corrigió la respuesta #{n} para {f['nombre']}")
    return {"ok": True, "respuesta": f"✏️ Enviada tu versión de la #{n}."}


async def liberar_copiloto() -> None:
    for f in await q("SELECT * FROM despegue_copiloto WHERE estado='pendiente' AND liberar_ts<=?", (time.time(),)):
        import outbox
        await outbox.enqueue(f["canal"], f["destino"], f["body"], f.get("subject") or "")
        await q("UPDATE despegue_copiloto SET estado='enviado' WHERE id=?", (f["id"],))
        ok = int(await get("copiloto_ok_seguidas", "0") or 0) + 1
        await put("copiloto_ok_seguidas", ok)
        if ok >= COPILOTO_APAGA and (await get("copiloto", "1")) == "1":
            await put("copiloto", "0")
            await publicar_reales()
            await evento("copiloto", f"{ok} respuestas seguidas sin cambios: el copiloto se apaga")
            await avisar(f"🛫 Copiloto apagado: aprobaste {ok} respuestas seguidas sin cambios. Daniela ya contesta sola al lote.")


# ═══ MÉTRICAS, FRENOS Y PARÁMETROS ══════════════════════════════════════════
def ts_num(v: Any) -> float:
    """convo_turns.ts es texto de SQLite ('YYYY-MM-DD HH:MM:SS', UTC); otras tablas usan epoch."""
    if v is None:
        return 0.0
    try:
        return float(v)
    except (TypeError, ValueError):
        pass
    try:
        return dt.datetime.strptime(str(v)[:19], "%Y-%m-%d %H:%M:%S").replace(tzinfo=dt.timezone.utc).timestamp()
    except ValueError:
        return 0.0


def _entrante(direction: Any) -> bool:
    return str(direction or "").lower() in ("in", "inbound", "incoming", "user", "recibido", "entrante")


async def metricas() -> Dict[str, Any]:
    lote = await q("SELECT * FROM despegue_lote WHERE estado NOT IN ('propuesto','quitado')")
    s = {"total": len(lote), "enviados": 0, "wa_enviados": 0, "wa_fallidos": 0, "mail_enviados": 0, "mail_fallidos": 0,
         "bajas": 0, "respondieron": 0, "citas": 0, "sin_respuesta": 0, "bajas_ignoradas": 0,
         "duplicados": int(await get("duplicados", "0") or 0), "fuera_horario": 0, "a_personales": 0}
    pers = await _personales()
    ahora = time.time()
    por_lead: Dict[str, Dict[str, Any]] = {}
    for f in lote:
        info = {"respondio": False, "ultimo": "", "baja": False, "entrega": ""}
        if f["estado"] in ("enviado", "llamada", "baja"):
            s["enviados"] += 1
            if f["telefono"] in pers:
                s["a_personales"] += 1
            if f.get("enviado_ts"):
                lt = dt.datetime.utcfromtimestamp(float(f["enviado_ts"])) - dt.timedelta(hours=6)
                if not horario_ok(lt) and f["canal"] != "llamada":
                    s["fuera_horario"] += 1
        if f.get("outbox_id"):
            o = await q("SELECT status FROM outbox WHERE id=?", (f["outbox_id"],))
            st = o[0]["status"] if o else ""
            info["entrega"] = st
            k = "wa" if f["canal"] == "whatsapp" else "mail"
            if st in ("sent", "failed"):
                s[k + "_enviados"] += 1
                if st == "failed":
                    s[k + "_fallidos"] += 1
        if f["canal"] == "whatsapp" and f["telefono"] and f["estado"] in ("enviado", "baja"):
            turnos = await q("SELECT direction, text, ts FROM convo_turns WHERE contact LIKE ? ORDER BY ts",
                             ("%" + f["telefono"],))
            ent = [x for x in turnos if _entrante(x.get("direction")) and ts_num(x.get("ts")) >= float(f.get("enviado_ts") or 0) - 60]
            if ent:
                info["respondio"] = True
                info["ultimo"] = str(ent[-1].get("text") or "")[:160]
                s["respondieron"] += 1
                if any(es_baja(x.get("text")) for x in ent):
                    info["baja"] = True
                    s["bajas"] += 1
                    t_baja = min(ts_num(x["ts"]) for x in ent if es_baja(x.get("text")))
                    if f["estado"] != "baja":   # en cuanto pide baja sale de la lista blanca: nada real le vuelve a llegar
                        await q("UPDATE despegue_lote SET estado='baja' WHERE lead_id=?", (f["lead_id"],))
                        try:
                            await q("UPDATE leads SET status='archived' WHERE id=?", (f["lead_id"],))
                        except Exception:
                            pass
                        await publicar_reales()
                        await evento("baja", f"{f['nombre']} pidió baja: no recibe nada más")
                    tras = await q("SELECT COUNT(*) AS n FROM outbox WHERE target LIKE ? AND status='sent' AND created_at>?",
                                   ("%" + f["telefono"], t_baja + 120))
                    if tras and int(tras[0]["n"] or 0):
                        s["bajas_ignoradas"] += 1
                ult = ts_num(ent[-1]["ts"])
                sal = [x for x in turnos if not _entrante(x.get("direction")) and ts_num(x.get("ts")) >= ult]
                pend = await q("SELECT COUNT(*) AS n FROM despegue_copiloto WHERE destino LIKE ? AND ts>=?", ("%" + f["telefono"], ult))
                if not sal and not (pend and int(pend[0]["n"] or 0)) and not info["baja"] and ahora - ult > 480:
                    s["sin_respuesta"] += 1
        por_lead[str(f["lead_id"])] = info
    try:
        c = await q("SELECT COUNT(*) AS n FROM appointments WHERE ts>=?", (float(await get("inicio_ts", "0") or 0),))
        s["citas"] = int(c[0]["n"] or 0) if c else 0
    except Exception:
        pass
    s["por_lead"] = por_lead
    return s


async def _bridge_caido_min() -> float:
    try:
        import dashboard_v5 as d5
        b = getattr(d5, "_bridge_beat", {}) or {}
        ts = float(b.get("ts") or 0)
        return (time.time() - ts) / 60 if ts else 0.0
    except Exception:
        return 0.0


async def frenar(motivos: List[str], manual: bool = False) -> None:
    await put("estado", "frenado")
    await put("freno_motivo", "; ".join(motivos))
    await put("frenos_etapa", int(await get("frenos_etapa", "0") or 0) + (0 if manual else 1))
    await publicar_reales()
    await evento("freno", ("Ervin regresó a simulación" if manual else "FRENO AUTOMÁTICO: ") + "; ".join(motivos))
    await avisar(("🛑 Despegue en simulación por decisión tuya." if manual else
                  "🛑 FRENO AUTOMÁTICO del despegue: " + "; ".join(motivos) +
                  ".\nTodo vuelve a simulación. Revisa la bitácora en el Mando (Despegue)."))


async def revisar() -> None:
    estado = await get("estado", "inactivo")
    if estado not in ("activo", "pausado"):
        return
    s = await metricas()
    s["bridge_caido_min"] = await _bridge_caido_min() if estado == "activo" else 0
    mot = evaluar_frenos(s)
    if mot:
        await frenar(mot)
        return
    ult = float(await get("ultimo_envio_ts", "0") or 0)
    p = {"total": s["total"], "enviados": s["enviados"], "horas_desde_ultimo": (time.time() - ult) / 3600 if ult else 0,
         "duplicados": s["duplicados"], "fuera_horario": s["fuera_horario"], "a_personales": s["a_personales"],
         "bajas_ignoradas": s["bajas_ignoradas"], "frenos": int(await get("frenos_etapa", "0") or 0)}
    ok, checks = parametros_cumplidos(p)
    if ok and not await get("notif_param"):
        await put("estado", "parametros_cumplidos")
        await put("notif_param", time.time())
        etapa = int(await get("etapa", "1") or 1)
        analisis = await analizar(s)
        await put("analisis", analisis)
        await evento("parametros", f"Parámetros cumplidos en la etapa {etapa}")
        await avisar(f"✅ Parámetros cumplidos para subir de nivel (etapa {etapa} → {min(etapa + 1, 4)}).\n"
                     f"Contactados {s['enviados']}, respondieron {s['respondieron']}, citas {s['citas']}, bajas {s['bajas']}.\n"
                     "Mientras decides, no se abre cupo nuevo. Decide en el Mando → Despegue: Subir, Repetir o Simulación.")


async def analizar(s: Dict[str, Any]) -> str:
    lote = await q("SELECT nombre, canal, mensaje FROM despegue_lote WHERE estado IN ('enviado','baja') LIMIT 30")
    resumen = [f"- {l['nombre']} ({l['canal']}): " + ("respondió: «" + s['por_lead'].get(str(k), {}).get('ultimo', '') + "»"
                                                     if s['por_lead'].get(str(k), {}).get('respondio') else "sin respuesta")
               for k, l in zip([x["lead_id"] for x in await q("SELECT lead_id FROM despegue_lote WHERE estado IN ('enviado','baja') LIMIT 30")], lote)]
    pedido = ("Analiza el lote piloto de prospección de ENERGYA y escribe en español sencillo, máximo 180 palabras: "
              "1) qué funcionó, 2) objeciones o problemas, 3) qué ajustar antes de la siguiente etapa, 4) recomendación: "
              "subir, repetir o ajustar.\n"
              f"Datos: contactados {s['enviados']}, respondieron {s['respondieron']}, citas {s['citas']}, bajas {s['bajas']}, "
              f"fallas WhatsApp {s['wa_fallidos']}/{s['wa_enviados']}, rebotes {s['mail_fallidos']}/{s['mail_enviados']}.\n"
              + "\n".join(resumen)[:3000])
    try:
        import llamadas_sim as ls
        return (await asyncio.wait_for(ls._closer_chat([{"role": "user", "content": pedido}], 700), timeout=30)).strip()
    except Exception:
        return "No pude generar el análisis automático; revisa la bitácora."


async def resumen_diario() -> None:
    t = ahora_local()
    estado = await get("estado", "inactivo")
    if estado not in ("activo", "pausado", "parametros_cumplidos") or t.hour < 19 or t.weekday() > 5:
        return
    hoy = t.strftime("%Y-%m-%d")
    if (await get("resumen_dia")) == hoy:
        return
    await put("resumen_dia", hoy)
    s = await metricas()
    await avisar(f"🛫 Resumen del despegue ({hoy}): contactados {s['enviados']} de {s['total']}, respondieron "
                 f"{s['respondieron']}, citas {s['citas']}, bajas {s['bajas']}, fallas WhatsApp {s['wa_fallidos']}.")


async def bucle() -> None:
    await asyncio.sleep(20)
    n = 0
    while True:
        try:
            await asegurar()
            await liberar_copiloto()
            await enviar_siguiente()
            if n % 2 == 0:
                await revisar()
                await resumen_diario()
        except Exception as e:
            _log(f"despegue: {type(e).__name__}: {str(e)[:160]}", "WARNING")
        n += 1
        await asyncio.sleep(60)


# ═══ ESTADO PARA EL MANDO ═══════════════════════════════════════════════════
async def estado_completo() -> Dict[str, Any]:
    await asegurar()
    etapa = int(await get("etapa", "1") or 1)
    estado = await get("estado", "inactivo")
    lote = await q("SELECT lead_id, nombre, canal, telefono, email, zona, mensaje, asunto, estado, enviado_ts, canario "
                   "FROM despegue_lote WHERE estado!='quitado' ORDER BY canario DESC, canal, nombre")
    s = await metricas() if estado not in ("inactivo", "propuesto") else {"por_lead": {}}
    for f in lote:
        f.update(s.get("por_lead", {}).get(str(f["lead_id"]), {}))
    ult = float(await get("ultimo_envio_ts", "0") or 0)
    checks = []
    if estado not in ("inactivo", "propuesto"):
        _, checks = parametros_cumplidos({"total": s["total"], "enviados": s["enviados"],
                                          "horas_desde_ultimo": (time.time() - ult) / 3600 if ult else 0,
                                          "duplicados": s["duplicados"], "fuera_horario": s["fuera_horario"],
                                          "a_personales": s["a_personales"], "bajas_ignoradas": s["bajas_ignoradas"],
                                          "frenos": int(await get("frenos_etapa", "0") or 0)})
    s.pop("por_lead", None)
    cop = await q("SELECT id, nombre, destino, body, estado, ts, liberar_ts FROM despegue_copiloto ORDER BY id DESC LIMIT 15")
    ev = await q("SELECT ts, tipo, detalle FROM despegue_eventos ORDER BY id DESC LIMIT 40")
    return {"ok": True, "etapa": etapa, "etapas": ETAPAS, "estado": estado, "sandbox": await _sandbox_on(),
            "copiloto": (await get("copiloto", "1")) == "1", "copiloto_ok_seguidas": int(await get("copiloto_ok_seguidas", "0") or 0),
            "freno_motivo": await get("freno_motivo"), "analisis": await get("analisis"),
            "proximo_envio_ts": float(await get("proximo_envio_ts", "0") or 0), "metricas": s, "checks": checks,
            "lote": lote, "copiloto_cola": cop, "eventos": ev, "horario_ok": horario_ok(ahora_local())}


async def _cerrar_y_cambiar_etapa(nueva: int, motivo: str) -> None:
    await q("UPDATE despegue_lote SET estado='cerrado' WHERE estado IN ('propuesto','aprobado','enviado','llamada')")
    for k, v in (("etapa", nueva), ("estado", "inactivo"), ("frenos_etapa", 0), ("notif_param", ""),
                 ("duplicados", 0), ("analisis", ""), ("proximo_envio_ts", 0)):
        await put(k, v)
    await evento("nivel", motivo)


async def decidir(accion: str) -> Dict[str, Any]:
    await asegurar()
    estado = await get("estado", "inactivo")
    etapa = int(await get("etapa", "1") or 1)
    if accion == "pausar" and estado == "activo":
        await put("estado", "pausado")
        await evento("pausa", "Ervin pausó los envíos")
    elif accion == "reanudar" and estado == "pausado":
        await put("estado", "activo")
        await evento("pausa", "Ervin reanudó los envíos")
    elif accion == "simulacion":
        await frenar(["decisión de Ervin"], manual=True)
    elif accion == "subir":                 # Ervin decide: con o sin parámetros cumplidos
        if etapa >= 4:
            return {"ok": False, "error": "Ya estás en la etapa libre."}
        forzado = estado != "parametros_cumplidos"
        await _cerrar_y_cambiar_etapa(etapa + 1, (f"Ervin subió a la etapa {etapa + 1} por decisión propia "
                                                  "(sin esperar los parámetros)") if forzado else
                                      f"Subimos a la etapa {etapa + 1} de común acuerdo")
    elif accion == "bajar":
        if etapa <= 1:
            return {"ok": False, "error": "Ya estás en la primera etapa."}
        await _cerrar_y_cambiar_etapa(etapa - 1, f"Ervin bajó a la etapa {etapa - 1}")
    elif accion == "repetir" and estado in ("parametros_cumplidos", "frenado"):
        await q("UPDATE despegue_lote SET estado='cerrado' WHERE estado IN ('aprobado','enviado','llamada')")
        for k, v in (("estado", "inactivo"), ("frenos_etapa", 0), ("notif_param", ""), ("duplicados", 0)):
            await put(k, v)
        await evento("nivel", f"Se repite la etapa {etapa} con un lote nuevo")
    elif accion == "copiloto_on":
        await put("copiloto", "1")
        await put("copiloto_ok_seguidas", 0)
    elif accion == "copiloto_off":
        await put("copiloto", "0")
    else:
        return {"ok": False, "error": "Esa acción no aplica en el estado actual."}
    await publicar_reales()
    return {"ok": True}


def mount(app, query_fn, push_event=None) -> None:
    from fastapi.responses import JSONResponse
    global _Q, _push
    _Q, _push = query_fn, push_event

    def _interno(request: Request) -> bool:
        it = os.environ.get("INTERNAL_TOKEN", "")
        return bool(it and hmac.compare_digest(request.headers.get("x-internal-token", ""), it))

    def _admin(request: Request) -> bool:
        pin = os.environ.get("CAMPO_ADMIN_PIN", "")
        a = request.headers.get("x-campo-admin", "")
        return _interno(request) or bool(pin and a and hmac.compare_digest(a, pin))

    def _no():
        return JSONResponse({"ok": False, "error": "Clave de administrador incorrecta."}, 403)

    async def _j(request: Request) -> Dict[str, Any]:
        try:
            b = await request.json()
            return b if isinstance(b, dict) else {}
        except Exception:
            return {}

    @app.get("/api/despegue/estado")
    async def _est(request: Request):
        if not _admin(request):
            return _no()
        return JSONResponse(await estado_completo(), headers={"Cache-Control": "no-store"})

    @app.post("/api/despegue/proponer")
    async def _pro(request: Request):
        if not _admin(request):
            return _no()
        b = await _j(request)
        return await proponer(b.get("canarios") if isinstance(b.get("canarios"), list) else [])

    @app.post("/api/despegue/lote")
    async def _lot(request: Request):
        if not _admin(request):
            return _no()
        b = await _j(request)
        lid, acc = str(b.get("lead_id") or ""), str(b.get("accion") or "")
        if (await get("estado")) != "propuesto":
            return JSONResponse({"ok": False, "error": "Sólo se edita un lote propuesto, antes de arrancar."}, 400)
        if acc == "quitar":
            await q("UPDATE despegue_lote SET estado='quitado' WHERE lead_id=?", (lid,))
        elif acc == "editar":
            await q("UPDATE despegue_lote SET mensaje=?, asunto=COALESCE(?, asunto) WHERE lead_id=?",
                    (str(b.get("mensaje") or "")[:1500], b.get("asunto"), lid))
        elif acc == "canario":
            tel = d10(b.get("telefono"))
            if not tel:
                return JSONResponse({"ok": False, "error": "Número de 10 dígitos."}, 400)
            x = {"lead_id": "c:" + tel, "business_name": str(b.get("nombre") or "Canario"), "canal": "whatsapp", "location": ""}
            msg, _ = await redactar(x)
            await q("INSERT OR REPLACE INTO despegue_lote (lead_id, nombre, canal, telefono, email, zona, mensaje, asunto, "
                    "estado, etapa, canario, ts) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                    ("c:" + tel, x["business_name"], "whatsapp", tel, "", "", msg, "", "propuesto",
                     int(await get("etapa", "1") or 1), 1, time.time()))
            try:
                await q("INSERT OR REPLACE INTO contactos_filtro (numero, tipo, nombre, ts) VALUES (?,?,?,?)",
                        (tel, "cliente", x["business_name"], time.time()))
            except Exception:
                pass
        else:
            return JSONResponse({"ok": False, "error": "Acción desconocida."}, 400)
        return {"ok": True}

    @app.post("/api/despegue/arrancar")
    async def _arr(request: Request):
        if not _admin(request):
            return _no()
        r = await arrancar()
        return r if r.get("ok") else JSONResponse(r, 400)

    @app.post("/api/despegue/decidir")
    async def _dec(request: Request):
        if not _admin(request):
            return _no()
        r = await decidir(str((await _j(request)).get("accion") or ""))
        return r if r.get("ok") else JSONResponse(r, 400)

    @app.post("/api/despegue/llamada")
    async def _lla(request: Request):
        if not _admin(request):
            return _no()
        lid = str((await _j(request)).get("lead_id") or "")
        await q("UPDATE despegue_lote SET estado='llamada', enviado_ts=? WHERE lead_id=? AND canal='llamada' AND estado='aprobado'",
                (time.time(), lid))
        await evento("llamada", f"Ervin registró la llamada al prospecto {lid}")
        return {"ok": True}

    @app.post("/api/despegue/copiloto")
    async def _cop(request: Request):
        if not _admin(request):
            return _no()
        b = await _j(request)
        if b.get("id") and b.get("accion") in ("frenar", "corregir"):
            txt = (f"✋ {int(b['id'])}" if b["accion"] == "frenar" else f"✏️ {int(b['id'])} {b.get('texto') or ''}")
        else:
            txt = str(b.get("texto") or "")
        return await copiloto_accion(txt)

    @app.get("/api/despegue/diag")
    async def _dia(request: Request):
        if not _admin(request):
            return _no()
        d = await q("SELECT direction, COUNT(*) AS n FROM convo_turns GROUP BY direction")
        c = await q("SELECT contact FROM convo_turns ORDER BY ts DESC LIMIT 3")
        return {"ok": True, "direcciones": d, "contactos_ejemplo": c}

    try:
        loop = asyncio.get_event_loop()
        if not getattr(mount, "_bucle", None):
            mount._bucle = loop.create_task(bucle())  # type: ignore[attr-defined]
    except Exception:
        pass
