/// <reference lib="dom" />
// tests/e2e/conta/x14m/darlo-en-segundo-plano.spec.ts
//
// X14m · «Darlo por bueno» en segundo plano (Julio, 29/11: dos veces pulsado, dos 500 por tiempo, y la pantalla no dijo nada).
// En el ordenador, CONTRA STAGING DE VERDAD, en la pantalla de los ficheros (la de N07, con sus Excel inventados: T11), en una
// empresa nueva de la cuenta A, como su administrador. Lo traído entra en prueba y cuadra; después:
//   1. Si pedirlo falla (la base contesta 500 por tiempo, como el 29/11), la pantalla lo dice a la vista, en palabras, y el
//      botón vuelve.
//   2. Si el trabajo falla (la base contesta «fallo»), lo dice en ámbar con la frase de la base y que todo sigue en prueba.
//   3. Pedido de verdad y mientras va («en marcha», 3 de 10): la caja dice cuántos lleva, «Darlo por bueno» y «Deshacer el
//      traspaso» no se pueden pulsar, y al volver a abrir la pantalla sigue igual. Se pide UNA vez.
//   4. Y cuando la base acaba (el cron de staging, de verdad): «Dado por bueno el … por …», con la frase de la base.
// Lo de 1 a 3 se contesta con page.route (lo que diría la base en cada caso); 4 es el camino de verdad.

import { test, expect, type Page, type Route } from '@playwright/test'
import { readFileSync, readdirSync } from 'node:fs'
import { CARRIL, CUENTA_A, entrarComo, type Sesion } from '../sesion'
import { cifInventado, rest } from '../api'

test.skip(CARRIL === null, 'Darlo por bueno escribe en una empresa de la cuenta A: necesita su carril.')

const DIR = 'docs/conta/capturas/x14m'
const FIX = 'tests/conta/fixtures/importar/erp10'
const RUTA = '/conta/libros/diario/traer-erp10?ficheros=1'
const TODOS = readdirSync(FIX).filter((f) => f.endsWith('.xlsx') && f !== 'inmovilizado.xlsx').sort()
  .map((nombre) => ({ name: nombre, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: readFileSync(`${FIX}/${nombre}`) }))
const json = (route: Route, status: number, cuerpo: unknown) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(cuerpo) }).catch(() => undefined)

let s: Sesion
let empresa: string

async function crearEmpresa(): Promise<string> {
  const r = await rest<{ id: string }[]>(s, 'POST', 'company', {
    account_id: CUENTA_A.id, legal_name: `Darlo e2e X14m ${Date.now()}`, tax_id: cifInventado(), tax_id_type: 'nif_es', entity_kind: 'company',
    setup_step: 'hecho', setup_completed_at: new Date().toISOString(),
  })
  expect(r.status, `se crea la empresa de la prueba: ${JSON.stringify(r.datos).slice(0, 200)}`).toBe(201)
  const id = r.datos[0].id
  expect((await rest(s, 'POST', 'company_tax_profile', { account_id: CUENTA_A.id, company_id: id, tax_territory: 'peninsula_baleares', chart_kind: 'pymes', account_digits: 8, tax_forms: ['303'] })).status).toBe(201)
  expect((await rest(s, 'POST', 'fiscal_year', { account_id: CUENTA_A.id, company_id: id, code: '2026', starts_on: '2026-01-01', ends_on: '2026-12-31', created_by: s.user.id })).status).toBe(201)
  return id
}

function vigilar(page: Page): string[] {
  const errores: string[] = []
  page.on('pageerror', (e) => { errores.push(e.message); console.log(`[error de la página] ${e.message}`) })
  return errores
}

test.beforeEach(async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 1440) < 768, 'En el ordenador.')
  test.setTimeout(240_000)
  await page.setViewportSize({ width: 1456, height: 816 })
  s = await entrarComo(page, CUENTA_A.email)
  empresa = await crearEmpresa()
  await page.addInitScript(([clave, valor]) => { window.localStorage.setItem(clave, valor) }, [`folvy.conta.empresa.${CUENTA_A.id}`, empresa] as const)
})

test.afterEach(async () => {
  if (!empresa) return
  const enPrueba = await rest<{ id: string }[]>(s, 'GET', `import_run?select=id&company_id=eq.${empresa}&kind=eq.carga&status=eq.en_prueba`)
  for (const c of enPrueba.datos ?? []) await rest(s, 'POST', 'rpc/conta_traer_deshacer', { p_carga: c.id, p_quien_nombre: 'Prueba e2e X14m' })
  const b = await rest<unknown>(s, 'DELETE', `company?id=eq.${empresa}&account_id=eq.${CUENTA_A.id}`)
  if (b.status >= 300) console.log(`[X14m] la empresa ${empresa} se queda en el carril (${b.status}): lo dado por bueno no se borra.`)
})

test('X14m · si falla lo dice, mientras va no deja pulsar otra vez, y al acabar «Dado por bueno»', async ({ page }) => {
  const errores = vigilar(page)
  await page.goto(RUTA, { waitUntil: 'load' })
  await expect(page.locator('h1#cxt-titulo')).toHaveText('Traer de ERP10', { timeout: 40_000 })
  await page.getByLabel('Elegir ficheros', { exact: true }).setInputFiles(TODOS)
  await page.getByRole('button', { name: 'Ver lo que entra' }).click()
  await expect(page.getByRole('table', { name: 'Qué entra' }).getByRole('row', { name: /Asientos/ })).toContainText('11.499,00', { timeout: 30_000 })
  await page.getByRole('button', { name: 'Traerlo' }).click()
  await expect(page.getByText('Cuadra con el sumas y saldos', { exact: true })).toBeVisible({ timeout: 60_000 })
  const boton = page.locator('.cxe-botones').getByRole('button', { name: /Darlo por bueno|Dándolo por bueno/ })
  const derecha = page.getByRole('complementary', { name: 'Antes de darlo por bueno' })
  const dar = async () => {
    await boton.click()
    await page.getByRole('dialog', { name: 'Darlo por bueno' }).getByRole('button', { name: 'Darlo por bueno' }).click()
  }

  // 1 · Pedirlo falla por tiempo (el 500 del 29/11): lo dice a la vista, en palabras, y el botón vuelve.
  await page.route('**/rest/v1/rpc/conta_traer_dar_por_bueno_pedir', (r) => json(r, 500, { code: '57014', message: 'canceling statement due to statement timeout', details: null, hint: null }))
  await dar()
  await expect(derecha.getByRole('alert')).toHaveText('No se ha podido. Está tardando más de lo normal. Vuelve a intentarlo en un momento.')
  await expect(boton).toBeEnabled()
  await expect(boton).toHaveText('Darlo por bueno')
  await page.screenshot({ path: `${DIR}/pedirlo-falla.png` })

  // 2 · El trabajo falla: en ámbar, con la frase de la base, y que todo sigue en prueba.
  await page.unroute('**/rest/v1/rpc/conta_traer_dar_por_bueno_pedir')
  let estado: 'en_cola' | 'fallo' = 'en_cola'
  await page.route('**/rest/v1/rpc/conta_traer_dar_por_bueno_pedir', (r) => json(r, 200, { estado: 'en_cola', de: 10, hechos: 0 }))
  await page.route('**/rest/v1/rpc/conta_traer_dar_avance', (r) => {
    const a = estado === 'en_cola' ? { estado: 'en_cola', de: 10, hechos: 0 }
      : { estado: 'fallo', de: 10, texto: 'No cuadra con el sumas y saldos de ERP10 en 1 cuenta. Míralas antes de darlo por bueno.', motivo: 'no_cuadra' }
    estado = 'fallo'
    return json(r, 200, a)
  })
  await dar()
  const caja = derecha.getByTestId('darlo-caja')
  await expect(caja).toContainText('No se ha dado por bueno.', { timeout: 15_000 })
  await expect(caja).toContainText('No cuadra con el sumas y saldos de ERP10 en 1 cuenta. Míralas antes de darlo por bueno. Todo sigue en prueba, como estaba.')
  await expect(caja).toHaveAttribute('role', 'alert')
  await expect(boton).toBeEnabled()
  await page.screenshot({ path: `${DIR}/el-trabajo-falla.png` })
  await page.unroute('**/rest/v1/rpc/conta_traer_dar_por_bueno_pedir')
  await page.unroute('**/rest/v1/rpc/conta_traer_dar_avance')

  // 3 · Pedido de verdad; la base dice «en marcha, 3 de 10» mientras va. No deja pulsar otra vez, y al volver sigue igual.
  const pedidos: string[] = []
  page.on('request', (q) => { if (q.url().includes('/rpc/conta_traer_dar_por_bueno_pedir') && q.method() === 'POST') pedidos.push(q.url()) })
  let enMarcha = true
  await page.route('**/rest/v1/rpc/conta_traer_dar_avance', async (r) => {
    if (!enMarcha) return r.continue()
    return json(r, 200, { estado: 'en_marcha', de: 10, hechos: 3 })
  })
  await dar()
  await expect(caja).toContainText('Dándolo por bueno: 3 de 10 asientos.', { timeout: 15_000 })
  await expect(caja).toHaveAttribute('role', 'status')
  await expect(boton).toHaveText('Dándolo por bueno…')
  await expect(boton).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Deshacer el traspaso' }).first()).toBeDisabled()
  await page.screenshot({ path: `${DIR}/en-marcha.png` })
  await page.reload({ waitUntil: 'load' })
  await expect(page.getByTestId('darlo-caja')).toContainText('Dándolo por bueno: 3 de 10 asientos.', { timeout: 40_000 })
  await expect(boton).toBeDisabled()
  expect(pedidos, 'se ha pedido una sola vez').toHaveLength(1)

  // 4 · Y cuando acaba la base (el cron de staging): la línea de siempre, con la frase de la base.
  enMarcha = false
  await expect(page.getByRole('status').filter({ hasText: /^Dado por bueno el \d\d\/\d\d a las \d\d:\d\d por / }))
    .toContainText('10 asientos de antes del', { timeout: 120_000 })
  expect(pedidos, 'y nada más').toHaveLength(1)
  expect(errores).toEqual([])
})
