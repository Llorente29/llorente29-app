/// <reference lib="dom" />
// tests/e2e/conta/d5/inicio-laboral.spec.ts
//
// D5 · El Inicio de Laboral con el aspecto nuevo (el mismo marco que el de Contabilidad), con la cuenta A:
//   1. con el aspecto nuevo, elegir «Laboral» abre su Inicio: altas y bajas del mes y nóminas del mes que se cierra;
//   2. lo que se enseña es lo leído (contratos, nóminas y las que llegaron sin casar), con su botón (Ficha, Nóminas);
//   3. sin el aspecto nuevo, «Laboral» abre, como siempre, la primera pantalla de su cinta.
// La sesión, el marco y la cuenta son staging y el código de verdad. Laboral se enciende en la lectura y lo que se lee de
// contratos y nóminas se contesta con datos inventados, con fechas desde hoy (T11). Nada se escribe.

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { dia } from '../g04/siembra'

const DIR = 'docs/conta/capturas/d5'
test.describe.configure({ mode: 'serial' })
const json = (r: Route, cuerpo: unknown, cabeceras: Record<string, string> = {}) => r.fulfill({ status: 200, contentType: 'application/json', headers: cabeceras, body: JSON.stringify(cuerpo) })

async function preparar(page: Page) {
  await entrarComo(page, CUENTA_A.email)
  await page.route(/\/rest\/v1\/feature_flags\?/, async (r) => {
    if (r.request().method() !== 'GET') return r.fallback()
    const resp = await r.fetch().catch(() => null)
    const filas = ((resp ? await resp.json().catch(() => []) : []) as Record<string, unknown>[]).filter((f) => f.feature_key !== 'conta_laboral')
    return json(r, [...filas, { feature_key: 'conta_laboral', enabled: true, expires_at: null }])
  })
  const hoy = dia(0)
  await page.route(/\/rest\/v1\/lab_contrato\?/, (r) => json(r, [
    { employee_id: 'e2e-1', fecha_alta: `${hoy.slice(0, 7)}-01`, fecha_baja: null, motivo_baja: null, employees: { name: 'Persona Prueba Alta' } },
    { employee_id: 'e2e-2', fecha_alta: '2024-01-01', fecha_baja: hoy, motivo_baja: 'Fin de contrato', employees: { name: 'Persona Prueba Baja' } },
  ]))
  await page.route(/\/rest\/v1\/payroll_cost\?/, (r) => json(r, [
    { period_year: 2026, period_month: 1, status: 'definitiva', total_cost: 1000, needs_review: false },
  ].map((x) => { const [a, m] = hoy.split('-').map(Number); return { ...x, period_year: m === 1 ? a - 1 : a, period_month: m === 1 ? 12 : m - 1 } })))
  await page.route(/\/rest\/v1\/payroll_inbox\?/, (r) => json(r, [], { 'content-range': '*/2' }))
}
const laboral = (page: Page) => page.getByRole('navigation', { name: 'Módulos' }).getByRole('button', { name: 'Personal', exact: true })

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`D5 · Inicio de Laboral a ${ancho}: altas y bajas, y nóminas del mes que se cierra`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'El Inicio de los módulos, en el ordenador')
    test.setTimeout(150_000)
    await page.setViewportSize({ width: ancho, height: alto })
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))
    await preparar(page)
    await page.goto('/conta/inicio?aspecto=nuevo', { timeout: 30_000 })
    await expect(laboral(page)).toBeVisible({ timeout: 40_000 })
    await laboral(page).click()
    const inicio = page.locator('[data-prueba="inicio-piel"][data-modulo="laboral"]')
    await expect(inicio).toBeVisible({ timeout: 40_000 })
    const ab = inicio.locator('section[aria-label="Altas y bajas del mes"]')
    await expect(ab).toContainText('Persona Prueba Alta', { timeout: 40_000 })
    await expect(ab).toContainText('Persona Prueba Baja')
    await expect(inicio.locator('[data-prueba="d5-nominas"]')).toContainText('1 nómina')
    await expect(inicio).toContainText('2 nóminas llegaron sin casar')
    mkdirSync(DIR, { recursive: true })
    await page.screenshot({ path: `${DIR}/inicio-laboral-${ancho}.png` })
    await inicio.getByRole('button', { name: 'Asignar' }).click()
    await expect(page).toHaveURL(/\/conta\/laboral\/nominas/, { timeout: 30_000 })
    expect(errores, 'errores de la página').toEqual([])
  })
}

test('D5 · Sin el aspecto nuevo, «Laboral» abre la primera pantalla de su cinta, como siempre', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'El Inicio de los módulos, en el ordenador')
  test.setTimeout(120_000)
  await preparar(page)
  await page.goto('/conta/inicio?aspecto=hoy', { timeout: 30_000 })
  await expect(laboral(page)).toBeVisible({ timeout: 40_000 })
  await laboral(page).click()
  await expect(page).not.toHaveURL(/\/conta\/inicio(\?|$)/, { timeout: 30_000 })
  await expect(page.locator('[data-prueba="inicio-piel"]')).toHaveCount(0)
})
