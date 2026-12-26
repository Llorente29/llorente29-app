// Uso: node scripts/crm/capturas-alta/capturar.mjs <carpeta de salida>
// Usa el alta de un cliente ganado en su ficha como la usaría el despacho (copiar el enlace, revisar, apuntar lo comprobado, darlo por
// identificado, pedir algo más, no seguir) y la fotografía en ordenador y móvil, claro y oscuro. Datos inventados, sin red.
import { createServer } from 'vite'
import { createRequire } from 'module'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const { chromium } = createRequire(import.meta.url)('playwright')
const aqui = path.dirname(fileURLToPath(import.meta.url)), salida = process.argv[2] ?? 'capturas-alta'
fs.mkdirSync(salida, { recursive: true })
const servidor = await createServer({ configFile: path.join(aqui, 'vite.config.mjs'), logLevel: 'error' })
await servidor.listen()
const navegador = await chromium.launch(), errores = []
const abrir = async (caso, ancho = 1440, tema = 'claro') => {
  const c = await navegador.newContext({ viewport: { width: ancho, height: 900 }, deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid', permissions: ['clipboard-read', 'clipboard-write'] }), p = await c.newPage()
  p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errores.push(e.message))
  await p.goto(`http://localhost:5199/?caso=${caso}&tema=${tema}`, { timeout: 60_000 }); await p.locator('.alta-pasos').waitFor({ timeout: 25_000 })
  return p
}
const foto = async (p, n) => {
  await p.waitForTimeout(300); const alto = await p.evaluate(() => Math.max(...[...document.querySelectorAll('.crm-principal, .fc')].map((x) => x.scrollHeight))), v = p.viewportSize()
  await p.setViewportSize({ width: v.width, height: Math.max(500, alto + 20) }); await p.screenshot({ path: path.join(salida, `alta-ficha-${n}.png`) })
  if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1 || [...document.querySelectorAll('.crm-principal, .alta, .alta-revisar')].some((x) => x.scrollWidth > x.clientWidth + 1))) errores.push(`${n}: se sale de ancho`)
}
const boton = (p, name) => p.getByRole('button', { name, exact: true }), pulsar = (p, name) => boton(p, name).click()
const apuntar = async (p, cual, dice) => { const li = p.locator('.alta-lista > li').filter({ hasText: cual }); await li.getByRole('button', { name: 'Apuntar' }).click(); await li.getByRole('textbox').fill(dice); await li.getByRole('button', { name: 'Guardar' }).click(); await li.getByText(dice).waitFor() }
const revisar = async (p) => { await pulsar(p, 'Revisar'); await p.getByRole('heading', { name: 'Quién es' }).waitFor() }
const identificar = async (p) => { await revisar(p); await apuntar(p, 'Registro de titularidades', 'Coincide con lo declarado'); await apuntar(p, 'Listas de sanciones', 'No aparece en ninguna'); await pulsar(p, 'Dar por identificado') }
try {
  for (const [ancho, donde] of [[1440, 'ordenador'], [390, 'movil']]) for (const tema of ['claro', 'oscuro']) {
    const p = await abrir('enviado', ancho, tema); await foto(p, `1-por-revisar-${donde}-${tema}`)
    await revisar(p); await foto(p, `2-revisar-${donde}-${tema}`); await foto(await abrir('esperando', ancho, tema), `3-esperando-${donde}-${tema}`)
  }
  {
    const p = await abrir('enviado'); await revisar(p)
    assert.ok(await boton(p, 'Dar por identificado').isDisabled(), 'sin comprobar no se puede'); await p.getByRole('status').getByText('titularidades reales').waitFor(); await p.getByText('Cuota en espera').waitFor()
    await apuntar(p, 'Registro de titularidades', 'Coincide con lo declarado'); await apuntar(p, 'Listas de sanciones', 'No aparece en ninguna')
    await p.getByRole('radio', { name: 'Alto' }).check(); assert.equal(await p.getByLabel('Volver a revisarlo el').inputValue(), '2027-12-26'); await p.getByRole('radio', { name: 'Normal' }).check()
    const [doc] = await Promise.all([p.context().waitForEvent('page'), p.getByRole('button', { name: /por delante/ }).click()]); await doc.close()
    await pulsar(p, 'Dar por identificado'); await p.getByText('Identificado. Su cuota empieza en enero de 2027.').waitFor(); await p.locator('#cobros').getByText('Falta poner a mano').waitFor(); await foto(p, '4-identificado')
    assert.ok(await p.evaluate(() => window.pedidas.some(([n]) => n === 'conta_alta_papel_visto')), 'abrir un documento queda apuntado')
    await pulsar(p, 'Ya la he puesto a mano'); await p.getByText('El resto la pusisteis a mano.').waitFor(); await p.waitForFunction(() => !document.querySelector('#cobros').innerText); await pulsar(p, 'Ver'); await p.getByText('Lo que se decidió').waitFor(); assert.equal(await boton(p, 'Apuntar').count(), 0, 'decidida, no se cambia')
  }
  {
    const p = await abrir('enviado', 390); await revisar(p); await pulsar(p, 'Pedirle algo más'); await p.getByLabel(/Qué le falta/).fill('La foto del DNI por detrás'); await foto(p, '5-pedir'); await pulsar(p, 'Guardar lo que falta')
    await p.getByText('Se le ha pedido algo más: «La foto del DNI por detrás»').waitFor(); await pulsar(p, 'Copiar el mensaje'); await p.getByText(/Mensaje copiado/).waitFor()
    const m = await p.evaluate(() => navigator.clipboard.readText()); assert.ok(m.includes('La foto del DNI por detrás') && m.includes(`/identificarme.html#${'a'.repeat(32)}`))
  }
  { const p = await abrir('enviado'); await revisar(p); await pulsar(p, 'No seguir con este cliente'); await p.getByText('te queda una tarea').waitFor(); await p.getByLabel(/Por qué no seguís/).fill('No nos encaja'); await pulsar(p, 'No seguir'); await p.getByText('No se sigue', { exact: true }).waitFor(); assert.equal(await p.locator('#cobros').innerText(), '', 'rechazado, sin cuota en espera') }
  { const p = await abrir('apagada'); await identificar(p); await p.locator('.alta-pasos').getByText('apagados en Asesoría Inventada').waitFor(); await foto(p, '6-cuota-que-no-entra'); await pulsar(p, 'Volver a probar'); await p.getByText('Cuota puesta.').waitFor() }
  { const p = await abrir('caducado'); await p.getByText('Su enlace ha caducado.').waitFor(); await pulsar(p, 'Hacer otro enlace'); await pulsar(p, 'Solo el enlace'); assert.ok((await p.evaluate(() => navigator.clipboard.readText())).endsWith('b'.repeat(32))) }
  { const p = await abrir('nif'); await revisar(p); await p.getByText('ya es de otro cliente. Puede').waitFor(); assert.ok(await boton(p, 'Dar por identificado').isDisabled()) }
  { const p = await abrir('sinpermiso'); await p.getByText('La revisa un administrador').waitFor(); assert.equal(await boton(p, 'Ver').count() + await boton(p, 'Revisar').count(), 0) }
  assert.deepEqual(errores, []); console.log('Bien. Capturas en', salida)
} finally { await navegador.close(); await servidor.close() }
