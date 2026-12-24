#!/usr/bin/env node
// scripts/conta/crm/chat433.mjs
//
// CHAT433 · Pide a conta-bitrix-leer que copie el chat 433 de Bitrix24, tramo a tramo, y escribe «@@ clave número» para la
// puerta de salida (scripts/conta/salida-segura.mjs). Solo números: ni un mensaje ni un nombre salen de la función.
// Lo lanza el workflow «Leer el chat 433 de Bitrix24», con REF, KEY y CUENTA en el entorno (y TODO=true para releerlo entero).

const { REF, KEY, CUENTA, TODO } = process.env
if (!REF || !KEY || !/^[0-9a-f-]{36}$/.test(CUENTA ?? '')) { console.log('@@ faltan_datos 1'); process.exit(1) }
const acceso = KEY.startsWith('sb_secret_') ? { apikey: KEY } : { Authorization: `Bearer ${KEY}` }

let antes = null
let conocido = null
let leidos = 0
for (let i = 0; i < 100; i++) {
  const r = await fetch(`https://${REF}.supabase.co/functions/v1/conta-bitrix-leer`, {
    method: 'POST', headers: { ...acceso, 'x-internal-key': KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ accion: 'chat_leer', cuenta: CUENTA, todo: TODO === 'true', ...(antes ? { antes, conocido } : {}) }),
  })
  const d = await r.json().catch(() => null)
  if (r.status !== 200 || !d?.ok) {
    console.log(`@@ error_http ${r.status}`)
    console.log(`@@ no_es_del_chat ${/ACCESS_ERROR/.test(d?.error ?? '') ? 1 : 0}`)
    process.exit(1)
  }
  leidos += d.leidos
  antes = d.sigue
  conocido = d.conocido
  if (!antes) {
    console.log('@@ completo 1')
    console.log(`@@ leidos ${leidos}`)
    console.log(`@@ guardados ${d.guardados}`)
    process.exit(0)
  }
}
console.log('@@ completo 0')
console.log(`@@ leidos ${leidos}`)
process.exit(1)
