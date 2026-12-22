#!/usr/bin/env node
// scripts/conta/crm/traer-tarea.mjs
//
// BTAR (22/12/2026) · Pide a conta-bitrix-leer que mire, traiga o quite UNA tarea de Bitrix24, y escribe lo hecho como
// «@@ clave número» para la puerta de salida (scripts/conta/salida-segura.mjs). Solo números: ni títulos, ni nombres.
// Lo lanza el workflow «Traer una tarea de Bitrix24», con REF, KEY, CUENTA, TAREA, MODO, EMBUDO, PASO, PASO_DESDE y NOTA.

import { pathToFileURL } from 'node:url'

const VUELTAS_MAX = 10

/** De lo que contesta la función, solo los números y los sí o no. */
export const lineas = (numeros) => Object.entries(numeros ?? {})
  .filter(([, v]) => typeof v === 'number' || typeof v === 'boolean').map(([k, v]) => `@@ ${k} ${Number(v)}`)

/** Repite «traer» mientras queden archivos: lo ya subido se salta. Devuelve { lineas, bien }. `pedir()` → { status, datos }. */
export async function traer(pedir, modo) {
  let nueva = false
  let subidos = 0
  for (let i = 0; i < VUELTAS_MAX; i++) {
    const { status, datos } = await pedir()
    if (status !== 200 || !datos?.numeros) return { lineas: [`@@ error_http ${status}`], bien: false }
    const n = { ...datos.numeros }
    if (modo !== 'traer') return { lineas: lineas(n), bien: true }
    nueva ||= n.nueva === true
    subidos += n.archivos_subidos ?? 0
    if (!n.archivos_pendientes) return { lineas: lineas({ ...n, nueva, archivos_subidos: subidos, archivos_ya_estaban: undefined }), bien: true }
  }
  return { lineas: [`@@ archivos_subidos ${subidos}`, '@@ sin_acabar 1'], bien: false }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { REF, KEY, CUENTA, TAREA, MODO, EMBUDO, PASO, PASO_DESDE, NOTA } = process.env
  if (!REF || !KEY || !/^[0-9a-f-]{36}$/.test(CUENTA ?? '') || !/^\d+$/.test(TAREA ?? '')) { console.log('@@ faltan_datos 1'); process.exit(1) }
  // La clave nueva (sb_secret_…) no es un JWT: va en «apikey», no en «Authorization».
  const acceso = KEY.startsWith('sb_secret_') ? { apikey: KEY } : { Authorization: `Bearer ${KEY}` }
  const r = await traer(async () => {
    const x = await fetch(`https://${REF}.supabase.co/functions/v1/conta-bitrix-leer`, {
      method: 'POST', headers: { ...acceso, 'x-internal-key': KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ accion: 'tarea_traer', cuenta: CUENTA, tarea: Number(TAREA), modo: MODO, embudo: EMBUDO, paso: PASO, paso_desde: PASO_DESDE, nota: NOTA }),
    })
    return { status: x.status, datos: await x.json().catch(() => null) }
  }, MODO)
  console.log(r.lineas.join('\n'))
  process.exitCode = r.bien ? 0 : 1
}
