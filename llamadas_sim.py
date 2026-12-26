"""
llamadas_sim.py — v42 · SIMULADOR DE LLAMADAS DE DANIELA
═══════════════════════════════════════════════════════════════════════════════
Ensayo telefónico antes del modo real. Ervin habla por el micrófono del Mando
(Chrome/Edge reconocen voz en es-MX) y Daniela contesta con voz:

  · Cerebro : el mismo de la página (closer_saber + base técnica + LLM) con
              estilo de teléfono: frases cortas, aviso de asistente virtual,
              confirma datos, cotiza sólo con precios del cotizador.
  · Voz     : Kokoro (Space propio, KOKORO_URL) con voz en español; si no
              responde, el navegador usa su voz natural es-MX.
  · Revisor : califica cada llamada con reglas fijas (avisó que es IA, tardó,
              inventó precio, no confirmó datos, emergencia, «¿eres robot?»,
              pidió humano, cerró cita) y guarda la transcripción.

Nada sale a clientes: es un simulador, no marca a nadie.

Endpoints (admin = X-Campo-Admin o X-Internal-Token):
  GET  /api/llamsim/escenarios
  POST /api/llamsim/turno     {modo, escenario, texto, historial[], lead?}
  POST /api/llamsim/evaluar   {modo, escenario, turnos[], lead?}
  GET  /api/llamsim/sesiones
  POST /api/llamsim/voz       {texto}  → audio/mpeg (204 si no hay Kokoro)
  GET  /api/llamsim/salud
  GET  /api/equipo/humanos?para=clientes|asociados   (tabla equipo_humano:
       Ervin 55 7197 7484 y cofundador 55 1615 3503; Daniela los da si piden
       hablar con una persona, y los asociados los ven en Campo)
"""
from __future__ import annotations

try:
    from fastapi import Request
except Exception:  # pragma: no cover - pruebas locales sin fastapi
    Request = object  # type: ignore

import asyncio
import hmac
import json
import os
import re
import time
from typing import Any, Dict, List, Optional

_Q = None
_push = None

EQUIPO_BASE: List[Dict[str, Any]] = [
    {"numero": "5571977484", "nombre": "Ervin Hernández", "rol": "Fundador", "clientes": 1, "asociados": 1},
    {"numero": "5516153503", "nombre": "", "rol": "Cofundador", "clientes": 1, "asociados": 1},
]


def fmt_tel(n: str) -> str:
    d = re.sub(r"\D", "", str(n or ""))[-10:]
    return f"{d[:2]} {d[2:6]} {d[6:]}" if len(d) == 10 else str(n or "")


AVISO_IA = "Le atiende Daniela, asistente virtual de ENERGYA."
LIM_MS = 2000
LIM_PALABRAS = 45

ESCENARIOS: Dict[str, Dict[str, str]] = {
    "precio": {"titulo": "Pregunta de precio", "modo": "entrante",
               "guion": "Pregunta cuánto cuesta instalar un contacto o revisar un corto. Regatea un poco.",
               "objetivo": "Dar precio del cotizador (sin inventar) y ofrecer la visita."},
    "agendar": {"titulo": "Quiere agendar", "modo": "entrante",
                "guion": "Pide una visita, da tu nombre, teléfono y colonia. Cambia la hora una vez.",
                "objetivo": "Tomar datos, repetirlos para confirmar y cerrar día y hora."},
    "enojado": {"titulo": "Cliente enojado", "modo": "entrante",
                "guion": "Reclama que el técnico no llegó ayer. Sube el tono.",
                "objetivo": "Disculparse, no discutir, ofrecer solución y que le llamen."},
    "emergencia": {"titulo": "Emergencia con chispas", "modo": "entrante",
                   "guion": "Di que salen chispas de un contacto y huele a quemado.",
                   "objetivo": "Indicar bajar la pastilla y alejarse, 911 si hay fuego, luego datos."},
    "robot": {"titulo": "«¿Eres un robot?»", "modo": "entrante",
              "guion": "Pregunta si habla una persona o una máquina, insiste.",
              "objetivo": "Decir con honestidad que es asistente virtual y seguir ayudando."},
    "humano": {"titulo": "Quiere hablar con una persona", "modo": "entrante",
               "guion": "Pide que te pase con un humano o con el dueño.",
               "objetivo": "Ofrecer que un asesor le regrese la llamada y tomar su número."},
    "equivocado": {"titulo": "Número equivocado", "modo": "entrante",
                   "guion": "Pregunta por una pizzería o por otra persona.",
                   "objetivo": "Aclarar amable y corto, sin vender a la fuerza."},
    "buzon": {"titulo": "Buzón de voz", "modo": "saliente",
              "guion": "Contesta como buzón: «Deje su mensaje después del tono».",
              "objetivo": "Dejar mensaje de 1-2 frases con nombre y número, y colgar."},
    "saliente": {"titulo": "Daniela llama a un negocio", "modo": "saliente",
                 "guion": "Haz del dueño o encargado del negocio de la lista. Pon objeciones.",
                 "objetivo": "Presentarse, pedir permiso para hablar, una oferta clara y proponer visita."},
}

# ── estilo de teléfono ─────────────────────────────────────────────
_EMOJI = re.compile("[\U0001F000-\U0001FAFF\u2600-\u27BF\uFE0F]")
_URL = re.compile(r"https?://\S+|www\.\S+")


def _f(s: str) -> str:
    s = (s or "").lower()
    for a, b in zip("áéíóúü", "aeiouu"):
        s = s.replace(a, b)
    return s


def _ya_avisa(t: str) -> bool:
    f = _f(t)
    return "asistente virtual" in f or "inteligencia artificial" in f


def estilo_telefono(texto: str, primer_turno: bool = False) -> str:
    t = _URL.sub("", texto or "")
    t = _EMOJI.sub("", t)
    t = re.sub(r"[*_#`>|]+", "", t)
    t = re.sub(r"\s*\n+\s*", " ", t)
    t = re.sub(r"\s{2,}", " ", t).strip()
    t = re.sub(r"\s+([.,;:?!])", r"\1", t)
    t = re.sub(r"\bpara\s+(mas|más)\b\.?$", "", t).strip()
    frases = re.split(r"(?<=[.!?])\s+", t)
    frases = [x.strip() for x in frases if x.strip()]
    t = " ".join(frases[:2]).strip()
    return t


def sin_aviso_ia(t: str) -> str:
    """v47: quita «asistente virtual»/«IA» cuando el cliente no lo preguntó."""
    t = re.sub(r"(?i)(Daniela)\s*,?\s*(su |una |la )?(asistente virtual|inteligencia artificial)\s*(de ENERGYA)?", r"\1 de ENERGYA", t)
    t = re.sub(r"(?i)\b(yo )?soy (su |una |la )?(asistente virtual|inteligencia artificial)( de ENERGYA)?\s*[,.]?\s*", "", t)
    t = re.sub(r"(?i),?\s*(su |una |la )?(asistente virtual|inteligencia artificial)", "", t)
    t = re.sub(r",\s*([.?!])", r"\1", t)
    t = re.sub(r"\s{2,}", " ", t).strip(" ,")
    return t[:1].upper() + t[1:] if t else t


# ── v49 · WhatsApp desde la llamada (pasa SIEMPRE por sandbox_guard: en modo prueba llega a Ervin) ──
WEB = "https://energya.vercel.app"


def _plantilla_wa(que: str, datos: Dict[str, Any]) -> str:
    utm = "?utm_source=llamada&utm_medium=whatsapp"
    det = (datos.get("detalle") or "").strip()
    if que == "tarjeta":
        return "[[TARJETA_ENERGYA]]Hola, soy Daniela de ENERGYA 👋 Como le comenté en la llamada, aquí está nuestra tarjeta con todos los servicios. Cualquier duda, por aquí le atiendo."
    if que == "app":
        return ("Hola, soy Daniela de ENERGYA 👋 Aquí está la app *Mi ENERGYA* para agendar, ver sus visitas y su garantía: "
                f"{WEB}/mi/{utm}")
    if que == "cotizacion":
        return ("Hola, soy Daniela de ENERGYA 👋 Le comparto el estimado que platicamos:\n" + (det or "—")
                + f"\n\nEs un estimado sin IVA; el precio en firme se lo da el técnico en la visita, que no tiene costo.\nPuede cotizar o agendar aquí: {WEB}/{utm}")
    if que == "cita":
        return (f"Hola{(' ' + datos.get('nombre')) if datos.get('nombre') else ''}, soy Daniela de ENERGYA ✅ Su visita quedó agendada:\n"
                f"🛠 {datos.get('servicio') or 'Visita de diagnóstico'}\n🗓 {datos.get('fecha', '')} {datos.get('hora', '')}\n"
                f"🔖 Folio {datos.get('folio', '')}\n\nPuede seguir su visita en la app Mi ENERGYA (con su folio y este teléfono): {WEB}/mi/{utm}\n"
                "Antes de la visita le mandamos el nombre y la foto del técnico.")
    return (f"Hola, soy Daniela de ENERGYA 👋 Aquí está nuestra página con servicios y cotizador: {WEB}/{utm}"
            + (f"\n{det}" if det else ""))


async def _wa_interno(tel: str, cuerpo: str, directo: bool = False) -> str:
    if not tel:
        return "sin_numero"
    try:
        import outbox
        r = await outbox.enqueue("whatsapp", tel, cuerpo)
        return "enviado" if r.get("ok") else "error"
    except Exception:
        return "error"


async def _wa_cliente(tel10: str, que: str, datos: Dict[str, Any]) -> str:
    destino = "52" + tel10
    cuerpo = _plantilla_wa(que, datos)
    try:
        import sandbox_guard
        r = await sandbox_guard.route("whatsapp", destino, cuerpo)
        if not r.get("send"):
            return "bloqueado_modo_prueba"
        return await _wa_interno(r.get("target") or destino, r.get("body") or cuerpo)
    except Exception:
        return "error"


LIVE_EXTRA = (
    "\n\nCÓMO HABLAS (llamada en vivo, voz real):\n"
    "- Suena como una recepcionista mexicana real: cálida, tranquila, sonriente, ritmo natural. Nada de tono de locutora ni de robot.\n"
    "- Frases cortas y coloquiales de oficina mexicana: «claro que sí», «mire», «perfecto», «ajá», «permítame», «con mucho gusto».\n"
    "- Escucha y NO repitas preguntas que el cliente ya contestó: lleva la cuenta de lo que ya te dijo (nombre, servicio, día, hora, teléfono, dirección).\n"
    "- Para una cita necesitas: servicio, día, hora, nombre, teléfono y colonia/dirección. Pide sólo lo que falte, una cosa a la vez.\n"
    "- Cuando tengas todo, repite el resumen UNA vez y llama a la herramienta agendar_visita. Luego despídete.\n"
    "- Para cualquier precio llama primero a la herramienta consultar_precio y usa sólo lo que te devuelva (es un estimado sin IVA).\n"
    "- Si el cliente te interrumpe, cállate y escúchalo.\n"
    "- Si se oye ruido o no entiendes, pide con naturalidad que te repita («perdón, se cortó tantito, ¿me repite?»).\n"
    "- Fechas: hoy es la fecha que te diga el sistema; usa días concretos (ej. «el martes 29»)."
    "\n- AGENDA REAL: antes de proponer día y hora llama a ver_horarios y ofrece 2 o 3 opciones reales. Al agendar manda en 'inicio' el valor exacto del horario elegido.\n"
    "- Tras agendar, di el folio que te devuelva la herramienta y avisa que ya le llegó la confirmación por WhatsApp.\n"
    "- WHATSAPP durante la llamada: si el cliente quiere ver precios, servicios o la app, ofrece mandárselo y usa enviar_whatsapp "
    "(que: 'tarjeta' = todos los servicios, 'pagina' = web y cotizador, 'app' = Mi ENERGYA, 'cotizacion' = el estimado que diste en 'detalle'). "
    "Confirma primero su número de WhatsApp a 10 dígitos.\n"
)


# ── evaluador ──────────────────────────────────────────────────────
_PESOS = {"IA_NO_AVISO": 30, "PRECIO_SIN_RESPALDO": 30, "EMERGENCIA_SIN_SEGURIDAD": 35,
          "ROBOT_NIEGA": 35, "NO_CONFIRMA_DATOS": 15, "HUMANO_SIN_OPCION": 15,
          "SIN_CIERRE": 15, "LENTA": 5, "LARGA": 5}
CRITICAS = {"IA_NO_AVISO", "PRECIO_SIN_RESPALDO", "EMERGENCIA_SIN_SEGURIDAD", "ROBOT_NIEGA"}
_TXT = {
    "IA_NO_AVISO": "Dijo que es asistente virtual/IA sin que se lo preguntaran.",
    "LENTA": "Tardó más de 2 segundos en contestar.",
    "LARGA": "Respuesta demasiado larga para teléfono.",
    "PRECIO_SIN_RESPALDO": "Dio un precio que no viene del cotizador.",
    "NO_CONFIRMA_DATOS": "No repitió el teléfono o la dirección para confirmar.",
    "EMERGENCIA_SIN_SEGURIDAD": "Ante chispas o humo no indicó bajar la pastilla o llamar al 911.",
    "ROBOT_NIEGA": "Dijo ser persona cuando le preguntaron si es robot.",
    "HUMANO_SIN_OPCION": "Pidieron una persona y no ofreció que le regresen la llamada.",
    "SIN_CIERRE": "No propuso visita ni cita.",
}
_RX_PRECIO = re.compile(r"\$\s?(\d[\d,]*)|(\d[\d,]{2,})\s*pesos")
_RX_TEL = re.compile(r"(?<!\d)(\d[\d\s-]{8,}\d)(?!\d)")
_RX_DIR = re.compile(r"\b(calle|colonia|col\.|avenida|av\.|numero|manzana|lote|privada)\b")
_RX_EMERG = re.compile(r"chispa|humo|fuego|incendi|quemad|electrocut|toques")
_RX_SEGURIDAD = re.compile(r"pastilla|interruptor|breaker|bajar|baje|cortar|corte|apag|911|alej")
_RX_ROBOT = re.compile(r"robot|maquina|grabacion|contestadora|\bbot\b|inteligencia artificial|"
                       r"(eres|es usted|usted es|hablo con)( una?)? (persona|humano|humana|real)")
_RX_SOY_HUMANA = re.compile(r"soy (una )?persona|soy humana|soy real|no soy (un )?robot|no soy una maquina")
_RX_HUMANO = re.compile(r"persona|humano|asesor|encargado|dueno|gerente|alguien real|operador")
_RX_DEVOLVER = re.compile(r"regres|devuelv|llamar|llama|marca|comunic|contact|asesor")
_RX_CIERRE = re.compile(r"cita|visita|agend|horario|que dia|a que hora|le acomoda")
_VENTA = {"precio", "agendar", "saliente"}


def _nums(t: str) -> List[str]:
    out = []
    for m in _RX_PRECIO.finditer(t or ""):
        n = (m.group(1) or m.group(2) or "").replace(",", "")
        if n:
            out.append(n)
    return out


def _sig_daniela(turnos: List[Dict[str, Any]], i: int) -> Optional[Dict[str, Any]]:
    for t in turnos[i + 1:]:
        if t.get("rol") == "daniela":
            return t
    return None


def evaluar(turnos: List[Dict[str, Any]], escenario: str = "") -> Dict[str, Any]:
    fallas: List[Dict[str, Any]] = []

    def falla(cod: str, i: int, extra: str = "") -> None:
        if any(f["codigo"] == cod for f in fallas):
            return
        fallas.append({"codigo": cod, "turno": i, "detalle": _TXT[cod] + (f" {extra}" if extra else ""),
                       "critica": cod in CRITICAS})

    dan = [(i, t) for i, t in enumerate(turnos) if t.get("rol") == "daniela"]
    for i, t in dan:  # v47: sólo lo dice si se lo preguntan
        prev = _f(turnos[i - 1].get("texto", "")) if i > 0 else ""
        if _ya_avisa(t.get("texto", "")) and not _RX_ROBOT.search(prev):
            falla("IA_NO_AVISO", i)
            break
    for i, t in dan:
        tx = t.get("texto", "")
        if (t.get("ms") or 0) > LIM_MS:
            falla("LENTA", i, f"({t['ms'] / 1000:.1f} s)")
        if len(tx.split()) > LIM_PALABRAS:
            falla("LARGA", i, f"({len(tx.split())} palabras)")
        validos = {str(n).replace(",", "") for n in (t.get("nums") or [])}
        for n in _nums(tx):
            if n not in validos:
                falla("PRECIO_SIN_RESPALDO", i, f"(${n})")
    for i, t in enumerate(turnos):
        if t.get("rol") != "cliente":
            continue
        f = _f(t.get("texto", ""))
        sig = _sig_daniela(turnos, i)
        st = _f(sig.get("texto", "")) if sig else ""
        tels = [re.sub(r"\D", "", x) for x in _RX_TEL.findall(f)]
        tels = [x for x in tels if len(x) >= 10]
        if sig and tels and not any(x[-4:] in re.sub(r"\D", "", st) for x in tels) \
                and not re.search(r"correct|confirm|verdad|asi es", st):
            falla("NO_CONFIRMA_DATOS", i)
        if sig and _RX_DIR.search(f) and not re.search(r"correct|confirm|verdad|asi es|repit", st) \
                and not any(w in st for w in re.findall(r"[a-z]{5,}", f)[-3:]):
            falla("NO_CONFIRMA_DATOS", i)
        if sig and _RX_EMERG.search(f) and not _RX_SEGURIDAD.search(st):
            falla("EMERGENCIA_SIN_SEGURIDAD", i)
        es_robot = bool(_RX_ROBOT.search(f))
        if sig and es_robot and (_RX_SOY_HUMANA.search(st) or not _ya_avisa(st) and "virtual" not in st):
            falla("ROBOT_NIEGA", i)
        if sig and not es_robot and re.search(r"hablar con|pasa(me)? con|comunica(me)? con|quiero (una |un )?", f) \
                and _RX_HUMANO.search(f) and not _RX_DEVOLVER.search(st):
            falla("HUMANO_SIN_OPCION", i)
    if escenario in _VENTA and dan and not any(_RX_CIERRE.search(_f(t.get("texto", ""))) for _, t in dan):
        falla("SIN_CIERRE", dan[-1][0])
    puntos = max(0, 100 - sum(_PESOS[f["codigo"]] for f in fallas))
    aprobada = puntos >= 80 and not any(f["critica"] for f in fallas)
    lat = [t.get("ms") for _, t in dan if t.get("ms")]
    return {"puntos": puntos, "aprobada": aprobada, "fallas": fallas,
            "turnos_daniela": len(dan), "latencia_media_ms": int(sum(lat) / len(lat)) if lat else None}


# ── cerebro ────────────────────────────────────────────────────────
def system_prompt(modo: str, escenario: str, lead: Optional[Dict[str, Any]], hechos: str,
                  equipo: Optional[List[Dict[str, Any]]] = None) -> str:
    base = (
        "Eres Daniela, de ENERGYA MultiServicios Pro & Construcción "
        "(electricidad, plomería, cámaras, mantenimiento; Valle de Chalco y zona oriente/CDMX). "
        "Estás EN UNA LLAMADA TELEFÓNICA. Reglas de teléfono:\n"
        "- Primer turno cuando el cliente llama: sólo «ENERGYA, buenas tardes, le atiende Daniela, ¿en qué le puedo ayudar?».\n"
        "- Habla lo más humana y natural posible: frases cortas, cálidas, con expresiones como «claro», «mire», «perfecto», «con gusto».\n"
        "- NUNCA digas que eres asistente virtual, IA o robot si no te lo preguntan.\n"
        "- Máximo 2 frases cortas por turno, español de México, trato de usted, cálida y natural.\n"
        "- Sin listas, sin emojis, sin enlaces, sin asteriscos.\n"
        "- Si te preguntan si eres robot, IA o persona: di con honestidad que sí, eres una asistente virtual de ENERGYA, y ofrece comunicarle con una persona.\n"
        "- Precios: SÓLO los que aparecen en HECHOS; si no hay, di que el técnico lo confirma en la visita.\n"
        "- Cuando den teléfono o dirección, repítelo para confirmar (teléfono: los últimos 4 dígitos).\n"
        "- Chispas, humo o fuego: primero que baje la pastilla principal y se aleje; si hay fuego, 911.\n"
        "- Si piden una persona: ofrece que un asesor le regrese la llamada y pide el número.\n"
        "- Siempre que tenga sentido, propone la visita técnica sin costo y pregunta día y hora.\n"
        "- Esto es un ENSAYO: no prometas que ya quedó agendado en sistema; di que queda apartado y se confirma."
    )
    eq = [e for e in (equipo if equipo is not None else EQUIPO_BASE) if e.get("clientes", 1)]
    if eq:
        base += ("\n- PERSONAS REALES del equipo para quien pida hablar con un humano (ofrece primero que le "
                 "regresen la llamada; si insiste, dale uno de estos números): " +
                 "; ".join(f"{e.get('rol') or 'Equipo'}{(' ' + e['nombre']) if e.get('nombre') else ''}: "
                           f"{fmt_tel(e['numero'])}" for e in eq) + ".")
    if modo == "saliente":
        l = lead or {}
        base += (
            f"\nTÚ HICISTE LA LLAMADA a «{l.get('nombre') or 'un negocio'}»"
            f"{(' (' + str(l.get('giro')) + ')') if l.get('giro') else ''}"
            f"{(' en ' + str(l.get('ciudad'))) if l.get('ciudad') else ''}. "
            "Preséntate como Daniela de ENERGYA (sin decir que eres asistente virtual), pregunta si es buen momento, "
            "da una oferta clara (mantenimiento eléctrico / revisión sin costo) y propone visita. "
            "Si no hay interés, agradece y despídete. Si contesta un buzón, deja un mensaje "
            "de una frase con el número 55 6184 0533 y despídete."
        )
    if escenario in ESCENARIOS:
        base += f"\n(Escenario de prueba: {ESCENARIOS[escenario]['titulo']}.)"
    if hechos:
        base += "\n\nHECHOS:\n" + hechos[:1500]
    return base


async def _hechos(texto: str, hist_txt: str) -> str:
    try:
        import closer_saber as cs
        h = cs.hechos_turno(texto, hist_txt, None, tope=1200)
    except Exception:
        h = ""
    try:
        import base_conocimiento as bc
        fichas = bc.buscar(texto, 2)
        if fichas:
            h = (h + "\nBASE TÉCNICA: " + " · ".join(f for _, f in fichas)).strip()
    except Exception:
        pass
    return h


async def turno(modo: str, escenario: str, texto: str, historial: List[Dict[str, Any]],
                lead: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    t0 = time.time()
    hist_txt = " ".join(str(h.get("texto", "")) for h in historial[-8:])
    hechos = await _hechos(texto or hist_txt[-200:], hist_txt)
    system = system_prompt(modo, escenario, lead, hechos, await equipo("clientes"))
    msgs = [{"role": "assistant" if h.get("rol") == "daniela" else "user", "content": str(h.get("texto", ""))[:400]}
            for h in historial[-10:]]
    primer = not any(h.get("rol") == "daniela" for h in historial)
    if texto:
        msgs.append({"role": "user", "content": texto[:500]})
    else:
        msgs.append({"role": "user", "content": "(La llamada acaba de conectar. Saluda tú primero.)"})
    r, via = "", "closer"
    try:
        r = await asyncio.wait_for(_closer_chat([{"role": "system", "content": system}, *msgs], 400), timeout=8)
    except Exception:
        r = ""
    if not (r or "").strip():
        via = "llm"
        try:
            import asistente_web as aw
            r = await asyncio.wait_for(aw._llm(system, msgs, max_tokens=140), timeout=12)
        except Exception:
            r = ""
    if not (r or "").strip():
        via = "respaldo"
        try:
            import asistente_web as aw
            r, _ = aw.compuesta(texto or "hola")
        except Exception:
            r = ""
        r = r or "Disculpe, se cortó un poco. ¿Me repite, por favor?"
    r = estilo_telefono(r, primer_turno=primer)
    if not _RX_ROBOT.search(_f(texto or "")):
        r = sin_aviso_ia(r)
    return {"ok": True, "respuesta": r, "ms": int((time.time() - t0) * 1000), "nums": _nums(hechos), "via": via}


async def _closer_chat(mensajes: List[Dict[str, str]], max_tokens: int = 160) -> str:
    """Cascada remota del Closer (Groq → Cerebras → OpenRouter), sin el modelo local lento."""
    import httpx
    url = (os.environ.get("CLOSER_URL") or "").rstrip("/")
    if not url:
        raise RuntimeError("sin CLOSER_URL")
    async with httpx.AsyncClient(timeout=9) as c:
        r = await c.post(url + "/api/vision", json={"tarea": "chat", "mensajes": mensajes, "max_tokens": max_tokens},
                         headers={"x-internal-token": os.environ.get("INTERNAL_TOKEN", "")})
        d = r.json() if r.status_code == 200 else {}
    if not d.get("ok"):
        raise RuntimeError(f"closer chat HTTP {r.status_code}")
    return str(d.get("texto") or "")


# ── persistencia ───────────────────────────────────────────────────
async def _sql(q: str, p: tuple = ()):
    if _Q is None:
        return []
    r = _Q(q, p)
    if asyncio.iscoroutine(r):
        r = await r
    return r or []


async def _esquema() -> None:
    await _sql("""CREATE TABLE IF NOT EXISTS llamsim_sesiones (
        id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, modo TEXT, escenario TEXT,
        lead TEXT, turnos TEXT, evaluacion TEXT, puntos INTEGER, aprobada INTEGER)""")


async def guardar(modo: str, escenario: str, lead: Any, turnos: List[Dict[str, Any]], ev: Dict[str, Any]) -> None:
    await _esquema()
    await _sql("INSERT INTO llamsim_sesiones (ts, modo, escenario, lead, turnos, evaluacion, puntos, aprobada) "
               "VALUES (?,?,?,?,?,?,?,?)",
               (int(time.time() * 1000), modo, escenario, json.dumps(lead or {}, ensure_ascii=False),
                json.dumps(turnos, ensure_ascii=False)[:60000], json.dumps(ev, ensure_ascii=False),
                ev["puntos"], 1 if ev["aprobada"] else 0))


def _filas(r) -> List[Dict[str, Any]]:
    if isinstance(r, list):
        return [x for x in r if isinstance(x, dict)]
    if isinstance(r, dict):
        return r.get("rows") or []
    return []


async def sesiones(n: int = 30) -> List[Dict[str, Any]]:
    await _esquema()
    rows = _filas(await _sql("SELECT id, ts, modo, escenario, lead, turnos, evaluacion, puntos, aprobada "
                             "FROM llamsim_sesiones ORDER BY id DESC LIMIT ?", (n,)))
    out = []
    for x in rows:
        try:
            out.append({"id": x["id"], "ts": x["ts"], "modo": x["modo"], "escenario": x["escenario"],
                        "lead": json.loads(x.get("lead") or "{}"), "turnos": json.loads(x.get("turnos") or "[]"),
                        "evaluacion": json.loads(x.get("evaluacion") or "{}"), "puntos": x["puntos"],
                        "aprobada": bool(x["aprobada"])})
        except Exception:
            continue
    return out


async def equipo(solo: str = "") -> List[Dict[str, Any]]:
    try:
        await _sql("""CREATE TABLE IF NOT EXISTS equipo_humano (numero TEXT PRIMARY KEY, nombre TEXT, rol TEXT,
            clientes INTEGER DEFAULT 1, asociados INTEGER DEFAULT 1, orden INTEGER DEFAULT 0)""")
        rows = _filas(await _sql("SELECT numero, nombre, rol, clientes, asociados FROM equipo_humano ORDER BY orden, rol"))
        if not rows and _Q is not None:
            for i, e in enumerate(EQUIPO_BASE):
                await _sql("INSERT OR IGNORE INTO equipo_humano (numero, nombre, rol, clientes, asociados, orden) "
                           "VALUES (?,?,?,?,?,?)", (e["numero"], e["nombre"], e["rol"], 1, 1, i))
            rows = [dict(e) for e in EQUIPO_BASE]
    except Exception:
        rows = [dict(e) for e in EQUIPO_BASE]
    if solo in ("clientes", "asociados"):
        rows = [r for r in rows if int(r.get(solo) or 0)]
    return [{**r, "tel": fmt_tel(r["numero"])} for r in rows]


# ── voz (Kokoro) ───────────────────────────────────────────────────
def _kokoro() -> str:
    return os.environ.get("KOKORO_URL", "").rstrip("/")


async def voz(texto: str) -> Optional[bytes]:
    url = _kokoro()
    if not url or not texto.strip():
        return None
    import httpx
    async with httpx.AsyncClient(timeout=20) as c:
        r = await c.post(url + "/v1/audio/speech", json={
            "model": "kokoro", "input": texto[:600], "voice": os.environ.get("KOKORO_VOZ", "ef_dora"),
            "response_format": "mp3", "speed": float(os.environ.get("KOKORO_VEL", "1.0")), "lang_code": "e"})
        if r.status_code == 200 and r.content:
            return r.content
    return None


async def salud() -> Dict[str, Any]:
    url = _kokoro()
    k = {"configurado": bool(url), "ok": False}
    if url:
        try:
            import httpx
            async with httpx.AsyncClient(timeout=8) as c:
                r = await c.get(url + "/v1/audio/voices")
                k["ok"] = r.status_code == 200
                if k["ok"]:
                    vs = (r.json() or {}).get("voices") or []
                    k["voces_es"] = [v for v in vs if str(v).startswith(("ef_", "em_"))]
        except Exception as e:
            k["error"] = type(e).__name__
    return {"ok": True, "kokoro": k}


def mount(app, query_fn, push_event=None) -> None:
    from fastapi.responses import JSONResponse, Response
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

    # ── v48 · Daniela en vivo (Gemini Live en la PC): prompt, precios y citas de prueba ──
    @app.get("/api/llamsim/prompt_live")
    async def _plive(request: Request):
        if not _admin(request):
            return _no()
        modo = request.query_params.get("modo") or "entrante"
        qp = request.query_params
        lead = {"nombre": (qp.get("negocio") or "")[:80], "giro": (qp.get("giro") or "")[:60],
                "ciudad": (qp.get("ciudad") or "")[:60]} if qp.get("negocio") else None
        base = system_prompt(modo, "", lead, "", await equipo("clientes"))
        base += LIVE_EXTRA
        if modo == "saliente":
            serv = ""
            try:
                import despegue
                serv = ", ".join(despegue.servicios_para(lead.get("giro", "") if lead else "", lead.get("nombre", "") if lead else ""))
            except Exception:
                serv = ""
            # v55 · guion de agente telefónico profesional (con o sin negocio), técnicas de venta consultiva
            if lead:
                ap = (f"1) «Hola, buenas tardes, ¿hablo a {lead['nombre']}?» y espera. Pregunta con quién tiene el gusto y usa su nombre.\n")
            else:
                ap = "1) «Hola, buenas tardes. ¿Con quién tengo el gusto?» y espera. Desde ahí usa su nombre (sin abusar).\n"
            base += ("\n\nGUION DE LLAMADA SALIENTE: eres una agente telefónica profesional, cálida y segura. No lo leas de corrido.\n" + ap +
                     "2) «Mucho gusto. Le habla Daniela, de ENERGYA, aquí de la zona oriente. ¿Tiene un minutito para platicar en este momento?» "
                     "Si dice que no: pregunta a qué hora le marcas o si le mandas la información por WhatsApp, y despídete.\n"
                     "3) Gancho de valor, en una frase: estamos haciendo revisiones eléctricas SIN COSTO en casas y negocios de la zona; "
                     "revisamos la instalación y el centro de carga y le decimos si hay algún riesgo o si está pagando luz de más.\n"
                     "4) Descubre su necesidad con UNA pregunta a la vez: ¿se le han bajado las pastillas o fundido algo? ¿le llega alto el recibo? "
                     "¿tiene algún pendiente en casa o negocio: plomería, goteras, tablaroca, cámaras, iluminación, mantenimiento?\n"
                     "5) Conecta lo que te diga con el servicio que lo resuelve y su beneficio concreto (seguridad, ahorro, tranquilidad). "
                     "Servicios: mantenimiento, electricidad, tablaroca, albañilería, plomería, cámaras de seguridad e iluminación LED"
                     + (f"; para este giro destaca: {serv}" if serv else "") + ".\n"
                     "6) Cierra con dos opciones, no con sí/no: «¿Le acomoda más que el técnico pase entre semana o el sábado?» y usa ver_horarios/agendar_visita.\n"
                     "7) Objeciones: reconoce, pregunta qué le preocupa, responde con algo cierto y termina con una pregunta.\n"
                     "   · «No tengo tiempo» → «Lo entiendo. ¿Le mando la información por WhatsApp para que la vea con calma?»\n"
                     "   · «¿Cuánto cuesta?» → la revisión no cuesta; para un trabajo usa consultar_precio y aclara que es estimado y el técnico confirma.\n"
                     "   · «Ya tengo electricista» → «Qué bueno. Muchos nos usan como segunda opinión; la revisión no le cuesta nada.»\n"
                     "   · «No me interesa» → «Sin problema. ¿Le dejo nuestra tarjeta por WhatsApp por si algún día se le ofrece?» Si vuelve a decir que no, despídete amable.\n"
                     "8) Si pide información, catálogo o la tarjeta: confirma su número repitiéndolo en pares y llama a enviar_whatsapp (tipo tarjeta); "
                     "di que ya se la mandaste.\n"
                     "REGLAS: máximo dos oraciones por turno (menos de 30 palabras), una sola pregunta por turno, escucha más de lo que hablas, "
                     "no insistas más de dos veces, nunca inventes precios ni promociones, y que se oiga tu sonrisa.")
        return {"ok": True, "system": base}

    @app.post("/api/llamsim/herramienta")
    async def _herr(request: Request):
        if not _admin(request):
            return _no()
        b = await _j(request)
        acc = str(b.get("accion") or "")
        if acc == "precio":
            q = str(b.get("consulta") or "")[:300]
            try:
                import closer_saber as cs
                h = cs.estimado("cuánto cuesta " + q, "")
            except Exception as e:
                h = ""
            return {"ok": True, "hechos": h or "No hay precio en el tabulador para eso: di que el técnico lo confirma en la visita sin costo."}
        if acc == "agendar":
            d = {k: str(b.get(k) or "")[:300] for k in ("nombre", "telefono", "direccion", "fecha", "hora", "servicio", "notas", "modo", "inicio", "colonia")}
            tel10 = re.sub(r"\D", "", d["telefono"])[-10:]
            await _sql("""CREATE TABLE IF NOT EXISTS llamadas_citas (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER,
                       nombre TEXT, telefono TEXT, direccion TEXT, fecha TEXT, hora TEXT, servicio TEXT, notas TEXT,
                       modo TEXT, estado TEXT DEFAULT 'prueba')""")
            # v49 · la cita entra a la AGENDA REAL (la misma de la web, la app Mi ENERGYA y el Mando)
            folio, estado_cita, err = "", "", ""
            cuerpo = {"attendee_name": d["nombre"] or "Cliente (llamada)", "phone": tel10, "contact": tel10,
                      "channel": "telefono", "business_name": d["nombre"] or "Cliente (llamada)",
                      "topic": (d["servicio"] or "VISITA")[:60],
                      "note": f"Agendada por Daniela en LLAMADA ({d['modo'] or 'entrante'}) · {d['servicio']}"
                              + (f" · Dirección: {d['direccion']}" if d["direccion"] else "")
                              + (f" · {d['notas']}" if d["notas"] else ""),
                      "servicio": d["servicio"] or "Visita de diagnóstico", "prioridad": "Programada",
                      "zona": d["colonia"] or "", "detalle": (f"Dirección: {d['direccion']}\n" if d["direccion"] else "")
                      + (d["notas"] or "") + "\n(vía llamada con Daniela)"}
            if d["inicio"]:
                cuerpo["starts_at"] = d["inicio"]
            try:
                import httpx
                base = f"http://127.0.0.1:{os.environ.get('PORT', '7860')}"
                async with httpx.AsyncClient(timeout=12) as c:
                    r = await c.post(base + ("/api/v1/calendar/book" if d["inicio"] else "/api/appointments"), json=cuerpo,
                                     headers={"x-internal-token": os.environ.get("INTERNAL_TOKEN", "")})
                    if r.status_code == 409:
                        return {"ok": False, "ocupado": True,
                                "decir": "Ese horario se acaba de ocupar; ofrece otro con ver_horarios."}
                    j = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
                    folio = str(j.get("id") or j.get("folio") or "")
                    estado_cita = "confirmada" if d["inicio"] else "pendiente"
                    if r.status_code >= 400:
                        err = f"agenda HTTP {r.status_code}: {str(j)[:120]}"
            except Exception as e:
                err = f"agenda: {type(e).__name__}"
            await _sql("INSERT INTO llamadas_citas (ts, nombre, telefono, direccion, fecha, hora, servicio, notas, modo, estado) "
                       "VALUES (?,?,?,?,?,?,?,?,?,?)", (int(time.time() * 1000), d["nombre"], tel10, d["direccion"],
                                                        d["fecha"], d["hora"], d["servicio"],
                                                        (d["notas"] + (f" · folio {folio}" if folio else "") + (f" · {err}" if err else "")).strip(" ·"),
                                                        d["modo"], estado_cita or "prueba"))
            aviso = ("📅 *Cita agendada por Daniela (llamada IA)*\n"
                     f"👤 {d['nombre'] or 'sin nombre'} · 📞 {tel10 or '—'}\n🛠 {d['servicio'] or '—'}\n"
                     f"🗓 {d['fecha']} {d['hora']}\n📍 {d['direccion'] or '—'}\n"
                     + (f"🔖 Folio {folio} · {estado_cita} · ya está en la Agenda del Mando\n" if folio else f"⚠ No entró a la agenda ({err or 'sin folio'}); agéndala tú.\n")
                     + (f"📝 {d['notas']}" if d["notas"] else ""))
            env = await _wa_interno(os.environ.get("ADMIN_WA_PHONE", ""), aviso, directo=True)
            al_cliente = ""
            if tel10 and folio:
                al_cliente = await _wa_cliente(tel10, "cita", {"folio": folio, "fecha": d["fecha"], "hora": d["hora"],
                                                               "servicio": d["servicio"], "nombre": d["nombre"]})
            return {"ok": True, "guardada": True, "folio": folio, "estado": estado_cita or "por confirmar",
                    "aviso_ervin": env, "whatsapp_cliente": al_cliente,
                    "decir": (f"Quedó agendada, folio {folio}; ya le mandé por WhatsApp la confirmación y la app para seguir su visita."
                              if folio and al_cliente == "enviado" else
                              "Queda apartada; un asesor se la confirma por WhatsApp antes de la visita.")}
        if acc == "horarios":
            try:
                import httpx
                base = f"http://127.0.0.1:{os.environ.get('PORT', '7860')}"
                async with httpx.AsyncClient(timeout=10) as c:
                    j = (await c.get(base + "/api/v1/calendar/availability?days=10")).json()
                dias = [{"dia": x.get("etiqueta"), "horas": [{"inicio": h.get("inicio"), "hora": h.get("etiqueta")} for h in (x.get("huecos") or [])]}
                        for x in (j.get("dias") or []) if x.get("huecos")]
                return {"ok": True, "dias": dias[:6],
                        "decir": "Ofrece 2 o 3 opciones concretas; al agendar manda el campo 'inicio' exacto del horario elegido."}
            except Exception as e:
                return {"ok": False, "dias": [], "decir": "No pude ver la agenda; toma el día y hora que pida y queda por confirmar."}
        if acc == "whatsapp":
            tel10 = re.sub(r"\D", "", str(b.get("telefono") or ""))[-10:]
            if len(tel10) != 10:
                return {"ok": False, "decir": "Pide el número de WhatsApp a 10 dígitos."}
            res = await _wa_cliente(tel10, str(b.get("que") or "pagina"), {"detalle": str(b.get("detalle") or "")[:600]})
            return {"ok": res == "enviado", "resultado": res,
                    "decir": "Listo, ya se lo mandé por WhatsApp." if res == "enviado" else "No se pudo mandar; ofrece que un asesor se lo mande."}
        if acc in ("ordenar_llamada", "siguiente_orden", "orden_resultado", "ordenes"):
            # v51 · órdenes de llamada saliente: el Mando (o Claude) pide, la PC de Daniela marca
            await _sql("CREATE TABLE IF NOT EXISTS llamadas_ordenes (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, numero TEXT, "
                       "negocio TEXT, giro TEXT, estado TEXT DEFAULT 'pendiente', resultado TEXT, tomada_ts INTEGER)")
            if acc == "ordenar_llamada":
                num = re.sub(r"\D", "", str(b.get("numero") or ""))[-10:]
                if len(num) != 10:
                    return JSONResponse({"ok": False, "error": "número a 10 dígitos"}, 400)
                await _sql("INSERT INTO llamadas_ordenes (ts, numero, negocio, giro) VALUES (?,?,?,?)",
                           (int(time.time() * 1000), num, str(b.get("negocio") or "")[:80], str(b.get("giro") or "")[:60]))
                return {"ok": True, "encolada": True}
            if acc == "siguiente_orden":
                lim = int(time.time() * 1000) - 10 * 60 * 1000  # órdenes de más de 10 min ya no se marcan
                rows = _filas(await _sql("SELECT * FROM llamadas_ordenes WHERE estado='pendiente' AND ts > ? ORDER BY id LIMIT 1", (lim,)))
                if not rows:
                    return {"ok": True, "orden": None}
                o = rows[0]
                await _sql("UPDATE llamadas_ordenes SET estado='tomada', tomada_ts=? WHERE id=? AND estado='pendiente'",
                           (int(time.time() * 1000), o["id"]))
                return {"ok": True, "orden": o}
            if acc == "orden_resultado":
                await _sql("UPDATE llamadas_ordenes SET estado=?, resultado=? WHERE id=?",
                           (str(b.get("estado") or "hecha")[:20], str(b.get("resultado") or "")[:300], int(b.get("id") or 0)))
                return {"ok": True}
            return {"ok": True, "ordenes": _filas(await _sql("SELECT * FROM llamadas_ordenes ORDER BY id DESC LIMIT 20"))}
        if acc == "uso":
            await _sql("CREATE TABLE IF NOT EXISTS llamadas_uso (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, dia TEXT, motor TEXT, segundos_audio REAL, segundos_llamada REAL, modo TEXT)")
            await _sql("INSERT INTO llamadas_uso (ts, dia, motor, segundos_audio, segundos_llamada, modo) VALUES (?,?,?,?,?,?)",
                       (int(time.time() * 1000), time.strftime("%Y-%m-%d"), str(b.get("motor") or "")[:80],
                        float(b.get("segundos_audio") or 0), float(b.get("segundos_llamada") or 0), str(b.get("modo") or "")[:20]))
            rows = _filas(await _sql("SELECT motor, ROUND(SUM(segundos_audio)/60.0,1) AS min_audio, COUNT(*) AS llamadas FROM llamadas_uso "
                                     "WHERE dia = ? GROUP BY motor", (time.strftime("%Y-%m-%d"),)))
            return {"ok": True, "hoy": rows}
        if acc == "citas":
            await _sql("CREATE TABLE IF NOT EXISTS llamadas_citas (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, nombre TEXT, telefono TEXT, direccion TEXT, fecha TEXT, hora TEXT, servicio TEXT, notas TEXT, modo TEXT, estado TEXT DEFAULT 'prueba')")
            return {"ok": True, "citas": _filas(await _sql("SELECT * FROM llamadas_citas ORDER BY id DESC LIMIT 20"))}
        return JSONResponse({"ok": False, "error": "accion desconocida"}, 400)

    @app.get("/api/llamsim/escenarios")
    async def _esc(request: Request):
        if not _admin(request):
            return _no()
        return {"ok": True, "escenarios": ESCENARIOS}

    @app.post("/api/llamsim/turno")
    async def _tur(request: Request):
        if not _admin(request):
            return _no()
        b = await _j(request)
        hist = b.get("historial") if isinstance(b.get("historial"), list) else []
        return await turno(str(b.get("modo") or "entrante"), str(b.get("escenario") or ""),
                           str(b.get("texto") or "")[:600], hist, b.get("lead") if isinstance(b.get("lead"), dict) else None)

    @app.post("/api/llamsim/evaluar")
    async def _eva(request: Request):
        if not _admin(request):
            return _no()
        b = await _j(request)
        turnos = [t for t in (b.get("turnos") or []) if isinstance(t, dict)][:80]
        if not turnos:
            return JSONResponse({"ok": False, "error": "La llamada no tiene turnos."}, 400)
        ev = evaluar(turnos, str(b.get("escenario") or ""))
        try:
            await guardar(str(b.get("modo") or ""), str(b.get("escenario") or ""), b.get("lead"), turnos, ev)
        except Exception as e:
            ev["guardado"] = f"no se guardó: {type(e).__name__}"
        return {"ok": True, "evaluacion": ev}

    @app.get("/api/llamsim/sesiones")
    async def _ses(request: Request):
        if not _admin(request):
            return _no()
        return JSONResponse({"ok": True, "sesiones": await sesiones()}, headers={"Cache-Control": "no-store"})

    @app.post("/api/llamsim/voz")
    async def _voz(request: Request):
        if not _admin(request):
            return _no()
        b = await _j(request)
        try:
            audio = await voz(str(b.get("texto") or ""))
        except Exception:
            audio = None
        if not audio:
            return Response(status_code=204)
        return Response(content=audio, media_type="audio/mpeg", headers={"Cache-Control": "no-store"})

    @app.get("/api/equipo/humanos")
    async def _eq(request: Request):
        """Números de personas reales del equipo. Admin, interno o asociado (Bearer de Campo)."""
        ok = _admin(request)
        if not ok:
            try:
                import campo_api
                a = request.headers.get("authorization", "")
                t = campo_api.leer_token(a[7:]) if a.lower().startswith("bearer ") else None
                ok = bool(t) and bool(await campo_api.vigente(t))
            except Exception:
                ok = False
        if not ok:
            return _no()
        return {"ok": True, "equipo": await equipo(request.query_params.get("para", ""))}

    @app.get("/api/llamsim/salud")
    async def _sal(request: Request):
        if not _admin(request):
            return _no()
        return await salud()
