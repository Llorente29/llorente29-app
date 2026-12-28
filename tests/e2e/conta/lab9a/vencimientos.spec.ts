/// <reference lib="dom" />
// tests/e2e/conta/lab9a/vencimientos.spec.ts
//
// LAB9a · Laboral › Vencimientos. La sesión, el marco y la pantalla son staging y el código de verdad. Lo que devuelve
// lab_vencimientos (con su prueba en supabase/staging/sql) se contesta con datos inventados (T11): nada se escribe.

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { encender } from '../d5/comun'

const DIR = 'docs/conta/capturas/lab9a'
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cuerpo) })
const id = (n: number) => `9a9a9a9a-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`

const fila = (n: number, clase: string, fecha: string, persona: string, extra: Record<string, unknown> = {}) => ({
  clave: `${clase}:${id(n)}`, clase, fecha, limite: null, orden: fecha, employee_id: id(n), persona, company_id: id(90), empresa: 'Bar Inventado, S.L.',
  numero: '1', centro_id: id(80), centro: 'Sede inventada', contrato_clave: '402', responsable_id: null, responsable: 'Gestora Inventada',
  sin_contrastar: false, detalle: {}, visto: null, ...extra,
})
const LISTA = {
  hoy: '2026-12-27', hasta: '2027-02-25', contratos: 31, temporales: 5, temporales_sin_fin: 0, empresas: 2, puede_marcar: true,
  filas: [
    fila(1, 'terminado', '2026-12-20', 'Kevin Inventado'),
    fila(2, 'prueba', '2026-12-30', 'Nadia Inventada', { detalle: { dias_prueba: 30 } }),
    fila(3, 'fin_contrato', '2027-01-20', 'Paula Inventada', { limite: '2027-01-05', orden: '2027-01-05', company_id: id(91), empresa: 'Taller Inventado, S.L.' }),
    fila(4, 'alta_incompleta', '2027-01-11', 'Lucía Inventada', { detalle: { falta: [{ nombre: 'Número de afiliación' }, { nombre: 'Ocupación' }] } }),
    fila(5, 'encadenado', '2027-01-25', 'Leo Inventado', { sin_contrastar: true }),
    fila(6, 'duracion_maxima', '2027-02-10', 'Noa Inventada', { sin_contrastar: true, detalle: { max_meses: 6 } }),
  ],
}
const VACIA = { ...LISTA, filas: [], temporales: 0 }

async function abrir(page: Page, lista: unknown, movil: boolean) {
  await entrarComo(page, CUENTA_A.email, { menu: 'nuevo' })
  await encender(page, ['conta_laboral'])
  await page.route(/\/rest\/v1\/rpc\/lab_vencimientos/, (r) => json(r, lista))
  await page.goto('/conta/inicio/resumen', { timeout: 30_000 })
  await expect(page.locator('[data-prueba="marco-menu"]')).toBeVisible({ timeout: 40_000 })
  if (movil) await page.locator('[data-prueba="menu-cajon"]').click()
  await page.locator('[data-prueba="menu-personal"]').click()
  await page.locator('[data-prueba="menu-ir-laboralVencimientos"]').click()
  await expect(page).toHaveURL(/\/conta\/laboral\/vencimientos/, { timeout: 30_000 })
  await expect(page.locator('[data-prueba="laboral-vencimientos"]')).toBeVisible({ timeout: 30_000 })
}

test('LAB9a · la lista: una cifra con su desglose, filtros y visto', async ({ page }, info) => {
  test.setTimeout(150_000)
  mkdirSync(DIR, { recursive: true })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const marcas: Record<string, unknown>[] = []
  await page.route(/\/rest\/v1\/rpc\/lab_vencimiento_marcar/, (r) => { marcas.push(r.request().postDataJSON()); return json(r, { ok: true, visto: true }) })
  await abrir(page, LISTA, info.project.name === 'movil')
  // En el ordenador y en el móvil, cada vencimiento lleva data-prueba="venc-fila"; al pulsarlo se abre su panel.
  const filas = page.locator('[data-prueba="venc-fila"]')
  const pestana = (texto: string) => page.getByRole('tab', { name: new RegExp(texto) })
  await expect(filas).toHaveCount(6, { timeout: 30_000 })
  await expect(page.locator('.s-frase-pagina')).toContainText('6 vencimientos en los próximos 60 días, de 6 personas')
  await expect(pestana('^Todos')).toContainText('6')
  await page.screenshot({ path: `${DIR}/lista-${info.project.name}.png`, fullPage: true })
  // Cada pestaña filtra, y dice cuántos se ven
  await pestana('Fin de la prueba').click()
  await expect(filas).toHaveCount(1)
  await expect(page.locator('[data-prueba="venc-filtrado"]')).toContainText('Se ven 1 de 6')
  await page.locator('[data-prueba="venc-filtrado"] button').click()
  await expect(filas).toHaveCount(6)
  await filas.first().click()
  await page.locator('[data-prueba="venc-nota"]').fill('Llamado el cliente')
  await page.locator('[data-prueba="venc-visto"]').click()
  await expect(page.locator('[data-prueba="venc-aviso"]')).toContainText('Visto', { timeout: 15_000 })
  expect(marcas).toEqual([{ p_clave: `terminado:${id(1)}`, p_fecha: '2026-12-20', p_nota: 'Llamado el cliente', p_visto: true }])
  expect(errores, 'errores de la página').toEqual([])
})

test('LAB9a · vacía: dice por qué', async ({ page }, info) => {
  test.setTimeout(150_000)
  mkdirSync(DIR, { recursive: true })
  await abrir(page, VACIA, info.project.name === 'movil')
  await expect(page.locator('[data-prueba="venc-vacia"]')).toContainText('Hay 31 contratos en Sumied y ninguno tiene fecha de fin', { timeout: 30_000 })
  await expect(page.locator('[data-prueba="venc-traer"]')).toBeVisible()
  await page.screenshot({ path: `${DIR}/vacia-${info.project.name}.png`, fullPage: true })
})
