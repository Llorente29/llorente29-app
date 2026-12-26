#!/usr/bin/env node
// scripts/conta/crm/traer-tarea.mjs
//
// BTAR (22/12/2026) · Pide a conta-bitrix-leer que mire, traiga o quite UNA tarea de Bitrix24 (o traiga todas las que están
// sin terminar, con MODO «lote»), y escribe lo hecho como
// «@@ clave número» para la puerta de salida (scripts/conta/salida-segura.mjs). Solo números: ni títulos, ni nombres.
// Lo lanza el workflow «Traer una tarea de Bitrix24», con REF, KEY, CUENTA, TAREA, MODO, EMBUDO, PASO, PASO_DESDE, NOTA, MAXIMO, ESPEJO
// («si»: además queda en copia espejo, y lo que cambie en un sitio llega al otro) y VIEJAS («no»: el lote se salta las vencidas hace más de 6 meses).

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

/** Cuántas hay sin terminar, cuántas muy vencidas y cuántas saldrían sin responsable. No trae nada. */
export async function contar(pedirCon) {
  const { status, datos } = await pedirCon({ modo: 'lista' })
  if (status !== 200 || !datos?.numeros) return { lineas: [`@@ error_http ${status}`], bien: false }
  return { lineas: lineas(datos.numeros), bien: true }
}

/** Trae de una en una las tareas sin terminar. La que falla se cuenta y se sigue; repetirlo no duplica nada. */
export async function lote(pedirCon, { max = Infinity, hayTiempo = () => true, sinViejas = false } = {}) {
  const { status, datos } = await pedirCon({ modo: 'lista' })
  if (status !== 200 || !Array.isArray(datos?.ids)) return { lineas: [`@@ error_http ${status}`], bien: false }
  if (sinViejas && !Array.isArray(datos.viejas)) return { lineas: ['@@ sin_lista_de_viejas 1'], bien: false }
  const viejas = new Set(sinViejas ? datos.viejas : [])
  const ids = datos.ids.filter((x) => !viejas.has(x))
  const suma = { sin_terminar: datos.ids.length, viejas_sin_traer: viejas.size, traidas: 0, ya_estaban: 0, fallan: 0, sin_mirar: 0 }
  const sinUsuario = {}
  const claves = ['mensajes', 'puntos', 'archivos_subidos', 'archivos_sin_poder', 'archivos_demasiado_grandes', 'con_responsable', 'responsable_puesto', 'con_ficha', 'con_madre', 'mensajes_cortados', 'de_sumied', 'en_espejo']
  for (const [i, tarea] of ids.entries()) {
    if (i >= max || !hayTiempo()) { suma.sin_mirar++; continue }
    const r = await traer(() => pedirCon({ modo: 'traer', tarea }), 'traer').catch(() => ({ lineas: [], bien: false }))
    if (!r.bien) { suma.fallan++; continue }
    const n = Object.fromEntries(r.lineas.map((l) => { const [, k, v] = l.split(' '); return [k, Number(v)] }))
    if (n.nueva) suma.traidas++; else suma.ya_estaban++
    for (const k of claves) suma[k] = (suma[k] ?? 0) + (n[k] ?? 0)
    if (n.responsable_sin_usuario) { const k = `sin_usuario_bitrix_${n.responsable_sin_usuario}`; sinUsuario[k] = (sinUsuario[k] ?? 0) + 1 }
  }
  return { lineas: lineas({ ...suma, ...sinUsuario }), bien: suma.fallan === 0 && suma.sin_mirar === 0 }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { REF, KEY, CUENTA, TAREA, MODO, EMBUDO, PASO, PASO_DESDE, NOTA, MAXIMO, ESPEJO, VIEJAS } = process.env
  if (!REF || !KEY || !/^[0-9a-f-]{36}$/.test(CUENTA ?? '') || (!['lote', 'contar'].includes(MODO) && !/^\d+$/.test(TAREA ?? ''))) { console.log('@@ faltan_datos 1'); process.exit(1) }
  // La clave nueva (sb_secret_…) no es un JWT: va en «apikey», no en «Authorization».
  const acceso = KEY.startsWith('sb_secret_') ? { apikey: KEY } : { Authorization: `Bearer ${KEY}` }
  const pedirCon = async (datos) => {
    const x = await fetch(`https://${REF}.supabase.co/functions/v1/conta-bitrix-leer`, {
      method: 'POST', headers: { ...acceso, 'x-internal-key': KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ accion: 'tarea_traer', cuenta: CUENTA, espejo: ESPEJO === 'si', ...datos }),
    })
    return { status: x.status, datos: await x.json().catch(() => null) }
  }
  const limite = Date.now() + 160 * 60_000
  const r = MODO === 'contar' ? await contar(pedirCon) : MODO === 'lote'
    ? await lote(pedirCon, { max: /^\d+$/.test(MAXIMO ?? '') ? Number(MAXIMO) : Infinity, hayTiempo: () => Date.now() < limite, sinViejas: VIEJAS === 'no' })
    : await traer(() => pedirCon({ tarea: Number(TAREA), modo: MODO, embudo: EMBUDO, paso: PASO, paso_desde: PASO_DESDE, nota: NOTA }), MODO)
  console.log(r.lineas.join('\n'))
  process.exitCode = r.bien ? 0 : 1
}
