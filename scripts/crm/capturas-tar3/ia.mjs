// Uso: node scripts/crm/capturas-tar3/ia.mjs <carpeta de salida>
// CRMI1 · La IA en Tareas con una IA de mentira: proponer pasos, resumir la conversación y varias de un tirón, en ordenador y móvil.
import { createServer } from 'vite'
import { createRequire } from 'module'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const { chromium } = createRequire(import.meta.url)('playwright')
const aqui = path.dirname(fileURLToPath(import.meta.url))
const salida = process.argv[2] ?? 'capturas-ia'
fs.mkdirSync(salida, { recursive: true })
const servidor = await createServer({ configFile: path.join(aqui, 'vite.config.mjs'), logLevel: 'error' })
await servidor.listen()
const navegador = await chromium.launch()
const errores = []
const abrir = async (ancho, alto, ruta, x = {}) => {
  const p = await navegador.newPage({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 2, timezoneId: 'Europe/Madrid', locale: 'es-ES', ...x })
  p.setDefaultTimeout(15_000)
  p.on('pageerror', (e) => errores.push(e.message))
  await p.goto(`http://localhost:5199${ruta}`, { timeout: 60_000 })
  await p.waitForSelector('.tar-crono, .tl-titulo, .tf', { timeout: 60_000 })
  await p.mouse.move(ancho / 2, alto - 5)
  await p.waitForTimeout(500)
  return p
}
const foto = async (p, n) => {
  await p.screenshot({ path: path.join(salida, `ia-${n}.png`) })
  if (await p.evaluate(() => [document.documentElement, document.querySelector('.crm-principal')].some((e) => e && e.scrollWidth > e.clientWidth + 1))) errores.push(`${n}: desborda`)
}
const dice = async (p, texto) => { await p.locator('.tar-tostada').filter({ hasText: texto }).waitFor(); console.log('✓', texto) }
const varias = async (p, n) => {
  await p.getByRole('button', { name: 'Varias de un tirón' }).click()
  const v = p.getByRole('dialog', { name: 'Varias tareas de un tirón' })
  const caja = v.getByRole('textbox', { name: 'Lo que hay que hacer' })
  await caja.fill('Esto falla')
  await v.getByRole('button', { name: 'Sacar las tareas' }).click()
  await v.getByRole('alert').filter({ hasText: 'saturada' }).waitFor()
  await caja.fill('Mañana llamar al Bar de Mentira por el alquiler. Ana, las nóminas. Y pedir el certificado de la Notaría Inventada.')
  await v.getByRole('button', { name: 'Sacar las tareas' }).click()
  await v.getByRole('button', { name: 'Crear 3 tareas' }).waitFor()
  assert.equal(await v.getByRole('combobox', { name: 'Cliente de la tarea 1' }).inputValue(), 'r1')
  await v.getByText('no está en las fichas').waitFor()
  await foto(p, `varias-${n}`)
  await v.getByRole('checkbox').nth(1).uncheck()
  await v.getByRole('button', { name: 'Crear 2 tareas' }).click()
  await dice(p, '2 tareas creadas.')
  await p.locator('.tl-titulo', { hasText: 'Pedir el certificado' }).waitFor()
}
try {
  const p = await abrir(1440, 900, '/?ia&lado=t3')
  await p.getByRole('button', { name: 'Resumir la conversación' }).click()
  const r = p.getByRole('region', { name: 'Resumen de la conversación' })
  await r.getByText('Marta ha cuadrado el inmovilizado.').waitFor()
  await p.getByRole('button', { name: 'Proponer pasos' }).click()
  const g = p.getByRole('group', { name: 'Pasos propuestos' })
  await g.waitFor()
  await foto(p, 'al-lado')
  await g.getByRole('checkbox').nth(1).uncheck()
  await g.getByRole('textbox', { name: 'Paso propuesto 1' }).fill('Pedir el libro mayor')
  await g.getByRole('button', { name: 'Añadir 2 pasos' }).click()
  await dice(p, '2 pasos añadidos.')
  await p.locator('.tp-paso', { hasText: 'Pedir el libro mayor' }).waitFor()
  await p.getByRole('button', { name: 'Abrir entera' }).click()
  await p.locator('.tf .ia-boton').first().waitFor()
  await p.waitForTimeout(400)
  await foto(p, 'entera')
  await p.getByRole('button', { name: 'Cerrar la tarea y volver a la lista' }).click()
  await foto(p, 'lista')
  await varias(p, 'ordenador')
  const m = await abrir(390, 844, '/?ia', { hasTouch: true, isMobile: true })
  await foto(m, 'lista-movil')
  await varias(m, 'movil')
  console.log('errores:', errores)
  process.exitCode = errores.length ? 1 : 0
} finally { await navegador.close(); await servidor.close() }
