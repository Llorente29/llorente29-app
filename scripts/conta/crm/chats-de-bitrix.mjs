#!/usr/bin/env node
// scripts/conta/crm/chats-de-bitrix.mjs
//
// CHB1 · Pide a conta-bitrix-chats el inventario, el estado, o que se encienda o se apague la copia de los chats de Bitrix24, y escribe
// «@@ clave número» para la puerta de salida (scripts/conta/salida-segura.mjs). Solo números. Lo lanza el workflow «Chats de Bitrix24
// en Sumied», con REF, KEY, CUENTA y ACCION en el entorno.

const { REF, KEY, CUENTA, ACCION } = process.env
if (!REF || !KEY || !/^[0-9a-f-]{36}$/.test(CUENTA ?? '') || !ACCION) { console.log('@@ faltan_datos 1'); process.exit(1) }
const acceso = KEY.startsWith('sb_secret_') ? { apikey: KEY } : { Authorization: `Bearer ${KEY}` }

const numeros = {}
// El inventario va por tramos: cada llamada cuenta los chats que le da tiempo.
for (let i = 0; i < 20; i++) {
  const r = await fetch(`https://${REF}.supabase.co/functions/v1/conta-bitrix-chats`, {
    method: 'POST', headers: { ...acceso, 'x-internal-key': KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ accion: ACCION, cuenta: CUENTA, seguir: i > 0 }),
  })
  const d = await r.json().catch(() => null)
  if (r.status !== 200 || !d?.ok) {
    console.log(`@@ error_http ${r.status}`)
    console.log(`@@ bitrix_no_deja ${/ACCESS_ERROR|insufficient_scope/i.test(d?.error ?? '') ? 1 : 0}`)
    process.exit(1)
  }
  Object.assign(numeros, d.numeros)
  if (!d.faltan) break
}
for (const [k, v] of Object.entries(numeros)) console.log(`@@ ${k} ${Number(v)}`)
process.exit(numeros.faltan ? 1 : 0)
