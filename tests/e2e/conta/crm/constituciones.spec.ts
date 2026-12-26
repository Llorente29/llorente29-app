// tests/e2e/conta/crm/constituciones.spec.ts
//
// CIR1 · EMB1 · La pestaña «Constituciones» de Embudos (/conta/crm/embudos), contra staging, en ordenador y en móvil, como la
// administradora de la cuenta A: se llega desde el menú, se pone el tablero si aún no está, se abre una constitución con sus
// gastos previstos, se marca un punto, se pasa de paso con aviso de lo que falta y se deshace, se le crea una tarea, se escribe
// al equipo y se quita. Cada botón dice lo que ha hecho (regla 8) y lo guardado sigue ahí al volver. Datos inventados (T11). Capturas en el artefacto.
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('constituciones: abrir, marcar, pasar de paso, apuntar y quitar', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  const nombre = `Talleres Inventados ${info.project.name} ${Date.now()} SL`

  // Lo que dice cada botón. Por su clase: la banda «NO ES PRODUCCIÓN» de staging también es un «status».
  const aviso = page.locator('.tar-tostada')

  await page.goto('/conta/crm/hoy')
  await page.getByRole('navigation', { name: /^Menú del? / }).getByRole('link', { name: 'Embudos' }).click({ force: true, timeout: 30_000 })
  await expect(page).toHaveURL(/\/conta\/crm\/embudos/)
  await expect(page.getByRole('heading', { name: 'Embudos', level: 1 })).toBeVisible({ timeout: 30_000 })
  await page.getByRole('tab', { name: /^Constituciones/ }).click()

  const nueva = page.getByRole('button', { name: 'Nueva constitución' })
  const poner = page.getByRole('button', { name: 'Poner el tablero' })
  await expect(nueva.or(poner)).toBeVisible({ timeout: 30_000 })
  if (await poner.isVisible()) {
    await poner.click()
    await expect(aviso).toContainText('Tablero puesto, con ocho pasos')
  }

  // Abrir: sin nombre no se abre; los gastos previstos salen del capital y los estatutos.
  await nueva.click()
  const alta = page.getByRole('dialog', { name: 'Nueva constitución' })
  await alta.getByRole('button', { name: 'Abrir constitución' }).click()
  await expect(alta.getByRole('alert')).toContainText('Escribe el nombre')
  await alta.getByRole('textbox', { name: 'Nombre de la sociedad' }).fill(nombre)
  await alta.getByRole('textbox', { name: 'Persona de contacto' }).fill('Persona Inventada')
  await alta.getByRole('textbox', { name: 'Capital, en euros' }).fill('3.000')
  await expect(alta).toContainText('unos 225 €')
  await alta.getByRole('button', { name: 'Abrir constitución' }).click()
  await expect(aviso).toContainText(`Constitución de ${nombre} abierta en «Datos y provisión».`)

  // El panel se abre solo: marcar un punto y pasar, con el aviso de lo que queda, por encima del panel también en el móvil.
  const panel = page.getByRole('region', { name: `${nombre}, al lado` })
  await expect(panel).toBeVisible({ timeout: 30_000 })
  const dni = panel.getByRole('checkbox', { name: /^DNI o NIE/ })
  await dni.click()
  await expect(dni).toBeChecked()
  await panel.getByRole('button', { name: 'Pasar a Nombre' }).click()
  await expect(aviso).toContainText('está ahora en «Nombre». Quedan 5 puntos sin marcar en «Datos y provisión».')
  await expect(panel).toContainText('paso 2 de 8')

  // Deshacer la devuelve a su paso, con su punto; y se vuelve a pasar.
  await aviso.getByRole('button', { name: 'Deshacer' }).click()
  await expect(aviso).toContainText('vuelve a «Datos y provisión».')
  await expect(dni).toBeChecked()
  await panel.getByRole('button', { name: 'Pasar a Nombre' }).click()
  await expect(panel).toContainText('paso 2 de 8')

  // Una tarea suya y un mensaje al equipo.
  await panel.getByPlaceholder('Nueva tarea para mañana, y pulsar Intro').fill('Pedir la certificación')
  await panel.getByPlaceholder('Nueva tarea para mañana, y pulsar Intro').press('Enter')
  await expect(aviso).toContainText('Tarea creada para ti: «Pedir la certificación», mañana.')
  await expect(panel.getByRole('link', { name: 'Pedir la certificación' })).toBeVisible()
  await panel.getByPlaceholder('Escribir al equipo').fill('El cliente prefiere firmar por la mañana')
  await panel.getByRole('button', { name: 'Enviar' }).click()
  await expect(panel.getByRole('region', { name: 'Conversación' })).toContainText('firmar por la mañana')
  await page.screenshot({ path: `docs/conta/capturas/crm/constituciones-panel-${info.project.name}.png` })
  await panel.getByRole('button', { name: 'Marcar «Pedir la certificación» como hecha' }).click()
  await expect(aviso).toContainText('Hecha: «Pedir la certificación».')

  // La dirección de antes lleva aquí con la tarjeta abierta, y todo sigue como estaba.
  const ficha = new URL(page.url()).searchParams.get('ficha')
  await page.goto(`/conta/crm/constituciones?ficha=${ficha}`)
  await expect(panel).toBeVisible({ timeout: 30_000 })
  await expect(page).toHaveURL(/\/conta\/crm\/embudos\?/)
  await panel.getByRole('button', { name: 'Mover a Datos y provisión' }).click()
  await expect(dni).toBeChecked()
  await panel.getByRole('button', { name: 'Cerrar el panel' }).click()
  await page.getByRole('searchbox', { name: 'Buscar en Constituciones' }).fill(nombre)
  const tablero = page.getByRole('list', { name: 'Tablero de Constituciones' })
  const tarjeta = tablero.getByRole('listitem', { name: 'Datos y provisión: 1' }).getByRole('article')
  await expect(tarjeta).toContainText(nombre)
  await page.screenshot({ path: `docs/conta/capturas/crm/constituciones-${info.project.name}.png`, fullPage: true })

  // Quitarla.
  await tarjeta.getByText(nombre).click()
  await panel.getByRole('button', { name: 'Quitar del tablero' }).click()
  await panel.getByRole('button', { name: 'Sí, quitarla' }).click()
  await expect(aviso).toContainText('se ha quitado del tablero')
  await expect(panel).toHaveCount(0)
  await expect(tarjeta).toHaveCount(0)
  expect(errores).toEqual([])
})
