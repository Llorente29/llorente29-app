/// <reference lib="dom" />
// tests/e2e/conta/asp1/menu-laboral.spec.ts
//
// ASP1 · El menú de Laboral: apartados y banda en vez de la fila de vecinas. La sesión, el marco y la pantalla son staging y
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

  const menu = page.locator('[data-prueba="menu-laboral"]')
  await expect(menu).toBeVisible({ timeout: 30_000 })
  const apartado = (nombre: string) => menu.getByRole('tab', { name: nombre, exact: true })
  await expect(apartado('Plantilla')).toHaveAttribute('aria-selected', 'true')
  // En el móvil la banda nace plegada: la abre su botón.
  if (movil) await menu.getByRole('button', { name: 'Desplegar el menú de Laboral' }).click()
  await expect(menu.locator('[data-prueba="lab-ir-laboralVencimientos"]')).toHaveAttribute('aria-current', 'page')
  const sinDesbordar = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 'la página se sale de ancho').toBeLessThanOrEqual(0)
  await sinDesbordar()
  await page.screenshot({ path: `${DIR}/plantilla-${info.project.name}.png` })

  await apartado('Nóminas').click()
  await expect(page).toHaveURL(/\/conta\/laboral\/vencimientos/)
  await expect(menu.getByRole('link', { name: 'Abrir una nómina' })).toBeVisible()
  await sinDesbordar()
  await page.screenshot({ path: `${DIR}/nominas-${info.project.name}.png` })
  if (!movil) {
    await page.setViewportSize({ width: 1185, height: 800 })
    await sinDesbordar()
    await page.screenshot({ path: `${DIR}/nominas-1185.png` })
  }

  await apartado('Seguros sociales').click()
  await menu.locator('[data-prueba="lab-ir-seguros-sociales-liquidacion-del-mes-confirmar"]').click()
  await expect(page.locator('[data-prueba="laboral-llega"]')).toContainText('Confirmar · Todavía no', { timeout: 30_000 })
  await expect(apartado('Seguros sociales')).toHaveAttribute('aria-selected', 'true')
  await page.screenshot({ path: `${DIR}/todavia-no-${info.project.name}.png` })
  expect(errores, 'errores de la página').toEqual([])
})
