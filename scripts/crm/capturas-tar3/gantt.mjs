// Uso: node scripts/crm/capturas-tar3/gantt.mjs <carpeta de salida>
// GAN1 · La pantalla real de Tareas en «Gantt»: mover, alargar, unir y colocar detrás, con «Deshacer», y las fotos en ordenador y móvil.
import { createServer } from 'vite'
import { createRequire } from 'module'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const { chromium } = createRequire(import.meta.url)('playwright')
const aqui = path.dirname(fileURLToPath(import.meta.url))
const salida = process.argv[2] ?? 'capturas-gantt'
fs.mkdirSync(salida, { recursive: true })
const servidor = await createServer({ configFile: path.join(aqui, 'vite.config.mjs'), logLevel: 'error' })
await servidor.listen()
const navegador = await chromium.launch()
const errores = []
const abrir = async (ancho, alto, ruta, x = {}) => {
  const p = await navegador.newPage({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 2, timezoneId: 'Europe/Madrid', locale: 'es-ES', ...x })
  p.setDefaultTimeout(15_000)
  p.on('pageerror', (e) => errores.push(e.message))
  p.on('console', (m) => { if (m.type() === 'error') errores.push(m.text()) })
  await p.goto(`http://localhost:5199${ruta}`, { timeout: 60_000 })
  await p.waitForSelector('.tl-titulo', { timeout: 60_000 })
  await p.mouse.move(ancho / 2, alto - 5)
  await p.getByRole('button', { name: 'Gantt', exact: true }).click()
  await p.locator('.gan-tarea').first().waitFor()
  await p.waitForTimeout(600)
  return p
}
const foto = async (p, n) => {
  await p.screenshot({ path: path.join(salida, `gantt-${n}.png`) })
  if (await p.evaluate(() => [document.documentElement, document.querySelector('.crm-principal')].some((e) => e && e.scrollWidth > e.clientWidth + 1))) errores.push(`${n}: desborda`)
}
const dice = async (p, texto) => { await p.locator('.tar-tostada').filter({ hasText: texto }).waitFor(); console.log('✓', texto) }
const barra = (p, titulo) => p.getByRole('button', { name: new RegExp(`^${titulo}\\. `) })
const arrastrar = async (p, de, dx, dy = 0) => {
  const c = await de.boundingBox()
  await p.mouse.move(c.x + c.width / 2, c.y + c.height / 2)
  await p.mouse.down()
  await p.mouse.move(c.x + c.width / 2 + dx / 2, c.y + c.height / 2 + dy / 2, { steps: 4 })
  await p.mouse.move(c.x + c.width / 2 + dx, c.y + c.height / 2 + dy, { steps: 4 })
}
try {
  const p = await abrir(1440, 900, '/?gantt')
  await foto(p, 'ordenador')
  const contrato = barra(p, 'Revisar el contrato de alquiler')
  const antes = await contrato.boundingBox()
  await arrastrar(p, contrato, 88)
  await foto(p, 'moviendo')
  await p.mouse.up()
  await dice(p, /«Revisar el contrato de alquiler»: empieza .* y vence /)
  assert.equal(Math.round((await contrato.boundingBox()).x - antes.x), 88)
  assert.equal(await p.locator('.tp').count(), 0, 'arrastrar no abre la tarea')
  await p.getByText('1 tarea empieza antes de que acabe la que espera.').waitFor()
  await foto(p, 'choque')
  await p.getByRole('button', { name: 'Colocarla detrás' }).click()
  await dice(p, '«Preparar el resumen anual» empieza ahora cuando acaba la que espera.')
  await p.locator('.gan-choques').waitFor({ state: 'detached' })
  await p.getByRole('button', { name: 'Deshacer' }).click()
  await dice(p, 'vuelve a como estaba')
  await p.getByText('1 tarea empieza antes').waitFor()
  // Alargar por la punta y con el teclado.
  const w = (await contrato.boundingBox()).width
  await arrastrar(p, contrato.locator('xpath=following-sibling::span[@data-punta="fin"]'), 44)
  await p.mouse.up()
  await p.waitForTimeout(300)
  assert.equal(Math.round((await contrato.boundingBox()).width - w), 44)
  await contrato.focus()
  await p.keyboard.press('Shift+ArrowLeft')
  await p.waitForTimeout(400)
  assert.equal(Math.round((await contrato.boundingBox()).width - w), 0)
  // Unir: la del DNI esperará a la del requerimiento; al revés no se deja.
  const unir = async (de, a) => {
    await barra(p, de).hover()
    const [x, y] = await Promise.all([barra(p, de).locator('xpath=following-sibling::span[@class="gan-enlace"]').boundingBox(), barra(p, a).boundingBox()])
    await arrastrar(p, barra(p, de).locator('xpath=following-sibling::span[@class="gan-enlace"]'), y.x + 10 - x.x, y.y + y.height / 2 - x.y - x.height / 2)
    return p
  }
  await unir('Contestar el requerimiento del IVA', 'Pedir el DNI de los dos socios')
  await foto(p, 'uniendo')
  await p.mouse.up()
  await dice(p, '«Pedir el DNI de los dos socios» espera ahora a «Contestar el requerimiento del IVA».')
  await unir('Pedir el DNI de los dos socios', 'Contestar el requerimiento del IVA')
  await p.mouse.up()
  await dice(p, 'ninguna podría empezar')
  await barra(p, 'Pedir el DNI de los dos socios').click()
  await p.locator('.tp').waitFor()
  await foto(p, 'con-panel')
  await p.getByRole('button', { name: 'Cerrar el panel' }).click()
  await p.getByRole('button', { name: /^Poner fecha a «Actualizar/ }).click()
  await p.getByRole('menuitem', { name: /Mañana/ }).click()
  await dice(p, '«Actualizar los datos del banco»: vence mañana.')
  for (const e of ['Semanas', 'Meses']) { await p.getByRole('button', { name: e, exact: true }).click(); await p.waitForTimeout(300); await foto(p, e.toLowerCase()) }
  await p.getByRole('button', { name: 'Días', exact: true }).click()
  await p.getByRole('tab', { name: /Todo el equipo/ }).click()
  await p.getByRole('combobox', { name: 'Agrupar' }).selectOption('cliente')
  await p.getByRole('button', { name: /^Bar de Mentira SL/ }).click()
  await p.waitForTimeout(300)
  await foto(p, 'por-cliente')

  const o = await abrir(1440, 900, '/?gantt')
  await o.locator('.crm-piel').first().evaluate((e) => e.setAttribute('data-tema', 'oscuro'))
  await o.waitForTimeout(300)
  await foto(o, 'oscuro')

  // 1.200 tareas: solo se pintan las que se ven, y al bajar salen las demás.
  const g = await abrir(1440, 900, '/?muchas')
  assert.ok(await g.locator('.gan-fila').count() < 80, 'pinta de más')
  const t0 = Date.now()
  await g.locator('.gan-marco').evaluate((e) => { e.scrollTop = e.scrollHeight })
  await g.locator('[data-gantt=t8]').waitFor()
  console.log('✓ hasta el final de 1.200 en', Date.now() - t0, 'ms')

  const m = await abrir(390, 844, '/?gantt', { hasTouch: true, isMobile: true })
  await foto(m, 'movil')
  await barra(m, 'Revisar el contrato de alquiler').tap()
  await m.locator('.tp').waitFor()
  console.log('errores:', errores)
  process.exitCode = errores.length ? 1 : 0
} finally { await navegador.close(); await servidor.close() }
