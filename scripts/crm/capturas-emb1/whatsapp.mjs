// Uso: node scripts/crm/capturas-emb1/whatsapp.mjs <carpeta de salida>
// WAPL · Escribir primero por WhatsApp: usa las pantallas reales con datos inventados (escribir desde la ficha y desde Conversaciones, y
// preparar una plantilla y mandarla a revisar) y las fotografía. No sale nada: ni la base ni Meta son de verdad.
import { createServer } from 'vite'
import { createRequire } from 'module'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const { chromium } = createRequire(import.meta.url)('playwright')
const aqui = path.dirname(fileURLToPath(import.meta.url))
const salida = process.argv[2] ?? 'capturas-wapl'
fs.mkdirSync(salida, { recursive: true })
const servidor = await createServer({ configFile: path.join(aqui, 'vite.config.mjs'), logLevel: 'error', server: { port: 5187 } })
await servidor.listen()
const navegador = await chromium.launch()
const errores = []
const abrir = async (ancho, alto, ruta, espera, x = {}) => {
  const p = await navegador.newPage({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 2, timezoneId: 'Europe/Madrid', locale: 'es-ES', ...x })
  p.setDefaultTimeout(10_000)
  p.on('pageerror', (e) => errores.push(e.message))
  await p.goto(`http://localhost:5187/conta/crm${ruta}`, { timeout: 60_000 })
  await p.waitForSelector(espera, { timeout: 60_000 })
  await p.mouse.move(ancho / 2, alto - 5)
  await p.waitForTimeout(500)
  return p
}
const foto = async (p, n) => {
  await p.waitForTimeout(250)
  await p.screenshot({ path: path.join(salida, `wapl-${n}.png`) })
  if (await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) errores.push(`${n}: desborda`)
}
const enviados = (p) => p.evaluate(() => window.enviados)
const deFicha = async (p) => {
  await p.getByRole('button', { name: 'Persona Ficticia Dos', exact: true }).click()
  await p.locator('.cln-modos').getByRole('button', { name: 'WhatsApp' }).click()
}
try {
  // Desde la ficha: elegir, rellenar, ver y enviar.
  const p = await abrir(1440, 900, '/embudos?embudo=clientes', '.cln-tj')
  await deFicha(p)
  const caja = p.getByRole('group', { name: 'Enviar una plantilla de WhatsApp' })
  await caja.getByText('Han pasado más de 24 horas desde su último mensaje.').waitFor()
  assert.deepEqual(await caja.getByRole('combobox', { name: 'Plantilla' }).locator('option').allInnerTexts(), ['Elige una…', 'Pedir documentación', 'Servicio de nóminas'])
  const enviar = caja.getByRole('button', { name: 'Enviar WhatsApp' })
  assert.ok(await enviar.isDisabled())
  await caja.getByRole('combobox', { name: 'Plantilla' }).selectOption('p1')
  assert.equal(await caja.getByLabel('Nombre del cliente').inputValue(), 'Persona Ficticia Dos')
  assert.equal(await caja.getByLabel('Quién escribe').inputValue(), 'Luis Ficticio')
  assert.ok(await enviar.isDisabled())
  await caja.getByLabel('Qué falta').fill('la escritura')
  await caja.getByText('Meta cobra 0,0166 € sin IVA por este mensaje.').waitFor()
  assert.match(await caja.getByRole('group', { name: 'Así lo verá el cliente' }).innerText(), /nos falta: la escritura\./)
  await foto(p, 'ficha')
  await enviar.click()
  await p.getByText('«Pedir documentación» en camino a Persona Ficticia Dos').waitFor()
  assert.deepEqual(await enviados(p), [{ conversacion: 'cv2', plantilla: 'p1', valores: { nombre: 'Persona Ficticia Dos', quien: 'Luis Ficticio', que_falta: 'la escritura' } }])
  await caja.getByRole('combobox', { name: 'Plantilla' }).selectOption('p2')
  await caja.getByText('Meta cobra 0,0585 € sin IVA').waitFor(); await caja.getByText('Es de marketing').waitFor()
  await p.close()

  // Desde la ficha del cliente: a la persona elegida, a su teléfono; y si ha escrito hoy, a su conversación.
  const c = await abrir(1000, 800, '/escribir', '.f4-esc-linea')
  await c.getByRole('button', { name: 'A Eva' }).click()
  await c.locator('.f4-esc-para').getByText('Eva Inventada').waitFor()
  await c.getByText('Aún no te ha escrito por WhatsApp.').waitFor()
  await c.getByRole('combobox', { name: 'Plantilla' }).selectOption('p2')
  await foto(c, 'cliente')
  await c.getByRole('button', { name: 'Enviar WhatsApp' }).click()
  await c.getByRole('status').getByText('«Servicio de nóminas» en camino a Eva Inventada').waitFor()
  assert.deepEqual(await enviados(c), [{ cuenta: 'c', party: 'cli', telefono: '600000199', plantilla: 'p2', valores: { nombre: 'Eva Inventada' } }])
  await c.getByRole('button', { name: 'Al bar' }).click()
  await c.getByText('Te ha escrito en las últimas 24 horas').waitFor()
  assert.match(await c.getByRole('link', { name: 'su conversación' }).getAttribute('href'), /conversacion=cv1/)
  await c.close()

  // Si la base dice que no, se ve y lo escrito se queda.
  const f = await abrir(390, 844, '/embudos?embudo=clientes&fallawa', '.cln-tj')
  await deFicha(f)
  await f.getByRole('combobox', { name: 'Plantilla' }).selectOption('p1'); await f.getByLabel('Qué falta').fill('el DNI')
  await foto(f, 'ficha-movil')
  await f.getByRole('button', { name: 'Enviar WhatsApp' }).click()
  await f.getByText('Ese mismo mensaje acaba de salir').first().waitFor()
  assert.equal(await f.getByLabel('Qué falta').inputValue(), 'el DNI')
  await f.close()

  // Sin ninguna aprobada, dice qué hacer y lleva allí.
  const s = await abrir(1440, 900, '/embudos?embudo=clientes&sinplantillas', '.cln-tj')
  await deFicha(s)
  await s.getByText('aún no tienes ninguna').waitFor()
  await s.getByRole('link', { name: 'Preparar plantillas' }).click()
  await s.getByRole('region', { name: 'Plantillas de WhatsApp' }).waitFor()
  await s.close()

  // En los ajustes: ver, preparar una de las hechas, mandarla y lo que no vale.
  const a = await abrir(1440, 1000, '?ajustes=whatsapp', '.wapl-lista li')
  const lista = a.getByRole('region', { name: 'Plantillas de WhatsApp' })
  await lista.getByText('La categoría no es la suya').waitFor(); await lista.getByText('No se puede mandar desde Nexo').waitFor()
  await lista.scrollIntoViewIfNeeded(); await lista.evaluate((e) => e.scrollIntoView({ block: 'start' }))
  await foto(a, 'ajustes')
  await lista.getByRole('button', { name: 'Te hemos llamado' }).click()
  const ed = lista.getByRole('group', { name: 'Nueva plantilla' })
  const mandar = ed.getByRole('button', { name: 'Guardar y mandar a revisar' })
  const texto = ed.getByLabel('Mensaje')
  const bueno = await texto.inputValue()
  await texto.fill('Hola, soy {{quien}}'); await ed.getByText('No puede empezar ni acabar con un hueco').waitFor(); assert.ok(await mandar.isDisabled())
  await texto.fill(bueno); await mandar.scrollIntoViewIfNeeded(); await foto(a, 'nueva')
  await mandar.click()
  await a.getByText('«Te hemos llamado» está en Meta.').waitFor()
  await lista.locator('li', { hasText: 'Te hemos llamado' }).getByText('La está revisando Meta').waitFor()
  await a.close()

  // En Conversaciones, pasadas las 24 horas; en oscuro y en el móvil.
  const b = await abrir(1440, 900, '?conversacion=c3&bandeja=todas&waviejo', '.bdj-conv')
  if (await b.getByRole('group', { name: 'Enviar una plantilla de WhatsApp' }).count() === 0) errores.push('la conversación no ofrece la plantilla')
  else { await b.getByRole('combobox', { name: 'Plantilla' }).selectOption('p1'); await foto(b, 'conversacion'); await b.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'oscuro')); await foto(b, 'conversacion-oscuro') }
  await b.close()
  const m = await abrir(390, 844, '?ajustes=whatsapp&sinmeta', '.wapl-lista li')
  await m.getByText('Meta no ha dado las plantillas').waitFor()
  await m.getByRole('region', { name: 'Plantillas de WhatsApp' }).evaluate((e) => e.scrollIntoView({ block: 'start' }))
  await foto(m, 'ajustes-movil')
  await m.close()
} catch (e) { errores.push(e.stack ?? String(e)) }
await navegador.close(); await servidor.close()
if (errores.length) { console.error(errores.join('\n')); process.exit(1) }
console.log('✓ WAPL: todo bien, en', salida)
