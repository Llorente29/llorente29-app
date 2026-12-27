/// <reference lib="dom" />
// tests/e2e/conta/bp1/barra-partida.spec.ts
//
// BP1 · La barra partida (Julio, 26/12), en «Introducción de facturas recibidas» nueva: la división entre los datos y el
// documento sube hasta arriba. La acción principal está en la barra, del lado de los datos y pegada a la división; las
// pestañas del documento y la X, del otro. Se arrastra también desde la barra. Con el aspecto anterior, la barra de
// siempre. Solo mira: no guarda nada. Capturas en docs/conta/capturas/bp1.

import { mkdirSync } from 'node:fs'
import { test, expect, type Locator, type Page } from '@playwright/test'
import { entrarComo } from '../sesion'
import { abierta, NUCLEO, GESTORIA } from '../k02/comun'
import { conNombre, elMarco, elegirEmpresa, empresaAbierta } from '../empresa'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })
const DIR = 'docs/conta/capturas/bp1'
const caja = async (l: Locator) => { const b = (await l.boundingBox())!; return { izq: b.x, der: b.x + b.width, arriba: b.y, abajo: b.y + b.height } }
const barra = (page: Page) => page.locator('.kp-ventana-titulo.pl-bp:visible')

test('la barra partida de la recibida nueva: la acción con los datos y lo del documento a su lado', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'En el móvil el documento va debajo y la barra no se parte')
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  await entrarComo(page, NUCLEO.email)
  await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
  await expect(elMarco(page)).toBeVisible({ timeout: 30_000 })
  await elegirEmpresa(page, new RegExp(`^${GESTORIA}`))
  await expect(empresaAbierta(page)).toHaveAttribute('title', conNombre(GESTORIA), { timeout: 30_000 })
  await abierta(page, 'Inicio')
  await page.goto('/conta/documentos/nueva?aspecto=nuevo', { timeout: 30_000 })

  await expect(barra(page)).toHaveAttribute('data-partida', 'si', { timeout: 30_000 })
  const accion = barra(page).getByRole('button', { name: /^Contabilizar/ })
  await expect(accion).toBeVisible()
  await expect(barra(page).getByRole('tab', { name: 'Documento' })).toBeVisible()
  await expect(barra(page).getByRole('button', { name: /^Descartar/ })).toHaveCount(0)

  const b = await caja(barra(page))
  const a = await caja(accion)
  const doc = await caja(barra(page).locator('.pl-bp-der'))
  const panel = await caja(page.locator('.kf-panel:visible').first())
  expect(Math.abs(doc.izq - panel.izq), 'la barra se parte donde empieza el documento').toBeLessThanOrEqual(1)
  expect(a.der, 'la acción, del lado de los datos').toBeLessThanOrEqual(doc.izq)
  expect(doc.izq - a.der, 'y pegada a la división').toBeLessThan(40)
  expect(a.arriba, 'dentro de la barra').toBeGreaterThanOrEqual(b.arriba)
  expect(a.abajo).toBeLessThanOrEqual(b.abajo)
  mkdirSync(DIR, { recursive: true })
  await page.screenshot({ path: `${DIR}/recibida-1366.png` })

  // Se arrastra desde la barra, y el documento y su barra se mueven a la vez.
  const asa = await caja(barra(page).locator('.pl-bp-asa'))
  await page.mouse.move((asa.izq + asa.der) / 2, (asa.arriba + asa.abajo) / 2)
  await page.mouse.down()
  // Hacia la derecha: a 1366 la ficha ya está en su ancho mínimo, y el documento no puede crecer.
  await page.mouse.move((asa.izq + asa.der) / 2 + 80, (asa.arriba + asa.abajo) / 2, { steps: 5 })
  await page.mouse.up()
  await expect.poll(async () => (await caja(barra(page).locator('.pl-bp-der'))).izq, 'el documento, más estrecho').toBeGreaterThan(doc.izq + 40)
  const despues = [await caja(barra(page).locator('.pl-bp-der')), await caja(page.locator('.kf-panel:visible').first())]
  expect(Math.abs(despues[0].izq - despues[1].izq)).toBeLessThanOrEqual(1)
})
