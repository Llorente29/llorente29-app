// tests/e2e/conta/crm/constituciones.spec.ts
//
// CIR1 · El tablero de constituciones por CIRCE (/conta/crm/constituciones), contra staging, en ordenador y en móvil, como la
// administradora de la cuenta A: se llega desde el menú, se pone el tablero si aún no está, se abre una constitución con sus
// gastos previstos, se marca un punto, se pasa de paso con aviso de lo que falta, se apunta una nota y se quita. Cada botón
// dice lo que ha hecho (regla 8) y lo guardado sigue ahí al recargar. Datos inventados (T11). Capturas en el artefacto.
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('constituciones: abrir, marcar, pasar de paso, apuntar y quitar', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  const nombre = `Talleres Inventados ${info.project.name} ${Date.now()} SL`

  // Lo que dice cada botón. Por su clase: la banda «NO ES PRODUCCIÓN» de staging también es un «status».
  const aviso = page.locator('.cir-hecho')

  await page.goto('/conta/crm/hoy')
  await page.getByRole('navigation', { name: /^Menú del / }).getByRole('link', { name: 'Constituciones' }).click({ force: true, timeout: 30_000 })
  await expect(page).toHaveURL(/\/conta\/crm\/constituciones$/)
  await expect(page.getByRole('heading', { name: 'Constituciones', level: 1 })).toBeVisible({ timeout: 30_000 })

  const nueva = page.getByRole('button', { name: 'Nueva constitución' })
  const poner = page.getByRole('button', { name: 'Poner el tablero' })
  await expect(nueva.or(poner)).toBeVisible({ timeout: 30_000 })
  if (await poner.isVisible()) {
    await poner.click()
    await expect(aviso).toContainText('Tablero puesto, con ocho pasos')
  }
  const tablero = page.getByRole('list', { name: 'Tablero de constituciones' })
  await expect(tablero.getByRole('listitem', { name: /^Datos y provisión:/ })).toBeVisible()

  // Abrir: sin nombre no se abre; los gastos previstos salen del capital y los estatutos.
  await nueva.click()
  const alta = page.getByRole('form', { name: 'Nueva constitución' })
  await alta.getByRole('button', { name: 'Abrir constitución' }).click()
  await expect(alta.getByRole('alert')).toContainText('Escribe el nombre')
  await alta.getByRole('textbox', { name: 'Nombre de la sociedad' }).fill(nombre)
  await alta.getByRole('textbox', { name: 'Persona de contacto' }).fill('Persona Inventada')
  await alta.getByRole('textbox', { name: 'Capital, en euros' }).fill('3.000')
  await expect(alta).toContainText('unos 225 €')
  await alta.getByRole('button', { name: 'Abrir constitución' }).click()
  await expect(aviso).toContainText(`Constitución de ${nombre} abierta en «Datos y provisión».`)

  // El panel se abre solo: marcar un punto y pasar, con el aviso de lo que queda.
  const panel = page.getByRole('dialog', { name: `Constitución de ${nombre}` })
  await expect(panel).toBeVisible()
  const dni = panel.getByRole('checkbox', { name: /^DNI o NIE/ })
  await dni.click()
  await expect(dni).toBeChecked()
  await expect(panel).toContainText('Faltan 5 puntos por marcar')
  await panel.getByRole('button', { name: 'Pasar a «Nombre»' }).click()
  await expect(aviso).toContainText('está ahora en «Nombre». Quedan 5 puntos sin marcar en «Datos y provisión».')
  await expect(panel.locator('.cir-hecho')).toBeInViewport()
  await panel.getByRole('textbox', { name: 'Nueva nota' }).fill('El cliente prefiere firmar por la mañana')
  await panel.getByRole('button', { name: 'Apuntar' }).click()
  await expect(panel.locator('.cir-apunte')).toContainText('firmar por la mañana')
  await page.screenshot({ path: `docs/conta/capturas/crm/constituciones-panel-${info.project.name}.png` })

  // Al recargar, sigue en su paso y con su punto.
  await page.reload()
  await expect(panel).toBeVisible({ timeout: 30_000 })
  await panel.getByRole('combobox', { name: 'Mover a otro paso' }).selectOption({ label: 'Datos y provisión' })
  await expect(dni).toBeChecked()
  await panel.getByRole('button', { name: 'Cerrar' }).click()
  await expect(tablero.getByRole('listitem', { name: /^Datos y provisión:/ }).getByRole('button', { name: nombre })).toBeVisible()
  await page.screenshot({ path: `docs/conta/capturas/crm/constituciones-${info.project.name}.png`, fullPage: true })

  // Quitarla.
  await tablero.getByRole('button', { name: nombre }).click()
  await panel.getByRole('button', { name: 'Quitar del tablero' }).click()
  await panel.getByRole('button', { name: 'Sí, quitarla' }).click()
  await expect(aviso).toContainText('se ha quitado del tablero')
  await expect(tablero.getByRole('button', { name: nombre })).toHaveCount(0)
  expect(errores).toEqual([])
})
