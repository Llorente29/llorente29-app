// Uso: node scripts/crm/capturas-emb1/documentos-pedidos.mjs <carpeta de salida>
// RECL1 · «Documentos pedidos»: la pantalla real con una base inventada. Enciende y apaga los recordatorios, da algo por recibido, deja de pedir otra cosa
// y la fotografía en ordenador, móvil y oscuro. No sale ningún correo.
import { createServer } from 'vite'
import { createRequire } from 'module'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const { chromium } = createRequire(import.meta.url)('playwright')
const aqui = path.dirname(fileURLToPath(import.meta.url)), salida = process.argv[2] ?? 'capturas-recl1'
fs.mkdirSync(salida, { recursive: true })
const servidor = await createServer({ configFile: path.join(aqui, 'vite.config.mjs'), logLevel: 'error', server: { port: 5191 } })
await servidor.listen()
const navegador = await chromium.launch(), errores = []
const abrir = async (ancho, q = '', x = {}) => {
  const p = await navegador.newPage({ viewport: { width: ancho, height: 900 }, deviceScaleFactor: 2, timezoneId: 'Europe/Madrid', locale: 'es-ES', ...x })
  p.setDefaultTimeout(12_000); p.on('pageerror', (e) => errores.push(e.message))
  await p.goto(`http://localhost:5191/conta/crm/documentos${q}`, { timeout: 40_000 }); await p.locator('.ppd-ajustes').waitFor({ timeout: 40_000 }); await p.mouse.move(ancho - 20, 880); await p.waitForTimeout(600)
  return p
}
const foto = async (p, n) => {
  await p.screenshot({ path: path.join(salida, `recl1-${n}.png`) })
  if (await p.evaluate(() => { const c = document.querySelector('.crm-principal'); return document.documentElement.scrollWidth > innerWidth + 1 || (c && c.scrollWidth > c.clientWidth + 1) })) errores.push(`${n}: desborda`)
}
const dice = (p, t) => p.locator('.tar-tostada').filter({ hasText: t }).waitFor()
const de = (p, n) => p.getByRole('listitem', { name: n, exact: true })
try {
  const p = await abrir(1440)
  // Apagados: todo le toca a una persona, y se ven las cinco.
  await p.getByText('Apagados', { exact: true }).waitFor(); assert.equal(await p.locator('.ppd-fila').count(), 5); assert.equal(await p.getByText('Lo reclama Sumied').count(), 0)
  await foto(p, 'apagados')
  await p.getByLabel('El primero, a los').fill('1'); await p.getByRole('alert').waitFor(); assert.ok(await p.getByRole('button', { name: 'Encenderlos…' }).isDisabled())
  await p.getByLabel('El primero, a los').fill('5')
  // Encender dice antes a cuántos les llega.
  await p.getByRole('button', { name: 'Encenderlos…' }).click(); await p.getByText('En el próximo reparto llegará un correo a 1 cliente').waitFor(); await foto(p, 'confirmar')
  await p.getByRole('button', { name: 'Sí, encenderlos' }).click(); await dice(p, 'Recordatorios encendidos.')
  await p.getByRole('heading', { name: /Lo reclama Sumied/ }).waitFor(); await foto(p, 'encendidos')
  await p.getByRole('button', { name: 'Recibido: Contrato de alquiler del local' }).click(); await dice(p, 'Recibido: Contrato de alquiler del local.')
  await p.getByRole('button', { name: 'Recibido: Extracto del banco de noviembre' }).click(); await dice(p, 'Ya está todo lo de Talleres Supuestos SL.'); await de(p, 'Talleres Supuestos SL').waitFor({ state: 'detached' })
  await de(p, 'Bar de Mentira SL').getByRole('button', { name: 'No recordárselo' }).click(); await dice(p, 'no se le mandará ningún recordatorio')
  await de(p, 'Óptica Inventada SL').getByRole('button', { name: 'Volver a recordárselo' }).click(); await dice(p, 'Se le volverá a recordar')
  await de(p, 'Estudio Hipotético SL').getByRole('button', { name: 'Ya no hace falta' }).click(); await p.getByRole('button', { name: 'Sí, dejar de pedirlo' }).click(); await dice(p, 'Ya no se le pide nada')
  await p.getByRole('button', { name: 'Apagarlos' }).click(); await dice(p, 'Recordatorios apagados.')

  const v = await abrir(1440, '?vacia=1'); await v.getByText('Nadie te debe ningún documento').waitFor(); await foto(v, 'vacia')
  const s = await abrir(1440, '?sinpermiso=1&sincorreo=1'); await s.getByText('Los enciende y los cambia un administrador').waitFor(); assert.equal(await s.getByRole('button', { name: 'Encenderlos…' }).count(), 0)
  const c = await abrir(1440, '?cambia=1'); await c.getByRole('button', { name: 'Encenderlos…' }).click(); await c.getByRole('button', { name: 'Sí, encenderlos' }).click(); await dice(c, 'ha cambiado a cuántos')
  const o = await abrir(1440, '?encendido=1'); await o.locator('.crm-piel').first().evaluate((x) => x.setAttribute('data-tema', 'oscuro')); await o.waitForTimeout(400); await foto(o, 'oscuro')
  const m = await abrir(390, '?encendido=1', { hasTouch: true, isMobile: true }); await foto(m, 'movil')
  await m.locator('.ppd-fila').first().scrollIntoViewIfNeeded(); await m.locator('.ppd-fila').first().evaluate((x) => x.scrollIntoView()); await foto(m, 'movil-lista')
  assert.deepEqual(errores, []); console.log('RECL1 · documentos pedidos: todo bien.')
} catch (e) { console.log('errores hasta aquí:', errores); for (const c of navegador.contexts()) for (const p of c.pages().slice(-1)) await p.screenshot({ path: path.join(salida, 'fallo.png') }); throw e } finally { await navegador.close(); await servidor.close() }
