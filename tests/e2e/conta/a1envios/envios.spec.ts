/// <reference lib="dom" />
// tests/e2e/conta/a1envios/envios.spec.ts
//
// A1 · Laboral › Seguros sociales › «Control de envíos». Un envío de PRUEBA, por su menú y por su sitio de verdad: la base y la función
// conta-laboral-envio de staging, contra el doble. Ningún organismo recibe nada.

import { test, expect, type Page } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { encender } from '../d5/comun'

async function abrir(page: Page, movil: boolean) {
  await entrarComo(page, CUENTA_A.email)
  await encender(page, ['conta_laboral'])
  await page.goto('/conta/inicio/resumen', { timeout: 30_000 })
  await expect(page.locator('[data-prueba="marco-menu"]')).toBeVisible({ timeout: 40_000 })
  if (movil) await page.locator('[data-prueba="menu-cajon"]').click()
  await page.locator('[data-prueba="menu-personal"]').click()
  await page.locator('[data-prueba="menu-panel-personal"]').getByRole('button', { name: 'Seguros sociales', exact: true }).click()
  await page.locator('[data-prueba="menu-ir-laboralEnvios"]').click()
  await expect(page).toHaveURL(/\/conta\/laboral\/envios/, { timeout: 30_000 })
  await expect(page.locator('[data-prueba="laboral-envios"] h1')).toContainText('Control de envíos', { timeout: 30_000 })
}
async function preparar(page: Page, escenario: string) {
  await page.locator('[data-prueba="env-probar"]').click()
  await page.locator('[data-prueba="env-probar-escenario"]').selectOption(escenario)
  await page.locator('[data-prueba="env-probar-crear"]').click()
  await esta(page, 'preparado')
}
const esta = (page: Page, estado: string) => expect(page.locator('[data-prueba="env-panel"]')).toHaveAttribute('data-estado', estado, { timeout: 30_000 })

test('A1 · lo que no se sabe no se repite sin comprobarlo; al repetirlo, se acepta', async ({ page }, info) => {
  test.setTimeout(150_000)
  await abrir(page, info.project.name === 'movil')
  await preparar(page, 'sin_respuesta')
  await page.locator('[data-prueba="env-confirmar"]').click()
  await esta(page, 'confirmado')
  await page.locator('[data-prueba="env-enviar"]').click()
  await esta(page, 'no_se_sabe')
  await expect(page.locator('[data-prueba="env-enviar"]')).toHaveCount(0)
  await page.locator('[data-prueba="env-consultar"]').click()
  await expect(page.locator('[data-prueba="env-aviso"]')).toContainText('no lo tiene', { timeout: 30_000 })
  await esta(page, 'no_se_sabe')
  await page.locator('[data-prueba="env-no-consta"]').click()
  await expect(page.locator('[data-prueba="env-nota-guardar"]')).toBeDisabled()
  await page.locator('[data-prueba="env-nota"]').fill('Mirado en su web')
  await page.locator('[data-prueba="env-nota-guardar"]').click()
  await esta(page, 'preparado')
  await page.locator('[data-prueba="env-confirmar"]').click()
  await esta(page, 'confirmado')
  await page.locator('[data-prueba="env-enviar"]').click()
  await esta(page, 'aceptado')
  await expect(page.locator('[data-prueba="env-pasos"]')).toContainText('no consta en el organismo. Mirado en su web')
})

test('A1 · lo que tarda se pregunta, y se puede anular con su motivo', async ({ page }, info) => {
  test.setTimeout(150_000)
  await abrir(page, info.project.name === 'movil')
  await preparar(page, 'tarda')
  await page.locator('[data-prueba="env-confirmar"]').click()
  await esta(page, 'confirmado')
  await page.locator('[data-prueba="env-enviar"]').click()
  await esta(page, 'enviado')
  await page.locator('[data-prueba="env-consultar"]').click()
  await esta(page, 'aceptado')
  await page.keyboard.press('Escape')
  await preparar(page, 'aceptado')
  await page.locator('[data-prueba="env-anular"]').click()
  await page.locator('[data-prueba="env-nota"]').fill('Era para probar')
  await page.locator('[data-prueba="env-nota-guardar"]').click()
  await esta(page, 'anulado')
})
