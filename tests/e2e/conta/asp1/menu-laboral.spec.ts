/// <reference lib="dom" />
// tests/e2e/conta/asp1/menu-laboral.spec.ts
//
// ASP1 · Laboral, con el menú de todos: el panel, partido en apartados, y la fila de vecinas. La sesión, el marco y la pantalla son staging y
// el código de verdad; lo que devuelve lab_vencimientos se contesta vacío (T11): nada se escribe.

import { mkdirSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { encender } from '../d5/comun'

const DIR = 'docs/conta/capturas/asp1'
const VACIA = { hoy: '2026-12-27', hasta: '2027-02-25', contratos: 0, temporales: 0, temporales_sin_fin: 0, empresas: 0, puede_marcar: false, filas: [] }

test('ASP1 · cambiar de apartado no cambia de pantalla; lo que falta dice «Todavía no»', async ({ page }, info) => {
  test.setTimeout(150_000)
  mkdirSync(DIR, { recursive: true })
  const movil = info.project.name === 'movil'
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email, { menu: 'nuevo' })
  await encender(page, ['conta_laboral'])
  await page.route(/\/rest\/v1\/rpc\/lab_vencimientos/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(VACIA) }))
  await page.goto('/conta/inicio/resumen', { timeout: 30_000 })
  await expect(page.locator('[data-prueba="marco-menu"]')).toBeVisible({ timeout: 40_000 })
  if (movil) await page.locator('[data-prueba="menu-cajon"]').click()
  await page.locator('[data-prueba="menu-personal"]').click()
  await page.locator('[data-prueba="menu-ir-laboralVencimientos"]').click()
  await expect(page).toHaveURL(/\/conta\/laboral\/vencimientos/, { timeout: 30_000 })

  const vecinas = page.getByRole('navigation', { name: 'Personas', exact: true })
  await expect(vecinas.getByRole('link', { name: 'Contratos que vencen' })).toHaveAttribute('aria-current', 'page', { timeout: 30_000 })
  await expect(page.locator('.lab-pestanas')).toBeHidden()
  const sinDesbordar = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 'la página se sale de ancho').toBeLessThanOrEqual(0)
  await sinDesbordar()
  await page.screenshot({ path: `${DIR}/pantalla-${info.project.name}.png` })

  const panel = page.locator('[data-prueba="menu-panel-personal"]')
  const apartado = (nombre: string) => panel.getByRole('button', { name: nombre, exact: true })
  await vecinas.getByRole('button', { name: 'Laboral' }).click()
  await expect(apartado('Plantilla')).toHaveAttribute('aria-pressed', 'true')
  await expect(panel.locator('[data-prueba="menu-ir-laboralVencimientos"]')).toHaveAttribute('aria-current', 'page')
  await sinDesbordar()
  await page.screenshot({ path: `${DIR}/plantilla-${info.project.name}.png` })

  await apartado('Nóminas').click()
  await expect(page).toHaveURL(/\/conta\/laboral\/vencimientos/)
  await expect(panel.getByRole('link', { name: 'Abrir una nómina' })).toBeVisible()
  await sinDesbordar()
  if (!movil) {
    await page.setViewportSize({ width: 1185, height: 800 })
    await sinDesbordar()
    await page.screenshot({ path: `${DIR}/nominas-1185.png` })
  }

  await apartado('Seguros sociales').click()
  await panel.locator('[data-prueba="menu-falta-seguros-sociales-liquidacion-del-mes-confirmar"]').click()
  await expect(page.locator('[data-prueba="laboral-llega"]')).toContainText('Confirmar · Todavía no', { timeout: 30_000 })
  await expect(panel).toBeHidden()
  await page.screenshot({ path: `${DIR}/todavia-no-${info.project.name}.png` })
  expect(errores, 'errores de la página').toEqual([])
})
