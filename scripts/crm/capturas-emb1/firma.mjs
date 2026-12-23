// Uso: node scripts/crm/capturas-emb1/firma.mjs <carpeta de salida>
// EMB7 · Mandar a firmar un documento de la ficha: usa la pantalla real con datos inventados (prepararlo, ver el mensaje, mandarlo,
// volver a mandarlo, dejarlo sin valor y bajar la constancia) y la fotografía. Aquí no sale ningún mensaje.
import { createServer } from 'vite'
import { createRequire } from 'module'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const { chromium } = createRequire(import.meta.url)('playwright')
const aqui = path.dirname(fileURLToPath(import.meta.url))
const salida = process.argv[2] ?? 'capturas-emb7'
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
  await p.waitForSelector(espera, { timeout: 60_000 })
  await p.mouse.move(ancho / 2, alto - 5)
  await p.waitForTimeout(600)
  return p
}
const foto = async (p, n) => {
  await p.waitForTimeout(250)
  await p.screenshot({ path: path.join(salida, `emb7-${n}.png`) })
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
const docs = (p) => p.getByRole('tab', { name: /^Documentos/ }).click()
const N = 'Clínica Ficticia SLP', PRE = { name: `Mandar a firmar a ${N}` }, LLEGA = { name: `Esto le llega a ${N}` }, MANDAR = { name: 'Mandar a firmar Propuesta de servicios.pdf' }
try {
  // Prepararlo: el nombre sale del archivo; sin él no sigue. El mensaje lleva su enlace, y sin él no sale.
  const p = await abrir(1440, 1000, ficha('v6'), '.cln-ficha'); await docs(p); await p.getByRole('button', MANDAR).waitFor(); await foto(p, 'documentos')
  await p.getByRole('button', MANDAR).click()
  const d = p.getByRole('dialog', PRE), l = p.getByRole('dialog', LLEGA), que = d.getByRole('textbox', { name: 'Qué documento es' })
  assert.equal(await que.inputValue(), 'Propuesta de servicios'); await que.fill(' '); await d.getByRole('button', { name: 'Ver el mensaje' }).click(); await d.getByRole('alert').getByText('Escribe qué documento es.').waitFor()
  await que.fill('Hoja de encargo 2026'); await foto(p, 'preparar'); await d.getByRole('button', { name: 'Ver el mensaje' }).click()
  const texto = l.getByRole('textbox', { name: 'Mensaje' }), dicho = await texto.inputValue(); assert.match(dicho, /«Hoja de encargo 2026»[\s\S]*firmar\.html\?t=b{64}/); await foto(p, 'mensaje')
  await texto.fill('Sin enlace'); await l.getByRole('button', { name: 'Mandar a firmar' }).click(); await l.getByRole('alert').getByText('Al mensaje le falta el enlace para firmar.').waitFor(); await callar(p)
  await texto.fill(dicho); await l.getByRole('button', { name: 'Mandar a firmar' }).click()
  await dice(p, `«Hoja de encargo 2026» en camino a ${N}, por correo. Te avisamos cuando lo firme.`); await p.getByText('Aún no ha abierto el enlace').waitFor(); await callar(p); await foto(p, 'enviado')
  // Otra vez avisa de que lo sustituye; y dejarlo sin valor se confirma.
  await p.getByRole('button', MANDAR).click(); await d.getByText('el enlace de antes deja de valer').waitFor(); await d.getByRole('button', { name: 'Cerrar sin mandar nada' }).click()
  await p.getByRole('button', { name: 'Dejarlo sin valor' }).click(); await p.getByRole('button', { name: 'Sí, dejarlo sin valor' }).click(); await dice(p, 'El enlace para firmar «Hoja de encargo 2026» ya no vale.')
  // Firmado: quién, y su constancia.
  const f = await abrir(1440, 1000, ficha('v4'), '.cln-ficha'); await docs(f); await f.getByText('Lo firmó Persona Inventada (Administradora)').waitFor(); await foto(f, 'firmado')
  const [baja] = await Promise.all([f.waitForEvent('download'), f.getByRole('button', { name: 'Constancia de firma' }).click()])
  assert.equal(baja.suggestedFilename(), 'Constancia de firma - Hoja de encargo 2026.pdf'); await baja.saveAs(path.join(salida, 'constancia.pdf')); await dice(f, 'Descargada «Constancia de firma')
  // Oscuro y móvil.
  const o = await abrir(1440, 1000, ficha('v4'), '.cln-ficha'); await oscuro(o); await docs(o); await o.getByText('Lo firmó').waitFor(); await foto(o, 'firmado-oscuro')
  const m = await abrir(390, 844, ficha('v6'), '.cln-ficha', { hasTouch: true, isMobile: true }); await docs(m); await m.getByRole('button', MANDAR).click(); await m.getByRole('button', { name: 'Ver el mensaje' }).click(); await m.getByRole('textbox', { name: 'Mensaje' }).waitFor(); await foto(m, 'mensaje-movil')
  const m2 = await abrir(390, 844, ficha('v4'), '.cln-ficha', { hasTouch: true, isMobile: true }); await docs(m2); await m2.locator('.fir-lista').scrollIntoViewIfNeeded(); await foto(m2, 'firmado-movil')
  console.log('errores:', errores)
  process.exitCode = errores.length ? 1 : 0
} catch (e) { console.log('errores hasta aquí:', errores); let i = 0; for (const c of navegador.contexts()) for (const p of c.pages().slice(-1)) await p.screenshot({ path: path.join(salida, `fallo${i++}.png`) }); throw e } finally { await navegador.close(); await servidor.close() }
