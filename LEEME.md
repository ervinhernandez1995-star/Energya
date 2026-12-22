# Canal de órdenes de energía (PC de ENERGYA)

`orden.json` lo lee la PC cada 90 s (despierta) o cada 20 min (dormida por orden).

Acciones: `hibernar` (con `hora` opcional "HH:MM" para despertar), `despertar`,
`despertar_a` (`hora`), `cancelar_despertar`, `reiniciar_bridges`.
Cada orden lleva un `id` nuevo y `emitida` en ISO UTC. Una orden de hibernar con
más de 30 min de antigüedad se ignora; las demás valen 12 h.
