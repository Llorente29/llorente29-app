// Uso: node scripts/crm/capturas-emb1/envios-citas.mjs <carpeta de salida>
// EMB10 y EMB11 · Los envíos y las citas: usa la pantalla real con datos inventados (escribir un envío y mandarlo, pararlo, mirar uno por
// dentro; poner una cita, moverla encima de otra, anularla, crear una agenda, conectar un calendario) y la fotografía. No sale nada.
import { createServer } from 'vite'
import { createRequire } from 'module'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const { chromium } = createRequire(import.meta.url)('playwright')
const aqui = path.dirname(fileURLToPath(import.meta.url))
const salida = process.argv[2] ?? 'capturas-emb10'
fs.mkdirSync(salida, { recursive: true })
const servidor = await createServer({ configFile: path.join(aqui, 'vite.config.mjs'), logLevel: 'error', server: { port: 5189 } })
await servidor.listen()
const navegador = await chromium.launch()
const errores = []
const abrir = async (ancho, alto, q = '', espera = '.cln-tj', x = {}) => {
  const p = await navegador.newPage({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 2, timezoneId: 'Europe/Madrid', locale: 'es-ES', ...x })
  p.setDefaultTimeout(10_000)
  p.on('pageerror', (e) => errores.push(e.message))
  // Jueves por la mañana, para que la semana tenga siempre lo mismo.
  await p.clock.setFixedTime(new Date('2027-01-14T08:10:00Z'))
  await p.goto(`http://localhost:5189/conta/crm/embudos?embudo=clientes${q}`, { timeout: 60_000 })
  await p.waitForSelector(espera, { timeout: 60_000 })
  await p.mouse.move(ancho / 2, alto - 5)
  await p.waitForTimeout(500)
  return p
}
const foto = async (p, n) => {
  await p.waitForTimeout(250)
  await p.screenshot({ path: path.join(salida, `emb10-${n}.png`) })
  const mal = await p.evaluate(() => {
    const r = []
    if (document.documentElement.scrollWidth > window.innerWidth + 1) r.push('desborda')
    const c = document.querySelector('.crm-principal'); if (c && c.scrollWidth > c.clientWidth + 1) r.push('la pantalla se sale de lado')
    for (const t of document.querySelectorAll('.cln-tj, .cln-tarjeta, .tn, .cln-cab-linea')) if (t.scrollWidth > t.clientWidth + 1) r.push(`se sale: ${t.className} ${t.getAttribute('aria-label') ?? ''}`)
    return r
  })
  for (const m of mal) errores.push(`${n}: ${m}`)
}
const dice = async (p, texto) => { await p.locator('.tar-tostada').filter({ hasText: texto }).waitFor(); console.log('✓', texto) }
const callar = (p) => p.locator('.tar-tostada').getByRole('button', { name: 'Cerrar aviso' }).click().catch(() => undefined)
const oscuro = (p) => p.locator('.crm-piel').first().evaluate((x) => x.setAttribute('data-tema', 'oscuro'))
const boton = (p, name) => p.getByRole('button', { name, exact: true })
const MOVIL = { hasTouch: true, isMobile: true }
try {
  // ── Envíos ──
  const p = await abrir(1440, 1000); await foto(p, 'tablero')
  await boton(p, 'Envíos').click(); await p.getByRole('heading', { name: 'Campaña de renta' }).waitFor(); await foto(p, 'envios-lista')
  const renta = p.locator('.for-lista > li').filter({ hasText: 'Campaña de renta' })
  await renta.getByRole('button', { name: 'Parar' }).click(); await dice(p, '«Campaña de renta» parado. Faltan 85.'); await renta.getByRole('button', { name: 'Seguir' }).waitFor(); await callar(p)
  await renta.getByRole('button', { name: 'Ver uno a uno' }).click(); await p.getByText('El buzón no existe').waitFor(); await foto(p, 'envios-uno')
  await p.getByRole('button', { name: 'Han contestado 2' }).click(); assert.equal(await p.locator('.env-gente > li').count(), 2)
  await boton(p, 'Volver a Envíos').click(); await boton(p, 'Nuevo envío').click()
  await boton(p, 'Revisar y mandar').click(); await p.getByRole('alert').getByText('Ponle un nombre al envío').waitFor()
  await p.getByRole('textbox', { name: 'Nombre del envío' }).fill('Cierre del año'); await p.getByRole('textbox', { name: 'Asunto' }).fill('{nombre}, lo que falta para cerrar el año')
  await p.getByRole('textbox', { name: 'Texto', exact: true }).fill('Hola, {nombre}:\n\nPara cerrar tu año nos faltan las facturas de diciembre. Contesta a este correo con ellas antes del día 20.\n\nUn saludo.')
  await p.getByText('Ver quiénes son').click(); await foto(p, 'envios-nuevo'); await boton(p, 'Revisar y mandar').click(); await p.getByText('Lo puedes parar').waitFor(); await foto(p, 'envios-seguro')
  await p.getByRole('button', { name: /^Sí, mandar a \d+$/ }).click(); await dice(p, '«Cierre del año» en marcha: lo reciben'); await callar(p); await p.getByRole('heading', { name: 'Cierre del año' }).waitFor()
  await foto(await abrir(1440, 800, '&envios=lista&sinenvios=1', '.for-vacio'), 'envios-vacio')
  // Desde el tablero, a los marcados.
  const m = await abrir(1440, 1000)
  for (const n of ['Panadería Inventada SL', 'Persona Ficticia Uno']) { await m.locator('.cln-tj').filter({ hasText: n }).hover(); await m.getByRole('checkbox', { name: `Elegir ${n}` }).check() }
  await boton(m, 'Escribirles un correo').click(); await m.getByText('Los que has marcado en el tablero.').waitFor(); assert.equal(await m.locator('.env-van').innerText(), '2 lo reciben'); console.log('✓ desde el tablero')
  // ── Citas ──
  const c = await abrir(1440, 1000); await c.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await boton(c, 'Citas').click(); await c.locator('.cit-una').first().waitFor(); await foto(c, 'citas-semana')
  await c.getByRole('button', { name: 'Poner una cita el viernes a las 12:00' }).click(); await boton(c, 'Poner la cita').click(); await c.getByText('Escribe con quién es la cita.').waitFor()
  await c.getByLabel('Con quién').fill('Zapatería Inventada'); await foto(c, 'citas-poner'); await boton(c, 'Poner la cita').click(); await dice(c, 'Cita con Zapatería Inventada, el viernes 15 de enero a las 12:00.'); await callar(c)
  await c.locator('.cit-una').filter({ hasText: 'Zapatería Inventada' }).click(); await c.getByRole('textbox', { name: 'Hora' }).fill('11:00'); await boton(c, 'Guardar cambios').click(); await c.getByText('ya hay una cita con Panadería Ficticia').waitFor(); await foto(c, 'citas-ocupada')
  await boton(c, 'Ponerla igualmente').click(); await dice(c, 'a las 11:00'); await callar(c)
  await c.locator('.cit-una').filter({ hasText: 'Panadería Ficticia' }).click(); await boton(c, 'Anular la cita').click(); await boton(c, 'Sí, anularla').click(); await dice(c, 'Cita con Panadería Ficticia anulada. Se lo hemos dicho por correo.'); await callar(c)
  await c.getByRole('tab', { name: 'Agendas para reservar' }).click(); await c.getByRole('heading', { name: 'Primera consulta' }).waitFor(); await foto(c, 'citas-agendas')
  await c.getByRole('button', { name: 'Copiar enlace' }).first().click(); await dice(c, 'Enlace de «Primera consulta» copiado.'); assert.match(await c.evaluate(() => navigator.clipboard.readText()), /\/cita\.html\?t=a{32}$/); await callar(c)
  await boton(c, 'Nueva agenda').click(); await boton(c, 'Crear agenda').click(); await c.getByRole('alert').getByText('Ponle un nombre').waitFor()
  await c.getByRole('textbox', { name: 'Nombre de la agenda' }).fill('Revisión de impuestos'); await c.getByRole('textbox', { name: 'Título' }).fill('Revisamos tus impuestos'); await c.getByRole('button', { name: 'Otro rato' }).nth(1).click(); await foto(c, 'citas-editor')
  await boton(c, 'Crear agenda').click(); await dice(c, '«Revisión de impuestos» creada.'); await callar(c)
  await c.getByRole('tab', { name: 'Mi calendario' }).click(); await c.getByRole('heading', { name: 'Ver mis citas en mi calendario' }).waitFor(); await foto(c, 'citas-calendario')
  await c.getByRole('textbox', { name: 'Enlace de tu calendario' }).fill('https://calendar.google.com/calendar/ical/inventado/basic.ics'); await boton(c, 'Conectar').click(); await c.getByText('Conectado con Google. 31 ratos ocupados').waitFor(); await callar(c); await foto(c, 'citas-conectado')
  const f = await abrir(1440, 1000, '&de=ven&ficha=v6', '.cln-ficha'); await foto(f, 'ficha'); await boton(f, 'Cita').click(); await f.getByRole('dialog', { name: 'Poner una cita' }).waitFor(); await foto(f, 'citas-ficha')
  // Oscuro y móvil.
  for (const [q, espera, n] of [['&envios=lista', '.for-lista > li', 'envios-lista'], ['&envios=nuevo', '.for-tres', 'envios-nuevo'], ['&citas=semana', '.cit-una', 'citas-semana'], ['&citas=nueva', '.for-tres', 'citas-editor'], ['&citas=calendario', '.doc-dos', 'citas-calendario']]) {
    const o = await abrir(1440, 1000, q, espera); await oscuro(o); await foto(o, `${n}-oscuro`); await o.close()
    const x = await abrir(390, 844, q, espera, MOVIL); await foto(x, `${n}-movil`); await x.close()
  }
  await foto(await abrir(390, 844, '', '.cln-tj', MOVIL), 'tablero-movil')
  console.log('errores:', errores); process.exitCode = errores.length ? 1 : 0
} catch (e) { console.error(e.message.slice(0, 900)); for (const x of navegador.contexts()) for (const q of x.pages().slice(-1)) await q.screenshot({ path: path.join(salida, 'emb10-FALLO.png') }); console.log('errores:', errores); process.exitCode = 1 } finally { await navegador.close(); await servidor.close() }
process.exit()
