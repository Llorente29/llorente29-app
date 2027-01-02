/// <reference lib="dom" />
// tests/e2e/conta/act1/actividad.spec.ts
//
// ACT1 · La actividad de cada factura de un autónomo (criterios de Julio, 13/12: lo facturado, la serie, una sola activa, el
// historial o el concepto, la retención profesional y, si nada decide, «Actividad por asignar»). Un autónomo en estimación
// directa con DOS actividades activas, una profesional (2 · Gestorías) y una empresarial (4 · Transporte):
//   1. Facturas expedidas: la de la serie 1 va a la 2 «por la serie 1» (Propuesto por Sumied); la de un servicio del catálogo
//      que es de Transporte va a la 4 «por lo que se factura» y, como lleva el 15 % de retención, avisa (criterio 5); la de la
//      serie 3, que nada decide, sale «Actividad por asignar» con su aviso. A 1366 y a 1920.
//   2. El libro de ingresos: la por asignar está en el libro (cuenta) con «Por asignar» en «Act.» y el aviso encima.
//   3. El modelo 130 del 4T: el aviso de la actividad por asignar delante, y la comprobación.
//   4. Numeración de facturas (Definiciones): la serie lleva su «Actividad» en la ficha, y al cambiarla, el campo.
//   5. Tarifa y paquetes: la ficha del servicio con su «Actividad»; cambiarla lo dice (regla 8).
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad. Lo de estimación, las series, el catálogo y la
// tarifa se SIMULAN en lo que lee el navegador: staging no recibe nada. Todo inventado (T11). Las capturas van a
// docs/conta/capturas/act1 (artefacto «capturas» del run).

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { rest } from '../api'
import { encender } from '../d5/comun'
import { FRASES, pantallas, siembra } from '../g04/siembra'
import { elMarco } from '../empresa'

const DIR = 'docs/conta/capturas/act1'
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '*/*' }, body: JSON.stringify(cuerpo) })
const uno = (r: Route, filas: unknown[]) => (r.request().headers().accept?.includes('vnd.pgrst.object') ? json(r, filas[0] ?? null) : json(r, filas))

const GES = 'ac710000-0000-4000-8000-0000000e2e02'
const TRA = 'ac710000-0000-4000-8000-0000000e2e04'
const RET = 'ac710000-0000-4000-8000-00000000ret1'
const GI = [['01', 'INGRESOS DE EXPLOTACIÓN', 'Ingresos de explotación', '01', false], ['07', 'OTROS INGRESOS', 'Otros ingresos', '01', false]]
const GG = [['01', 'COMPRAS', 'Compras', '02', false], ['08', 'SEGURIDAD SOCIAL EMPRESA', 'Seguridad social a cargo de la empresa', '02', false]]

/** Las actividades: la 2 profesional (principal) y la 4 empresarial, las dos activas; la 1, de baja desde 2021. */
const actividades = (Q: string) => [
  { id: GES, account_id: CUENTA_A.id, company_id: Q, kind: 'professional', iae_code: '2_799', description: 'Gestorías', started_on: null, ended_on: null, is_main: true, erp10_number: 2, vat_regime: 'general', income_group: '01', expense_group: '01' },
  { id: TRA, account_id: CUENTA_A.id, company_id: Q, kind: 'business', iae_code: '1_722', description: 'Transporte de mercancías por carretera', started_on: '2024-04-24', ended_on: null, is_main: false, erp10_number: 4, vat_regime: 'general', income_group: '01', expense_group: '01' },
  { id: 'ac710000-0000-4000-8000-0000000e2e01', account_id: CUENTA_A.id, company_id: Q, kind: 'business', iae_code: '1_834', description: 'Servicios inmobiliarios', started_on: '2018-10-01', ended_on: '2021-04-30', is_main: false, erp10_number: 1, vat_regime: 'general', income_group: '01', expense_group: '01' },
]

/** Las emitidas inventadas: serie 1 (de la 2), una de portes (del catálogo, de la 4) y una de la serie 3 (nada decide). */
function emitidas(Q: string) {
  const f = (n: number, serie: string, fecha: string, base: number, ret: boolean, nombre: string, nif: string, concepto: string) => {
    const iva = Math.round(base * 21) / 100
    const r = ret ? Math.round(base * 15) / 100 : 0
    return {
      id: `ac710000-0000-4000-8000-0000000f${serie}${String(n).padStart(3, '0')}`, entry_id: null, status: 'emitida', doc_type: 'factura', corrects_id: null, fiscal_year: 2026,
      series_code: serie, number: n, number_text: `2026/${serie}/${n}`, issue_date: fecha, customer: { nombre, nif }, base, tax: iva, surcharge_amount: 0, withholding_amount: r, suplidos: 0,
      total: Math.round((base + iva - r) * 100) / 100, pdf_path: null, import_run_id: null, company_id: Q, party_id: null, due_date: fecha, issued_at: `${fecha}T10:00:00Z`, concepto,
    }
  }
  return [
    f(1, '1', '2026-10-31', 300, true, 'CLIENTE DE EJEMPLO UNO, S.L.', 'B00000011', 'Asesoría fiscal y contable'),
    f(2, '1', '2026-11-30', 300, true, 'CLIENTE DE EJEMPLO UNO, S.L.', 'B00000011', 'Asesoría fiscal y contable'),
    f(3, '1', '2026-11-30', 120, true, 'CLIENTE DE EJEMPLO DOS, S.A.', 'A00000022', 'Portes Madrid'),
    f(1, '3', '2026-11-30', 25, false, 'CLIENTE DE EJEMPLO TRES', '00000000T', 'Programa de facturación'),
  ]
}

/**
 * La pantalla se pinta primero en el marco de siempre (mientras el gate de la cuenta no ha leído `conta_nucleo`, MarcoSegun) y,
 * al leerlo, se cambia al del núcleo: la pantalla se monta de nuevo y pierde lo que se hubiera elegido (16/12, run 49711042472:
 * el clic en la 2026/1/2 cayó 460 ms antes de «Cuenta cargada» y la ficha volvió a la 2026/3/1). Nada se toca antes de ese cambio.
 */
const enElNucleo = (page: Page) => expect(elMarco(page)).toBeVisible({ timeout: 30_000 })

async function simular(page: Page, Q: string) {
  const llamadas: { fn: string; cuerpo: Record<string, unknown> }[] = []
  await page.route(/\/rest\/v1\/company_tax_profile\?/, async (r) => {
    if (r.request().method() !== 'GET') return r.fallback()
    const resp = await r.fetch().catch(() => null)
    const d = resp ? await resp.json().catch(() => null) : null
    const poner = (x: Record<string, unknown> | null) => ({ ...(x ?? { company_id: Q, account_id: CUENTA_A.id, chart_kind: 'pymes', account_digits: 8, tax_forms: [] }), tax_regime: 'directa_simplificada', proponer_bloqueo: null })
    return json(r, Array.isArray(d) ? (d.length ? d.map(poner) : [poner(null)]) : poner(d))
  })
  await page.route(/\/rest\/v1\/conta_grupo_estimacion\?/, (r) => json(r, (r.request().url().includes('tipo=eq.gastos') ? GG : GI)
    .map(([codigo, descripcion, tipo_oficial, casilla_130, no_computa]) => ({ codigo, descripcion, tipo_oficial, casilla_130, no_computa }))))
  await page.route(/\/rest\/v1\/company_activity\?/, (r) => {
    if (r.request().method() !== 'GET') return r.fallback()
    const emp = /company_id=eq\.([0-9a-f-]+)/.exec(r.request().url())?.[1] ?? Q
    return json(r, actividades(emp))
  })
  await page.route(/\/rest\/v1\/conta_erp10_libro_ingresos\?/, (r) => uno(r, [{ modo: 'libro_ingresos', actividad: '2', grupos: { '*': '01' }, cambiado_en: '2026-12-01T10:00:00Z', cambiado_por_nombre: 'Usuario de ejemplo' }]))
  // Las series: la 1 lleva la actividad 2 (Gestorías); la 3, ninguna.
  const series = (emp: string) => [
    { id: 'ac710000-0000-4000-8000-00000000a001', account_id: CUENTA_A.id, company_id: emp, code: '1', name: 'Serie 1', doc_type: 'invoice', digits: 4, starts_at: 1, reset_yearly: true, is_default: true, is_active: true, actividad_id: GES },
    { id: 'ac710000-0000-4000-8000-00000000a003', account_id: CUENTA_A.id, company_id: emp, code: '3', name: 'Serie 3', doc_type: 'invoice', digits: 4, starts_at: 1, reset_yearly: true, is_default: false, is_active: true, actividad_id: null },
  ]
  await page.route(/\/rest\/v1\/invoice_series\?/, (r) => {
    if (r.request().method() !== 'GET') return r.fallback()
    const u = decodeURIComponent(r.request().url())
    const emp = /company_id=eq\.([0-9a-f-]+)/.exec(u)?.[1] ?? Q
    return json(r, series(emp).filter((s) => !u.includes('actividad_id=not.is.null') || s.actividad_id))
  })
  // El catálogo: «Portes Madrid» es de Transporte; «Asesoría laboral», de Gestorías.
  await page.route(/\/rest\/v1\/conta_servicio\?select=nombre/, (r) => json(r, [{ nombre: 'Portes Madrid', actividad_id: TRA }, { nombre: 'Asesoría laboral', actividad_id: GES }]))
  await page.route(/\/rest\/v1\/customer_invoice\?select=id%2Cparty_id/, (r) => json(r, emitidas(Q)))
  await page.route(/\/rest\/v1\/customer_invoice\?select=id%2Centry_id/, (r) => {
    const u = decodeURIComponent(r.request().url())
    const desde = /issue_date=gte\.(\d{4}-\d\d-\d\d)/.exec(u)?.[1] ?? '0000'
    const hasta = /issue_date=lte\.(\d{4}-\d\d-\d\d)/.exec(u)?.[1] ?? '9999'
    return json(r, emitidas(Q).filter((f) => f.issue_date >= desde && f.issue_date <= hasta))
  })
  await page.route(/\/rest\/v1\/customer_invoice_line\?/, (r) => json(r, emitidas(Q).map((f) => ({
    invoice_id: f.id, position: 1, concept: `${f.concepto} · noviembre 2026`, amount: f.base, tax_pct: 21, tax_amount: f.tax, withholding_rate_id: f.withholding_amount ? RET : null,
  }))))
  await page.route(/\/rest\/v1\/customer_invoice_payment\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/withholding_rate\?/, (r) => json(r, [{ id: RET, rate: 15 }]))
  await page.route(/\/rest\/v1\/conta_estimacion_(grupo|linea|erp10|emitida)\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/conta_otro_movimiento(_linea)?\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/supplier_invoice\?/, (r) => (r.request().method() !== 'GET' ? r.fallback() : json(r, [])))
  await page.route(/\/rest\/v1\/document_inbox\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/bank_movement\?/, (r) => json(r, []))
  // Lo del 130: ningún trimestre presentado, sin bienes, sin bloqueos; el banco, al día.
  await page.route(/\/rest\/v1\/conta_modelo_fraccionado\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/conta_estimacion_ejercicio\?/, (r) => uno(r, [{ rendimiento_anterior: 18000 }]))
  await page.route(/\/rest\/v1\/conta_despacho_modelos\?/, (r) => uno(r, []))
  await page.route(/\/rest\/v1\/conta_estimacion_amortizacion\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/treasury_account\?select=iban/, (r) => json(r, [{ iban: 'ES9199990000000000000000', kind: 'bank', is_active: true }]))
  await page.route(/\/rest\/v1\/fiscal_period_lock\?/, (r) => (r.request().method() !== 'GET' ? r.fallback() : json(r, [])))
  await page.route(/\/rest\/v1\/rpc\/conta_banco_est_contador/, (r) => json(r, { cargos_sin_gasto: { n: 0, importe: 0 }, por_aprobar: { n: 0, importe: 0, comisiones: 0, comisiones_importe: 0 }, abonos_sin_ingreso: { n: 0, importe: 0 } }))
  return llamadas
}

test('ACT1 · la actividad de cada factura: por la serie, por lo facturado, el aviso de la retención y «Actividad por asignar» en las facturas, el libro, el 130 y Definiciones', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Contabilidad de estimación, en el ordenador')
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email)
  const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
  const Q = r.datos?.[0]?.id
  if (!Q) throw new Error(`La cuenta de prueba A no tiene empresa (HTTP ${r.status}).`)
  await encender(page, ['conta_nucleo'])
  await simular(page, Q)
  mkdirSync(DIR, { recursive: true })

  // 1 · Facturas expedidas.
  await page.goto(`/conta/estimacion/facturas-expedidas?empresa=${Q}&anio=2026`, { timeout: 30_000 })
  await enElNucleo(page)
  const exp = page.locator('[data-prueba="facturas-ingresos"]')
  await expect(exp.getByRole('heading', { name: 'Introducción de facturas expedidas' })).toBeVisible({ timeout: 40_000 })
  const lista = exp.locator('table').last()
  await expect(lista).toContainText('2026/3/1', { timeout: 20_000 })
  const actividad = exp.getByRole('combobox', { name: 'Actividad', exact: true })
  // Por la serie 1: va a la 2, propuesto por Sumied.
  await lista.locator('tr', { hasText: '2026/1/2' }).click()
  await expect(exp.locator('[data-prueba="aviso-emitida"]')).toContainText('en la actividad 2 · Gestorías (por la serie 1)')
  await expect(actividad).toHaveValue(GES)
  await expect(actividad).toHaveAttribute('data-prop', 'si')
  await expect(actividad).toHaveAttribute('title', 'Propuesto por Sumied · por la serie 1')
  await expect(exp.locator('[data-prueba="aviso-por-asignar"]')).toHaveCount(0)
  await expect(exp.locator('[data-prueba="aviso-retencion"]')).toHaveCount(0)
  await page.screenshot({ path: `${DIR}/1_expedida-por-la-serie-1366.png` })
  // Por lo facturado: «Portes Madrid» es de Transporte, y con el 15 % de retención avisa (criterio 5).
  await lista.locator('tr', { hasText: '2026/1/3' }).click()
  await expect(exp.locator('[data-prueba="aviso-emitida"]')).toContainText('en la actividad 4 · Transporte de mercancías por carretera (por lo que se factura («Portes Madrid»))')
  await expect(actividad).toHaveValue(TRA)
  await expect(exp.locator('[data-prueba="aviso-retencion"]')).toContainText('Lleva la retención profesional del 15 % y la actividad 4 · Transporte de mercancías por carretera no es profesional: revisa la actividad.')
  await page.screenshot({ path: `${DIR}/2_expedida-por-lo-facturado-con-aviso-1366.png` })
  // Nada decide: «Actividad por asignar», con su aviso; nunca la principal.
  await lista.locator('tr', { hasText: '2026/3/1' }).click()
  await expect(exp.locator('[data-prueba="aviso-por-asignar"]')).toContainText('Actividad por asignar: hay 2 actividades activas y ni lo facturado ni la serie dicen cuál.')
  await expect(exp.locator('[data-prueba="aviso-por-asignar"]')).toContainText('pónsela a la serie en «Numeración de facturas»')
  await expect(actividad).toHaveValue('')
  await expect(actividad.locator('option:checked')).toHaveText('Actividad por asignar')
  await expect(actividad).toHaveAttribute('data-falta', 'si')
  await page.screenshot({ path: `${DIR}/3_expedida-por-asignar-1366.png` })
  await page.setViewportSize({ width: 1920, height: 1080 })
  await expect(exp.locator('[data-prueba="aviso-por-asignar"]')).toBeVisible()
  await page.screenshot({ path: `${DIR}/3_expedida-por-asignar-1920.png` })
  await page.setViewportSize({ width: 1366, height: 768 })

  // 2 · El libro de ingresos del 4T: la por asignar cuenta, con «Por asignar» en «Act.» y el aviso.
  await page.goto(`/conta/estimacion/libro-ingresos?empresa=${Q}`, { timeout: 30_000 })
  await enElNucleo(page)
  const li = page.locator('[data-prueba="libro-ingresos"]')
  // Las facturas son de 2026: el libro se abre en el año en curso.
  await page.getByRole('spinbutton', { name: 'Año' }).fill('2026')
  await page.getByRole('group', { name: 'Trimestre' }).getByRole('button', { name: '4T' }).click()
  await expect(li.locator('tr.au-tot')).toContainText('4 anotaciones', { timeout: 40_000 })
  await expect(li.locator('[data-prueba="libro-por-asignar"]')).toContainText('1 factura con la actividad por asignar (25,00 € de base)')
  await expect(li.locator('tr', { hasText: '2026/3/1' })).toContainText('Por asignar')
  await expect(li.locator('tr', { hasText: '2026/1/2' }).locator('td').nth(5)).toHaveText('2')
  await expect(li.locator('tr', { hasText: '2026/1/3' }).locator('td').nth(5)).toHaveText('4')
  await page.screenshot({ path: `${DIR}/4_libro-de-ingresos-1366.png` })
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.screenshot({ path: `${DIR}/4_libro-de-ingresos-1920.png` })
  await page.setViewportSize({ width: 1366, height: 768 })

  // 3 · El 130 del 4T: el aviso delante y la comprobación; la cifra cuenta la por asignar (01 = 745,00).
  await page.goto(`/conta/estimacion/modelo-130?empresa=${Q}&anio=2026&t=4`, { timeout: 30_000 })
  await enElNucleo(page)
  const m = page.locator('[data-prueba="modelo-130"]')
  await expect(m.locator('.m1-comp').first()).toBeVisible({ timeout: 40_000 })
  await expect(m.getByLabel('Casilla 01', { exact: true })).toHaveText('745,00')
  await expect(m.locator('[data-prueba="aviso-actividad-130"]')).toContainText('Hay 1 factura con la actividad por asignar (1 expedida, 25,00 €): cuentan en el 130, pero asígnalas antes de presentar.')
  await expect(m).toContainText('1 factura con la actividad por asignar: cuentan en el 130')
  await expect(m).toContainText('Factura 2026/1/3: Lleva la retención profesional del 15 % y la actividad 4 · Transporte de mercancías por carretera no es profesional')
  await page.screenshot({ path: `${DIR}/5_modelo130-4T-aviso-1366.png` })
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.screenshot({ path: `${DIR}/5_modelo130-4T-aviso-1920.png` })
  await page.setViewportSize({ width: 1366, height: 768 })

  // 4 · Numeración de facturas: la serie con su «Actividad», y el campo al cambiarla.
  await page.goto(`/conta/ajustes/tablas/numeracion?empresa=${Q}`, { timeout: 30_000 })
  await enElNucleo(page)
  await page.getByRole('button', { name: 'Abrir Serie 1' }).click({ timeout: 40_000 })
  const detalle = page.locator('.cx-tablas-detalle')
  await expect(detalle).toContainText('Actividad')
  await expect(detalle).toContainText('2 · Gestorías')
  await page.screenshot({ path: `${DIR}/6_serie-con-su-actividad-1366.png` })
  await detalle.getByRole('button', { name: 'Cambiar' }).click()
  // El formulario de Tablas generales pone «(si quieres)» a todo campo no obligatorio (FormularioFila).
  const campo = page.getByRole('combobox', { name: 'Actividad (si quieres)', exact: true })
  await expect(campo).toHaveValue(GES)
  // Todas las actividades, también la de baja (la lista con la que se lee una serie guardada no se filtra, regla 30).
  await expect(campo.locator('option')).toHaveCount(4)
  await expect(campo).toContainText('Sin poner')
  await expect(campo).toContainText('1 · Servicios inmobiliarios (de baja)')
  await page.screenshot({ path: `${DIR}/7_serie-cambiar-actividad-1366.png` })

  expect(errores, 'sin errores de la página').toEqual([])
})

test('ACT1 · Tarifa y paquetes: la «Actividad» en la ficha del servicio, y cambiarla lo dice', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Contabilidad de estimación, en el ordenador')
  test.setTimeout(150_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email)
  const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
  const [Q, A] = (r.datos ?? []).map((x) => x.id)
  if (!Q || !A) throw new Error(`La cuenta de prueba A necesita dos empresas (HTTP ${r.status}).`)
  // Lo del G04 (la tarifa), con su siembra inventada; encima, lo del ACT1.
  const datos = siembra(Q, A)
  const LECTURAS = pantallas(datos)
  await page.route(/\/rest\/v1\/([a-z_]+)\?/, (x) => {
    const nombre = /\/rest\/v1\/([a-z_]+)\?/.exec(x.request().url())![1]
    if (x.request().method() !== 'GET' || !(nombre in datos)) return x.fallback()
    return json(x, datos[nombre])
  })
  // Las dos empresas, gestorías con nombres inventados (como el G04).
  await page.route(/\/rest\/v1\/company\?/, async (x) => {
    if (x.request().method() !== 'GET') return x.continue()
    const resp = await x.fetch().catch(() => null)
    if (!resp) return
    let cuerpo: unknown = await resp.json().catch(() => null)
    const cambiar = (y: Record<string, unknown>) => {
      const i = [Q, A].indexOf(String(y.id))
      if (i < 0) return y
      const z: Record<string, unknown> = { ...y, sector: 'gestoria', is_hospitality: false }
      for (const k of ['legal_name', 'trade_name', 'name', 'nombre', 'commercial_name']) if (k in z) z[k] = ['Gestoría de Prueba Norte, S.L.', 'Gestoría de Prueba Sur, S.L.'][i]
      return z
    }
    cuerpo = Array.isArray(cuerpo) ? cuerpo.map((y) => cambiar(y as Record<string, unknown>)) : cuerpo && typeof cuerpo === 'object' ? cambiar(cuerpo as Record<string, unknown>) : cuerpo
    return x.fulfill({ response: resp, body: JSON.stringify(cuerpo) })
  })
  await page.route(/\/rest\/v1\/rpc\/([a-z_]+)/, (x) => {
    const f = /\/rest\/v1\/rpc\/([a-z_]+)/.exec(x.request().url())![1]
    if (f in LECTURAS) return json(x, LECTURAS[f]((x.request().postDataJSON() ?? {}) as Record<string, unknown>))
    if (!(f in FRASES)) return x.fallback()
    return json(x, FRASES[f]((x.request().postDataJSON() ?? {}) as Record<string, unknown>))
  })
  await page.route(/\/rest\/v1\/company_tax_profile\?/, async (x) => {
    if (x.request().method() !== 'GET') return x.fallback()
    const resp = await x.fetch().catch(() => null)
    const d = resp ? await resp.json().catch(() => null) : null
    const poner = (y: Record<string, unknown> | null) => ({ ...(y ?? { company_id: Q, account_id: CUENTA_A.id, chart_kind: 'pymes', account_digits: 8, tax_forms: [] }), tax_regime: 'directa_simplificada' })
    return json(x, Array.isArray(d) ? (d.length ? d.map(poner) : [poner(null)]) : poner(d))
  })
  await page.route(/\/rest\/v1\/company_activity\?/, (x) => {
    if (x.request().method() !== 'GET') return x.fallback()
    return json(x, actividades(/company_id=eq\.([0-9a-f-]+)/.exec(x.request().url())?.[1] ?? Q))
  })
  // La actividad de cada servicio: «Gestoría mensual» ya va a la 2; los demás, sin poner.
  const puestas = new Map<string, string | null>()
  await page.route(/\/rest\/v1\/conta_servicio\?select=id%2Cactividad_id/, (x) => {
    const emp = /company_id=eq\.([0-9a-f-]+)/.exec(x.request().url())?.[1] ?? Q
    return json(x, ['ges', 'lab', 'ren', 'vig'].map((k) => ({ id: `${k}-${emp}`, actividad_id: puestas.has(`${k}-${emp}`) ? puestas.get(`${k}-${emp}`) : k === 'ges' ? GES : null })))
  })
  const llamadas: Record<string, unknown>[] = []
  await page.route(/\/rest\/v1\/rpc\/conta_tarifa_servicio_actividad/, (x) => {
    const b = (x.request().postDataJSON() ?? {}) as Record<string, unknown>
    llamadas.push(b); puestas.set(String(b.p_servicio), (b.p_actividad as string | null) ?? null)
    return json(x, { frase: 'Gestión laboral va a la actividad 4 · Transporte de mercancías por carretera: las facturas con este servicio irán a ella en los libros y en el 130.' })
  })
  mkdirSync(DIR, { recursive: true })

  await page.goto('/conta/ventas/clientes-y-cuotas/tarifas')
  await expect(page.getByRole('heading', { level: 1, name: 'Tarifa y paquetes' })).toBeVisible({ timeout: 30_000 })
  const lista = page.getByRole('navigation', { name: 'Servicios y paquetes' })
  const caja = page.locator('[data-actividad-servicio]')
  await expect(caja).toContainText('2 · Gestorías', { timeout: 20_000 })
  await page.screenshot({ path: `${DIR}/8_servicio-con-su-actividad-1366.png` })
  await lista.getByRole('button', { name: /Gestión laboral/ }).click()
  await expect(caja).toContainText('Sin poner')
  await caja.getByRole('button', { name: 'Cambiar' }).click()
  await caja.getByRole('combobox', { name: 'Actividad' }).selectOption(TRA)
  await caja.getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Gestión laboral va a la actividad 4 · Transporte de mercancías por carretera' })).toBeVisible()
  await expect(caja).toContainText('4 · Transporte de mercancías por carretera')
  expect(llamadas).toHaveLength(1)
  expect(llamadas[0].p_actividad).toBe(TRA)
  await page.screenshot({ path: `${DIR}/9_servicio-cambiar-actividad-1366.png` })
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.screenshot({ path: `${DIR}/9_servicio-cambiar-actividad-1920.png` })

  expect(errores, 'sin errores de la página').toEqual([])
})
