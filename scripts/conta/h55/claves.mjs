#!/usr/bin/env node
// scripts/conta/h55/claves.mjs
//
// H55c (09/12) · Las dos claves que necesita «Comparar modelos» para llamar a ocr-albaran, sacadas de
// la respuesta de la API de Supabase (GET /v1/projects/<ref>/api-keys?reveal=true):
//
//   · «pasarela»: la antigua de servicio (JWT, «service_role»), para «Authorization: Bearer». La
//     función tiene verify_jwt=true y la pasarela solo deja pasar un JWT.
//   · «interna»: la nueva secreta (sb_secret_…, la «default» si la hay), para «x-internal-key»; si el
//     proyecto no tiene ninguna, la antigua.
//
// Por qué (run 48329080397, 14:52): la antigua que da la API llega a la función (la pasarela la valida:
// role service_role, HS256) pero NO es igual a la SUPABASE_SERVICE_ROLE_KEY que recibe la función, y el
// modo «comparar» contestaba 403. La nueva sí está en SUPABASE_SECRET_KEYS: es la que usan «Ver
// incidencias de Cegid» y el recuento de Bitrix24, en verde desde el 07/11.
//
//   node scripts/conta/h55/claves.mjs <claves.json> <carpeta>   → <carpeta>/pasarela.txt y <carpeta>/interna.txt
// No escribe nada en la salida: ni las claves ni su formato.

import { readFileSync, writeFileSync } from 'node:fs'

/** De la lista de la API, las dos claves (o null la que falte). */
export function clavesDeLaApi(lista) {
  const todas = Array.isArray(lista) ? lista : []
  const texto = (k) => (typeof k?.api_key === 'string' ? k.api_key.trim() : '')
  const esJwt = (s) => /^eyJ[^.]*\.[^.]*\.[^.]*$/.test(s)
  const pasarela = todas.filter((k) => k?.name === 'service_role').map(texto).find(esJwt) ?? null
  const secretas = todas.filter((k) => k?.type === 'secret' && texto(k).startsWith('sb_secret_'))
  const nueva = [...secretas.filter((k) => k.name === 'default'), ...secretas].map(texto)[0] ?? null
  return { pasarela, interna: nueva ?? pasarela }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [fichero, carpeta] = process.argv.slice(2)
  const { pasarela, interna } = clavesDeLaApi(JSON.parse(readFileSync(fichero, 'utf8')))
  if (!pasarela || !interna) process.exit(2)
  writeFileSync(`${carpeta}/pasarela.txt`, pasarela)
  writeFileSync(`${carpeta}/interna.txt`, interna)
}
