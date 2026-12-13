/// <reference lib="dom" />
// tests/e2e/conta/aut1/estimacion.spec.ts
//
// AUT1 · Autónomos en estimación, primer paso (maqueta aprobada de autónomos, 12/12). Con la empresa en «Directa
// simplificada»:
//   · la ficha de la empresa enseña el «Tipo de régimen» y las actividades como ERP10;
//   · la cinta de Contabilidad es la de ERP10 para estimación (Ficheros · Ingresos / Gastos · Importaciones · Listados ·
//     Favoritos), sin Definiciones ni Asientos;
//   · AUT1b · «Introducción de facturas expedidas» como la maqueta aprobada: la propuesta de Sumied con su aviso, el PDF a
//     la derecha, el «Cobro factura» rellenado con el cobro casado, y «Últimas facturas» con al menos 6 filas a la vista a
//     1366; Guardar confirma con la frase de la base (regla 8) y la factura pasa a «Guardada» con su número;
//   · recibidas y otros gastos con la misma estructura (capturas a 1366 y 1920);
//   · el libro de ingresos del 4T, acumulado, solo con las GUARDADAS y el aviso de las propuestas; el libro de gastos lleva
//     la cuota de autónomos (08);
//   · y el diario (asientos) no se enseña: dice por qué y que los de antes siguen guardados.
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad. Lo de estimación se SIMULA en lo que lee el
// navegador (el régimen, los grupos, las facturas y los otros): staging no recibe nada. Todo inventado (T11).
// Las capturas van a docs/conta/capturas/aut1 (artefacto «capturas» del run).

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { rest } from '../api'
import { encender } from '../d5/comun'

const DIR = 'docs/conta/capturas/aut1b'
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '*/*' }, body: JSON.stringify(cuerpo) })
const uno = (r: Route, filas: unknown[]) => (r.request().headers().accept?.includes('vnd.pgrst.object') ? json(r, filas[0] ?? null) : json(r, filas))

const GI = [['01', 'INGRESOS DE EXPLOTACIÓN', 'Ingresos de explotación', '01', false], ['02', 'INGRESOS FINANCIEROS', 'Ingresos financieros de aplazamiento de operaciones', '01', false],
  ['06', 'IVA DEVENGADO', 'IVA devengado', null, true], ['07', 'OTROS INGRESOS', 'Otros ingresos', '01', false]]
const GG = [['03', 'OTROS CONSUMOS', 'Otros consumos de explotación', '02', false], ['08', 'SEGURIDAD SOCIAL EMPRESA', 'Seguridad social a cargo de la empresa', '02', false],
  ['17', 'PRIMAS DE SEGURO', 'Primas de seguro', '02', false], ['19', 'IVA SOPORTADO', 'IVA soportado', null, true]]
const ACT = 'a0700000-0000-4000-8000-0000000a0701'

/** Las facturas emitidas inventadas: 2026/T/1 a 2026/T/6 (serie T, grupo 01 de todas) y 2026/C/1 (serie C, grupo 07). */
function emitidas(Q: string) {
  const f = (n: number, serie: string, fecha: string, base: number, ret: boolean, nombre: string, nif: string) => {
    const iva = Math.round(base * 21) / 100
    const r = ret ? Math.round(base * 15) / 100 : 0
    return {
      id: `e0700000-0000-4000-8000-00000000${serie === 'T' ? '1' : '2'}${String(n).padStart(3, '0')}`, entry_id: null, status: 'emitida', doc_type: 'factura', corrects_id: null, fiscal_year: 2026,
      series_code: serie, number: n, number_text: `2026/${serie}/${n}`, issue_date: fecha, customer: { nombre, nif }, base, tax: iva, surcharge_amount: 0, withholding_amount: r, suplidos: 0,
      total: Math.round((base + iva - r) * 100) / 100, pdf_path: n === 5 && serie === 'T' ? 'facturas/2026-T-5.pdf' : null, company_id: Q,
      party_id: null, due_date: fecha, issued_at: `${fecha}T10:00:00Z`,
    }
  }
  return [
    f(1, 'T', '2026-01-07', 1335, true, 'EDITORIAL DE EJEMPLO, S.L.', 'B00000011'), f(2, 'T', '2026-04-14', 540, true, 'AGENCIA DE MUESTRA, S.A.', 'A00000022'),
    f(3, 'T', '2026-07-20', 1100, true, 'DESPACHO DE PRUEBA, S.L.P.', 'B00000044'), f(4, 'T', '2026-10-05', 1225, true, 'CONSULTORA EJEMPLO TRES, S.L.', 'B00000033'),
    f(5, 'T', '2026-11-30', 840, true, 'DESPACHO DE PRUEBA, S.L.P.', 'B00000044'), f(6, 'T', '2026-12-03', 630, true, 'AGENCIA DE MUESTRA, S.A.', 'A00000022'),
    f(1, 'C', '2026-11-30', 30, false, 'CLIENTE DE EJEMPLO CUATRO', '00000000T'),
  ]
}

/** La cinta de Contabilidad ya es la de estimación (el contexto de la empresa ha llegado): antes de cada captura. */
async function cintaDeEstimacion(page: Page) {
  await expect(page.getByText('Ficheros', { exact: true }).first()).toBeVisible({ timeout: 40_000 })
  await expect(page.getByText('Definiciones', { exact: true })).toHaveCount(0)
}

/** Un PDF mínimo (inventado): para que el panel tenga documento. */
const PDF_MINIMO = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF'
/** Las guardadas al empezar: todas las emitidas menos la T/5 y la T/6 (las dos propuestas). */
const fid = (serie: string, n: number) => `e0700000-0000-4000-8000-00000000${serie === 'T' ? '1' : '2'}${String(n).padStart(3, '0')}`

async function simular(page: Page, Q: string) {
  const grupoPuesto: { grupo: string | null } = { grupo: null }
  const guardadas = new Map<string, { grupo: string; numero: number }>([['T', 1], ['T', 2], ['T', 3], ['T', 4], ['C', 1]].map(([s, n], i) => [fid(String(s), Number(n)), { grupo: s === 'C' ? '07' : '01', numero: i + 1 }]))
  await page.route(/\/storage\/v1\/object\/sign\//, (r) => json(r, { signedURL: '/object/sign/conta-documentos/facturas/2026-T-5.pdf?token=inventado' }))
  await page.route(/\/storage\/v1\/object\/sign\/conta-documentos\/facturas\/2026-T-5\.pdf/, (r) => r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/pdf', body: PDF_MINIMO }) : r.fallback())
  await page.route(/\/rest\/v1\/customer_invoice_payment\?/, (r) => json(r, [{ invoice_id: fid('T', 5), paid_on: '2026-12-09', amount: 890.4, method: 'Transferencia', note: 'Leído del banco · BANCO DE EJEMPLO' }]))
  await page.route(/\/rest\/v1\/company_tax_profile\?/, async (r) => {
    if (r.request().method() !== 'GET') return r.fallback()
    const resp = await r.fetch().catch(() => null)
    const d = resp ? await resp.json().catch(() => null) : null
    const poner = (x: Record<string, unknown> | null) => ({ ...(x ?? { company_id: Q, account_id: CUENTA_A.id, chart_kind: 'pymes', account_digits: 8, tax_forms: [] }), tax_regime: 'directa_simplificada' })
    return json(r, Array.isArray(d) ? (d.length ? d.map(poner) : [poner(null)]) : poner(d))
  })
  await page.route(/\/rest\/v1\/conta_grupo_estimacion\?/, (r) => {
    const gastos = r.request().url().includes('tipo=eq.gastos')
    return json(r, (gastos ? GG : GI).map(([codigo, descripcion, tipo_oficial, casilla_130, no_computa]) => ({ codigo, descripcion, tipo_oficial, casilla_130, no_computa })))
  })
  await page.route(/\/rest\/v1\/company_activity\?/, (r) => (r.request().method() !== 'GET' ? r.fallback() : json(r, [{
    id: ACT, account_id: CUENTA_A.id, company_id: Q, kind: 'professional', iae_code: '2_774', cnae_version: '2025', cnae_code: null, description: 'Traductores e intérpretes',
    started_on: '2019-03-01', ended_on: null, is_main: true, created_at: '2026-01-01T00:00:00Z', created_by: null, erp10_number: 1, vat_regime: 'general', income_group: '01', expense_group: '03',
  }])))
  await page.route(/\/rest\/v1\/conta_erp10_libro_ingresos\?/, (r) => uno(r, [{ modo: 'libro_ingresos', actividad: '1', grupos: { '*': '01', C: '07' }, cambiado_en: '2026-12-01T10:00:00Z', cambiado_por_nombre: 'Usuario de ejemplo' }]))
  await page.route(/\/rest\/v1\/customer_invoice\?select=id%2Cparty_id/, (r) => json(r, emitidas(Q)))
  await page.route(/\/rest\/v1\/customer_invoice\?select=id%2Centry_id/, (r) => {
    const u = decodeURIComponent(r.request().url())
    const desde = /issue_date=gte\.(\d{4}-\d\d-\d\d)/.exec(u)?.[1] ?? '0000'
    const hasta = /issue_date=lte\.(\d{4}-\d\d-\d\d)/.exec(u)?.[1] ?? '9999'
    return json(r, emitidas(Q).filter((f) => f.issue_date >= desde && f.issue_date <= hasta))
  })
  await page.route(/\/rest\/v1\/customer_invoice_line\?/, (r) => json(r, emitidas(Q).map((f) => ({
    invoice_id: f.id, position: 1, concept: f.series_code === 'T' ? 'Traducción técnica inglés-español' : 'Clase particular', amount: f.base, tax_pct: 21, tax_amount: f.tax, withholding_rate_id: f.withholding_amount ? 'a0700000-0000-4000-8000-00000000ret1' : null,
  }))))
  await page.route(/\/rest\/v1\/withholding_rate\?/, (r) => json(r, [{ id: 'a0700000-0000-4000-8000-00000000ret1', rate: 15 }]))
  await page.route(/\/rest\/v1\/conta_estimacion_grupo\?/, (r) => json(r, r.request().url().includes('documento=eq.emitida')
    ? [...guardadas].map(([documento_id, g]) => ({ documento_id, actividad_id: ACT, grupo: g.grupo, cambiado_por_nombre: 'Usuario de ejemplo', cambiado_en: '2026-12-01T09:00:00Z', numero: g.numero, cobro_vence: null, cobro_fecha: null, cobro_medio: null, cobro_datos: null, cobro_importe: null }))
    : [{ documento_id: 'a0700000-0000-4000-8000-000000000001', actividad_id: ACT, grupo: '03', cambiado_por_nombre: 'Usuario de ejemplo', cambiado_en: '2026-12-01T09:00:00Z', numero: 1, cobro_vence: null, cobro_fecha: '2026-10-12', cobro_medio: 'Tarjeta', cobro_datos: null, cobro_importe: 66.55 }]))
  await page.route(/\/rest\/v1\/rpc\/conta_estimacion_guardar/, (r) => {
    const b = JSON.parse(r.request().postData() ?? '{}') as { p_grupo: string; p_documento_id: string; p_cobro: { fecha: string | null } }
    grupoPuesto.grupo = b.p_grupo
    guardadas.set(b.p_documento_id, { grupo: b.p_grupo, numero: guardadas.size + 1 })
    return json(r, { numero: guardadas.size, grupo: b.p_grupo, actividad_id: ACT, texto: `Guardada la factura 2026/T/5 con el número ${guardadas.size}: grupo ${b.p_grupo} INGRESOS FINANCIEROS, cobrada el ${b.p_cobro.fecha?.split('-').reverse().join('/')}. Ya entra en el libro de ingresos.` })
  })
  await page.route(/\/rest\/v1\/conta_otro_movimiento\?/, (r) => {
    const gasto = r.request().url().includes('tipo=eq.gasto')
    return json(r, gasto ? [10, 11].map((m) => ({ id: `070000${m}-0000-4000-8000-000000000000`, ejercicio: 2026, numero: m - 9, fecha: `2026-${m}-30`, actividad_id: ACT, tercero_nombre: 'TESORERÍA GENERAL DE EJEMPLO', tercero_nif: null, cobro_fecha: `2026-${m}-30`, cobro_medio: 'Banco' }))
      : [{ id: '07000020-0000-4000-8000-000000000000', ejercicio: 2026, numero: 1, fecha: '2026-11-15', actividad_id: ACT, tercero_nombre: null, tercero_nif: null, cobro_fecha: null, cobro_medio: null }])
  })
  await page.route(/\/rest\/v1\/conta_otro_movimiento_linea\?/, (r) => {
    const u = r.request().url()
    return json(r, u.includes('07000020') ? [{ movimiento_id: '07000020-0000-4000-8000-000000000000', posicion: 1, grupo: '02', concepto: 'Intereses de un aplazamiento', importe: 3.12 }]
      : [10, 11].map((m) => ({ movimiento_id: `070000${m}-0000-4000-8000-000000000000`, posicion: 1, grupo: '08', concepto: `Cuota de autónomos ${m === 10 ? 'octubre' : 'noviembre'}`, importe: 294 })))
  })
  await page.route(/\/rest\/v1\/supplier_invoice\?select=id%2Cstatus%2Cdoc_kind/, (r) => json(r, [
    { id: 'a0700000-0000-4000-8000-000000000001', status: 'aprobada', doc_kind: 'invoice', invoice_number: 'P-0507', code: null, invoice_date: '2026-10-12', issuer_name: 'PAPELERÍA DE EJEMPLO, S.L.', issuer_tax_id: 'B00000055', tax_base_total: 55, tax_total: 11.55, withholding_amount: 0, grand_total: 66.55, discarded_at: null, created_at: '2026-10-14T09:00:00Z', approved_at: '2026-10-14T09:30:00Z', due_date: '2026-10-12', paid_at: '2026-10-12', paid_method: 'Tarjeta', payment_method: null, raw_document_url: null, supplier_id: null, surcharge_total: 0 },
    { id: 'a0700000-0000-4000-8000-000000000003', status: 'aprobada', doc_kind: 'invoice', invoice_number: 'TM-1120', code: null, invoice_date: '2026-11-05', issuer_name: 'TELEFONÍA DE MUESTRA, S.A.', issuer_tax_id: 'A00000102', tax_base_total: 41.32, tax_total: 8.68, withholding_amount: 0, grand_total: 50, discarded_at: null, created_at: '2026-11-08T09:00:00Z', approved_at: '2026-11-08T09:30:00Z', due_date: '2026-11-05', paid_at: null, paid_method: null, payment_method: null, raw_document_url: null, supplier_id: null, surcharge_total: 0 },
    { id: 'a0700000-0000-4000-8000-000000000002', status: 'en_revision', doc_kind: 'invoice', invoice_number: 'L-1188', code: null, invoice_date: '2026-11-20', issuer_name: 'SUMINISTROS DE EJEMPLO, S.A.', issuer_tax_id: 'A00000066', tax_base_total: 40, tax_total: 8.4, withholding_amount: 0, grand_total: 48.4, discarded_at: null },
  ]))
  return grupoPuesto
}

test('AUT1 · un autónomo en estimación: el régimen, la cinta de ERP10, las facturas como la maqueta y los libros', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Contabilidad de estimación, en el ordenador')
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email, { aspecto: 'nuevo' })
  const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
  const Q = r.datos?.[0]?.id
  if (!Q) throw new Error(`La cuenta de prueba A no tiene empresa (HTTP ${r.status}).`)
  await encender(page, ['conta_nucleo'])
  await simular(page, Q)
  mkdirSync(DIR, { recursive: true })

  // 1 · La ficha de la empresa: el tipo de régimen y las actividades como ERP10.
  await page.goto(`/conta/ajustes/empresa?empresa=${Q}`, { timeout: 30_000 })
  const ficha = page.locator('[data-prueba="ficha-regimen"]')
  await expect(ficha.getByRole('combobox', { name: 'Tipo de régimen' })).toHaveValue('directa_simplificada', { timeout: 40_000 })
  await expect(ficha).toContainText('Libro registro de ingresos')
  await expect(ficha.getByRole('combobox', { name: 'Grupo de ingresos de Traductores e intérpretes' })).toHaveValue('01')
  await expect(ficha.getByRole('combobox', { name: 'Grupo de gastos de Traductores e intérpretes' })).toHaveValue('03')
  await ficha.scrollIntoViewIfNeeded()
  await cintaDeEstimacion(page)
  await page.screenshot({ path: `${DIR}/0_ficha-con-el-regimen-1366.png` })

  // 2 · La cinta de Contabilidad con estimación: la de ERP10 para autónomos, sin Definiciones ni Asientos.
  await page.goto(`/conta/estimacion/facturas-expedidas?empresa=${Q}`, { timeout: 30_000 })
  const exp = page.locator('[data-prueba="facturas-ingresos"]')
  await expect(exp.getByRole('heading', { name: 'Introducción de facturas expedidas' })).toBeVisible({ timeout: 40_000 })
  for (const si of ['Ficheros', 'Ingresos / Gastos', 'Listados']) await expect(page.getByText(si, { exact: true }).first()).toBeVisible()
  await expect(page.getByText('Definiciones', { exact: true })).toHaveCount(0)

  // 3 · AUT1b · La factura expedida como la maqueta: abre la primera propuesta (2026/T/6, sin PDF); se elige la T/5
  // (propuesta, con su PDF y su cobro casado). La lista enseña al menos 6 filas a 1366 y el PDF está a la vista.
  const lista = exp.locator('table').last()
  await expect(lista).toContainText('2026/C/1')
  await expect(exp.locator('[data-prueba="aviso-propuesta"]')).toContainText('2026/T/6')
  await expect(exp.getByRole('button', { name: 'Propuestas por Sumied (2)' })).toBeVisible()
  await lista.locator('tr', { hasText: '2026/T/5' }).click()
  await expect(exp.locator('[data-prueba="aviso-propuesta"]')).toContainText('Propuesta por Sumied desde la factura 2026/T/5')
  await expect(exp.getByRole('combobox', { name: 'Grupo de ingresos' })).toHaveValue('01')
  await expect(exp.getByLabel('Ficha de la factura')).toContainText('890,40')
  const cobro = exp.getByLabel('Cobro factura')
  await expect(cobro.getByRole('textbox', { name: 'Datos del cobro' })).toHaveValue('Leído del banco · BANCO DE EJEMPLO')
  await expect(cobro.getByRole('textbox', { name: 'Importe cobrado' })).toHaveValue('890,40')
  await expect(exp.getByLabel('El PDF de la factura')).toContainText('Factura 2026/T/5.pdf')
  await expect(exp.locator('[data-prueba="pdf-factura"]')).toBeVisible()
  const aLaVista = async () => lista.evaluate((t) => {
    const caja = (t.closest('.au-tabla-scroll') as HTMLElement).getBoundingClientRect()
    const fondo = Math.min(caja.bottom, window.innerHeight)
    return [...t.querySelectorAll('tbody tr')].filter((f) => { const r = f.getBoundingClientRect(); return r.top >= caja.top && r.bottom <= fondo + 1 }).length
  })
  expect(await aLaVista(), 'a 1366, «Últimas facturas» enseña al menos 6 filas').toBeGreaterThanOrEqual(6)
  await page.screenshot({ path: `${DIR}/1_expedida-propuesta-1366.png` })
  await exp.getByRole('combobox', { name: 'Grupo de ingresos' }).selectOption('02')
  await exp.locator('[data-prueba="aviso-propuesta"]').getByRole('button', { name: 'Guardar' }).click()
  await expect(exp.getByRole('status')).toContainText('Guardada la factura 2026/T/5 con el número 6: grupo 02 INGRESOS FINANCIEROS, cobrada el 09/12/2026')
  await expect(lista.locator('tr', { hasText: '2026/T/5' })).toContainText('Guardada')
  await expect(exp.getByRole('button', { name: 'Propuestas por Sumied (1)' })).toBeVisible()
  await page.setViewportSize({ width: 1920, height: 1080 })
  await lista.locator('tr', { hasText: '2026/T/6' }).click()
  await expect(exp.locator('[data-prueba="aviso-propuesta"]')).toContainText('2026/T/6')
  await page.screenshot({ path: `${DIR}/1_expedida-propuesta-1920.png` })

  // 4 · Recibidas y otros gastos, la misma estructura (capturas a los dos anchos).
  for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
    await page.setViewportSize({ width: ancho, height: alto })
    await page.goto(`/conta/estimacion/facturas-recibidas?empresa=${Q}`, { timeout: 30_000 })
    const rec = page.locator('[data-prueba="facturas-gastos"]')
    await expect(rec.locator('[data-prueba="aviso-propuesta"]')).toContainText('TM-1120', { timeout: 40_000 })
    await expect(rec.locator('table').last().locator('tr', { hasText: 'P-0507' })).toContainText('Guardada')
    await expect(rec.getByLabel('Pago factura')).toBeVisible()
    await page.screenshot({ path: `${DIR}/2_recibida-propuesta-${ancho}.png` })
    await page.goto(`/conta/estimacion/otros-gastos?empresa=${Q}`, { timeout: 30_000 })
    const og = page.locator('[data-prueba="otros-gasto"]')
    await expect(og.getByRole('textbox', { name: 'Concepto de la línea 1' })).toHaveValue('Cuota de autónomos noviembre', { timeout: 40_000 })
    await expect(og.getByLabel('Últimos gastos')).toContainText('Cuota de autónomos octubre')
    await page.screenshot({ path: `${DIR}/3_otros-gastos-${ancho}.png` })
  }
  await page.setViewportSize({ width: 1366, height: 768 })

  // 5 · El libro de ingresos del 4T acumulado: solo las guardadas (todas menos la T/6, que sigue de propuesta: dicha con su
  // base), la T/5 ya en el 02, y el otro ingreso; totales por grupo.
  await page.goto(`/conta/estimacion/libro-ingresos?empresa=${Q}`, { timeout: 30_000 })
  const li = page.locator('[data-prueba="libro-ingresos"]')
  await expect(li.getByRole('button', { name: '4T' })).toHaveAttribute('aria-pressed', 'true', { timeout: 40_000 })
  const base = 1335 + 540 + 1100 + 1225 + 840 + 30 + 3.12
  const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  await expect(li.locator('tr.au-tot')).toContainText('7 anotaciones')
  await expect(li.locator('tr.au-tot')).toContainText(eur(base))
  const lado = li.getByLabel('Totales por grupo')
  await expect(lado).toContainText(`01 · INGRESOS DE EXPLOTACIÓN${eur(1335 + 540 + 1100 + 1225)}`)
  await expect(lado).toContainText(`02 · INGRESOS FINANCIEROS${eur(840 + 3.12)}`)
  await expect(lado).toContainText(`07 · OTROS INGRESOS${eur(30)}`)
  await expect(li.locator('[data-prueba="libro-propuestas"]')).toContainText('1 factura propuesta por Sumied aún sin guardar (630,00 € de base)')
  await cintaDeEstimacion(page)
  const cabe = await li.locator('.au-tabla-scroll').evaluate((x) => x.scrollWidth <= x.clientWidth + 1)
  expect(cabe, 'el libro cabe a 1366 sin barra de lado').toBe(true)
  await page.screenshot({ path: `${DIR}/4_libro-de-ingresos-4T-acumulado-1366.png` })
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.screenshot({ path: `${DIR}/4_libro-de-ingresos-4T-acumulado-1920.png` })
  await page.setViewportSize({ width: 1366, height: 768 })
  // Solo el trimestre: las guardadas del 4T (T/4, T/5, C/1) y el otro ingreso de noviembre.
  await li.getByRole('button', { name: 'Solo el trimestre' }).click()
  await expect(li.locator('tr.au-tot')).toContainText('4 anotaciones')
  const bajada = page.waitForEvent('download', { timeout: 30_000 })
  await li.getByRole('button', { name: 'Excel' }).click()
  expect((await bajada).suggestedFilename()).toBe('libro-de-ingresos-2026-4T.xlsx')
  await expect(li.getByRole('status')).toContainText('Descargado libro-de-ingresos-2026-4T.xlsx: 4 anotaciones')

  // 6 · El libro de gastos: la recibida guardada (03), las cuotas de autónomos (08); la propuesta, dicha.
  await page.goto(`/conta/estimacion/libro-gastos?empresa=${Q}`, { timeout: 30_000 })
  const lg = page.locator('[data-prueba="libro-gastos"]')
  await expect(lg.locator('tr.au-tot')).toContainText('3 anotaciones', { timeout: 40_000 })
  await expect(lg.getByLabel('Totales por grupo')).toContainText(`08 · SEGURIDAD SOCIAL EMPRESA${eur(588)}`)
  await expect(lg.locator('[data-prueba="libro-propuestas"]')).toContainText('1 factura propuesta por Sumied')
  await cintaDeEstimacion(page)
  await page.screenshot({ path: `${DIR}/5_libro-de-gastos-4T-acumulado-1366.png` })

  // 7 · El diario no se enseña con estimación: dice por qué y que los asientos de antes siguen guardados.
  await page.goto(`/conta/libros/diario?empresa=${Q}`, { timeout: 30_000 })
  await expect(page.locator('[data-prueba="solo-plan-general"]')).toContainText('Directa simplificada', { timeout: 40_000 })

  expect(errores, 'sin errores de la página').toEqual([])
})
