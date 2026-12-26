// Uso: node scripts/crm/capturas-emb1/chat-web.mjs <carpeta de salida>
// CHW1 · Embudos › Chat web (prepararlo, encenderlo, su código, quitarlo) y contestar en Conversaciones. Con datos inventados: no sale nada.
import { createServer } from 'vite'
import { createRequire } from 'module'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const { chromium } = createRequire(import.meta.url)('playwright')
const aqui = path.dirname(fileURLToPath(import.meta.url)), salida = process.argv[2] ?? 'capturas-chw1'
fs.mkdirSync(salida, { recursive: true })
const servidor = await createServer({ configFile: path.join(aqui, 'vite.config.mjs'), logLevel: 'error', server: { port: 5195 } })
await servidor.listen()
const navegador = await chromium.launch(), errores = []
const abrir = async (ancho, alto, ruta, x = {}) => {
  const p = await navegador.newPage({ viewport: { width: ancho, height: alto }, timezoneId: 'Europe/Madrid', locale: 'es-ES', ...x })
  p.setDefaultTimeout(15_000); p.on('pageerror', (e) => errores.push(e.message)); await p.goto(`http://localhost:5195/conta/crm${ruta}`, { timeout: 60_000 }); return p
}
const foto = async (p, n) => {
  await p.waitForTimeout(350); await p.screenshot({ path: path.join(salida, `chw1-${n}.png`) })
  if (await p.evaluate(() => [document.documentElement, ...document.querySelectorAll('.crm-principal, .bdj-vistas')].some((e) => e.scrollWidth > e.clientWidth + 1))) errores.push(`${n}: se sale de lado`)
}
try {
  const p = await abrir(1440, 900, '/embudos'); await p.getByRole('button', { name: 'Chat web' }).click({ timeout: 40_000 }); await p.getByRole('button', { name: 'Preparar el chat' }).waitFor(); await foto(p, 'vacio')
  await p.getByRole('button', { name: 'Preparar el chat' }).click(); await p.getByLabel('Saludo').fill(''); await p.getByRole('button', { name: 'Crear el chat' }).click(); await p.getByRole('alert').getByText('Escribe el saludo').waitFor()
  await p.getByLabel('Saludo').fill('Hola. ¿En qué te ayudamos?'); await foto(p, 'preparar'); await p.getByRole('button', { name: 'Crear el chat' }).click(); await p.getByText('Chat preparado y apagado').waitFor()
  assert.match(await p.getByLabel('Código para la web').inputValue(), /^<script src="http:\/\/localhost:5195\/chat-web\.js" data-chat="c{32}" async><\/script>$/)
  assert.equal(await p.getByRole('link', { name: 'Probarlo' }).count(), 0); await p.getByRole('switch', { name: 'Chat encendido' }).check(); await p.getByText('Chat encendido. Sale').waitFor(); await p.getByRole('link', { name: 'Probarlo' }).waitFor(); await foto(p, 'encendido')
  await p.getByRole('button', { name: 'Editar' }).click(); await p.getByRole('button', { name: 'Quitar el chat' }).click(); await p.getByRole('button', { name: 'Sí, quitarlo' }).click(); await p.getByText('Chat quitado').waitFor(); await p.close()
  const m = await abrir(390, 844, '/embudos?chatweb=nuevo', { isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); await m.getByLabel('Saludo').waitFor({ timeout: 40_000 }); await foto(m, 'preparar-movil'); await m.close()

  const b = await abrir(1440, 900, '?web=1'); await b.locator('.bdj-fila').filter({ hasText: '¿Lleváis autónomos?' }).click({ timeout: 40_000 }); await b.getByText('Está en la web ahora').waitFor()
  assert.equal(await b.getByText('#0a1b2c3d').count(), 0); assert.equal(await b.getByRole('button', { name: 'Mandársela por correo' }).count(), 0)
  await b.getByLabel('Tu respuesta').fill('Sí. ¿Es para darte de alta?'); await foto(b, 'contestar'); await b.getByRole('button', { name: /^Enviar/ }).click(); await b.getByText('por el chat de la web.').first().waitFor(); assert.equal(await b.getByLabel('Tu respuesta').inputValue(), '')
  await b.getByRole('group', { name: 'Canal' }).getByRole('button', { name: 'Web' }).click(); await b.waitForFunction(() => document.querySelectorAll('.bdj-fila').length === 1); await b.close()
  const i = await abrir(390, 844, '?web=1&ido=1', { isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); await i.locator('.bdj-fila').filter({ hasText: '¿Lleváis autónomos?' }).click({ timeout: 40_000 }); await i.getByText('Ya no está en la web').waitFor()
  assert.equal(await i.getByRole('button', { name: 'Mandársela por correo' }).isDisabled(), true); await i.getByLabel('Tu respuesta').fill('Te lo mando.'); await foto(i, 'ido-movil')
  assert.deepEqual(errores, []); console.log('todo bien')
} finally { await navegador.close(); await servidor.close() }
