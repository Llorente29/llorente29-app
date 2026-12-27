/// <reference lib="dom" />
// tests/e2e/conta/serie18e2/expedida.spec.ts
//
// E2 en la expedida (Julio, 05/12 22:25: «← → no se mueven, la lupa del Documento no busca»). En la gestoría del núcleo:
//   1. Las flechas van por la serie 1 (su ayuda lo dice) y, si hay documentos en ella, ← abre el último en esta ventana,
//      con su número en «Documento».
//   2. La lupa del Documento abre «Localización de registros» de la serie 1, que se queda con el foco; Esc la cierra y la
//      ficha sigue ahí.
// No guarda ni borra nada.

import { test, expect, type Page } from '@playwright/test'
import { entrarComo } from '../sesion'
import { abierta, GESTORIA, NUCLEO } from '../k02/comun'
import { conNombre, elMarco, elegirEmpresa, empresaAbierta } from '../empresa'

// D6 · Estas pruebas son de las pantallas de ANTES del núcleo (la cinta fija y las fichas calcadas de ERP10): la persona
// ha elegido expresamente el aspecto anterior (de fábrica es el nuevo).
const ANTERIOR = { aspecto: 'hoy' } as const

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const ficha = (page: Page) => page.locator('.k-zona[data-activa="si"] [data-prueba="ficha-emitida-nucleo"]')

async function entrar(page: Page) {
  await entrarComo(page, NUCLEO.email, ANTERIOR)
  await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
  await expect(elMarco(page)).toBeVisible({ timeout: 30_000 })
  await page.evaluate(() => window.sessionStorage.removeItem('folvy.conta.nucleo.pestanas'))
  await elegirEmpresa(page, new RegExp(`^${GESTORIA}`))
  await expect(empresaAbierta(page)).toHaveAttribute('title', conNombre(GESTORIA), { timeout: 30_000 })
  await abierta(page, 'Inicio')
}

test('E2 · la expedida: ← → por la serie 1 y la lupa del Documento, «Localización de registros»', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'El marco del núcleo es de ordenador')
  test.setTimeout(180_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await page.setViewportSize({ width: 1366, height: 768 })
  await entrar(page)
  await page.goto('/conta/ventas/facturas/a-mano', { timeout: 30_000 })
  await expect(ficha(page)).toBeVisible({ timeout: 30_000 })
  await expect(ficha(page)).not.toHaveAttribute('aria-busy', 'true', { timeout: 30_000 })

  // 1 · La lupa del Documento: «Localización de registros» de la serie 1.
  await ficha(page).getByRole('button', { name: 'Localización de registros' }).click()
  const loc = page.getByRole('dialog', { name: 'Localización de registros' })
  await expect(loc).toBeVisible()
  await expect(loc).toBeFocused()
  await expect(loc.getByRole('table', { name: 'Documentos de la serie 1' })).toBeVisible()
  const sinTanda = loc.getByText('La serie y el Borrado llegan con la tanda de la E2.')
  await expect(loc.locator('tbody td:not([aria-busy])').first().or(sinTanda)).toBeVisible({ timeout: 30_000 })
  await page.keyboard.press('Escape')
  await expect(loc).toHaveCount(0)
  await expect(ficha(page), 'Esc en la Localización no deja la ficha').toBeVisible()

  // 2 · Las flechas, por la serie 1.
  const atras = ficha(page).locator('.kp-barra [data-boton="anterior"]')
  const adelante = ficha(page).locator('.kp-barra [data-boton="siguiente"]')
  await expect(atras).toHaveAttribute('title', /(de|en) la serie 1\b/, { timeout: 30_000 })
  await expect(adelante).toHaveAttribute('title', /(de|en) la serie 1\b/)
  if (await atras.isEnabled()) {
    // En la nueva, ← es el último de la serie: se abre en esta misma ventana, con su número.
    await atras.click()
    await expect(page).toHaveURL(/\/ventas\/facturas\/asiento\//, { timeout: 30_000 })
    await expect(ficha(page)).not.toHaveAttribute('aria-busy', 'true', { timeout: 30_000 })
    await expect(ficha(page).locator('[data-prueba="documento"]')).not.toHaveValue('', { timeout: 30_000 })
    await expect(ficha(page).locator('.kp-barra [data-boton="siguiente"]')).toHaveAttribute('title', /(de|en) la serie 1\b/)
  }
  expect(errores, 'errores de la página').toEqual([])
})
