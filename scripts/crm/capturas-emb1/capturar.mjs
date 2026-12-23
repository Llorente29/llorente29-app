// Uso: node scripts/crm/capturas-emb1/capturar.mjs <carpeta de salida>
// Levanta vite con la pantalla real de Embudos, la usa (arrastrar, deshacer, pasar, marcar, crear, buscar) y la fotografía en ordenador, móvil y oscuro.
import { createServer } from 'vite'
import { createRequire } from 'module'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const { chromium } = createRequire(import.meta.url)('playwright')
const aqui = path.dirname(fileURLToPath(import.meta.url))
const salida = process.argv[2] ?? 'capturas-emb1'
fs.mkdirSync(salida, { recursive: true })
const servidor = await createServer({ configFile: path.join(aqui, 'vite.config.mjs'), logLevel: 'error' })
await servidor.listen()
const navegador = await chromium.launch()
const errores = []
const abrir = async (ancho, alto, q = '', x = {}, espera = '.emb-tarjeta') => {
  const p = await navegador.newPage({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 2, timezoneId: 'Europe/Madrid', locale: 'es-ES', ...x })
  p.setDefaultTimeout(15_000)
  p.on('pageerror', (e) => errores.push(e.message))
  await p.goto(`http://localhost:5198${q.startsWith('/') ? q : `/conta/crm/embudos${q}`}`)
  await p.waitForSelector(espera, { timeout: 60_000 })
  // El menú de la izquierda se abre al pasar el ratón, que empieza en la esquina: se aparta.
  await p.mouse.move(ancho / 2, alto - 5)
  await p.waitForTimeout(700)
  return p
}
const foto = async (p, n) => {
  await p.screenshot({ path: path.join(salida, `emb1-${n}.png`) })
  if (await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) errores.push(`${n}: desborda`)
  if (await p.evaluate(() => [...document.querySelectorAll('.emb-tarjeta')].some((t) => t.scrollWidth > t.clientWidth + 1))) errores.push(`${n}: una tarjeta se sale de su columna`)
}
const dice = async (p, texto) => { await p.locator('.tar-tostada').filter({ hasText: texto }).waitFor(); console.log('✓', texto) }
const enColumna = (p, col, nombre) => p.locator(`[data-columna=${col}] .emb-tarjeta`, { hasText: nombre })
try {
  const p = await abrir(1440, 900)
  assert.match(await p.getByRole('tab', { name: /Constituciones/ }).innerText(), /7[\s\S]*2 paradas/)
  await foto(p, 'constituciones-ordenador')
  // Arrastrar y deshacer: vuelve a su paso y con los días que llevaba.
  await enColumna(p, 'datos', 'Reformas').dragTo(p.locator('[data-columna=nombre]'))
  await dice(p, 'Reformas de Ejemplo SL está ahora en «Nombre». Quedan 2 puntos sin marcar en «Datos y provisión».')
  assert.equal(await enColumna(p, 'nombre', 'Reformas').count(), 1)
  await foto(p, 'mover-ordenador')
  await p.getByRole('button', { name: 'Deshacer' }).click()
  await dice(p, 'vuelve a «Datos y provisión»')
  await enColumna(p, 'datos', 'Reformas').getByText('Parada 8 días').waitFor()
  // A una columna vacía también se puede.
  await enColumna(p, 'altas', 'Estudio').dragTo(p.locator('[data-columna=marcha]'))
  await dice(p, 'Estudio Hipotético SL está ahora en «Puesta en marcha». Quedan 4 puntos')
  await p.getByRole('button', { name: 'Pasar Panadería Inventada SL a Nombre' }).click()
  await dice(p, 'Panadería Inventada SL está ahora en «Nombre».')
  await enColumna(p, 'marcha', 'Estudio').getByRole('button', { name: /^Quién lleva/ }).click()
  await p.getByRole('menuitem', { name: 'Yo' }).click()
  await dice(p, 'Estudio Hipotético SL: ahora la llevas tú.')
  // Al lado: marcar un punto, crear una tarea.
  await enColumna(p, 'datos', 'Reformas').locator('.emb-abrir').click()
  const panel = p.getByRole('region', { name: 'Reformas de Ejemplo SL, al lado' })
  await panel.getByText('Falta el DNI de los dos socios').waitFor()
  const punto = panel.getByRole('checkbox', { name: 'El cliente tiene su certificado electrónico personal' })
  await punto.click()
  await p.waitForFunction(() => document.querySelectorAll('.tp [role=checkbox][aria-checked=true]').length === 5)
  await panel.getByPlaceholder('Nueva tarea para mañana, y pulsar Intro').fill('Revisar la provisión')
  await p.keyboard.press('Enter')
  await dice(p, 'Tarea creada para ti: «Revisar la provisión», mañana.')
  await panel.getByRole('link', { name: 'Revisar la provisión' }).waitFor()
  await p.locator('.tar-tostada').getByRole('button', { name: 'Cerrar aviso' }).click()
  await foto(p, 'al-lado-ordenador')
  await panel.getByText('Datos de la sociedad').click()
  await panel.getByRole('combobox', { name: 'Estatutos' }).selectOption('medida')
  await dice(p, 'Estatutos guardados.')
  await p.keyboard.press('Escape')
  await p.keyboard.press('Escape')
  await panel.waitFor({ state: 'detached' })
  // Buscar, solo paradas, terminadas y lista.
  await p.keyboard.press('/')
  await p.keyboard.type('talleres')
  await enColumna(p, 'terminada', 'Talleres').waitFor()
  await p.getByRole('searchbox').fill('no existe')
  await p.getByRole('button', { name: 'Quitar los filtros' }).click()
  await p.getByRole('button', { name: /^Solo paradas/ }).click()
  assert.equal(await p.locator('.emb-tarjeta').count(), 2)
  await p.getByRole('button', { name: /^Solo paradas/ }).click()
  await p.getByRole('button', { name: 'Terminada', exact: true }).click()
  assert.equal(await p.locator('[data-columna=terminada] .emb-tarjeta').count(), 2)
  await p.getByRole('button', { name: 'Lista', exact: true }).click()
  assert.equal(await p.locator('.emb-lista tbody tr').count(), 9)
  await foto(p, 'lista-ordenador')
  await p.getByRole('button', { name: 'Tablero', exact: true }).click()
  // Una nueva: queda abierta al lado.
  await p.getByRole('button', { name: 'Nueva constitución' }).click()
  await p.getByRole('textbox', { name: 'Nombre de la sociedad' }).fill('Empresa Nueva de Prueba SL')
  await p.getByRole('textbox', { name: 'Capital, en euros' }).fill('3.000')
  await foto(p, 'nueva-ordenador')
  await p.getByRole('button', { name: 'Abrir constitución' }).click()
  await dice(p, 'Constitución de Empresa Nueva de Prueba SL abierta en «Datos y provisión».')
  const nueva = p.getByRole('region', { name: 'Empresa Nueva de Prueba SL, al lado' })
  await nueva.getByRole('button', { name: 'Quitar del tablero' }).click()
  await nueva.getByRole('button', { name: 'Sí, quitarla' }).click()
  await dice(p, 'se ha quitado del tablero')
  // Cobros: no se arrastra; la persona sí se cambia.
  await p.getByRole('tab', { name: /Cobros/ }).click()
  await p.locator('[data-columna=devuelto] .emb-tarjeta').waitFor()
  assert.equal(await p.locator('.emb-tarjeta[draggable=true]').count(), 0)
  await foto(p, 'cobros-ordenador')
  await enColumna(p, 'devuelto', 'Talleres').locator('.emb-abrir').click()
  await p.getByRole('region', { name: 'Talleres Supuestos SL, al lado' }).getByText('Llamar por el cargo devuelto').waitFor()
  await foto(p, 'cobros-al-lado-ordenador')
  await p.getByRole('button', { name: 'Cerrar el panel' }).click()
  await p.getByRole('button', { name: 'Ajustes', exact: true }).click()
  await p.getByTestId('cobranza-ajuste').waitFor()
  await foto(p, 'cobros-ajustes-ordenador')
  await p.getByRole('combobox', { name: 'Empresa' }).selectOption('e2')
  await p.getByText('El embudo de Cobros está apagado para esta empresa').waitFor()

  // La dirección de antes, con su mes; un aviso, sin decir de qué embudo es; un cambio que la base no deja; y sin nada puesto.
  const a = await abrir(1440, 900, '/conta/crm/cobros?empresa=e1&mes=2026-11')
  assert.match(a.url(), /embudos\?.*mes=2026-11/)
  assert.equal(await a.getByRole('combobox', { name: 'Mes' }).inputValue(), '2026-11')
  const b = await abrir(1440, 900, '?ficha=n5')
  await b.getByRole('region', { name: 'Talleres Supuestos SL, al lado' }).waitFor()
  await b.goto('http://localhost:5198/conta/crm/embudos?ficha=otra')
  await b.waitForURL(/\/conta\/crm\?ficha=otra/)
  const f = await abrir(1440, 900, '?falla=r1')
  await enColumna(f, 'datos', 'Reformas').dragTo(f.locator('[data-columna=nombre]'))
  await dice(f, 'no puedes mover esa ficha')
  await enColumna(f, 'datos', 'Reformas').getByText('Parada 8 días').waitFor()
  const v = await abrir(1440, 900, '?vacia=1', {}, '.crm-vacio')
  await foto(v, 'sin-tablero-ordenador')

  const o = await abrir(1440, 900, '?embudo=constituciones&ficha=r6')
  await o.locator('.crm-piel').first().evaluate((e) => e.setAttribute('data-tema', 'oscuro'))
  await o.waitForTimeout(500)
  await foto(o, 'al-lado-oscuro')
  const t = await abrir(1024, 768)
  await foto(t, 'constituciones-tableta')

  const m = await abrir(390, 844, '', { hasTouch: true, isMobile: true })
  await foto(m, 'constituciones-movil')
  await enColumna(m, 'datos', 'Reformas').locator('.emb-abrir').click()
  const enMovil = m.getByRole('region', { name: 'Reformas de Ejemplo SL, al lado' })
  await enMovil.waitFor()
  await m.waitForTimeout(400)
  await foto(m, 'al-lado-movil')
  await enMovil.getByRole('button', { name: 'Pasar a Nombre' }).click()
  await dice(m, 'está ahora en «Nombre»')
  // Lo que dice el botón se ve por encima del panel (regla 8).
  assert.ok(await m.evaluate(() => { const r = document.querySelector('.tar-tostada').getBoundingClientRect(); return !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.tar-tostada') }), 'el panel tapa el aviso')
  await m.getByRole('button', { name: 'Cerrar el panel' }).click()
  await m.getByRole('button', { name: 'Lista', exact: true }).click()
  await foto(m, 'lista-movil')
  await m.getByRole('tab', { name: /Cobros/ }).click()
  await m.getByRole('button', { name: 'Tablero', exact: true }).click()
  await m.waitForTimeout(400)
  await foto(m, 'cobros-movil')
  console.log('errores:', errores)
  process.exitCode = errores.length ? 1 : 0
} finally { await navegador.close(); await servidor.close() }
