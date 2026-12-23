// Uso: node scripts/crm/capturas-tar3/capturar.mjs <carpeta de salida>
// Levanta vite con la pantalla real de Tareas, la usa (cambiar, deshacer, elegir varias, arrastrar, crear) y la fotografía en ordenador y móvil.
import { createServer } from 'vite'
import { createRequire } from 'module'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const { chromium } = createRequire(import.meta.url)('playwright')
const aqui = path.dirname(fileURLToPath(import.meta.url))
const salida = process.argv[2] ?? 'capturas-tar3'
fs.mkdirSync(salida, { recursive: true })
const servidor = await createServer({ configFile: path.join(aqui, 'vite.config.mjs'), logLevel: 'error' })
await servidor.listen()
const navegador = await chromium.launch()
const errores = []
const abrir = async (ancho, alto, ruta = '/', x = {}) => {
  const p = await navegador.newPage({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 2, timezoneId: 'Europe/Madrid', locale: 'es-ES', ...x })
  p.setDefaultTimeout(15_000)
  p.on('pageerror', (e) => errores.push(e.message))
  await p.goto(`http://localhost:5199${ruta}`)
  await p.waitForSelector('.tl-titulo', { timeout: 60_000 })
  // El menú de la izquierda se abre al pasar el ratón, que empieza en la esquina: se aparta.
  await p.mouse.move(ancho / 2, alto - 5)
  await p.waitForTimeout(700)
  return p
}
const foto = async (p, n) => {
  await p.screenshot({ path: path.join(salida, `tar3-${n}.png`) })
  if (await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) errores.push(`${n}: desborda`)
}
const dice = async (p, texto) => { await p.locator('.tar-tostada').filter({ hasText: texto }).waitFor(); console.log('✓', texto) }
try {
  const p = await abrir(1440, 900)
  await foto(p, 'lista-ordenador')
  await p.getByRole('button', { name: /^Fecha de «Llamar/ }).click()
  await foto(p, 'fecha-ordenador')
  await p.getByRole('menuitem', { name: /Mañana/ }).click()
  await dice(p, '«Llamar por la nómina de diciembre»: vence mañana.')
  await p.getByRole('button', { name: 'Deshacer' }).click()
  await dice(p, 'vuelve a como estaba')
  await p.getByRole('button', { name: /^Fecha de «Llamar.*Ayer/ }).waitFor()
  await p.locator('.tl-titulo', { hasText: 'Enviar el borrador' }).click()
  await p.getByText('El inmovilizado ya cuadra').waitFor()
  await p.locator('.tp-paso', { hasText: 'Generar el borrador' }).click()
  await dice(p, 'Paso 2 hecho. Se avisa a Ana Ejemplo.')
  // TAR4 · Repetir y recordar, desde el panel.
  await p.getByRole('combobox', { name: 'Se repite' }).selectOption({ label: 'Cada mes' })
  await dice(p, 'Cada mes: al marcarla hecha nace la siguiente.')
  await p.getByRole('combobox', { name: 'Recordármelo' }).selectOption({ label: 'Mañana a las 9:00' })
  await dice(p, /Te lo recordaré el .* 09:00\. Solo a ti\./)
  await p.waitForFunction(() => /09:00/.test(document.querySelector('.tp select[aria-label="Recordármelo"]')?.selectedOptions[0]?.textContent ?? ''))
  await foto(p, 'al-lado-ordenador')
  await p.getByRole('button', { name: 'Abrir entera' }).click()
  await p.getByRole('region', { name: 'Tarea', exact: true }).waitFor()
  await p.getByRole('button', { name: 'Cerrar la tarea y volver a la lista' }).click()
  await p.getByRole('tab', { name: /Todo el equipo/ }).click()
  await p.locator('.tl-fila', { hasText: 'Reclamar las facturas' }).getByRole('checkbox').check()
  await p.locator('.tl-fila', { hasText: 'Clasificar el correo' }).getByRole('checkbox').check()
  await foto(p, 'varias-ordenador')
  await p.getByRole('toolbar').getByRole('button', { name: 'Persona' }).click()
  await p.getByRole('menuitem', { name: 'Marta Supuesta' }).click()
  await dice(p, '2 tareas para Marta Supuesta (avisado).')
  await p.getByRole('combobox', { name: 'Agrupar' }).selectOption('persona')
  await foto(p, 'por-persona-ordenador')
  await p.getByRole('tab', { name: /Mías/ }).click()
  await p.getByRole('button', { name: 'Plazos', exact: true }).click()
  await p.waitForTimeout(400)
  await p.locator('.tl-tb-tarjeta', { hasText: 'Presentar el 303' }).dragTo(p.locator('[data-columna=manana]'))
  await dice(p, '«Presentar el 303 rectificativo»: vence mañana.')
  assert.equal(await p.locator('[data-columna=manana] .tl-tb-tarjeta').count(), 2)
  await foto(p, 'plazos-ordenador')
  await p.getByRole('button', { name: 'Estados', exact: true }).click()
  await p.locator('.tl-tb-tarjeta', { hasText: 'Contestar el requerimiento' }).dragTo(p.locator('[data-columna=en_curso]'))
  await dice(p, '«Contestar el requerimiento del IVA»: en curso.')
  await foto(p, 'estados-ordenador')
  await p.getByRole('button', { name: 'Calendario', exact: true }).click()
  await p.waitForTimeout(300)
  await foto(p, 'calendario-ordenador')
  await p.keyboard.press('1')
  await p.keyboard.press('n')
  await p.getByRole('textbox', { name: 'Nueva tarea' }).fill('Pedir el certificado')
  await p.getByRole('textbox', { name: 'Cliente' }).fill('academia')
  await p.getByRole('button', { name: 'Academia Imaginaria SL', exact: true }).click()
  await p.getByRole('button', { name: 'Mañana', exact: true }).click()
  await p.getByRole('dialog').getByRole('combobox', { name: 'Se repite' }).selectOption({ label: 'Cada trimestre' })
  await foto(p, 'nueva-ordenador')
  await p.getByRole('button', { name: 'Crear tarea' }).click()
  await dice(p, 'Tarea creada para ti: «Pedir el certificado», mañana, cada trimestre.')
  await p.getByRole('searchbox', { name: 'Buscar tareas' }).fill('nadie la encuentra')
  await p.getByRole('button', { name: 'Quitar los filtros' }).click()

  const f = await abrir(1440, 900, '/?falla=t2')
  await f.getByRole('button', { name: 'Marcar «Llamar por la nómina de diciembre» como hecha' }).click()
  await dice(f, 'no se ha cambiado')
  await f.locator('.tl-fila', { hasText: 'Llamar por la nómina' }).waitFor()

  // Crear mientras la lista aún se está leyendo por primera vez: la nueva tiene que salir.
  const l = await navegador.newPage({ viewport: { width: 1440, height: 900 } })
  await l.goto('http://localhost:5199/?lenta=1')
  await l.getByRole('button', { name: 'Nueva tarea', exact: true }).click()
  await l.getByRole('textbox', { name: 'Nueva tarea' }).fill('Creada con prisa')
  await l.getByRole('textbox', { name: 'Nueva tarea' }).press('Enter')
  await dice(l, 'Tarea creada para ti: «Creada con prisa»')
  await l.waitForTimeout(4500)
  assert.equal(await l.locator('.tl-titulo', { hasText: 'Creada con prisa' }).count(), 1, 'la tarea recién creada no sale en la lista')

  const o = await abrir(1440, 900, '/?lado=t3')
  await o.locator('.crm-piel').first().evaluate((e) => e.setAttribute('data-tema', 'oscuro'))
  await o.waitForTimeout(500)
  await foto(o, 'al-lado-oscuro')

  const m = await abrir(390, 844, '/', { hasTouch: true, isMobile: true })
  await foto(m, 'lista-movil')
  await m.locator('.tl-titulo', { hasText: 'Enviar el borrador' }).click()
  await m.getByText('El inmovilizado ya cuadra').waitFor()
  await foto(m, 'al-lado-movil')
  await m.getByRole('button', { name: 'Cerrar el panel' }).click()
  await m.getByRole('button', { name: 'Plazos', exact: true }).click()
  await foto(m, 'plazos-movil')
  console.log('errores:', errores)
  process.exitCode = errores.length ? 1 : 0
} finally { await navegador.close(); await servidor.close() }
