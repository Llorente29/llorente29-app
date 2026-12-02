/// <reference lib="dom" />
// tests/e2e/conta/x39/libro-de-ingresos.spec.ts
//
// X39 · La salida a ERP10 de una autónoma, para su libro de ingresos, contra staging, en la empresa de pruebas de la
// cuenta A (la del X10, el X31 y el X33), con la sesión del administrador, a 1366 × 768.
//   1. Ajustes › Ejercicio › Salida a ERP10: los dos botones a la vista, «Plan general (con cuentas)» y «Libro de
//      ingresos (autónomo)», con su frase. Al elegir el libro piden la actividad y el grupo; sin actividad, la base dice
//      por qué no; con actividad 2 y grupo 01, guarda y lo confirma con la frase de la base y quién y cuándo.
//   2. «Salida a ERP10» es la del libro de ingresos: la línea con la actividad y el grupo, «Descargar el libro de
//      ingresos (Excel)» y, en el paso 2, el Excel, los PDF aparte (un ZIP) y «La primera vez» con la tabla «campo →
//      columna». Sin subcuentas.xlsx ni asientos. El paso 3, «Comprueba con el libro de ingresos».
//   3. Vuelve a «Plan general»: la salida de siempre. (Y al acabar, pase lo que pase, la empresa queda en plan general.)

import { test, expect, type Page } from '@playwright/test'
import { CUENTA_A, enCarril, entrarComo, type Sesion } from '../sesion'
import { rest } from '../api'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const DIR = 'docs/conta/capturas/x39'
const EMPRESA_A = enCarril('3b34403a-a7d6-4a48-a8d7-737e8cababdc')
const QUIEN = 'Prueba e2e X39'
const MES = '2026-11-01'

async function api<T = unknown>(s: Sesion, metodo: 'GET' | 'POST', ruta: string, cuerpo?: unknown): Promise<T> {
  const r = await rest<T>(s, metodo, ruta, cuerpo)
  if (r.status >= 300) throw new Error(`${metodo} ${ruta.split('?')[0]}: HTTP ${r.status} · ${JSON.stringify(r.datos).slice(0, 300)}`)
  return r.datos
}

async function aLaSalida(page: Page) {
  await page.goto('/conta/libros/cierre/salida-erp10', { waitUntil: 'load' })
  await expect(page.getByRole('heading', { name: 'Salida a ERP10', level: 1 })).toBeVisible({ timeout: 40_000 })
  await page.getByRole('combobox', { name: 'Mes' }).selectOption(MES)
}

test('X39 · 1366 × 768: «Libro de ingresos (autónomo)» en Ajustes y su salida a ERP10, sin subcuentas ni asientos', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 1440) < 768, 'En el ordenador (encargo X39).')
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  const s = await entrarComo(page, CUENTA_A.email)
  const errores: string[] = []
  page.on('pageerror', (e) => { errores.push(e.message); console.log(`[error de la página] ${e.message}`) })
  await api(s, 'POST', 'rpc/conta_erp10_salida_poner', { p_company: EMPRESA_A, p_encender: true, p_codigo: '0007', p_largo: 8, p_desde: MES, p_quien_nombre: QUIEN })
  await api(s, 'POST', 'rpc/conta_erp10_salida_modo_poner', { p_company: EMPRESA_A, p_modo: 'plan_general', p_actividad: null, p_grupos: {}, p_quien_nombre: QUIEN })
  try {
    // 1 · Ajustes.
    await page.goto('/conta/ajustes/ejercicio', { waitUntil: 'load' })
    const como = page.locator('[data-prueba="como-lleva-erp10"]')
    const plan = como.getByRole('button', { name: /Plan general \(con cuentas\)/ })
    const libro = como.getByRole('button', { name: /Libro de ingresos \(autónomo\)/ })
    await expect(plan).toBeEnabled({ timeout: 40_000 })
    await expect(plan).toHaveAttribute('aria-pressed', 'true')
    await expect(libro).toContainText('Sale un solo Excel con las facturas emitidas, sin cuentas ni asientos.')
    await libro.click()
    await expect(libro).toHaveAttribute('aria-pressed', 'true')
    await como.getByRole('button', { name: 'Guardar cómo lo lleva ERP10' }).click()
    await expect(como).toContainText('Falta la actividad de ERP10 (su número, como 2).', { timeout: 30_000 })
    await como.getByLabel('Actividad en ERP10').fill('2')
    await como.getByLabel('Grupo de ingresos', { exact: true }).fill('01')
    await como.scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${DIR}/x39-ajustes-libro-1366.png` })
    await como.getByRole('button', { name: 'Guardar cómo lo lleva ERP10' }).click()
    await expect(como).toContainText('Libro de ingresos (autónomo): sale un solo Excel de facturas emitidas, con la actividad 2 y el grupo de ingresos 01. Sin subcuentas ni asientos.', { timeout: 30_000 })
    await expect(como).toContainText(/Lo cambió .+ el \d{2}\/\d{2}\/\d{4}\./)
    await page.screenshot({ path: `${DIR}/x39-ajustes-guardado-1366.png` })

    // 2 · La salida del libro de ingresos.
    await aLaSalida(page)
    const salida = page.locator('[data-prueba="salida-libro-ingresos"]')
    await expect(salida.locator('[data-prueba="modo-libro"]')).toContainText('Actividad 2 · grupo de ingresos 01', { timeout: 40_000 })
    await expect(salida.getByRole('button', { name: 'Descargar el libro de ingresos (Excel)' })).toBeVisible()
    await expect(salida.getByRole('table', { name: 'Qué sale, serie a serie' })).toBeVisible({ timeout: 40_000 })
    // En staging puede haber una factura que no puede ir (p. ej., sin NIF): entonces el botón se apaga y lo dice arriba.
    await expect(salida).not.toContainText('subcuentas.xlsx')
    await page.screenshot({ path: `${DIR}/x39-salida-paso1-1366.png` })
    await salida.getByRole('button', { name: /Impórtalo en ERP10/ }).click()
    const ficheros = salida.getByRole('table', { name: 'El fichero que se importa' })
    await expect(ficheros).toContainText('libro-de-ingresos.xlsx')
    await expect(ficheros.getByRole('button', { name: /Bajar los PDF/ })).toBeVisible()
    const campos = salida.getByRole('table', { name: 'Cada campo, en su columna' })
    await expect(campos.locator('tbody tr')).toHaveCount(16)
    await expect(campos.locator('tbody tr').nth(6)).toContainText('Grupo ingresos/gastos')
    await expect(campos.locator('tbody tr').nth(6)).toContainText('G')
    await page.screenshot({ path: `${DIR}/x39-salida-paso2-1366.png` })
    const bajada = page.waitForEvent('download')
    await salida.getByRole('button', { name: 'ConfiguracionLibroIngresos.XML' }).click()
    expect((await bajada).suggestedFilename()).toBe('ConfiguracionLibroIngresos.XML')
    await salida.getByRole('button', { name: /Comprueba con el libro de ingresos/ }).click()
    await expect(salida.getByRole('table', { name: 'Comprobar con el libro de ingresos de ERP10' })).toBeVisible()
    await page.screenshot({ path: `${DIR}/x39-salida-paso3-1366.png` })

    // 3 · Otra vez el plan general: la salida de siempre.
    await api(s, 'POST', 'rpc/conta_erp10_salida_modo_poner', { p_company: EMPRESA_A, p_modo: 'plan_general', p_actividad: null, p_grupos: {}, p_quien_nombre: QUIEN })
    await aLaSalida(page)
    await expect(page.getByRole('button', { name: 'Descargar los ficheros (Excel)' })).toBeVisible({ timeout: 40_000 })
    await expect(page.locator('[data-prueba="salida-libro-ingresos"]')).toHaveCount(0)
  } finally {
    await api(s, 'POST', 'rpc/conta_erp10_salida_modo_poner', { p_company: EMPRESA_A, p_modo: 'plan_general', p_actividad: null, p_grupos: {}, p_quien_nombre: QUIEN })
  }
  expect(errores, 'sin errores de la página').toEqual([])
})
