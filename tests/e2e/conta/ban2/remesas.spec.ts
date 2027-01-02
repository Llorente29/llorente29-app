/// <reference lib="dom" />
// tests/e2e/conta/ban2/remesas.spec.ts
//
// BAN2 · «Revisar el banco» de un autónomo en estimación: las remesas de GoCardless (maqueta aprobada de autónomos, #banco;
// capturas 25 y 30):
//   · al abrir, la remesa que aún no tiene revisión se casa sola con su payout (el criterio de Bancos, en la pantalla) y la
//     pasada lo dice;
//   · en «Por aprobar», la comisión de cada remesa es una fila propia («Otros gastos · 21», con su porqué y «Revisar y
//     aprobar · No es un gasto»), y cuenta en el contador «Por aprobar»;
//   · en lo ya casado, la fila de la remesa con su porqué en una línea («Remesa de GoCardless del dd/mm · N cobros de
//     facturas que ya están en el libro») y, si un cobro no tiene factura, dicho en la fila con «Ponerle la factura»;
//   · en «Sin casar», una remesa sin facturas en el libro dice por qué no se ha casado;
//   · la ficha de la comisión dice por qué no se ofrece «Aprobar también los próximos iguales»; aprobarla confirma con lo
//     hecho (regla 8) y Deshacer la devuelve; «Aprobar lo propuesto» trae las comisiones marcadas;
//   · la factura mensual de GoCardless manda (Julio, 13/12): con la de noviembre, la comisión del 19/11 va en ella (en lo ya
//     casado, «Va en la factura de GoCardless de noviembre (n.º …)», sin nada que aprobar, y «No cuadra» con las dos
//     cifras), y la del 18/11, aprobada suelta antes, sale arriba como «Cuenta dos veces» con «Quitarla del libro» y Deshacer.
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad. Lo del banco, las remesas y lo de estimación
// se SIMULA en lo que lee el navegador: staging no recibe nada. Todo inventado (T11). Las capturas van a
// docs/conta/capturas/ban2 (artefacto «capturas» del run).

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { rest } from '../api'
import { encender } from '../d5/comun'
import { elMenuDeEstimacion } from '../menuNuevo'

const DIR = 'docs/conta/capturas/ban2'
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '*/*' }, body: JSON.stringify(cuerpo) })
const uno = (r: Route, filas: unknown[]) => (r.request().headers().accept?.includes('vnd.pgrst.object') ? json(r, filas[0] ?? null) : json(r, filas))
const enIds = (u: string, campo: string) => new RegExp(`${campo}=in\\.\\(([^)]*)\\)`).exec(u)?.[1]?.split(',').map((x) => x.replace(/"/g, '')) ?? null

const ACT = 'a0800000-0000-4000-8000-0000000a0801'
const TES = 'b2700000-0000-4000-8000-000000000001'
const GG = [['03', 'OTROS CONSUMOS'], ['08', 'SEGURIDAD SOCIAL EMPRESA'], ['18', 'OTROS SERVICIOS EXTERIORES'], ['21', 'GASTOS FINANCIEROS']]
const GI = [['01', 'INGRESOS DE EXPLOTACIÓN'], ['07', 'OTROS INGRESOS']]
const mid = (n: number) => `b2700000-0000-4000-8000-${String(n).padStart(12, '0')}`
const eid = (n: number) => `b2720000-0000-4000-8000-${String(n).padStart(12, '0')}`
const kid = (n: number) => `b2760000-0000-4000-8000-${String(n).padStart(12, '0')}`
const ANIO = 2026

/** Los datos inventados son del 4T de 2026: la pantalla abre en el trimestre de hoy, así que se eligen. */
async function elegir4T2026(page: Page) {
  await page.getByRole('combobox', { name: 'Ejercicio' }).selectOption('2026', { timeout: 40_000 })
  await page.getByRole('group', { name: 'Trimestre' }).getByRole('button', { name: '4T' }).click()
}
const T4 = (md: string) => `${ANIO}-${md}`
const GOC = 'TRANSFER INMEDIATA · GOCARDLESS SAS'

// [n, fecha, importe, concepto]: un cargo sin casar, dos remesas casadas, una por casar y una sin facturas.
const M: [number, string, number, string][] = [
  [1, T4('11-15'), -48.4, 'ADEUDO COWORKING EJEMPLO SL · SALA REUNIONES'],
  [40, T4('11-18'), 166.88, GOC], [41, T4('11-19'), 157.89, GOC], [42, T4('12-03'), 59.54, 'EJEMPLO-REF · GOCARDLESS SAS'], [43, T4('11-20'), 73.07, GOC], [44, T4('11-21'), 60.5, GOC],
]
const PAY = [
  { gc_id: 'PO-EJ-1', estado: 'paid', llegada: T4('11-18'), importe: 166.88, comision: 2.72, moneda: 'EUR', referencia: 'EJ-1', match_id: null },
  { gc_id: 'PO-EJ-2', estado: 'paid', llegada: T4('11-19'), importe: 157.89, comision: 2.61, moneda: 'EUR', referencia: 'EJ-2', match_id: null },
  { gc_id: 'PO-EJ-3', estado: 'paid', llegada: T4('12-03'), importe: 59.54, comision: 0.96, moneda: 'EUR', referencia: 'EJEMPLO-REF', match_id: null },
  { gc_id: 'PO-EJ-4', estado: 'paid', llegada: T4('11-20'), importe: 73.07, comision: 1.13, moneda: 'EUR', referencia: 'EJ-4', match_id: null },
  { gc_id: 'PO-EJ-5', estado: 'paid', llegada: T4('11-21'), importe: 60.5, comision: 0, moneda: 'EUR', referencia: 'EJ-5', match_id: null },
]
// [cobro, fecha, importe, payout, concepto, factura]
const COB: [string, string, number, string, string, number | null][] = [
  ['PM-1A', T4('11-14'), 53, 'PO-EJ-1', 'Clases de inglés · noviembre', 80], ['PM-1B', T4('11-14'), 53, 'PO-EJ-1', 'Clases de inglés · noviembre', 81],
  ['PM-1C', T4('11-14'), 63.6, 'PO-EJ-1', 'Traducción jurada', 82],
  ['PM-2A', T4('11-15'), 53, 'PO-EJ-2', 'Clases de inglés · noviembre', 83], ['PM-2B', T4('11-15'), 53, 'PO-EJ-2', 'Clases de inglés · noviembre', 84],
  ['PM-2C', T4('11-15'), 54.5, 'PO-EJ-2', 'Clases de francés · noviembre', null],
  ['PM-3A', T4('11-28'), 60.5, 'PO-EJ-3', 'Clases de inglés · diciembre', 85], ['PM-4A', T4('11-16'), 74.2, 'PO-EJ-4', 'Clases de inglés · octubre', null],
  ['PM-5A', T4('11-17'), 60.5, 'PO-EJ-5', 'Clases de inglés · octubre', null],
]
type Rev = Record<string, unknown> & { movement_id: string; estado: string }
const rev = (n: number, payout: string, ids: number[], porque: string): Rev => ({
  movement_id: mid(n), estado: 'casado', salida: 'factura', fuente: 'sumied', regla_id: null, otro_id: null, documento: 'emitida', documento_ids: ids.map(eid), propuesta: null,
  porque, fuera_margen: false, peticion_id: null, lote: null, quien_nombre: 'Sumied', cuando: `${ANIO}-12-10T09:00:00Z`, gc_payout_id: payout,
})
const com = (n: number, k: number, payout: string, md: string, importe: number, txt: string, neto: string) => ({
  id: kid(k), movement_id: mid(n), gc_payout_id: payout, fecha: T4(md), importe, estado: 'por_aprobar', grupo: '21', concepto: `Comisión GoCardless · remesa ${md.slice(3)}/${md.slice(0, 2)}`,
  porque: `GoCardless se quedó ${txt} € de la remesa del ${md.slice(3)}/${md.slice(0, 2)} (abonó ${neto} €). Comisión del cobro: gasto financiero, grupo 21. No entra en el libro hasta que alguien la apruebe.`,
  otro_id: null, lote: null, quien_nombre: null, decidida_en: null,
})

async function simular(page: Page, Q: string) {
  const estado = {
    revisiones: [rev(40, 'PO-EJ-1', [80, 81, 82], `Remesa de GoCardless del 18/11 · 3 cobros de facturas que ya están en el libro`),
      rev(41, 'PO-EJ-2', [83, 84], `Remesa de GoCardless del 19/11 · 2 cobros de facturas que ya están en el libro`),
      rev(44, 'PO-EJ-5', [90], `Remesa de GoCardless del 21/11 · 1 cobro de facturas que ya están en el libro`)],
    comisiones: [com(40, 1, 'PO-EJ-1', '11-18', 2.72, '2,72', '166,88'), com(41, 2, 'PO-EJ-2', '11-19', 2.61, '2,61', '157,89')],
    casar: [] as unknown[], comision: [] as unknown[], deshacer: [] as unknown[], quitar: [] as unknown[],
    /** Ha llegado la factura de GoCardless de noviembre (con fecha de diciembre). */
    factura: false,
  }
  const FGC = 'b2770000-0000-4000-8000-000000000011'
  await page.route(/\/rest\/v1\/company_tax_profile\?/, async (r) => {
    if (r.request().method() !== 'GET') return r.fallback()
    const resp = await r.fetch().catch(() => null)
    const d = resp ? await resp.json().catch(() => null) : null
    const poner = (x: Record<string, unknown> | null) => ({ ...(x ?? { company_id: Q, account_id: CUENTA_A.id, chart_kind: 'pymes', account_digits: 8, tax_forms: [] }), tax_regime: 'directa_simplificada' })
    return json(r, Array.isArray(d) ? (d.length ? d.map(poner) : [poner(null)]) : poner(d))
  })
  await page.route(/\/rest\/v1\/conta_grupo_estimacion\?/, (r) => json(r, (r.request().url().includes('tipo=eq.gastos') ? GG : GI).map(([codigo, descripcion]) => ({ codigo, descripcion, tipo_oficial: descripcion, casilla_130: '02', no_computa: false }))))
  await page.route(/\/rest\/v1\/company_activity\?/, (r) => (r.request().method() !== 'GET' ? r.fallback() : json(r, [{
    id: ACT, account_id: CUENTA_A.id, company_id: Q, kind: 'professional', iae_code: '2_774', description: 'Profesores de idiomas', started_on: '2019-03-01', ended_on: null, is_main: true,
    erp10_number: 1, vat_regime: 'general', income_group: '01', expense_group: '03',
  }])))
  await page.route(/\/rest\/v1\/conta_erp10_libro_ingresos\?/, (r) => uno(r, [{ modo: 'libro_ingresos', actividad: '1', grupos: { '*': '01' }, cambiado_en: `${ANIO}-12-01T10:00:00Z`, cambiado_por_nombre: 'Usuario de ejemplo' }]))
  await page.route(/\/rest\/v1\/treasury_account\?select=id%2Cname%2Cshort_name%2Ciban%2Ckind%2Cis_active/, (r) => json(r, [{ id: TES, name: 'Banco de Ejemplo · Cuenta corriente', short_name: null, iban: 'ES0099990000000000000000', kind: 'bank', is_active: true }]))
  await page.route(/\/rest\/v1\/bank_movement\?select=id%2Ctreasury_account_id%2Cop_date/, (r) => {
    const u = decodeURIComponent(r.request().url())
    const d = /op_date=gte\.([0-9-]+)/.exec(u)?.[1] ?? '0000', h = /op_date=lte\.([0-9-]+)/.exec(u)?.[1] ?? '9999'
    const abonos = u.includes('amount=gt.0')
    return json(r, M.filter(([, f, i]) => f >= d && f <= h && (!abonos || i > 0)).map(([n, f, i, c]) => ({ id: mid(n), treasury_account_id: TES, op_date: f, amount: i, bank_concept: c, clean_concept: c, status: 'pendiente' })))
  })
  await page.route(/\/rest\/v1\/conta_banco_revision\?/, (r) => {
    const u = decodeURIComponent(r.request().url())
    const ids = enIds(u, 'movement_id')
    if (ids) return json(r, estado.revisiones.filter((x) => ids.includes(x.movement_id)))
    if (u.includes('gc_payout_id=not.is.null')) return json(r, estado.revisiones.filter((x) => x.estado === 'casado' && x.gc_payout_id))
    return json(r, estado.revisiones.filter((x) => ['casado', 'aprobado'].includes(x.estado) && x.documento_ids))
  })
  await page.route(/\/rest\/v1\/conta_banco_regla_est\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/conta_banco_peticion\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/rpc\/conta_banco_pedir_como/, (r) => json(r, { encendido: false, puedo_encender: true, desde: null, del_despacho: [], peticiones: [], guardados: { peticiones: 0, facturas: 0 } }))
  await page.route(/\/rest\/v1\/company\?select=email/, (r) => uno(r, [{ email: 'titular@ejemplo.test' }]))
  await page.route(/\/rest\/v1\/conta_estimacion_grupo\?select=documento_id%2Cnumero/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/supplier_invoice\?select=id%2Cinvoice_number/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/conta_otro_movimiento\?select=id%2Cnumero%2Ctipo/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/conta_otro_movimiento_linea\?select=movimiento_id/, (r) => json(r, []))
  // Las facturas: las emitidas del periodo (leerBanco) y las de los cobros (leerRemesas, con su estado).
  await page.route(/\/rest\/v1\/customer_invoice\?select=id%2Cnumber_text/, (r) => {
    const u = decodeURIComponent(r.request().url())
    const ids = enIds(u, 'id')
    const todas = COB.filter((c) => c[5]).map((c) => ({ id: eid(c[5]!), number_text: `2026/C/0${c[5]}`, series_code: '2026/C', number: c[5], issue_date: c[1], customer: { nombre: 'ALUMNO DE EJEMPLO' }, total: c[2], status: 'emitida' }))
    return json(r, ids ? todas.filter((f) => ids.includes(f.id)) : todas)
  })
  // BAN4 · Una expedida del libro que vino de Cegid: su cobro no se puede atar a ella uno a uno.
  await page.route(/\/rest\/v1\/conta_estimacion_emitida\?select=id%2Cfactura/, (r) => json(r, [{ id: eid(90), factura: '2026/C/090', numero: 90, fecha: T4('11-01'), cliente_nombre: 'ALUMNO DE EJEMPLO', total: 60.5 }]))
  // Las remesas de GoCardless, sus cobros y a qué factura está atado cada cobro.
  await page.route(/\/rest\/v1\/conta_gc_payout\?/, (r) => { const ids = enIds(decodeURIComponent(r.request().url()), 'gc_id'); return json(r, ids ? PAY.filter((p) => ids.includes(p.gc_id)) : PAY) })
  await page.route(/\/rest\/v1\/bank_match\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/conta_gc_cobro\?/, (r) => {
    const ids = enIds(decodeURIComponent(r.request().url()), 'payout_gc_id') ?? []
    return json(r, COB.filter((c) => ids.includes(c[3])).map(([gc_id, fecha, importe, payout_gc_id, descripcion]) => ({ gc_id, fecha, importe, descripcion, payout_gc_id })))
  })
  await page.route(/\/rest\/v1\/conta_gc_cobro_factura\?/, (r) => {
    const ids = enIds(decodeURIComponent(r.request().url()), 'gc_id') ?? []
    return json(r, COB.filter((c) => ids.includes(c[0]) && c[5]).map((c) => ({ gc_id: c[0], invoice_id: eid(c[5]!) })))
  })
  await page.route(/\/rest\/v1\/conta_banco_comision\?/, (r) => json(r, !estado.factura ? estado.comisiones : estado.comisiones.map((c) =>
    c.gc_payout_id === 'PO-EJ-2' ? { ...c, estado: 'en_factura', factura_id: FGC }
      : c.gc_payout_id === 'PO-EJ-1' ? { ...c, estado: 'aprobado', otro_id: 'b2740000-0000-4000-8000-000000000031', quien_nombre: 'Usuario de ejemplo', decidida_en: `${ANIO}-12-01T10:00:00Z` } : c)))
  await page.route(/\/rest\/v1\/rpc\/conta_banco_est_facturas_gc/, (r) => json(r, !estado.factura ? [] : [
    { mes: T4('11'), comisiones: 6.46, cuadra: false, factura: { id: FGC, numero: 'GC-EJEMPLO-11', fecha: T4('12-08'), total: 5, en_libro: true } },
    { mes: T4('12'), comisiones: 0.96, cuadra: false, factura: null }]))
  await page.route(/\/rest\/v1\/rpc\/conta_banco_est_comisiones_factura/, (r) => json(r, !estado.factura ? { en_factura: 0, liberadas: 0, dobles: 0, texto: '' }
    : { en_factura: 1, liberadas: 0, dobles: 1, texto: '1 comisión de GoCardless va en la factura mensual de GoCardless: no entra aparte. 1 comisión aprobada suelta y la factura del mes ya la lleva: cuenta dos veces.' }))
  await page.route(/\/rest\/v1\/rpc\/conta_banco_est_comisiones_a_factura/, (r) => {
    estado.quitar.push(JSON.parse(r.request().postData() ?? '{}'))
    return json(r, { lote: 'b2750000-0000-4000-8000-000000000002', quitadas: 1, texto: 'Quitadas del libro 1 comisión de GoCardless (2,72 €): ya va en la factura de GoCardless n.º GC-EJEMPLO-11. No cuentan dos veces.' })
  })
  // Las funciones: casar apunta la remesa y su comisión; procesar la comisión y deshacer contestan con su frase.
  await page.route(/\/rest\/v1\/rpc\/conta_banco_est_remesas_casar/, (r) => {
    const b = JSON.parse(r.request().postData() ?? '{}') as { p_casar: { movimiento: string; payout: string }[] }
    estado.casar.push(b.p_casar)
    if (b.p_casar.some((x) => x.movimiento === mid(42)) && !estado.revisiones.some((x) => x.movement_id === mid(42))) {
      estado.revisiones.push(rev(42, 'PO-EJ-3', [85], 'Remesa de GoCardless del 03/12 · 1 cobro de facturas que ya están en el libro'))
      estado.comisiones.push(com(42, 3, 'PO-EJ-3', '12-03', 0.96, '0,96', '59,54'))
    }
    return json(r, { casadas: 1, comisiones: 1, saltadas: [], texto: '1 remesa de GoCardless casada con sus cobros (las facturas ya están en el libro) y 1 comisión por aprobar.' })
  })
  await page.route(/\/rest\/v1\/rpc\/conta_banco_est_pasada/, (r) => json(r, { por_regla: 0, fuera_margen: 0, propuestos: 0, casados: 0, llegadas: 0, texto: 'Pasada hecha.' }))
  await page.route(/\/rest\/v1\/rpc\/conta_banco_est_comision_procesar/, (r) => {
    estado.comision.push(JSON.parse(r.request().postData() ?? '{}'))
    return json(r, { lote: 'b2750000-0000-4000-8000-000000000001', comisiones: 1, texto: 'Procesado: 1 comisión de GoCardless aprobada en el libro · 2,72 €.' })
  })
  await page.route(/\/rest\/v1\/rpc\/conta_banco_est_deshacer_remesas/, (r) => {
    estado.deshacer.push(JSON.parse(r.request().postData() ?? '{}'))
    return json(r, { deshechos: 0, comisiones: 1, texto: 'Deshecho: 1 comisión de GoCardless otra vez por aprobar; lo que había entrado en el libro ya no está.' })
  })
  return estado
}

test('BAN2 · Revisar el banco: las remesas de GoCardless se casan solas y su comisión queda por aprobar', async ({ page }, info) => {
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
  const estado = await simular(page, Q)
  mkdirSync(DIR, { recursive: true })

  // 1 · Al abrir, la remesa del 03/12 se casa sola con su payout, y la pasada lo dice.
  await page.goto(`/conta/estimacion/revisar-el-banco?empresa=${Q}`, { timeout: 30_000 })
  await elegir4T2026(page)
  await expect(page.getByRole('heading', { name: 'Revisar el banco' })).toBeVisible({ timeout: 40_000 })
  await expect(page.getByText('Nada entra en el libro ni en el 130 sin que alguien lo apruebe.')).toBeVisible({ timeout: 30_000 })
  await elMenuDeEstimacion(page)
  await expect(page.locator('.bn-aviso[data-tono="info"]')).toContainText('1 remesa de GoCardless casada con sus cobros', { timeout: 30_000 })
  expect(estado.casar).toEqual([[{ movimiento: mid(42), payout: 'PO-EJ-3' }]])

  // 2 · Los contadores: las 3 comisiones, por aprobar (0,96 + 2,61 + 2,72 = 6,29 €). Sin casar: el cargo y la remesa sin facturas.
  await expect(page.getByRole('button', { name: /Por aprobar\s*3\s*·\s*6,29 €/ })).toBeVisible()
  await expect(page.getByRole('tab', { name: /Pendientes\s*2/ })).toBeVisible()
  await expect(page.getByRole('tab', { name: /Por aprobar\s*3/ })).toBeVisible()
  // La remesa sin ninguna factura en el libro no se casa, y lo dice en la fila y en el panel.
  const sinFacturas = page.getByRole('row', { name: /20\/11\/\d{4}.*GOCARDLESS/ })
  await expect(sinFacturas).toContainText('Remesa de GoCardless del 20/11 · su único cobro no tiene su factura en el libro')
  await sinFacturas.click()
  await expect(page.locator('.bn-lado')).toContainText('parece una remesa de GoCardless')
  await page.screenshot({ path: `${DIR}/25_revisar-banco-1366.png` })

  // 3 · Por aprobar: cada comisión es una fila propia, con su grupo y su porqué.
  await page.getByRole('tab', { name: /Por aprobar/ }).click()
  const zona = page.locator('.bn-zona')
  await expect(zona).toContainText('o de la comisión de una remesa de GoCardless')
  const c18 = page.getByRole('row', { name: /18\/11\/\d{4}.*Comisión GoCardless · remesa 18\/11/ })
  await expect(c18).toContainText('−2,72')
  await expect(c18).toContainText('Otros gastos · 21 GASTOS FINANCIEROS')
  await expect(c18).toContainText('GoCardless se quedó 2,72 € de la remesa del 18/11 (abonó 166,88 €)')
  await expect(c18.getByRole('button', { name: 'Revisar y aprobar' })).toBeVisible()
  await expect(c18.getByRole('button', { name: 'No es un gasto' })).toBeVisible()
  await page.screenshot({ path: `${DIR}/30_por-aprobar-1366.png` })

  // 4 · Lo ya casado: la remesa con su porqué en una línea y el cobro sin factura dicho en la fila.
  await expect(zona).toContainText('Pagos y cobros casados con lo que ya está en el libro · 4')
  const r18 = page.locator('tr[data-remesa]', { hasText: '18/11/' })
  await expect(r18).toContainText('Remesa de GoCardless · 3 facturas expedidas')
  await expect(r18).toContainText('Remesa de GoCardless del 18/11 · 3 cobros de facturas que ya están en el libro · comisión 2,72 € por aprobar')
  await expect(r18.getByRole('button', { name: 'Ponerle la factura' })).toHaveCount(0)
  const r19 = page.locator('tr[data-remesa]', { hasText: '19/11/' })
  await expect(r19).toContainText('Remesa de GoCardless del 19/11 · 2 cobros de facturas que ya están en el libro')
  await expect(r19).toContainText('1 cobro de esta remesa no tiene factura: 15/11 · Clases de francés · noviembre · 54,50 €.')
  await expect(r19.getByRole('button', { name: 'Ponerle la factura' })).toBeVisible()
  await expect(r19.getByRole('button', { name: 'Deshacer' })).toBeVisible()
  // BAN4 · La casada con una factura que vino de Cegid dice su porqué, y no «Sin factura».
  const r21 = page.locator('tr[data-remesa]', { hasText: '21/11/' })
  await expect(r21).toContainText('Remesa de GoCardless del 21/11 · 1 cobro de facturas que ya están en el libro')
  await expect(r21).not.toContainText('Sin factura')
  await expect(r21.getByRole('button', { name: 'Ponerle la factura' })).toHaveCount(0)
  await r19.scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${DIR}/30_remesas-casadas-1366.png` })

  // 5 · La ficha de la comisión: el grupo 21 propuesto y por qué no se ofrece «los próximos iguales». Aprobar y Deshacer.
  await c18.getByRole('button', { name: 'Revisar y aprobar' }).click()
  const ficha = page.getByRole('dialog', { name: 'Comisión de GoCardless' })
  await expect(ficha).toContainText('Aún no está en el libro: entra al aprobarla.')
  await expect(ficha.getByRole('combobox', { name: 'Grupo · Otros gastos' })).toHaveValue('21')
  await expect(ficha).toContainText('«Aprobar también los próximos iguales» no se ofrece en las comisiones de GoCardless')
  await page.screenshot({ path: `${DIR}/40_ficha-comision-1366.png` })
  await ficha.getByRole('button', { name: 'Aprobar como gasto' }).click()
  const hecho = page.locator('.bn-aviso[data-tono="ok"]')
  await expect(hecho).toContainText('Procesado: 1 comisión de GoCardless aprobada en el libro · 2,72 €.', { timeout: 20_000 })
  expect(estado.comision[0]).toMatchObject({ p_comisiones: [{ comision: kid(1), accion: 'aprobar', grupo: '21' }], p_lineas: null })
  await hecho.getByRole('button', { name: 'Deshacer' }).click()
  await expect(page.locator('.bn-aviso[data-tono="ok"]')).toContainText('Deshecho: 1 comisión de GoCardless otra vez por aprobar')
  expect(estado.deshacer[0]).toMatchObject({ p_lote: 'b2750000-0000-4000-8000-000000000001' })

  // 6 · «Aprobar lo propuesto» trae las comisiones, marcadas.
  await page.getByRole('button', { name: 'Aprobar lo propuesto…' }).click()
  const prop = page.getByRole('dialog', { name: 'Aprobar lo propuesto' })
  await expect(prop.getByRole('checkbox', { name: /comisión del 18\/11/ })).toBeChecked()
  await expect(prop.getByRole('button', { name: 'Aprobar 3 movimientos · 6,29 €' })).toBeVisible()
  await page.screenshot({ path: `${DIR}/36_aprobar-lo-propuesto-1366.png` })
  await prop.getByRole('button', { name: 'Cancelar' }).click()

  // 7 · A 1920, las dos cosas.
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.getByRole('tab', { name: /Por aprobar/ }).click()
  await page.screenshot({ path: `${DIR}/30_por-aprobar-1920.png` })
  await page.getByRole('tab', { name: /Pendientes/ }).click()
  await page.screenshot({ path: `${DIR}/25_revisar-banco-1920.png` })

  // 8 · Llega la factura de GoCardless de noviembre: manda ella.
  estado.factura = true
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.reload()
  await elegir4T2026(page)
  // Después de recargar, el marco pone también el nombre de la ventana (h2): se mira el título de la pantalla (h1).
  await expect(page.getByRole('heading', { name: 'Revisar el banco', level: 1 })).toBeVisible({ timeout: 40_000 })
  await expect(page.locator('.bn-aviso[data-tono="info"]')).toContainText('1 comisión de GoCardless va en la factura mensual de GoCardless: no entra aparte.', { timeout: 30_000 })
  // Por aprobar ya no cuenta la del 19/11 (va en la factura) ni la del 18/11 (está aprobada): solo la del 03/12.
  await expect(page.getByRole('button', { name: /Por aprobar\s*1\s*·\s*0,96 €/ })).toBeVisible()
  await page.getByRole('tab', { name: /Por aprobar/ }).click()
  const doble = page.locator('tr[data-doble]')
  await expect(doble).toHaveCount(1)
  await expect(doble).toContainText('Cuenta dos veces')
  await expect(doble).toContainText('Se aprobó suelta y la factura de GoCardless de noviembre (n.º GC-EJEMPLO-11) ya la lleva: cuenta dos veces.')
  const enFactura = page.locator('tr[data-en-factura]')
  await expect(enFactura).toHaveCount(1)
  await expect(enFactura).toContainText('19/11/')
  await expect(enFactura).toContainText('Factura recibida GC-EJEMPLO-11')
  await expect(enFactura).toContainText('Va en la factura de GoCardless de noviembre (n.º GC-EJEMPLO-11): no se aprueba aparte.')
  await expect(enFactura).toContainText('Las comisiones de las remesas de noviembre suman 6,46 € y la factura de GoCardless, 5,00 €: no cuadran.')
  await expect(enFactura.getByRole('button')).toHaveCount(1)
  await expect(page.locator('tr[data-comision]', { hasText: '19/11/' })).toHaveCount(0)
  await enFactura.scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${DIR}/50_comision-en-la-factura-1366.png` })
  // Quitar del libro la que cuenta dos veces, y Deshacer.
  await doble.getByRole('button', { name: 'Quitarla del libro' }).click()
  await expect(hecho).toContainText('Quitadas del libro 1 comisión de GoCardless (2,72 €): ya va en la factura de GoCardless n.º GC-EJEMPLO-11.', { timeout: 20_000 })
  expect(estado.quitar[0]).toMatchObject({ p_comisiones: [kid(1)] })
  await page.screenshot({ path: `${DIR}/51_quitar-la-doble-1366.png` })
  await hecho.getByRole('button', { name: 'Deshacer' }).click()
  await expect(page.locator('.bn-aviso[data-tono="ok"]')).toContainText('Deshecho:')
  expect(estado.deshacer.at(-1)).toMatchObject({ p_lote: 'b2750000-0000-4000-8000-000000000002' })

  expect(errores, 'sin errores de la página').toEqual([])
})
