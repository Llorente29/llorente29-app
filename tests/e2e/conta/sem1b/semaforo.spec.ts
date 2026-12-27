// tests/e2e/conta/sem1b/semaforo.spec.ts
//
// SEM1b · Despacho › Empresas › «Semáforo de autónomos»: se abre DESDE EL BOTÓN de la cinta (NAV0), se añade un código
// inventado, sale «Sin leer de ERP10» en ámbar y se marca una situación. La sesión y el marco son staging y el código de
// verdad; la base del semáforo (tablas y funciones conta_semaforo_*) se simula por la red con una lista inventada en
// memoria, para no escribir nada en staging ni depender de que lleve la tanda SEM1a (T11: todo inventado).
// Captura en el artefacto del run (docs/conta/capturas/sem1b, sin commitear).
import { test, expect, type Page, type Route } from '@playwright/test'
import fs from 'node:fs'
import { entrarComo } from '../sesion'
import { GESTORIA, NUCLEO } from '../k02/comun'
import { conNombre, elMarco, elegirEmpresa, empresaAbierta } from '../empresa'
import { irPorElMenu } from '../menuNuevo'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })
const DIR = 'docs/conta/capturas/sem1b'
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cuerpo) })

type Fila = Record<string, unknown>
async function simularSemaforo(page: Page) {
  const lista: Fila[] = []
  const marcas: Fila[] = []
  const historial: Fila[] = []
  await page.route('**/rest/v1/conta_semaforo_autonomo*', (r) => json(r, lista))
  await page.route('**/rest/v1/conta_semaforo_marca_historial*', (r) => json(r, historial))
  await page.route('**/rest/v1/conta_semaforo_marca?*', (r) => json(r, marcas))
  await page.route('**/rest/v1/conta_despacho_empresa*', (r) => json(r, []))
  // Estas dos tablas las lee también la plataforma: solo se simula la consulta exacta del semáforo; el resto, a staging.
  await page.route('**/rest/v1/user_profiles*', (r) => (decodeURIComponent(r.request().url()).includes('select=user_id,display_name') ? json(r, [{ user_id: 'u-prueba', display_name: 'Marta de Prueba' }]) : r.fallback()))
  await page.route('**/rest/v1/account_connector*', (r) => (decodeURIComponent(r.request().url()).includes('connector.code=eq.erp10') ? json(r, [{ id: 'c1' }]) : r.fallback()))
  await page.route('**/rest/v1/rpc/conta_semaforo_anadir', async (r) => {
    const { p_codigos } = JSON.parse(r.request().postData() ?? '{}') as { p_codigos: string[] }
    let anadidos = 0; let ya = 0; const mal: string[] = []
    for (const c of p_codigos) {
      if (!/^[1-9][0-9]{0,8}$/.test(c)) { mal.push(c.toUpperCase()); continue }
      if (lista.some((x) => x.codigo === c)) { ya++; continue }
      lista.push({ codigo: c, nombre: null, nif: null, origen: 'pegado', tipo_contabilidad: null, lectura: null, leido_en: null, error: null, quitado_en: null, quitado_motivo: null })
      anadidos++
    }
    return json(r, { anadidos, ya_estaban: ya, no_validos: mal })
  })
  await page.route('**/rest/v1/rpc/conta_semaforo_marcar', async (r) => {
    const { p_codigo, p_marcas } = JSON.parse(r.request().postData() ?? '{}') as { p_codigo: string; p_marcas: Record<string, { valor: string; nota?: string }> }
    for (const [situacion, m] of Object.entries(p_marcas)) {
      marcas.push({ codigo: p_codigo, situacion, valor: m.valor, nota: m.nota ?? null, marcado_por: 'u-prueba', marcado_en: new Date().toISOString() })
    }
    return json(r, { marcadas: Object.keys(p_marcas).length, sin_cambio: 0 })
  })
  return { lista }
}

test('SEM1b · desde el botón de la cinta: añadir un código, verlo en ámbar «Sin leer de ERP10» y marcar una situación', async ({ page }, info) => {
  test.setTimeout(180_000)
  fs.mkdirSync(DIR, { recursive: true })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await page.setViewportSize(info.project.name === 'movil' ? { width: 390, height: 844 } : { width: 1440, height: 900 })
  await entrarComo(page, NUCLEO.email)
  // Como E7a: primero el marco del núcleo cargado, luego Despacho › Empresas.
  await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
  await expect(elMarco(page)).toBeVisible({ timeout: 60_000 })
  await elegirEmpresa(page, new RegExp(`^${GESTORIA}`)) // un despacho: la cartera solo sale a quien lleva clientes
  await expect(empresaAbierta(page)).toHaveAttribute('title', conNombre(GESTORIA), { timeout: 30_000 })
  await simularSemaforo(page) // con el marco ya cargado: lo simulado no toca lo que lee la plataforma al arrancar
  await page.goto('/conta/despacho/empresas?marca=sumied', { timeout: 30_000 })
  await expect(page.locator('[data-prueba="empresas-despacho"]').last()).toBeVisible({ timeout: 60_000 })

  // NAV0: la pantalla se abre desde su botón, no escribiendo la dirección.
  await irPorElMenu(page, 'clientes', 'semaforo')
  await expect(page).toHaveURL(/\/conta\/despacho\/semaforo-autonomos/)
  await expect(page.locator('.s-sem').getByRole('heading', { name: 'Semáforo de autónomos', level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('sem-resumen')).toHaveText(/^0 autónomos · 0 pueden pasar · 0 usan algo que Sumied no hace · 0 por confirmar$/)

  // Añadir códigos: válidos, repetidos y uno que no vale; el botón dice lo que ha hecho (regla 8).
  await page.getByRole('button', { name: 'Añadir códigos' }).click()
  await page.getByRole('textbox', { name: 'Códigos de ERP10' }).fill('9001, 9002 9001 7A-1')
  await page.getByRole('button', { name: /^Añadir 4$/ }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Añadidos 2; ya estaban 1; no válidos: 7A-1' })).toBeVisible()

  // Sin leer: ámbar, «Sin leer de ERP10», y cuenta como «por confirmar».
  await expect(page.getByTestId('sem-resumen')).toHaveText(/^2 autónomos · 0 pueden pasar · 0 usan algo que Sumied no hace · 2 por confirmar$/)
  const fila = page.locator('tr', { has: page.getByRole('button', { name: '9001', exact: true }) })
  await expect(fila.locator('.s-sem-chip[data-color="ambar"]')).toHaveText('Sin leer de ERP10')
  await expect(fila).toContainText('nunca')

  // El panel: sus 14 situaciones; marcar una como «no lo usa» con nota.
  await page.getByRole('button', { name: '9001', exact: true }).click()
  const panel = page.getByRole('dialog', { name: /^9001/ })
  await expect(panel.locator('.s-sem-situacion')).toHaveCount(14)
  await page.mouse.move(0, 0)
  await page.screenshot({ path: `${DIR}/1_panel_${info.project.name}.png` })
  await panel.getByLabel('Nota de Criterio de caja').fill('Lo confirmó el cliente')
  await panel.locator('[data-clave="caja"]').getByRole('button', { name: 'No lo usa' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Marcada «Criterio de caja» como «no lo usa»' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.screenshot({ path: `${DIR}/2_lista_${info.project.name}.png` })
  expect(errores).toEqual([])
})

// AUT3 · «Por confirmar en las fichas»: lo que ERP10 tiene y la ficha no dice, con nombre y código, y el botón a sus impuestos.
test('AUT3 · por confirmar: el alquiler sin 115, primero; «Abrir sus impuestos» lleva a los de esa empresa', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'La lista del despacho, en el ordenador')
  test.setTimeout(180_000)
  fs.mkdirSync(DIR, { recursive: true })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await page.setViewportSize({ width: 1366, height: 768 })
  await entrarComo(page, NUCLEO.email)
  await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
  await expect(elMarco(page)).toBeVisible({ timeout: 60_000 })
  const { lista } = await simularSemaforo(page)
  const anio = String(new Date().getFullYear())
  const leida = (codigo: string, nif: string, nombre: string, evidencias: Fila) => ({ codigo, nombre, nif, origen: 'pegado', tipo_contabilidad: 1, leido_en: new Date().toISOString(), error: null, quitado_en: null, quitado_motivo: null,
    lectura: { ejercicios: [Number(anio) - 1, Number(anio)], evidencias, actividad: { ejercicio: Number(anio), tramo: 2, movimientos: 9 } } })
  lista.push(leida('9101', '00000000T', 'AUTÓNOMO INVENTADO UNO', { recargo: { n: 2 } }), leida('9102', '00000001R', 'AUTÓNOMO INVENTADO DOS', { alquiler_paga: { n: 3, por_ejercicio: { [anio]: 3 } } }))
  const e1 = 'a0a30000-0000-4000-8000-000000000001', e2 = 'a0a30000-0000-4000-8000-000000000002'
  const solo = (tabla: string, consulta: string, filas: Fila[]) => page.route(`**/rest/v1/${tabla}?*`, (r) => (decodeURIComponent(r.request().url()).includes(`select=${consulta}`) ? json(r, filas) : r.fallback()))
  await solo('company', 'id,tax_id,is_active', [{ id: e1, tax_id: '00000000T', is_active: true }, { id: e2, tax_id: '00000001R', is_active: true }])
  await solo('company_tax_profile', 'company_id,tax_regime,tax_forms', [e1, e2].map((company_id) => ({ company_id, tax_regime: 'directa_simplificada', tax_forms: ['303', '390', '130'], vat_cash_basis: false, vat_prorata: false, vat_surcharge: false })))
  await solo('company_activity', 'company_id', [])
  await page.goto('/conta/despacho/semaforo-autonomos?marca=sumied', { timeout: 30_000 })
  const caja = page.locator('[data-prueba="por-confirmar"]')
  await expect(caja.locator('[data-prueba="por-confirmar-cuenta"]')).toHaveText('Alquiler sin modelo 115: 1 · Recargo de equivalencia: 1', { timeout: 40_000 })
  await expect(caja.locator('tbody tr').nth(0)).toContainText('AUTÓNOMO INVENTADO DOS')
  await expect(caja.locator('tbody tr').nth(1)).toContainText('AUTÓNOMO INVENTADO UNO')
  await expect(caja.getByText('Directa simplificada o normal (2)')).toBeVisible()
  await page.screenshot({ path: `${DIR}/3_por-confirmar-1366.png` })
  await caja.locator('tbody tr').nth(0).getByRole('button', { name: 'Abrir sus impuestos' }).click()
  await expect(page).toHaveURL(/\/conta\/ajustes\/impuestos/)
  expect(errores).toEqual([])
})
