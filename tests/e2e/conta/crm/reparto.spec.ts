// tests/e2e/conta/crm/reparto.spec.ts
//
// CRMREP · «Responsables de Bitrix24» (/conta/crm/responsables-bitrix) contra staging, en ordenador y en móvil, como la
// administradora de la cuenta A: sale la causa en una frase con cifras (regla 5), los cuatro totales y las dos tablas;
// «Recalcular» dice lo que ha hecho con cifras (regla 8); y se llega desde «Copia de Bitrix24». Staging no copia ningún
// Bitrix24: la causa es la de «sin responsables» y las tablas salen vacías. Solo lee la copia: nada se escribe en Bitrix24.
// Deja la captura en el artefacto del run (docs/conta/capturas/crm, sin commitear).
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { irPorElMenu } from '../menuNuevo'

test('responsables de Bitrix24: la causa con cifras y recalcular con contenido', async ({ page }, info) => {
  test.setTimeout(90_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  // «Copia de Bitrix24» y «Reparto y usuarios» solo salen en el menú de un despacho, y la cuenta A es una empresa.
  await page.route(/\/rest\/v1\/rpc\/conta_despacho_soy/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ asesoria: true, clientes: 1 }) }))

  // Se llega desde la copia de Bitrix24.
  await page.goto('/conta/crm/copia-bitrix')
  await expect(page.getByRole('heading', { name: 'Copia de Bitrix24', level: 1 })).toBeVisible({ timeout: 30_000 })
  await page.locator('[data-prueba="copia-a-reparto"]').click()

  await expect(page.getByRole('heading', { name: 'Reparto y usuarios', level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page).toHaveURL(/\/conta\/crm\/responsables-bitrix$/)
  // También se llega desde el menú: Nexo › Reparto y usuarios.
  await page.goto('/conta/crm/copia-bitrix')
  await irPorElMenu(page, 'crm', 'repartoBitrix')
  await expect(page).toHaveURL(/\/conta\/crm\/responsables-bitrix$/)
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
