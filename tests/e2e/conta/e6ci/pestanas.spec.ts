/// <reference lib="dom" />
// tests/e2e/conta/e6ci/pestanas.spec.ts
//
// E6ci · «Análisis» › «Comparar años» e «Impuestos» (maqueta E6, estados 14 y 13), con la cuenta A. Las funciones de la
// base se contestan aquí (como en e6p): conta_informe_cliente con la prueba de E6d (octubre de 2026; su resultado de
// enero a octubre, −39.158,17, y el del año anterior, −5.410,69, son los de Llorente29 Food) y, para el mismo mes de
// 2025, la misma prueba corrida un año; las de Impuestos, con lo de impuestosFoodint.ts.
//   1. Comparar años: la tabla de la maqueta con los tres años, el resultado de la base y la variación; los ingresos mes a
//      mes; un clic en Ventas abre el mayor de ese año. Pide el informe del mes y el del mismo mes de un año antes.
//   2. Impuestos: las cuatro cifras (IVA estimado con lo que queda a compensar, retenciones, sociedades, pagos a cuenta)
//      y la lista de lo presentado con su PDF y de lo que toca; lee el libro de IVA y el diario del 4.º trimestre.
//   3. Si Impuestos no contesta, lo dice y deja volver a leer.

import { readFileSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { calendarioFoodint, ivaFoodint, presentadosFoodint, retencionesFoodint } from './impuestosFoodint'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const RUTA = '/conta/listados/analitica/analisis'
type J = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
const OCTUBRE = JSON.parse(readFileSync('tests/unit/modules/conta/e6d/informe_octubre_prueba.json', 'utf8')) as J
const DE_2024: Record<string, number> = { '1': 300000, '4': -150000, '6': -40000, '7': -108383.43, '=A': 1677.28, '=B': -60.71, '=C': 1616.57, '=D': 1616.57, '13': -60.71 }
/** El informe de octubre de 2025: el de 2026 corrido un año (como tests/unit/modules/conta/e6ci/datos.ts). */
function anterior(): J {
  const j = structuredClone(OCTUBRE)
  j.mes = '2025-10'
  for (const l of j.pyg.lineas) { l.anio = l.anio_anterior; l.anio_anterior = DE_2024[l.codigo] ?? 0 }
  j.serie = (j.serie as J[]).map((s, i) => ({ ...s, mes: `${Number(s.mes.slice(0, 4)) - 1}${s.mes.slice(4)}`, ingresos: 20000 + i * 1000 }))
  return j
}
const json = (r: Route, cuerpo: unknown, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(cuerpo) })

async function informes(page: Page) {
  const meses: string[] = []
  await page.route('**/rest/v1/rpc/conta_informe_cliente', (r) => {
    const p = String(r.request().postDataJSON()?.p_mes ?? '')
    meses.push(p)
    return json(r, p.startsWith('2025') ? anterior() : OCTUBRE)
  })
  return meses
}
async function impuestos(page: Page, fallaPrimero = false) {
  const pedidos: Record<string, J[]> = {}
  let veces = 0
  const anota = (n: string, r: Route) => { (pedidos[n] ??= []).push(r.request().postDataJSON() as J) }
  await page.route('**/rest/v1/rpc/conta_impuesto_calendario', (r) => {
    anota('calendario', r)
    veces++
    return fallaPrimero && veces === 1 ? json(r, { code: 'P0001', message: 'Prueba E6ci: Impuestos no contesta.' }, 400) : json(r, calendarioFoodint())
  })
  await page.route('**/rest/v1/rpc/conta_impuesto_presentados', (r) => { anota('presentados', r); return json(r, { puede_gestionar: true, presentados: presentadosFoodint(), para_apuntar: [] }) })
  await page.route('**/rest/v1/rpc/conta_impuesto_303_desde_libro', (r) => { anota('iva', r); return json(r, ivaFoodint()) })
  await page.route('**/rest/v1/rpc/conta_impuesto_retenciones_diario', (r) => { anota('retenciones', r); return json(r, retencionesFoodint()) })
  return pedidos
}
async function abrir(page: Page, pestana: string) {
  await page.goto(RUTA, { waitUntil: 'load' })
  const tabs = page.getByRole('tablist', { name: 'Pestañas del análisis' })
  await expect(tabs).toBeVisible({ timeout: 40_000 })
  await expect(page.getByRole('list', { name: 'Cifras del mes' })).toContainText('75.803,36 €', { timeout: 40_000 })
  await tabs.getByRole('tab', { name: pestana }).click()
  await expect(tabs.getByRole('tab', { name: pestana })).toHaveAttribute('aria-selected', 'true')
}

test('E6ci · Comparar años: tres años de enero a octubre, el resultado de la base y un clic que abre el mayor', async ({ page }) => {
  test.setTimeout(120_000)
  await entrarComo(page, CUENTA_A.email)
  const meses = await informes(page)
  await abrir(page, 'Comparar años')

  const t = page.getByRole('table', { name: /Comparar años/ })
  await expect(t.locator('thead th')).toHaveText(['Enero – octubre', '2024', '2025', '2026', '2026 vs 2025'], { timeout: 40_000 })
  const res = t.getByRole('row', { name: /^Resultado/ })
  await expect(res).toContainText('1.617')
  await expect(res).toContainText('−5.411')
  await expect(res).toContainText('−39.158')
  for (const n of ['Ventas', 'Margen bruto', 'Personal', 'EBITDA', 'Materia prima % ventas', 'Personal % ventas']) await expect(t.getByRole('row', { name: new RegExp(`^${n.replace('%', '\\%')}`) }).first()).toBeVisible()
  await expect(page.getByRole('region', { name: 'Ingresos mes a mes' })).toContainText('2025 claro · 2026 oscuro')
  await expect(page.getByRole('img', { name: /Ingresos de cada mes: ene 2025/ })).toBeVisible()
  expect(meses).toContain('2025-10-01')

  await t.getByRole('button', { name: '160.303' }).click()
  await expect(page).toHaveURL(/\/conta\/libros\/mayor\/libro-mayor\?cuenta=70&ejercicio=2026/, { timeout: 20_000 })
})

test('E6ci · Impuestos: las cuatro cifras y la lista con lo presentado y lo que toca', async ({ page }) => {
  test.setTimeout(120_000)
  await entrarComo(page, CUENTA_A.email)
  await informes(page)
  const pedidos = await impuestos(page)
  await abrir(page, 'Impuestos')

  const cifras = page.getByRole('list', { name: 'Impuestos del periodo' })
  await expect(cifras).toContainText('IVA del trimestre (estimado)', { timeout: 40_000 })
  await expect(cifras).toContainText('−730,47')
  await expect(cifras).toContainText('303 · hasta el 01/02 · a compensar')
  await expect(cifras).toContainText('1.647,03')
  await expect(cifras).toContainText('va en pérdidas: −39.158,17 de enero a octubre')
  await expect(cifras).toContainText('563,05')
  await expect(cifras).toContainText('202 de abril')

  const lista = page.getByRole('table', { name: 'Modelos presentados y por presentar' })
  await expect(lista.locator('tbody tr')).toHaveCount(8)
  await expect(lista.getByRole('row', { name: /^303 IVA 3\.er trimestre Presentado/ })).toContainText('20/10/2026')
  await expect(lista.getByRole('button', { name: /Justificante del .* en PDF/ })).toHaveCount(3)
  await expect(lista.getByRole('row', { name: /^303 IVA 4\.º trimestre Por presentar/ })).toContainText('−730,47 (est.)')
  await expect(lista.getByRole('row', { name: /^390 Resumen IVA/ })).toContainText('vence 01/02')

  expect(pedidos.iva?.[0]).toMatchObject({ p_year: 2026, p_period: '4T' })
  expect(pedidos.retenciones?.[0]).toMatchObject({ p_year: 2026, p_period: '4T' })
  expect(pedidos.calendario?.[0]).toMatchObject({ p_hoy: '2026-11-01' })
})

test('E6ci · si Impuestos no contesta, lo dice y deja volver a leer', async ({ page }) => {
  test.setTimeout(120_000)
  await entrarComo(page, CUENTA_A.email)
  await informes(page)
  await impuestos(page, true)
  await abrir(page, 'Impuestos')
  const alerta = page.getByRole('alert').filter({ hasText: 'No se han podido leer los impuestos' })
  await expect(alerta).toBeVisible({ timeout: 40_000 })
  await alerta.getByRole('button', { name: 'Volver a leer' }).click()
  await expect(page.getByRole('list', { name: 'Impuestos del periodo' })).toContainText('563,05', { timeout: 40_000 })
})
