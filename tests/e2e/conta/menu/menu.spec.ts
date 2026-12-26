// tests/e2e/conta/menu/menu.spec.ts
//
// Sumied (Julio, 26/12) · El menú nuevo, el de todos: un área abre su panel, una pantalla se abre desde él y se cierra solo,
// cada pantalla se nombra una vez, y se puede volver al menú de antes y otra vez al nuevo. En ordenador y en móvil.

import { test, expect, type Page } from '@playwright/test'
import { CUENTA_A, CUENTA_D, entrarComo } from '../sesion'

const marco = (page: Page) => page.locator('[data-prueba="marco-menu"]')
async function abrirArea(page: Page, id: string, movil: boolean) {
  if (movil) await page.locator('[data-prueba="menu-cajon"]').click()
  await page.locator(`[data-prueba="menu-${id}"]`).click()
  await expect(page.locator(`[data-prueba="menu-panel-${id}"]`)).toBeVisible()
}

test('de un área a su pantalla, sin nombrarla dos veces, y sin que la página se salga de ancho', async ({ page }, info) => {
  const movil = info.project.name === 'movil'
  await entrarComo(page, CUENTA_A.email, { menu: 'nuevo' })
  await page.goto('/conta/inicio/resumen')
  await expect(marco(page)).toBeVisible({ timeout: 40_000 })
  // El Inicio de la empresa: cómo va, con sus cinco cifras, y lo que queda por hacer.
  for (const c of ['iva', 'banco', 'resultado', 'te-deben', 'debes']) await expect(page.locator(`[data-prueba="inicio-cifra-${c}"]`)).toBeVisible({ timeout: 30_000 })
  await expect(page.locator('[data-prueba="inicio-por-hacer"]')).not.toContainText('Leyendo', { timeout: 30_000 })
  await abrirArea(page, 'contabilidad', movil)
  await page.locator('[data-prueba="menu-ir-sumas"]').click()
  await expect(page).toHaveURL(/libros\/mayor\/sumas-saldos/)
  await expect(page.locator('[data-prueba="menu-panel-contabilidad"]')).toHaveCount(0)
  await expect(marco(page).locator('.m-vecinas [aria-current="page"]')).toHaveText('Sumas y saldos')
  await expect(marco(page).locator('.m-abiertas')).toHaveCount(0)
  if (!movil) {
    // Pasar por una pantalla no la deja abierta; hacer algo en ella, sí.
    await abrirArea(page, 'facturas', movil)
    await page.locator('[data-prueba="menu-ir-terceros"]').click()
    await expect(marco(page).locator('.m-vecinas')).toBeVisible()
    await expect(marco(page).locator('.m-abiertas')).toHaveCount(0)
    await page.locator('.c360-cuerpo input:visible').first().fill('prueba')
    await abrirArea(page, 'contabilidad', movil)
    await page.locator('[data-prueba="menu-ir-sumas"]').click()
    await expect(marco(page).locator('.m-abiertas > span')).toHaveCount(1)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
})

test('se puede volver al menú de antes y otra vez al nuevo', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'El menú de antes en el móvil es otro cajón; el cambio es el mismo')
  await entrarComo(page, CUENTA_D.email, { menu: 'nuevo' })
  await page.goto('/conta/ajustes/empresa')
  await expect(marco(page)).toBeVisible({ timeout: 40_000 })
  await page.locator('[data-prueba="menu-persona"]').click()
  await page.locator('[data-prueba="menu-de-antes"]').click()
  await expect(marco(page)).toHaveCount(0)
  const volver = page.locator('[data-prueba="menu-nuevo"]')
  if (!(await volver.isVisible().catch(() => false))) await page.locator('.k-persona').click()
  await volver.click()
  await expect(marco(page)).toBeVisible()
})

test('Revisar se abre en la lista, con todo junto o de un tipo', async ({ page }) => {
  await entrarComo(page, CUENTA_A.email, { menu: 'nuevo' })
  await page.goto('/conta/bandeja')
  await expect(page.locator('[data-prueba="bandeja"] h1')).toContainText('Revisar', { timeout: 40_000 })
  await expect(page.locator('[data-prueba="bandeja-tipo-todo"]')).toHaveAttribute('aria-current', 'true', { timeout: 40_000 })
  await page.locator('[data-prueba="bandeja-tipo-libros"]').click()
  await expect(page).toHaveURL(/ver=libros/)
  await expect(page.locator('[data-prueba="bandeja-tipo-libros"]')).toHaveAttribute('aria-current', 'true')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
})

test('Nexo se abre al lado de cualquier pantalla de la empresa y se cierra', async ({ page }) => {
  await entrarComo(page, CUENTA_D.email, { menu: 'nuevo' })
  await page.goto('/conta/ajustes/empresa?crm=encendido')
  try {
    await expect(marco(page)).toBeVisible({ timeout: 40_000 })
    await page.locator('[data-prueba="menu-nexo"]').click({ timeout: 40_000 })
    const lado = page.locator('[data-prueba="menu-nexo-lado"]')
    await expect(lado.locator('[data-prueba="inicio-nexo"]')).toBeVisible({ timeout: 30_000 })
    await lado.locator('.m-nexo-cabeza button').click()
    await expect(lado).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  } finally {
    // El interruptor se guarda en el perfil: se deja como estaba, para las demás pruebas de esta cuenta.
    await page.goto('/conta/ajustes/empresa?crm=apagado')
    await expect(marco(page)).toBeVisible({ timeout: 40_000 })
    await expect(page.locator('[data-prueba="menu-nexo"]')).toHaveCount(0)
  }
})
