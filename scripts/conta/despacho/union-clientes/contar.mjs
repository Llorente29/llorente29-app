#!/usr/bin/env node
// scripts/conta/despacho/union-clientes/contar.mjs
//
// UC1 · Lee el CSV de medir.sql (en un fichero del runner) y escribe por la salida estándar SOLO «@@ clave número», para la
// puerta (scripts/conta/salida-segura.mjs): cuántos clientes hay en cada lado y en cada clase. Nada de nombres ni NIF.
//
// Las DUDOSAS salen una a una por un número que no es un dato personal y que Julio busca en la app: en el lado Sumied, el
// código de la empresa en el despacho (el de ERP10, «1000»); en el CRM, el número de la empresa o del contacto en Bitrix24.
// Una dudosa sin código numérico solo se cuenta («…sin_codigo»).
//
//   node contar.mjs /tmp/union/filas.csv

import { readFileSync } from 'node:fs'

/** CSV de psql (comillas dobles, "" dentro). */
export function leerCsv(texto) {
  const filas = []
  let fila = [], campo = '', dentro = false
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i]
    if (dentro) {
      if (ch === '"' && texto[i + 1] === '"') { campo += '"'; i++ }
      else if (ch === '"') dentro = false
      else campo += ch
    } else if (ch === '"') dentro = true
    else if (ch === ',') { fila.push(campo); campo = '' }
    else if (ch === '\n') { fila.push(campo); filas.push(fila); fila = []; campo = '' }
    else if (ch !== '\r') campo += ch
  }
  if (campo !== '' || fila.length) { fila.push(campo); filas.push(fila) }
  const [cab = [], ...resto] = filas
  return resto.map((f) => Object.fromEntries(cab.map((c, k) => [c, f[k] ?? ''])))
}

export const DUDOSAS = new Set(['enlazada_nif_otro', 'casa_disputada', 'varios', 'sin_nif', 'casa_ocupada'])

/** Las líneas «@@», por despacho («d» y los 8 primeros del id de la cuenta, que no es un dato personal). */
export function lineas(filas) {
  const n = new Map()
  const sumar = (k) => n.set(k, (n.get(k) ?? 0) + 1)
  const dudosas = []
  for (const f of filas) {
    const d = `d${f.desp.replace(/-/g, '').slice(0, 8)}`
    const base = `${d}.${f.lado}`
    sumar(`${base}.total`)
    sumar(`${base}.${f.clase}`)
    if (f.lado === 'sumied') {
      sumar(`${base}.${f.clase}.activa_${f.estado === 'true' ? 1 : 0}`)
      if (!f.contabilidad && f.renta === 'true') sumar(`${base}.${f.clase}.solo_renta`)
      if (!f.empresa) sumar(`${base}.${f.clase}.sin_empresa`)
      if (f.otra_cuenta === 'true') sumar(`${base}.${f.clase}.otra_cuenta`)
    } else {
      sumar(`${base}.${f.clase}.${f.estado}`)
      if (f.solo_renta === 'true') sumar(`${base}.${f.clase}.solo_renta`)
    }
    if (DUDOSAS.has(f.clase)) {
      const m = f.lado === 'sumied' ? /^(\d{1,10})$/.exec(f.codigo) : /^(company|contact):(\d{1,12})$/.exec(f.codigo)
      if (!m) { sumar(`${base}.${f.clase}.sin_codigo`); continue }
      const clave = f.lado === 'sumied' ? `${base}.dudosa.${f.clase}.codigo` : `${base}.dudosa.${f.clase}.bitrix_${m[1]}`
      dudosas.push(`@@ ${clave} ${f.lado === 'sumied' ? m[1] : m[2]}`)
    }
  }
  const cuentas = [...n.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `@@ ${k} ${v}`)
  return ['@@ # cuentas', ...cuentas, '@@ # dudosas', ...dudosas.sort()]
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const filas = leerCsv(readFileSync(process.argv[2], 'utf8'))
  for (const l of lineas(filas)) console.log(l)
}
