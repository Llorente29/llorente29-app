// Uso: node scripts/crm/capturas-emb1/servicios.mjs <carpeta de salida>
// EMB9 · El presupuesto con varios servicios de la tarifa y los documentos que se rellenan desde la ficha: usa la pantalla real con datos
// inventados y la fotografía. Deja también el PDF que hace. Aquí no sale ningún mensaje.
import { createServer } from 'vite'
import { createRequire } from 'module'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const { chromium } = createRequire(import.meta.url)('playwright')
const aqui = path.dirname(fileURLToPath(import.meta.url))
const salida = process.argv[2] ?? 'capturas-emb9'
fs.mkdirSync(salida, { recursive: true })
const servidor = await createServer({ configFile: path.join(aqui, 'vite.config.mjs'), logLevel: 'error', server: { port: 5197 } })
await servidor.listen()
const navegador = await chromium.launch()
const errores = []
const abrir = async (ancho, alto, q = '', espera = '.cln-tj', x = {}) => {
  const p = await navegador.newPage({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 2, timezoneId: 'Europe/Madrid', locale: 'es-ES', ...x })
  p.setDefaultTimeout(10_000)
  p.on('pageerror', (e) => errores.push(e.message))
  await p.goto(`http://localhost:5197/conta/crm/embudos${q}`, { timeout: 60_000 })
  await p.waitForSelector(espera, { timeout: 25_000 })
  await p.mouse.move(ancho / 2, alto - 5)
  await p.waitForTimeout(600)
  return p
}
const foto = async (p, n) => {
  await p.waitForTimeout(250)
  await p.screenshot({ path: path.join(salida, `emb9-${n}.png`) })
  const mal = await p.evaluate(() => {
    const r = []
    if (document.documentElement.scrollWidth > window.innerWidth + 1) r.push('desborda')
    const c = document.querySelector('.crm-principal'); if (c && c.scrollWidth > c.clientWidth + 1) r.push('la pantalla se sale de lado')
    if ([...document.querySelectorAll('.cln-tj, .cln-tarjeta, .ede-auto, .tn')].some((t) => t.scrollWidth > t.clientWidth + 1)) r.push('una tarjeta se sale')
    return r
  })
  for (const m of mal) errores.push(`${n}: ${m}`)
}
const dice = async (p, texto) => { await p.locator('.tar-tostada').filter({ hasText: texto }).waitFor(); console.log('✓', texto) }
const callar = (p) => p.locator('.tar-tostada').getByRole('button', { name: 'Cerrar aviso' }).click().catch(() => undefined)
const oscuro = (p) => p.locator('.crm-piel').first().evaluate((x) => x.setAttribute('data-tema', 'oscuro'))
const ficha = (id, x = '') => `?embudo=clientes&de=ven&ficha=${id}${x}`
const boton = (p) => p.locator('.cln-cab').getByRole('button', { name: 'Presupuesto' })
const llenar = async (p) => {
  await boton(p).click(); const d = p.getByRole('dialog')
  await d.getByRole('textbox', { name: 'Servicio 1' }).fill(''); await d.getByRole('textbox', { name: 'Precio 1' }).fill('')
  const mas = d.getByRole('combobox', { name: 'Añadir de tu tarifa' })
  await mas.selectOption('n1'); await mas.selectOption('s2'); await d.getByRole('textbox', { name: 'Descuento 2' }).fill('50')
  return d
}
const documento = async (p) => { await p.getByRole('tab', { name: 'Documentos' }).click(); await p.getByRole('button', { name: 'Hacer desde una plantilla' }).click(); const d = p.getByRole('dialog'); await d.locator('.doc-hoja').waitFor(); return d }
try {
  // Dos servicios de la tarifa: 50 € al mes y 40 € una vez con el 50 %, más IVA.
  const p = await abrir(1440, 1000, ficha('v1'), '.cln-ficha'), d = await llenar(p)
  assert.equal(await d.locator('.pre-lin li').count(), 2)
  await d.getByText('84,70 €', { exact: true }).waitFor(); await d.getByText('Incluye el primer mes. Después, 60,50 € al mes.').waitFor(); await foto(p, 'presupuesto')
  // Por tramos no hay precio: lo dice y no sigue.
  await d.getByRole('combobox', { name: 'Añadir de tu tarifa' }).selectOption('s3'); await d.getByRole('button', { name: 'Ver el mensaje' }).click(); await d.getByRole('alert').getByText('Escribe el precio de «Nóminas»').waitFor()
  await d.getByRole('button', { name: 'Quitar Nóminas' }).click(); await d.getByRole('button', { name: 'Ver el mensaje' }).click()
  const dicho = await p.getByRole('textbox', { name: 'Mensaje' }).inputValue()
  assert.match(dicho, /- Asesoría autónomo · Básica: 60,50 € al mes\n- Alta de autónomo \(50 % de descuento\): 24,20 €\n\nTotal: 84,70 €, IVA incluido\. Incluye el primer mes/); await foto(p, 'mensaje')
  await p.getByRole('button', { name: 'Mandar presupuesto de 84,70 €' }).click(); await dice(p, 'Presupuesto de 84,70 € en camino a Panadería Inventada SL')
  const st = await abrir(1440, 900, ficha('v1', '&sintarifa=1'), '.cln-ficha'); await boton(st).click(); await st.getByRole('link', { name: 'Pon tu tarifa, para elegir de una lista' }).waitFor()

  // El documento: relleno, con su presupuesto; retocarlo; guardarlo y mandarlo a firmar.
  const o = await abrir(1440, 1000, ficha('v4'), '.cln-ficha'), h = await documento(o)
  await h.getByRole('cell', { name: 'Asesoría de sociedad' }).first().waitFor(); await h.getByRole('img', { name: 'Logo de Asesoría Inventada SL' }).waitFor(); await h.getByRole('img', { name: 'Firma de Persona Inventada' }).waitFor(); assert.equal(await h.locator('.doc-hoja').getByText('{').count(), 0); await foto(o, 'documento')
  await h.getByRole('button', { name: 'Retocar el texto' }).click(); const caja = h.getByRole('textbox'); await caja.fill(`${await caja.inputValue()}\n\nCláusula inventada.`); await foto(o, 'documento-retocar')
  await h.getByRole('button', { name: 'Ver cómo queda' }).click(); await h.getByText('Cláusula inventada.').waitFor()
  await h.getByRole('button', { name: 'Guardar y mandar a firmar' }).click(); await dice(o, 'está en los documentos de Estudio Hipotético SL.')
  await o.getByRole('dialog', { name: 'Mandar a firmar a Estudio Hipotético SL' }).waitFor()
  fs.writeFileSync(path.join(salida, 'emb9-documento.pdf'), Buffer.from(await o.evaluate(async () => { const b = new Uint8Array(await window.subidos[0].arrayBuffer()); return btoa(b.reduce((s, x) => s + String.fromCharCode(x), '')) }), 'base64'))
  const sp = await abrir(1440, 900, ficha('v1', '&sinplantillas=1'), '.cln-ficha'); await sp.getByRole('tab', { name: 'Documentos' }).click(); await sp.getByRole('button', { name: 'Hacer desde una plantilla' }).click(); await sp.getByRole('button', { name: 'Ir a Plantillas' }).click(); await sp.getByRole('heading', { name: 'Plantillas de documento' }).waitFor(); await foto(sp, 'plantillas-vacia')

  // Las plantillas: partir de una de serie, un hueco que no existe, poner uno de la lista, crearla y quitarla.
  await sp.getByRole('button', { name: 'Partir de Hoja de encargo' }).click(); await foto(sp, 'plantilla')
  const texto = sp.getByRole('textbox', { name: 'Texto del documento' }); await texto.press('Control+End'); await texto.pressSequentially(' {apellido}'); await sp.getByRole('button', { name: 'Crear plantilla' }).click(); await sp.getByRole('alert').getByText('Hay un hueco que no existe: {apellido}').waitFor()
  await texto.fill((await texto.inputValue()).replace(' {apellido}', ' ')); await texto.press('Control+End'); await sp.getByRole('combobox', { name: 'Poner un hueco' }).selectOption('nif'); assert.match(await texto.inputValue(), /\{nif\}$/)
  await sp.getByRole('button', { name: 'Crear plantilla' }).click(); await dice(sp, '«Hoja de encargo» creada.'); await foto(sp, 'plantillas')
  await sp.getByRole('button', { name: 'Editar Hoja de encargo' }).click(); await sp.getByRole('button', { name: 'Quitar la plantilla' }).click(); await sp.getByRole('button', { name: 'Sí, quitarla' }).click(); await dice(sp, '«Hoja de encargo» se ha quitado.')

  // Quién firma: sin poner, el documento lo avisa; se pone con su imagen y sale en la lista.
  const sf = await abrir(1440, 1000, ficha('v4', '&sinfirma=1'), '.cln-ficha'), hf = await documento(sf); await hf.getByText('Falta la firma de Asesoría Inventada SL').waitFor(); await hf.getByRole('button', { name: 'Ponerla en Plantillas' }).click()
  await sf.getByRole('button', { name: 'Poner la firma de Asesoría Inventada' }).click(); await sf.getByRole('button', { name: 'Guardar la firma' }).click(); await sf.getByRole('alert').getByText('Escribe quién firma.').waitFor()
  await sf.getByRole('textbox', { name: 'Quién firma' }).fill('Persona Inventada'); await sf.getByRole('textbox', { name: 'Cargo' }).fill('Administradora')
  const png = await sf.evaluate(() => { const c = document.createElement('canvas'); c.width = 1400; c.height = 500; const g = c.getContext('2d'); g.strokeStyle = '#1b2b6b'; g.lineWidth = 14; g.moveTo(60, 380); g.bezierCurveTo(400, -300, 500, 700, 1300, 180); g.stroke(); return c.toDataURL().split(',')[1] })
  await sf.locator('input[type=file]').setInputFiles({ name: 'firma.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') }); await sf.getByRole('img', { name: 'La firma elegida' }).waitFor(); await foto(sf, 'firma')
  await sf.getByRole('button', { name: 'Guardar la firma' }).click(); await dice(sf, 'Los documentos de Asesoría Inventada salen con la firma de Persona Inventada.')

  // Oscuro y móvil.
  const n = await abrir(1440, 1000, ficha('v1'), '.cln-ficha'); await oscuro(n); await llenar(n); await foto(n, 'presupuesto-oscuro')
  const m = await abrir(390, 844, ficha('v1'), '.cln-ficha', { hasTouch: true, isMobile: true }); await llenar(m); await foto(m, 'presupuesto-movil')
  const m2 = await abrir(390, 844, ficha('v4'), '.cln-ficha', { hasTouch: true, isMobile: true }); await documento(m2); await foto(m2, 'documento-movil')
  const m3 = await abrir(390, 844, '?embudo=clientes&plantillas=dp1', '.doc-texto', { hasTouch: true, isMobile: true }); await foto(m3, 'plantilla-movil')
  console.log('errores:', errores)
  process.exitCode = errores.length ? 1 : 0
} catch (e) { console.log('errores hasta aquí:', errores); let i = 0; for (const c of navegador.contexts()) for (const p of c.pages().slice(-1)) await p.screenshot({ path: path.join(salida, `fallo${i++}.png`) }); throw e } finally { await navegador.close(); await servidor.close() }
