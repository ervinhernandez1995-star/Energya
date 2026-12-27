#!/usr/bin/env python3
"""Despertador ENERGYA — corre en el celular de Daniela (Termux).

Despierta la PC SÓLO cuando Ervin lo ordena: lee la misma orden que usa la PC
(orden.json, rama pc-control) y, si dice «despertar», manda el paquete mágico
Wake-on-LAN por la red de la casa. Nunca la despierta por su cuenta.
Sólo usa la biblioteca estándar de Python.
"""
import json
import os
import re
import socket
import time
import urllib.request
from datetime import datetime, timezone

H = os.path.expanduser("~")
CFG = os.path.join(H, "despertador.json")
HECHAS = os.path.join(H, "despertador_hechas.json")
LOG = os.path.join(H, "despertador.log")
# Sin la API de GitHub: sin cuenta sólo permite 60 consultas por hora por casa, y la PC ya usa ~40.
# Se pregunta el último commit de la rama (como «git ls-remote») y sólo si cambió se baja la orden.
REFS = "https://github.com/ervinhernandez1995-star/Energya.git/info/refs?service=git-upload-pack"
RAW = "https://raw.githubusercontent.com/ervinhernandez1995-star/Energya/{sha}/orden.json"
ESTADO = "https://barolt666-mando-central-agentes-2.hf.space/api/pc/estado"
CADA_S = 30            # revisar cada 30 s
EDAD_MAX_S = 12 * 3600  # una orden de despertar de hace más de 12 h ya no se ejecuta


def log(msg: str) -> None:
    linea = f"{datetime.now():%Y-%m-%d %H:%M:%S}  {msg}\n"
    try:
        if os.path.exists(LOG) and os.path.getsize(LOG) > 300_000:
            with open(LOG, encoding="utf-8", errors="ignore") as f:
                resto = f.read()[-100_000:]
            with open(LOG, "w", encoding="utf-8") as f:
                f.write(resto)
        with open(LOG, "a", encoding="utf-8") as f:
            f.write(linea)
    except OSError:
        pass
    print(linea, end="", flush=True)


def leer_json(ruta, defecto):
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return defecto


def marcar(oid: str) -> None:
    h = leer_json(HECHAS, [])
    h = (h + [oid])[-50:]
    with open(HECHAS, "w", encoding="utf-8") as f:
        json.dump(h, f)


def _get(url: str, agente: str = "energya-despertador") -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": agente})
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.read()


def ultimo_commit() -> str:
    m = re.search(rb"([0-9a-f]{40}) refs/heads/pc-control\b", _get(REFS, "git/2.40"))
    if not m:
        raise RuntimeError("no encontré la rama pc-control")
    return m.group(1).decode()


def pc_despierta(desde: float) -> bool:
    """True sólo si la PC mandó una señal de vida DESPUÉS de «desde» (una señal vieja no cuenta)."""
    try:
        d = json.loads(_get(ESTADO).decode("utf-8"))
        hace = d.get("hace_s")
        return (str(d.get("estado", "")).startswith("despierta") and hace is not None
                and float(hace) < time.time() - desde)
    except Exception:
        return False


def paquete_magico(mac: str, destinos) -> int:
    limpio = mac.replace(":", "").replace("-", "").strip()
    datos = b"\xff" * 6 + bytes.fromhex(limpio) * 16
    enviados = 0
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    s.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
    try:
        for d in destinos:
            for puerto in (9, 7):
                try:
                    s.sendto(datos, (d, puerto))
                    enviados += 1
                except OSError as e:
                    log(f"no pude enviar a {d}:{puerto} ({e})")
    finally:
        s.close()
    return enviados


def edad_s(o) -> float:
    try:
        t = datetime.fromisoformat(str(o.get("emitida", "")).replace("Z", "+00:00"))
        return (datetime.now(timezone.utc) - t).total_seconds()
    except ValueError:
        return 0.0


def despertar(o, cfg) -> None:
    oid = o["id"]
    if edad_s(o) > EDAD_MAX_S:
        log(f"orden {oid} demasiado vieja; la ignoro")
        marcar(oid)
        return
    # Siempre se manda el aviso: si la PC ya está despierta no le hace nada.
    inicio = time.time()
    log(f"orden {oid}: despertando la PC ({cfg.get('mac')})")
    for intento in range(1, 13):                      # hasta ~6 min
        n = paquete_magico(cfg["mac"], cfg.get("destinos") or ["255.255.255.255"])
        log(f"  intento {intento}: {n} paquetes mágicos enviados")
        for _ in range(6):
            time.sleep(5)
            if pc_despierta(inicio):
                log(f"orden {oid}: PC DESPIERTA ✅")
                marcar(oid)
                return
    log(f"orden {oid}: la PC NO respondió ❌ (revisar BIOS / cable de red)")
    marcar(oid)


def main() -> None:
    cfg = leer_json(CFG, {})
    if not cfg.get("mac"):
        log("falta despertador.json con la MAC de la PC")
        return
    log(f"despertador activo · MAC {cfg['mac']} · destinos {cfg.get('destinos')}")
    sha, orden, fallos = None, None, 0
    while True:
        try:
            nuevo = ultimo_commit()
            if nuevo != sha:
                orden = json.loads(_get(RAW.format(sha=nuevo)).decode("utf-8"))
                sha = nuevo
                log(f"orden actual: {orden.get('id')} ({orden.get('accion')})")
            if fallos:
                log(f"internet de vuelta tras {fallos} intentos")
                fallos = 0
            o = orden
            if (o and o.get("accion") == "despertar" and o.get("id")
                    and o["id"] not in leer_json(HECHAS, [])):
                despertar(o, cfg)
            elif o and o.get("accion") == "probar_despertador" and o.get("id") not in leer_json(HECHAS, []):
                n = paquete_magico(cfg["mac"], cfg.get("destinos") or ["255.255.255.255"])
                log(f"prueba {o['id']}: {n} paquetes enviados (la PC ya despierta no hace nada)")
                marcar(o["id"])
        except Exception as e:
            fallos += 1
            if fallos in (1, 10) or fallos % 120 == 0:   # sin llenar el registro si se va el internet
                log(f"error ({fallos}): {e!r}")
        time.sleep(CADA_S)


if __name__ == "__main__":
    main()
