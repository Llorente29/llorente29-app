// Uso: node scripts/crm/capturas-emb1/listas.mjs <carpeta de salida>
// CRML1 · Las columnas a elegir y el Excel de Embudos y Clientes, y la Bandeja a toda la pantalla. Con datos inventados: no sale nada.
import { createServer } from 'vite'
import { createRequire } from 'module'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const requerir = createRequire(import.meta.url)
const { chromium } = requerir('playwright')
const XLSX = requerir('xlsx')
const aqui = path.dirname(fileURLToPath(import.meta.url))
const salida = process.argv[2] ?? 'capturas-crml1'
fs.mkdirSync(salida, { recursive: true })
const servidor = await createServer({ configFile: path.join(aqui, 'vite.config.mjs'), logLevel: 'error', server: { port: 5191 } })
await servidor.listen()
const navegador = await chromium.launch()
const errores = []
const abrir = async (ancho, alto, ruta, espera, x = {}) => {
  const p = await navegador.newPage({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 2, timezoneId: 'Europe/Madrid', locale: 'es-ES', ...x })
  p.setDefaultTimeout(10_000)
  p.on('pageerror', (e) => errores.push(e.message))
  await p.goto(`http://localhost:5191/conta/crm${ruta}`, { timeout: 60_000 })
  await p.locator(espera).first().waitFor({ timeout: 60_000 })
  await p.mouse.move(ancho / 2, alto - 5); await p.waitForTimeout(600)
  return p
}
const foto = async (p, n) => {
  await p.waitForTimeout(200); await p.screenshot({ path: path.join(salida, `crml1-${n}.png`) })
  const mal = await p.evaluate(() => [document.documentElement, ...document.querySelectorAll('.crm-principal, .bdj-vistas, .bdj-canal, .bdj-filas, .bdj-ficha')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => `se sale de lado: ${e.className || 'la página'}`))
  for (const m of mal) errores.push(`${n}: ${m}`)
}
const excel = async (p) => { const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Excel', exact: true }).click()]); const wb = XLSX.read(fs.readFileSync(await d.path())); return { fichero: d.suggestedFilename(), filas: XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false }) } }
const cabeza = (p) => p.locator('.cln-lista thead th').allInnerTexts().then((x) => x.map((t) => t.trim()).filter(Boolean))
try {
  const p = await abrir(1440, 900, '/embudos?embudo=clientes', '.cln-tj')
  await p.getByRole('button', { name: 'Lista', exact: true }).click(); await p.locator('.cln-lista').waitFor()
  await p.getByRole('button', { name: 'Columnas' }).click()
  await p.getByRole('checkbox', { name: 'Teléfono' }).check(); await p.getByRole('checkbox', { name: 'Origen' }).uncheck()
  await p.getByRole('button', { name: 'Subir Importe' }).click(); await p.getByRole('button', { name: 'Subir Importe' }).click()
  await foto(p, 'embudos-columnas')
  assert.deepEqual(await cabeza(p), ['Nombre', 'Importe', 'Paso', 'Lo siguiente', 'Tipo', 'Lo lleva', 'Contactar', 'Teléfono'])
  await p.keyboard.press('Escape'); await p.reload(); await p.locator('.cln-lista').waitFor(); assert.equal((await cabeza(p))[1], 'Importe')
  const x = await excel(p); console.log('✓', x.fichero, x.filas[0].join(' | ')); console.log('  ', x.filas[1].join(' | '))
  assert.equal(x.filas.length - 1, await p.locator('.cln-lista tbody tr').count())
  await p.locator('.tar-tostada').filter({ hasText: 'en tus descargas' }).waitFor(); await foto(p, 'embudos-excel')
  await p.close()

  const c = await abrir(1440, 900, '/clientes', '.cl-fila'); const y = await excel(c); await c.locator('.cl-excel').waitFor(); await foto(c, 'clientes')
  console.log('✓', y.fichero, y.filas[0].join(' | ')); assert.equal(y.filas.length, 4)

  const b = await abrir(1568, 771, '', '.bdj-fila'); await foto(b, 'bandeja')
  assert.ok(await b.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight), 'la Bandeja alarga la página')
  await b.locator('.bdj-fila').filter({ hasText: 'Facturas de compras' }).click(); await b.locator('.bdj-msg').first().waitFor(); await foto(b, 'bandeja-abierta')
  await b.locator('.crm-piel').first().evaluate((e) => e.setAttribute('data-tema', 'oscuro')); await foto(b, 'bandeja-oscuro'); await b.close()
  const m = await abrir(1200, 800, '', '.bdj-fila'); await foto(m, 'bandeja-estrecha'); await m.close()
  const t = await abrir(390, 844, '', '.bdj-fila', { hasTouch: true, isMobile: true }); await foto(t, 'bandeja-movil')
  assert.ok((await t.locator('.bdj-fila').first().boundingBox()).y < 480, 'en el móvil la lista empieza demasiado abajo')
} catch (e) { errores.push(e.message) } finally { await navegador.close(); await servidor.close() }
if (errores.length) { console.error([...new Set(errores)].join('\n')); process.exit(1) }
console.log('Todo bien.')
