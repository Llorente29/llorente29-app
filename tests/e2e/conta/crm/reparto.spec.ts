// tests/e2e/conta/crm/reparto.spec.ts
//
// CRMREP · «Responsables de Bitrix24» (/conta/crm/responsables-bitrix) contra staging, en ordenador y en móvil, como la
// administradora de la cuenta A: sale la causa en una frase con cifras (regla 5), los cuatro totales y las dos tablas;
// «Recalcular» dice lo que ha hecho con cifras (regla 8); y se llega desde «Copia de Bitrix24». Staging no copia ningún
// Bitrix24: la causa es la de «sin responsables» y las tablas salen vacías. Solo lee la copia: nada se escribe en Bitrix24.
// Deja la captura en el artefacto del run (docs/conta/capturas/crm, sin commitear).
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('responsables de Bitrix24: la causa con cifras y recalcular con contenido', async ({ page }, info) => {
  test.setTimeout(90_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)

  // Se llega desde la copia de Bitrix24.
  await page.goto('/conta/crm/copia-bitrix')
  await expect(page.getByRole('heading', { name: 'Copia de Bitrix24', level: 1 })).toBeVisible({ timeout: 30_000 })
  await page.locator('[data-prueba="copia-a-reparto"]').click()

  await expect(page.getByRole('heading', { name: 'Responsables de Bitrix24', level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page).toHaveURL(/\/conta\/crm\/responsables-bitrix$/)
  // También se llega desde el menú del CRM (en el grupo del despacho), con su nombre y el de Cobros.
  const menu = page.getByRole('navigation', { name: /^Menú del? / })
  // En ordenador el menú va plegado, y el tema solo se ve con él abierto.
  const abrirMenu = page.getByRole('button', { name: 'Dejar el menú abierto' })
  if (await abrirMenu.isVisible()) await abrirMenu.click()
  await expect(menu.getByRole('link', { name: /Reparto y usuarios/ })).toHaveCount(1)
  await expect(menu.getByRole('link', { name: /Embudos/ })).toHaveCount(1)
  await menu.screenshot({ path: `docs/conta/capturas/crm/menu-claro-${info.project.name}.png` })
  await page.getByRole('radio', { name: 'Oscuro' }).click()
  await menu.screenshot({ path: `docs/conta/capturas/crm/menu-oscuro-${info.project.name}.png` })
  await page.getByRole('radio', { name: 'Claro' }).click()
  const causa = page.locator('[data-prueba="reparto-causa"]')
  await expect(causa).toHaveText(/(no traen responsable|tienen usuario en Sumied|no tienen usuario en Sumied: [\d.]+ fichas y [\d.]+ propuestas)/)
  await expect(page.getByText('Tareas abiertas sin responsable', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('heading', { name: /^Responsables de Bitrix24 sin usuario en Sumied \(\d+\)$/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Aceptar todas las propuestas \(\d+\)$/ })).toBeVisible()
  await page.screenshot({ path: `docs/conta/capturas/crm/reparto-${info.project.name}.png`, fullPage: true })

  await page.locator('[data-prueba="reparto-recalcular"]').click()
  await expect(page.locator('[data-prueba="reparto-aviso"]')).toHaveText(
    /^Recalculado\. \d+ usuarios? de Bitrix24 emparejados? de nuevo, \d+ fichas? con responsable nuevo y \d+ propuestas \(\d+ sin usuario en Sumied\)\.$/,
    { timeout: 30_000 })
  await expect(page.locator('[data-prueba="reparto-aviso"]')).toHaveAttribute('role', 'status')

  expect(errores).toEqual([])
})
