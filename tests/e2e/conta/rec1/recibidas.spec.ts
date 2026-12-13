/// <reference lib="dom" />
// tests/e2e/conta/rec1/recibidas.spec.ts
//
// REC1 · Las facturas de compra de un autónomo en estimación, en «Introducción de facturas recibidas» (la pantalla del
// AUT1b, ya aprobada), con lo que añade el REC1:
//   · cada recibida dice de dónde vino: «Leída del PDF» (subida en Documentos, con el nombre del PDF), «Traída de ERP10»
//     (guardada, con su número de ERP10) o «De Compras»;
//   · la leída del PDF es una PROPUESTA con lo leído puesto, el grupo de las últimas facturas de ese proveedor y el pago
//     casado con el cargo del banco del mismo importe; Guardar manda ese cargo a la base (conta_estimacion_guardar);
//   · un papel leído sin número ni N.I.F. avisa «¿Es una factura?» y no entra en «Marcar todas»; lo subido que no es
//     factura se dice encima de la lista;
//   · «Traer de ERP10»: primero lo que entraría (ensayo), después «Traer N», con la frase de la base (regla 8);
//   · en «Otros gastos», lo traído dice «Traído de ERP10».
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad; lo de estimación se SIMULA en lo que lee el
// navegador (staging no recibe nada; tampoco la función de ERP10). Todo inventado (T11). Capturas a 1366 y 1920 en
// docs/conta/capturas/rec1 (artefacto «capturas» del run).

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { rest } from '../api'
import { encender } from '../d5/comun'

const DIR = 'docs/conta/capturas/rec1'
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '*/*' }, body: JSON.stringify(cuerpo) })
const uno = (r: Route, filas: unknown[]) => (r.request().headers().accept?.includes('vnd.pgrst.object') ? json(r, filas[0] ?? null) : json(r, filas))

const ACT = 'a0700000-0000-4000-8000-0000000a0711'
const GG = [['03', 'OTROS CONSUMOS', 'Otros consumos de explotación', '02', false], ['09', 'MUTUAS ALTERNATIVAS', 'Seguridad social o mutualidades alternativas', '02', false],
  ['15', 'SUMINISTROS', 'Suministros', '02', false], ['18', 'OTROS SERVICIOS EXTERIORES', 'Otros servicios exteriores', '02', false]]
const TRAIDA = 'a0700000-0000-4000-8000-0000000e1001'
const DEL_PDF = 'a0700000-0000-4000-8000-0000000e1002'
const EXTRACTO = 'a0700000-0000-4000-8000-0000000e1003'
const OTRO = '0700e100-0000-4000-8000-000000000001'

const base = { code: null, discarded_at: null, withholding_amount: 0, due_date: null, paid_at: null, paid_method: null, payment_method: null, raw_document_url: null, supplier_id: null, surcharge_total: 0 }
const RECIBIDAS = [
  { ...base, id: TRAIDA, status: 'aprobada', source: 'traida', doc_kind: 'invoice', invoice_number: 'SV-0904', invoice_date: '2026-10-04', issuer_name: 'SERVICIOS DE EJEMPLO, S.L.', issuer_tax_id: 'B00000901', tax_base_total: 53.38, tax_total: 11.21, grand_total: 64.59, created_at: '2026-12-13T12:00:00Z', approved_at: '2026-12-13T12:00:00Z', inbox_id: null },
  { ...base, id: DEL_PDF, status: 'en_revision', source: 'ocr', doc_kind: 'invoice', invoice_number: 'SV-1120', invoice_date: '2026-11-20', issuer_name: 'SERVICIOS DE EJEMPLO, S.L.', issuer_tax_id: 'B00000901', tax_base_total: 53.38, tax_total: 11.21, grand_total: 64.59, created_at: '2026-12-13T12:10:00Z', approved_at: null, inbox_id: 'a0700000-0000-4000-8000-0000000eb001' },
  { ...base, id: EXTRACTO, status: 'en_revision', source: 'ocr', doc_kind: 'invoice', invoice_number: null, invoice_date: '2026-11-02', issuer_name: 'BANCO DE EJEMPLO', issuer_tax_id: null, tax_base_total: 0, tax_total: 0, grand_total: 212.4, created_at: '2026-12-13T12:11:00Z', approved_at: null, inbox_id: 'a0700000-0000-4000-8000-0000000eb002' },
]

async function simular(page: Page, Q: string) {
  const guardar: { cuerpo: Record<string, unknown> | null; erp10: unknown[] } = { cuerpo: null, erp10: [] }
  await page.route(/\/rest\/v1\/company_tax_profile\?/, async (r) => {
    if (r.request().method() !== 'GET') return r.fallback()
    const resp = await r.fetch().catch(() => null)
    const d = resp ? await resp.json().catch(() => null) : null
    const poner = (x: Record<string, unknown> | null) => ({ ...(x ?? { company_id: Q, account_id: CUENTA_A.id, chart_kind: 'pymes', account_digits: 8, tax_forms: [] }), tax_regime: 'directa_simplificada' })
    return json(r, Array.isArray(d) ? (d.length ? d.map(poner) : [poner(null)]) : poner(d))
  })
  await page.route(/\/rest\/v1\/conta_grupo_estimacion\?/, (r) => json(r, (r.request().url().includes('tipo=eq.gastos') ? GG : [['01', 'INGRESOS DE EXPLOTACIÓN', 'Ingresos de explotación', '01', false]])
    .map(([codigo, descripcion, tipo_oficial, casilla_130, no_computa]) => ({ codigo, descripcion, tipo_oficial, casilla_130, no_computa }))))
  await page.route(/\/rest\/v1\/company_activity\?/, (r) => (r.request().method() !== 'GET' ? r.fallback() : json(r, [{
    id: ACT, account_id: CUENTA_A.id, company_id: Q, kind: 'professional', iae_code: '2_774', cnae_version: '2025', cnae_code: null, description: 'Actividad de ejemplo',
    started_on: '2019-03-01', ended_on: null, is_main: true, created_at: '2026-01-01T00:00:00Z', created_by: null, erp10_number: 1, vat_regime: 'general', income_group: '01', expense_group: '03',
  }])))
  await page.route(/\/rest\/v1\/conta_erp10_libro_ingresos\?/, (r) => uno(r, [{ modo: 'libro_ingresos', actividad: '1', grupos: { '*': '01' }, cambiado_en: '2026-12-01T10:00:00Z', cambiado_por_nombre: 'Usuario de ejemplo' }]))
  await page.route(/\/rest\/v1\/supplier_invoice\?select=id%2Cstatus%2Cdoc_kind/, (r) => json(r, decodeURIComponent(r.request().url()).includes('invoice_date=is.null') ? [] : RECIBIDAS))
  await page.route(/\/rest\/v1\/conta_estimacion_grupo\?/, (r) => json(r, r.request().url().includes('documento=eq.recibida') ? [{
    documento_id: TRAIDA, actividad_id: ACT, grupo: '18', cambiado_por_nombre: 'Usuario de ejemplo', cambiado_en: '2026-12-13T12:00:00Z', numero: 1,
    cobro_vence: null, cobro_fecha: '2026-10-05', cobro_medio: null, cobro_datos: 'Pagada en ERP10', cobro_importe: 64.59, cobro_movimiento_id: null,
  }] : []))
  await page.route(/\/rest\/v1\/conta_estimacion_erp10\?/, (r) => json(r, r.request().url().includes('tipo=eq.otro_gasto')
    ? [{ documento_id: OTRO, ejercicio: 2026, actividad: 1, numero: 1 }] : [{ documento_id: TRAIDA, ejercicio: 2026, actividad: 1, numero: 1 }]))
  await page.route(/\/rest\/v1\/document_inbox\?/, (r) => json(r, r.request().url().includes('status=eq.no_es_factura')
    ? [{ id: 'a0700000-0000-4000-8000-0000000eb009', file_name: 'extracto-tarjeta-noviembre.pdf', created_at: '2026-12-13T12:12:00Z', reason: 'No he leído número, total ni bases: no parece una factura.' }]
    : [{ id: 'a0700000-0000-4000-8000-0000000eb001', file_name: 'factura-servicios-noviembre.pdf' }, { id: 'a0700000-0000-4000-8000-0000000eb002', file_name: 'movimientos-banco.pdf' }]))
  await page.route(/\/rest\/v1\/bank_movement\?/, (r) => json(r, [
    { id: 'a0700000-0000-4000-8000-0000000eaa01', op_date: '2026-11-22', amount: -64.59, clean_concept: 'SERVICIOS DE EJEMPLO', bank_concept: 'RECIBO SERVICIOS DE EJEMPLO', counterparty: null, card_id: null, common_code: '03', status: 'pendiente' },
    { id: 'a0700000-0000-4000-8000-0000000eaa02', op_date: '2026-10-05', amount: -64.59, clean_concept: 'SERVICIOS DE EJEMPLO', bank_concept: 'RECIBO SERVICIOS DE EJEMPLO', counterparty: null, card_id: null, common_code: '03', status: 'pendiente' },
  ]))
  await page.route(/\/rest\/v1\/rpc\/conta_estimacion_guardar$/, (r) => {
    guardar.cuerpo = JSON.parse(r.request().postData() ?? '{}') as Record<string, unknown>
    return json(r, { numero: 2, grupo: '18', actividad_id: ACT, texto: 'Guardada la factura SV-1120 con el número 2: grupo 18 OTROS SERVICIOS EXTERIORES, pagada el 22/11/2026. Ya entra en el libro de gastos.' })
  })
  await page.route(/\/functions\/v1\/conta-erp10-leer/, (r) => {
    const b = JSON.parse(r.request().postData() ?? '{}') as { accion: string; ensayo: boolean; ejercicio: string }
    guardar.erp10.push(b)
    const comun = { ok: true, ejercicio: 2026, recibidas: { nuevas: 3, casadas: 1, ya: 0, no_entran: 1, proveedores_nuevos: 2 }, otros: { nuevos: 2, ya: 0, choques: 0, no_entran: 0 },
      avisos: ['Recibida n.º 6 del 2026 (actividad 1): en ERP10 va repartida en 2 grupos; entra con el 15, el de mayor importe. Mírala.', 'Recibida n.º 9 del 2026 (actividad 1): el grupo de gastos «41» no existe; no entra.'] }
    return json(r, b.ensayo ? { ...comun, ensayo: true, texto: 'Entrarían: 4 facturas recibidas de ERP10 (1 ya estaba en Sumied y esa, como la misma factura que ya estaba, se van a guardar con lo de ERP10) y 2 otros gastos. 0 ya estaban traído; 1 no entra (abajo, por qué).' }
      : { ...comun, ensayo: false, texto: 'Traído: 4 facturas recibidas de ERP10 (1 ya estaba en Sumied y esa, como la misma factura que ya estaba, se han ido a guardar con lo de ERP10) y 2 otros gastos. 0 ya estaban traído; 1 no entra (abajo, por qué).' })
  })
  await page.route(/\/rest\/v1\/conta_otro_movimiento\?/, (r) => json(r, r.request().url().includes('tipo=eq.gasto')
    ? [{ id: OTRO, ejercicio: 2026, numero: 1, fecha: '2026-10-30', actividad_id: ACT, tercero_nombre: 'TESORERÍA DE EJEMPLO', tercero_nif: null, cobro_fecha: '2026-10-30', cobro_medio: null, cobro_vence: null, cobro_datos: 'Pagado en ERP10', creado_por_nombre: 'Usuario de ejemplo' }] : []))
  await page.route(/\/rest\/v1\/conta_otro_movimiento_linea\?/, (r) => json(r, [{ movimiento_id: OTRO, posicion: 1, grupo: '09', concepto: 'Cuota de ejemplo octubre', importe: 60.5 }]))
  return guardar
}

test('REC1 · las recibidas de un autónomo: leídas del PDF, traídas de ERP10, casadas con el banco y lo que no es factura', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Contabilidad de estimación, en el ordenador')
  test.setTimeout(150_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email, { aspecto: 'nuevo' })
  const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
  const Q = r.datos?.[0]?.id
  if (!Q) throw new Error(`La cuenta de prueba A no tiene empresa (HTTP ${r.status}).`)
  await encender(page, ['conta_nucleo'])
  const sim = await simular(page, Q)
  mkdirSync(DIR, { recursive: true })

  // 1 · La leída del PDF: propuesta con lo leído, el grupo de su proveedor (18, el de la traída) y el pago casado con su cargo.
  for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
    await page.setViewportSize({ width: ancho, height: alto })
    await page.goto(`/conta/estimacion/facturas-recibidas?empresa=${Q}`, { timeout: 30_000 })
    const rec = page.locator('[data-prueba="facturas-gastos"]')
    const aviso = rec.locator('[data-prueba="aviso-propuesta"]')
    await expect(aviso).toContainText('leída del PDF factura-servicios-noviembre.pdf', { timeout: 40_000 })
    await expect(aviso).toContainText('El grupo, el de las últimas facturas de este proveedor.')
    await expect(rec.getByRole('combobox', { name: 'Grupo de gastos' })).toHaveValue('18')
    await expect(rec.getByRole('textbox', { name: 'Datos del pago' })).toHaveValue('Cargo del banco del 22/11/2026: SERVICIOS DE EJEMPLO')
    await expect(rec.getByRole('combobox', { name: 'Medio de pago' })).toHaveValue('Domiciliación')
    const lista = rec.locator('table').last()
    await expect(lista.locator('tr', { hasText: 'SV-1120' })).toContainText('Leída del PDF')
    await expect(lista.locator('tr', { hasText: 'SV-0904' })).toContainText('Traída de ERP10')
    await expect(lista.locator('tr', { hasText: 'SV-0904' })).toContainText('Guardada')
    await expect(lista.locator('tr', { hasText: 'BANCO DE EJEMPLO' })).toContainText('¿Factura?')
    await expect(rec.locator('[data-prueba="no-son-facturas"]')).toContainText('1 documento subido no es una factura (extracto-tarjeta-noviembre.pdf)')
    await page.screenshot({ path: `${DIR}/1_recibida-leida-del-pdf-${ancho}.png` })
  }
  await page.setViewportSize({ width: 1366, height: 768 })
  const rec = page.locator('[data-prueba="facturas-gastos"]')

  // 2 · «Marcar todas» deja fuera lo que quizá no es una factura: solo la SV-1120.
  await rec.getByRole('button', { name: 'Marcar todas las propuestas' }).click()
  await expect(rec.getByRole('button', { name: 'Guardar 1 marcada' })).toBeVisible()
  await rec.getByRole('button', { name: 'Desmarcar todas' }).click()

  // 3 · Guardar la leída del PDF: va con su grupo y su cargo del banco, y confirma con la frase de la base.
  await rec.locator('[data-prueba="aviso-propuesta"]').getByRole('button', { name: 'Guardar' }).click()
  await expect(rec.getByRole('status')).toContainText('Guardada la factura SV-1120 con el número 2')
  expect(sim.cuerpo?.p_grupo).toBe('18')
  expect((sim.cuerpo?.p_cobro as { movimiento?: string } | undefined)?.movimiento).toBe('a0700000-0000-4000-8000-0000000eaa01')

  // 4 · El papel sin número ni N.I.F.: «¿Es una factura?», con el camino a Documentos.
  await rec.locator('table').last().locator('tr', { hasText: 'BANCO DE EJEMPLO' }).click()
  await expect(rec.locator('[data-prueba="aviso-no-factura"]')).toContainText('no trae número de factura ni N.I.F. de quien la emite')
  await page.screenshot({ path: `${DIR}/2_quiza-no-es-factura-1366.png` })

  // 5 · La traída de ERP10: guardada, con su número de allí.
  await rec.locator('table').last().locator('tr', { hasText: 'SV-0904' }).click()
  await expect(rec.locator('[data-prueba="traida-erp10"]')).toContainText('Traída de ERP10 (n.º 1 del 2026, actividad 1)')

  // 6 · Traer de ERP10: primero lo que entraría (no trae nada), después «Traer 6», con la frase de la base.
  await rec.getByRole('button', { name: 'Traer de ERP10' }).click()
  const caja = rec.locator('[data-prueba="traer-erp10"]')
  await expect(caja).toContainText('Primero miro qué entraría')
  await caja.getByRole('button', { name: 'Mirar qué entraría' }).click()
  await expect(caja).toContainText('Entrarían: 4 facturas recibidas de ERP10')
  await expect(caja).toContainText('el grupo de gastos «41» no existe')
  expect(sim.erp10).toEqual([{ company_id: Q, accion: 'estimacion', ejercicio: '2026', ensayo: true }])
  await page.screenshot({ path: `${DIR}/3_traer-de-erp10-1366.png` })
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.screenshot({ path: `${DIR}/3_traer-de-erp10-1920.png` })
  await page.setViewportSize({ width: 1366, height: 768 })
  await caja.getByRole('button', { name: 'Traer 6' }).click()
  await expect(rec.getByRole('status')).toContainText('Traído: 4 facturas recibidas de ERP10')
  expect((sim.erp10[1] as { ensayo: boolean }).ensayo).toBe(false)

  // 7 · En «Otros gastos», lo traído lo dice.
  await page.goto(`/conta/estimacion/otros-gastos?empresa=${Q}`, { timeout: 30_000 })
  const og = page.locator('[data-prueba="otros-gasto"]')
  await expect(og.getByLabel('Últimos gastos')).toContainText('Traído de ERP10', { timeout: 40_000 })
  await page.screenshot({ path: `${DIR}/4_otros-gastos-traido-1366.png` })

  expect(errores, 'sin errores de la página').toEqual([])
})
