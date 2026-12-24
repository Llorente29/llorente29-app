#!/usr/bin/env node
// scripts/conta/crm/recuento-tareas.mjs
//
// BTAR (21/12/2026) · Pide a conta-bitrix-leer el recuento de las tareas de Bitrix24, tramo a tramo hasta la última, y
// escribe la suma como «@@ clave número», para la puerta de salida (scripts/conta/salida-segura.mjs). Solo números.
// Lo lanza el workflow «Recuento de tareas de Bitrix24», con REF, KEY y CUENTA en el entorno.

import { pathToFileURL } from 'node:url'

const TRAMOS_MAX = 60

/** Una clave de la puerta: minúsculas, números y guion bajo. */
export const clave = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_')

/** Suma los tramos: los números, y dentro de cada grupo, por su nombre. */
export function sumarTramos(tramos) {
  const suma = {}
  const poner = (prefijo, o) => {
    for (const [k, v] of Object.entries(o)) {
      const nombre = clave(prefijo ? `${prefijo}_${k}` : k)
      if (v && typeof v === 'object') poner(nombre, v)
      else if (typeof v === 'number') suma[nombre] = (suma[nombre] ?? 0) + v
    }
  }
  for (const { hasta: _h, fin: _f, total: _t, ...resto } of tramos) poner('', resto)
  return suma
}

export function lineasDePermisos(p) {
  return [
    ...['task', 'im', 'disk'].map((x) => `@@ permiso_${x} ${p.faltan.includes(x) ? 0 : 1}`),
    // 1 sí, 0 no; sin la línea, no se sabe.
    ...(p.administrador === null ? [] : [`@@ ve_todas_las_tareas ${p.administrador ? 1 : 0}`]),
  ]
}

/** Devuelve { lineas, bien }. `pedir(desde)` → { status, datos }. */
export async function recontar(pedir) {
  const lineas = []
  const tramos = []
  let desde = 0
  for (let i = 0; i < TRAMOS_MAX; i++) {
    const { status, datos } = await pedir(desde)
    if (status !== 200 || !datos?.permisos) return { lineas: [...lineas, `@@ error_http ${status}`, `@@ tramos_leidos ${tramos.length}`], bien: false }
    if (i === 0) lineas.push(...lineasDePermisos(datos.permisos))
    if (!datos.tramo) return { lineas, bien: false }
    tramos.push(datos.tramo)
    if (datos.tramo.fin) break
    desde = datos.tramo.hasta
  }
  const fin = tramos.at(-1).fin
  lineas.push(`@@ completo ${fin ? 1 : 0}`)
  if (tramos[0].total !== null) lineas.push(`@@ total_segun_bitrix ${tramos[0].total}`)
  for (const [k, v] of Object.entries(sumarTramos(tramos))) lineas.push(`@@ ${k} ${v}`)
  return { lineas, bien: fin }
}

/** NOT3 · Solo las tareas que hablan de certificados. `pedir()` → { status, datos }. */
export async function recontarCertificados(pedir) {
  const { status, datos } = await pedir()
  if (status !== 200 || !datos?.certificados) return { lineas: [...(datos?.permisos ? lineasDePermisos(datos.permisos) : []), `@@ error_http ${status}`], bien: false }
  const { fin, ...resto } = datos.certificados
  return { lineas: [`@@ completo ${fin ? 1 : 0}`, ...Object.entries(sumarTramos([resto])).map(([k, v]) => `@@ ${k} ${v}`)], bien: fin }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { REF, KEY, CUENTA } = process.env
  if (!REF || !KEY || !/^[0-9a-f-]{36}$/.test(CUENTA ?? '')) { console.log('@@ faltan_datos 1'); process.exit(1) }
  // La clave nueva (sb_secret_…) no es un JWT: va en «apikey», no en «Authorization».
  const acceso = KEY.startsWith('sb_secret_') ? { apikey: KEY } : { Authorization: `Bearer ${KEY}` }
  const llamar = async (cuerpo) => {
    const r = await fetch(`https://${REF}.supabase.co/functions/v1/conta-bitrix-leer`, {
      method: 'POST', headers: { ...acceso, 'x-internal-key': KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ accion: 'recuento_tareas', cuenta: CUENTA, ...cuerpo }),
    })
    return { status: r.status, datos: await r.json().catch(() => null) }
  }
  const { lineas, bien } = process.env.SOLO === 'certificados'
    ? await recontarCertificados(() => llamar({ solo: 'certificados' }))
    : await recontar((desde) => llamar({ desde }))
  console.log(lineas.join('\n'))
  process.exitCode = bien ? 0 : 1
}
