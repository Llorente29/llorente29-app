/// <reference lib="dom" />
// tests/e2e/conta/e6an/analitica.spec.ts
//
// E6an · Contabilidad › Listados › Analítica › «Análisis» › pestaña «Analítica», con la cuenta A, en ordenador y en
// móvil. conta_analitica_meses y conta_informe_plataformas se contestan aquí con lo que devuelven para Foodint en octubre
// de 2026 (medido en producción en solo lectura; las plataformas, con la prueba del E6pdf), y los ejes encendidos de la
// empresa con local, marca y plataforma: así la e2e no depende de la tanda ni de cómo esté la empresa en staging. Lo que
// hace la función lo prueba su prueba SQL (supabase/staging/sql/20261216_e6an_analitica_meses_prueba.sql).
//   1. Por local: las cifras, las frases (quién deja más, quién menos y por qué, lo común sin repartir), la cuenta de
//      resultados con septiembre y octubre de 2025, y mes a mes. La función se pide para la empresa y el mes.
//   2. Por marca: lo que vende cada una y que los gastos no llevan marca. Por plataforma: lo que cuesta cada una.
//   3. Solo los ejes encendidos: con la plataforma apagada, no sale «Por plataforma».
//   4. Si la base no contesta, lo dice y deja volver a leer.

import { readFileSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const RUTA = '/conta/listados/analitica/analisis'
const ANALITICA = JSON.parse(readFileSync('tests/unit/modules/conta/e6an/analitica_octubre_foodint.json', 'utf8')) as unknown
const PLAT = JSON.parse(readFileSync('tests/unit/modules/conta/e6pdf/plataformas_completo.json', 'utf8')) as Record<string, unknown>
const json = (r: Route, cuerpo: unknown, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(cuerpo) })
const EJES = (plataforma: boolean) => [
  { eje: 'local', activo: true, nombre: 'Local', nombre_plural: 'Locales', updated_at: null },
  { eje: 'marca', activo: true, nombre: 'Marca', nombre_plural: 'Marcas', updated_at: null },
  ...(plataforma ? [{ eje: 'plataforma', activo: true, nombre: 'Plataforma', nombre_plural: 'Plataformas', updated_at: null }] : []),
]

async function abrir(page: Page, { plataforma = true, falla = false } = {}) {
  const pedidos: Record<string, unknown>[] = []
  let fallos = falla ? 1 : 0
  await page.route('**/rest/v1/conta_eje_analitico*', (r) => json(r, EJES(plataforma)))
  await page.route('**/rest/v1/rpc/conta_analitica_meses', (r) => {
    pedidos.push(r.request().postDataJSON())
    if (fallos > 0) { fallos--; return json(r, { message: 'se ha caído la base', code: 'XX000' }, 500) }
    return json(r, ANALITICA)
  })
  await page.route('**/rest/v1/rpc/conta_informe_plataformas', (r) => {
    const mes = String((r.request().postDataJSON() as { p_mes: string }).p_mes).slice(0, 7)
    return json(r, mes === '2026-10' ? PLAT : { mes, plataformas: [], otros_623: [], marcas: [] })
  })
  await page.goto(RUTA, { waitUntil: 'load' })
  const tabs = page.getByRole('tablist', { name: 'Pestañas del análisis' })
  await expect(tabs).toBeVisible({ timeout: 40_000 })
  await page.getByRole('combobox', { name: 'Mes' }).selectOption('2026-10')
  await tabs.getByRole('tab', { name: 'Analítica' }).click()
  return pedidos
}

test('E6an · por local: cifras, lo que hay que mirar, la cuenta por local y mes a mes', async ({ page }, info) => {
  test.setTimeout(120_000)
  await entrarComo(page, CUENTA_A.email)
  const pedidos = await abrir(page)
  const cifras = page.getByRole('list', { name: 'Cifras del mes' })
  await expect(cifras).toContainText('75.879,85 €', { timeout: 40_000 })
  await expect(cifras).toContainText('22.620,69 €')
  await expect(cifras).toContainText('Foodint Carabanchel')
  expect(pedidos.at(-1)).toMatchObject({ p_mes: '2026-10-01' })

  const mirar = page.getByRole('list', { name: 'Lo que hay que mirar este mes' })
  await expect(mirar).toContainText('Foodint Carabanchel es el local que más deja: 13.792,76 €, el 66,2 % de lo que ingresa.')
  await expect(mirar).toContainText('no tiene personal apuntado')
  await expect(mirar).toContainText('Foodint Alcalá es el que menos deja: el 14,8 % de lo que ingresa.')
  await expect(mirar).toContainText('681,84 € de resultado en «Común (sin repartir entre locales)».')
  await expect(mirar).toContainText('Los apuntes llevan local desde octubre 2026.')

  const cuenta = page.getByRole('table', { name: 'Cuenta de resultados por local' })
  for (const t of ['Foodint Alcalá', 'Común (sin repartir entre locales)', 'Total', 'Septiembre', 'Octubre 2025', '5.268,27', '13.792,76', '2.877,82', '681,84', '−7.662,78']) {
    await expect(cuenta).toContainText(t)
  }
  const meses = page.getByRole('table', { name: 'Mes a mes por local' })
  await expect(meses).toContainText('Sin asignar')
  await expect(meses.getByRole('img', { name: /^Total, últimos 12 meses/ })).toBeVisible()
  await page.screenshot({ path: info.outputPath(`e6an_local_${info.project.name}.png`), fullPage: true })
})

test('E6an · por marca, lo que vende cada una; por plataforma, lo que cuesta cada una', async ({ page }, info) => {
  test.setTimeout(120_000)
  await entrarComo(page, CUENTA_A.email)
  await abrir(page)
  const ver = page.getByRole('group', { name: 'Ver por' })
  await ver.getByRole('button', { name: 'Por marca' }).click()
  const mirar = page.getByRole('list', { name: 'Lo que hay que mirar este mes' })
  await expect(mirar).toContainText('Los gastos no llevan marca: aquí se ve lo que vende cada una, no lo que gana.', { timeout: 40_000 })
  await expect(mirar).toContainText('Lovers Burgers es la que más vende: 12.231,10 €')
  await expect(page.getByRole('table', { name: 'Cuenta de resultados por marca' })).toHaveCount(0)
  await expect(page.getByRole('table', { name: 'Mes a mes por marca' })).toContainText('Sin marca')

  await ver.getByRole('button', { name: 'Por plataforma' }).click()
  const cifras = page.getByRole('list', { name: 'Cifras del mes' })
  await expect(cifras).toContainText('24.145,81 €', { timeout: 40_000 })
  await expect(cifras).toContainText('45 %')
  const tabla = page.getByRole('table', { name: 'Lo que cuesta cada plataforma' })
  for (const t of ['Glovo', 'Uber Eats', 'Just Eat', '14.550,91']) await expect(tabla).toContainText(t)
  await expect(page.getByRole('list', { name: 'Lo que hay que mirar este mes' })).toContainText('La contabilidad no dice cuánto se vende por cada plataforma.')
  await page.screenshot({ path: info.outputPath(`e6an_plataforma_${info.project.name}.png`), fullPage: true })
})

test('E6an · solo los ejes encendidos: sin plataforma, no hay «Por plataforma»', async ({ page }) => {
  test.setTimeout(120_000)
  await entrarComo(page, CUENTA_A.email)
  await abrir(page, { plataforma: false })
  const ver = page.getByRole('group', { name: 'Ver por' })
  await expect(ver.getByRole('button', { name: 'Por local' })).toBeVisible({ timeout: 40_000 })
  await expect(ver.getByRole('button', { name: 'Por plataforma' })).toHaveCount(0)
})

test('E6an · si la base no contesta, lo dice y deja volver a leer', async ({ page }) => {
  test.setTimeout(120_000)
  await entrarComo(page, CUENTA_A.email)
  await abrir(page, { falla: true })
  const error = page.getByRole('alert')
  await expect(error).toContainText('No se ha podido leer la analítica de octubre 2026.', { timeout: 40_000 })
  await error.getByRole('button', { name: 'Volver a leer' }).click()
  await expect(page.getByRole('list', { name: 'Cifras del mes' })).toContainText('22.620,69 €', { timeout: 40_000 })
})
