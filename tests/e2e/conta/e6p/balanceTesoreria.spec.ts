/// <reference lib="dom" />
// tests/e2e/conta/e6p/balanceTesoreria.spec.ts
//
// E6b y E6t · «Balance y ratios» y «Tesorería» de Análisis (maqueta E6, estados b y c), con la cuenta A (hostelería), en
// ordenador y en móvil. conta_informe_cliente y conta_tesoreria_prevision se contestan aquí con lo que dan para
// Llorente29 Food en producción (tests/unit/modules/conta/e6p/datosBalanceTesoreria.ts): así la e2e no depende de que la
// tanda E6t esté en staging. Lo que hace la función lo prueba su prueba SQL
// (supabase/staging/sql/20261215_e6t_tesoreria_prevision_prueba.sql).
//   1. Balance y ratios: el balance a fin de mes con el del año anterior, los diez ratios con su punto y su referencia,
//      «En palabras»; «Bancos y caja» abre el mayor de las 57.
//   2. Tesorería: se pide la de hoy; las cuatro cifras, el saldo previsto, el punto más bajo y las 6 salidas más grandes;
//      una salida abre el mayor de su cuenta.
//   3. Si la tesorería no se puede leer, lo dice y deja volver a leer.

import { readFileSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { informeFoodint, TESORERIA_FOODINT } from '../../../unit/modules/conta/e6p/datosBalanceTesoreria'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const RUTA = '/conta/listados/analitica/analisis'
const OCTUBRE = informeFoodint(JSON.parse(readFileSync('tests/unit/modules/conta/e6d/informe_octubre_prueba.json', 'utf8')))
const json = (r: Route, cuerpo: unknown, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(cuerpo) })
const hoyEnMadrid = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())

async function abrir(page: Page) {
  await page.goto(RUTA, { waitUntil: 'load' })
  const tabs = page.getByRole('tablist', { name: 'Pestañas del análisis' })
  await expect(tabs).toBeVisible({ timeout: 40_000 })
  await expect(page.getByRole('list', { name: 'Cifras del mes' })).toBeVisible({ timeout: 40_000 })
  return tabs
}

test('E6b · Balance y ratios con las cifras de Foodint; «Bancos y caja» abre su mayor', async ({ page }) => {
  test.setTimeout(120_000)
  await entrarComo(page, CUENTA_A.email)
  await page.route('**/rest/v1/rpc/conta_informe_cliente', (r) => json(r, OCTUBRE))
  const tabs = await abrir(page)
  await tabs.getByRole('tab', { name: 'Balance y ratios' }).click()
  await expect(tabs.getByRole('tab', { name: 'Balance y ratios' })).toHaveAttribute('aria-selected', 'true')

  const bal = page.getByRole('table', { name: 'Balance de situación' })
  await expect(bal.getByRole('row', { name: /^Total activo/ })).toContainText('140.780,40')
  await expect(bal.getByRole('row', { name: /^Total pasivo y patrimonio/ })).toContainText('140.780,40')
  await expect(bal.getByRole('row', { name: /^Patrimonio neto/ })).toContainText('−37.569,17')
  await expect(bal.getByRole('row', { name: /^Deudas con bancos a largo/ })).toContainText('33.913,79')

  const rat = page.getByRole('table', { name: 'Ratios' })
  await expect(rat.locator('tbody tr')).toHaveCount(10)
  const liquidez = rat.getByRole('row', { name: /^Liquidez/ })
  await expect(liquidez).toContainText('0,77')
  await expect(liquidez).toContainText('desde 1,2')
  await expect(liquidez.getByRole('img', { name: 'a corregir' })).toBeVisible()
  await expect(rat.getByRole('row', { name: /^Días de cobro/ }).getByRole('img', { name: 'dentro de la referencia' })).toBeVisible()
  await expect(rat.getByRole('row', { name: /^Endeudamiento/ })).toContainText('—')
  await expect(page.getByRole('region', { name: 'Ratios' })).toContainText('En palabras: con lo que tiene, la empresa no llega a pagar')
  for (const n of ['PDF', 'Excel', 'Enviar al cliente']) await expect(page.getByRole('button', { name: `${n} (Aún no está en Sumied)` })).toBeDisabled()

  await bal.getByRole('button', { name: '15.426,11' }).click()
  await expect(page).toHaveURL(/\/conta\/libros\/mayor\/libro-mayor\?cuenta=57&ejercicio=\d{4}/, { timeout: 20_000 })
})

test('E6t · Tesorería de hoy: cifras, saldo previsto, punto más bajo y lo que viene; una salida abre su mayor', async ({ page }) => {
  test.setTimeout(120_000)
  await entrarComo(page, CUENTA_A.email)
  await page.route('**/rest/v1/rpc/conta_informe_cliente', (r) => json(r, OCTUBRE))
  const pedidos: Record<string, unknown>[] = []
  await page.route('**/rest/v1/rpc/conta_tesoreria_prevision', (r) => { pedidos.push(r.request().postDataJSON()); return json(r, TESORERIA_FOODINT) })
  const tabs = await abrir(page)
  await tabs.getByRole('tab', { name: 'Tesorería' }).click()

  const cifras = page.getByRole('list', { name: 'Tesorería de hoy' })
  await expect(cifras).toContainText('En bancos hoy', { timeout: 40_000 })
  await expect(cifras).toContainText('−33,59')
  await expect(cifras).toContainText('4 cuentas · extractos hasta 30/11')
  await expect(cifras).toContainText('57.230')
  await expect(cifras).toContainText('−76.507')
  await expect(cifras).toContainText('−20.702')
  await expect(cifras).toContainText('el 03/03, por la nómina y los seguros sociales')
  expect(pedidos[0]).toMatchObject({ p_hoy: hoyEnMadrid() })
  expect(typeof pedidos[0].p_company).toBe('string')

  await expect(page.getByRole('img', { name: /^Saldo previsto: 8\/12 / })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Saldo previsto día a día' })).toContainText('El punto más bajo es el 3 de marzo')
  const viene = page.getByRole('table', { name: 'Las salidas más grandes' })
  await expect(viene.locator('tr')).toHaveCount(6)
  await expect(viene.locator('tr').first()).toContainText('Nóminas de diciembre')
  await expect(viene.locator('tr').first()).toContainText('31/12')
  await expect(page.getByText('La tesorería es la de hoy: no cambia con el periodo')).toBeAttached()

  await viene.locator('tr').first().getByRole('button', { name: '−7.215,22' }).click()
  await expect(page).toHaveURL(/\/conta\/libros\/mayor\/libro-mayor\?cuenta=465&ejercicio=\d{4}/, { timeout: 20_000 })
})

test('E6t · si la tesorería no se puede leer, lo dice y deja volver a leer', async ({ page }) => {
  test.setTimeout(120_000)
  await entrarComo(page, CUENTA_A.email)
  await page.route('**/rest/v1/rpc/conta_informe_cliente', (r) => json(r, OCTUBRE))
  let veces = 0
  await page.route('**/rest/v1/rpc/conta_tesoreria_prevision', (r) => {
    veces++
    return veces === 1 ? json(r, { code: 'P0001', message: 'Prueba E6t: la base no contesta.' }, 400) : json(r, TESORERIA_FOODINT)
  })
  const tabs = await abrir(page)
  await tabs.getByRole('tab', { name: 'Tesorería' }).click()
  const alerta = page.getByRole('alert').filter({ hasText: 'No se ha podido leer la tesorería' })
  await expect(alerta).toBeVisible({ timeout: 40_000 })
  await alerta.getByRole('button', { name: 'Volver a leer' }).click()
  await expect(page.getByRole('list', { name: 'Tesorería de hoy' })).toContainText('−33,59', { timeout: 40_000 })
})
