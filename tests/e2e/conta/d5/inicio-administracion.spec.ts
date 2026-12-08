/// <reference lib="dom" />
// tests/e2e/conta/d5/inicio-administracion.spec.ts
//
// D5 · El Inicio de Administración con el aspecto nuevo (el mismo marco que el de Contabilidad), con la cuenta del núcleo (k02):
//   1. con el aspecto nuevo, elegir «Administración» abre su Inicio: usuarios, permisos y conexiones (ERP10 y bancos);
//   2. los usuarios y permisos son los de staging (sus pantallas); el banco conectado se contesta inventado y sale con las
//      palabras de Bancos;
//   3. el botón de una línea lleva a su ventana (Usuarios);
//   4. sin el aspecto nuevo, «Administración» abre, como siempre, la primera pantalla de su cinta.
// Nada se escribe (T11).

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { entrarComo } from '../sesion'
import { NUCLEO } from '../k02/comun'
import { encender } from './comun'

const DIR = 'docs/conta/capturas/d5'
test.describe.configure({ mode: 'serial' })
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cuerpo) })

async function preparar(page: Page) {
  // La persona del núcleo de k02: administradora de su cuenta (con la A, Administración no le sale en la barra).
  await entrarComo(page, NUCLEO.email)
  await encender(page, ['conta_nucleo'])
  const ahora = new Date().toISOString()
  await page.route(/\/rest\/v1\/bank_aggregator_link\?/, (r) => json(r, [{ bank_name: 'Banco de Prueba', status: 'activo', last_status: 'al_dia', last_message: null,
    last_sync_at: ahora, last_run_at: ahora, consent_valid_until: new Date(Date.now() + 90 * 86_400_000).toISOString(), renew_url: null }]))
}
const administracion = (page: Page) => page.getByRole('navigation', { name: 'Módulos' }).getByRole('button', { name: 'Administración', exact: true })

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`D5 · Inicio de Administración a ${ancho}: usuarios, permisos y conexiones`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'El Inicio de los módulos, en el ordenador')
    test.setTimeout(150_000)
    await page.setViewportSize({ width: ancho, height: alto })
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))
    await preparar(page)
    await page.goto('/conta/inicio?aspecto=nuevo', { timeout: 30_000 })
    await expect(administracion(page)).toBeVisible({ timeout: 40_000 })
    await administracion(page).click()
    const inicio = page.locator('[data-prueba="inicio-piel"][data-modulo="administracion"]')
    await expect(inicio).toBeVisible({ timeout: 40_000 })
    const usuarios = inicio.locator('section[aria-label="Usuarios"]')
    await expect(usuarios.locator('li[data-linea="activos"]')).toContainText(/usuarios? activos?/, { timeout: 40_000 })
    await expect(inicio.locator('section[aria-label="Permisos"]')).toBeVisible()
    const con = inicio.locator('section[aria-label="Conexiones"]')
    await expect(con.locator('li[data-linea="erp10"]')).toBeVisible({ timeout: 40_000 })
    await expect(con).toContainText('Conectada con Banco de Prueba · actualizada hoy')
    mkdirSync(DIR, { recursive: true })
    await page.screenshot({ path: `${DIR}/inicio-administracion-${ancho}.png` })
    await usuarios.locator('li[data-linea="activos"]').getByRole('button', { name: 'Ver' }).click()
    await expect(page).toHaveURL(/\/conta\/administracion\/usuarios/, { timeout: 30_000 })
    expect(errores, 'errores de la página').toEqual([])
  })
}

test('D5 · Sin el aspecto nuevo, «Administración» abre la primera pantalla de su cinta, como siempre', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'El Inicio de los módulos, en el ordenador')
  test.setTimeout(120_000)
  await preparar(page)
  await page.goto('/conta/inicio?aspecto=hoy', { timeout: 30_000 })
  await expect(administracion(page)).toBeVisible({ timeout: 40_000 })
  await administracion(page).click()
  await expect(page).not.toHaveURL(/\/conta\/inicio(\?|$)/, { timeout: 30_000 })
  await expect(page.locator('[data-prueba="inicio-piel"]')).toHaveCount(0)
})
