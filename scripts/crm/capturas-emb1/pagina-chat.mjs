// Uso: node scripts/crm/capturas-emb1/pagina-chat.mjs <carpeta de salida>
// CHW1 · El globo del chat dentro de una web inventada, de otro sitio: abrirlo, lo que falta, empezar, que contesten, el aviso de nuevos,
// volver a entrar y el apagado. La base, inventada: no llega a ninguna.
import { createServer } from 'vite'
import { createRequire } from 'module'
import assert from 'assert'
import fs from 'fs'
import http from 'http'
import path from 'path'
const { chromium } = createRequire(import.meta.url)('playwright')
const salida = process.argv[2] ?? 'capturas-chw1'
fs.mkdirSync(salida, { recursive: true })
process.env.VITE_SUPABASE_URL = 'http://base.invalid'; process.env.VITE_SUPABASE_ANON_KEY = 'inventada'
const servidor = await createServer({ logLevel: 'error', server: { port: 5194 } })
await servidor.listen()
const navegador = await chromium.launch(), errores = [], CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, T = 'a'.repeat(32), LL = 'b'.repeat(64)
const WEB = `<!doctype html><html lang="es"><meta name="viewport" content="width=device-width"><title>Asesoría Inventada</title><style>body{font:18px/1.6 Georgia,serif;margin:0;padding:40px;color:#222;background:#fbf7f0}button{background:red}</style>
<h1>Asesoría Inventada</h1><p>Una web cualquiera, con sus estilos.</p><script src="http://localhost:5194/chat-web.js" data-chat="${T}" async></script></html>`
const web = http.createServer((_, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(WEB) }).listen(5199)
const abrir = async (x = {}, estado = 'abierto') => {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid', ...x }), p = await ctx.newPage(), base = { mensajes: [], dichos: [], falla: null }
  p.setDefaultTimeout(15_000); p.on('pageerror', (e) => errores.push(e.message))
  await ctx.route('http://base.invalid/**', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    const f = r.request().url().split('/').pop(), c = r.request().postDataJSON(), da = (json, status = 200) => r.fulfill({ json, status, headers: CORS })
    if (f === 'conta_crm_chat_web_ver') return da(estado === 'abierto' ? { estado, empresa: 'Asesoría Inventada', color: '#2f5fe8', titulo: 'Habla con nosotros', saludo: 'Hola. ¿En qué te ayudamos?', privacidad: 'https://ejemplo.test/privacidad', hay_alguien: true } : { estado })
    base.dichos.push({ f, ...c })
    if (base.falla) return da({ message: base.falla }, 400)
    const pon = (texto) => base.mensajes.push({ id: `m${base.mensajes.length}`, mio: true, texto, at: new Date().toISOString(), quien: null })
    if (f === 'conta_crm_chat_web_empezar') { pon(c.p_texto); return da({ llave: LL }) }
    if (c.p_texto) pon(c.p_texto)
    return da({ estado: 'abierto', hay_alguien: true, mensajes: base.mensajes })
  })
  base.contestan = (texto) => base.mensajes.push({ id: `m${base.mensajes.length}`, mio: false, texto, at: new Date().toISOString(), quien: 'Marta' })
  await p.goto('http://127.0.0.1:5199/servicios?utm=x', { timeout: 60_000 })
  return { p, base, m: p.frameLocator('iframe[title="Chat"]'), foto: (n) => p.waitForTimeout(250).then(() => p.screenshot({ path: path.join(salida, `chw1-${n}.png`) })) }
}
try {
  const a = await abrir(), globo = (n) => a.p.getByRole('button', { name: n })
  await globo('Abrir el chat').waitFor({ timeout: 20_000 }); await a.foto('globo'); await globo('Abrir el chat').click()
  await a.m.getByText('¿En qué te ayudamos?').waitFor(); await a.foto('empezar')
  const enviar = () => a.m.getByRole('button', { name: 'Enviar' }).click(), dice = (t) => a.m.getByRole('alert').getByText(t).waitFor()
  await enviar(); await dice('Escribe tu nombre'); await a.m.getByLabel('Tu mensaje').fill('¿Lleváis autónomos?\n<b>hola</b>'); await a.m.getByLabel('Tu nombre').fill('Persona Inventada'); await enviar(); await dice('tu correo o tu teléfono')
  await a.m.getByLabel('Tu correo o tu teléfono').fill('persona@correo.example'); await enviar(); await dice('Marca que aceptas'); assert.equal(a.base.dichos.length, 0)
  await a.m.getByRole('checkbox').check(); await enviar(); await a.m.getByText('<b>hola</b>').waitFor()
  assert.deepEqual(a.base.dichos[0], { f: 'conta_crm_chat_web_empezar', p_chat: T, p_nombre: 'Persona Inventada', p_contacto: 'persona@correo.example', p_texto: '¿Lleváis autónomos?\n<b>hola</b>', p_acepto: true, p_pagina: 'http://127.0.0.1:5199/servicios', p_trampa: null })
  a.base.contestan('Sí. ¿Es para darte de alta o ya lo eres?'); await a.m.getByText('ya lo eres').waitFor()
  await a.m.getByLabel('Tu mensaje').fill('Para darme de alta'); await a.m.getByLabel('Tu mensaje').press('Enter'); await a.m.getByText('Para darme de alta').waitFor(); await a.foto('hablando')
  // Si la base dice que no, se lee y lo escrito se queda.
  a.base.falla = 'Vas muy deprisa. Espera unos minutos y sigue.'; await a.m.getByLabel('Tu mensaje').fill('Otra cosa'); await enviar(); await dice('muy deprisa'); assert.equal(await a.m.getByLabel('Tu mensaje').inputValue(), 'Otra cosa'); a.base.falla = null
  // Cerrado: avisa de lo nuevo sin darlo por leído; al volver a entrar, sigue donde estaba.
  await a.m.getByRole('button', { name: 'Cerrar el chat' }).click(); a.base.contestan('Pues te mando lo que hace falta.'); await globo('Abrir el chat, 1 mensaje nuevo').waitFor({ timeout: 30_000 }); await a.foto('nuevo')
  assert.equal(a.base.dichos.at(-1).p_mira, false)
  await a.p.reload(); await globo('Abrir el chat, 1 mensaje nuevo').click(); await a.m.getByText('lo que hace falta').waitFor(); assert.equal(a.base.dichos.some((d) => d.p_mira && !d.p_texto), true)
  await a.p.keyboard.press('Escape'); await globo('Abrir el chat').waitFor()

  const t = await abrir({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); await t.p.getByRole('button', { name: 'Abrir el chat' }).click(); await t.m.getByLabel('Tu nombre').waitFor(); await t.foto('movil')
  assert.equal(await t.m.locator('body').evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  const c = await abrir({}, 'cerrado'); await c.p.waitForFunction(() => !document.querySelector('body > div')); assert.equal(await c.p.getByRole('button', { name: 'Abrir el chat' }).count(), 0)
  await c.p.goto('http://localhost:5194/chat.html?t=corto'); await c.p.getByText('no está completo').waitFor()
  assert.deepEqual(errores, []); console.log('todo bien')
} finally { await navegador.close(); await servidor.close(); web.close() }
