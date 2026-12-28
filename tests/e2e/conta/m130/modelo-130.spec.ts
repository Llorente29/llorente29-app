/// <reference lib="dom" />
// tests/e2e/conta/m130/modelo-130.spec.ts
//
// M130 · El modelo 130 de un autónomo en estimación directa simplificada (maqueta aprobada de autónomos, #130/1 a #130/4;
// capturas 10 a 13 y 28):
//   · en el MARCO DE SUMIED (la prueba lo comprueba antes de medir; si no está, «marco equivocado»), en Obligaciones ›
//     Modelos › «Modelo 130»;
//   · el 3T presentado con las cifras de la maqueta (01 = 29.223,12, 02 = 7.303,37, 07 = 102,89), la banda DECLARADA y
//     «de dónde sale» la casilla 02 (gastos, amortización 253,31 y 5 % 1.153,67); el gasto que llegó después de presentar
//     el 2T cuenta en el 3T (Julio, 14/12) y lo dice;
//   · el 2T presentado que ya no cuadra (un ingreso apuntado después): lo presentado al lado de lo de hoy;
//   · el 4T en borrador (05 = 663,95, 07 = 89,20) con el aviso del banco (6 cargos sin gasto, 4 por aprobar, uno de ellos
//     comisión de GoCardless), marcar revisado, bajar el fichero oficial de la AEAT, marcar presentado con justificante y
//     CSV, la propuesta de bloquear los meses (y bloquear) y deshacer el presentado; cada botón dice lo que ha hecho.
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad. Lo de estimación y el 130 se SIMULA en lo
// que lee el navegador (régimen, libros, modelos y funciones): staging no recibe nada. Todo inventado (T11). Las capturas
// van a docs/conta/capturas/m130 (artefacto «capturas» del run).

import { mkdirSync, readFileSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { rest } from '../api'
import { encender } from '../d5/comun'
import { elMarco } from '../empresa'
import { abrirArea, cerrarElMenu } from '../menuNuevo'

const DIR = 'docs/conta/capturas/m130'
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '*/*' }, body: JSON.stringify(cuerpo) })
const uno = (r: Route, filas: unknown[]) => (r.request().headers().accept?.includes('vnd.pgrst.object') ? json(r, filas[0] ?? null) : json(r, filas))

const ACT = 'a1300000-0000-4000-8000-0000000e2e01'
const ANIO = new Date().getFullYear()
const F = (md: string) => `${ANIO}-${md}`
const GI = [['01', 'INGRESOS DE EXPLOTACIÓN', '01'], ['07', 'OTROS INGRESOS', '01']]
const GG = [['08', 'SEGURIDAD SOCIAL EMPRESA', '02'], ['15', 'SUMINISTROS', '02'], ['18', 'OTROS SERVICIOS EXTERIORES', '02'], ['22', 'AMORTIZACIÓN INMOV. MATERIAL', '02']]

// La difícil justificación del 4T: el 10 % en 2026 (RDL 43/2026, BOE-A-2026-27040) y el 5 % los demás años. Con el 10 % sube la 02 y baja
// la 04; la retención del 4T se ajusta para que la 07 siga siendo la de la maqueta (89,20).
const CUARTO = ANIO === 2026 ? { retencion: 356.44, c02: '10.480,17', c06: '4.076,44' } : { retencion: 624.75, c02: '9.138,61', c06: '4.344,75' }
// Las facturas expedidas (traídas de ERP10): base y retención por trimestre, para que el 3T y el 4T sean los de la maqueta.
const EMITIDAS: [number, string, number, number][] = [[1, F('02-15'), 9000, 1200], [2, F('05-15'), 11558.12, 1367.25], [3, F('08-15'), 8565, 1152.75], [4, F('11-15'), 5405, CUARTO.retencion]]
// Los otros gastos [n, fecha, grupo, importe, cuándo entró]. El 4 (papelería del 12/05) entró el 03/08, después de presentar el 2T.
const GASTOS: [number, string, string, number, string][] = [
  [1, F('02-10'), '08', 1406.19, F('02-10')], [2, F('05-10'), '18', 2518.27, F('05-10')], [3, F('08-10'), '15', 1905.43, F('08-10')],
  [4, F('05-12'), '18', 66.5, F('08-03')], [5, F('11-10'), '08', 1562.93, F('11-10')],
]
// Un otro ingreso del 28/06, apuntado el 20/07, después de presentar el 2T: el 2T ya no cuadra (el 3T lo recoge).
const INGRESOS: [number, string, string, number, string][] = [[1, F('06-28'), '07', 100, F('07-20')]]
const c = (x: number[]) => Object.fromEntries(x.map((v, i) => [String(i + 1).padStart(2, '0'), v]))
const PRES: Record<number, { casillas: Record<string, number>; el: string; en: string; just: string; csv: string }> = {
  1: { casillas: c([9000, 1866.1, 7133.9, 1426.78, 0, 1200, 226.78, 0, 0, 0, 0, 226.78, 0, 226.78, 0, 0, 226.78, 0, 226.78]), el: F('04-15'), en: F('04-15T10:00:00Z'), just: '1300000000011', csv: 'EJEMPLOCSV000001' },
  2: { casillas: c([20558.12, 4916.57, 15641.55, 3128.31, 226.78, 2567.25, 334.28, 0, 0, 0, 0, 334.28, 0, 334.28, 0, 0, 334.28, 0, 334.28]), el: F('07-14'), en: F('07-14T10:00:00Z'), just: '1300000000022', csv: 'EJEMPLOCSV000002' },
  3: { casillas: c([29223.12, 7303.37, 21919.75, 4383.95, 561.06, 3720, 102.89, 0, 0, 0, 0, 102.89, 0, 102.89, 0, 0, 102.89, 0, 102.89]), el: F('10-16'), en: F('10-16T10:00:00Z'), just: '1300000000033', csv: 'EJEMPLOCSV000003' },
}
const fila = (t: number, estado: string, x: Record<string, unknown> = {}) => ({ trimestre: t, estado, origen: 'sumied', casillas: null, tipo_declaracion: null, revisado_en: null, revisado_por_nombre: null,
  presentado_el: null, justificante: null, csv: null, presentado_en: null, presentado_por_nombre: null, antes: null, ...x })

async function simular(page: Page, Q: string) {
  const estado = {
    modelos: [1, 2, 3].map((t) => fila(t, 'presentado', { casillas: PRES[t].casillas, presentado_el: PRES[t].el, presentado_en: PRES[t].en, justificante: PRES[t].just, csv: PRES[t].csv,
      tipo_declaracion: 'U', revisado_por_nombre: 'Usuario de ejemplo', presentado_por_nombre: 'Usuario de ejemplo' })) as Record<string, unknown>[],
    bloqueos: [] as string[], llamadas: [] as { fn: string; cuerpo: Record<string, unknown> }[],
  }
  await page.route(/\/rest\/v1\/company_tax_profile\?/, async (r) => {
    if (r.request().method() !== 'GET') return r.fallback()
    const resp = await r.fetch().catch(() => null)
    const d = resp ? await resp.json().catch(() => null) : null
    const poner = (x: Record<string, unknown> | null) => ({ ...(x ?? { company_id: Q, account_id: CUENTA_A.id, chart_kind: 'pymes', account_digits: 8, tax_forms: [] }), tax_regime: 'directa_simplificada', proponer_bloqueo: null })
    return json(r, Array.isArray(d) ? (d.length ? d.map(poner) : [poner(null)]) : poner(d))
  })
  await page.route(/\/rest\/v1\/conta_grupo_estimacion\?/, (r) => json(r, (r.request().url().includes('tipo=eq.gastos') ? GG : GI).map(([codigo, descripcion, casilla]) => ({ codigo, descripcion, tipo_oficial: descripcion, casilla_130: casilla, no_computa: false }))))
  await page.route(/\/rest\/v1\/company_activity\?/, (r) => (r.request().method() !== 'GET' ? r.fallback() : json(r, [{
    id: ACT, account_id: CUENTA_A.id, company_id: Q, kind: 'professional', iae_code: '2_774', description: 'Traductores e intérpretes', started_on: '2019-03-01', ended_on: null, is_main: true,
    erp10_number: 1, vat_regime: 'general', income_group: '01', expense_group: '18',
  }])))
  await page.route(/\/rest\/v1\/conta_erp10_libro_ingresos\?/, (r) => uno(r, [{ modo: 'libro_ingresos', actividad: '1', grupos: { '*': '01' }, cambiado_en: F('01-01T10:00:00Z'), cambiado_por_nombre: 'Usuario de ejemplo' }]))
  const entre = (u: string, campo: string) => ({ d: new RegExp(`${campo}=gte\\.([0-9-]+)`).exec(u)?.[1] ?? '0000', h: new RegExp(`${campo}=lte\\.([0-9-]+)`).exec(u)?.[1] ?? '9999' })
  // Los libros: las expedidas traídas de ERP10, los otros ingresos y gastos; nada de Facturación ni de recibidas.
  await page.route(/\/rest\/v1\/customer_invoice\?/, (r) => (r.request().method() !== 'GET' ? r.fallback() : json(r, [])))
  await page.route(/\/rest\/v1\/supplier_invoice\?/, (r) => (r.request().method() !== 'GET' ? r.fallback() : json(r, [])))
  await page.route(/\/rest\/v1\/conta_estimacion_(grupo|linea|erp10)\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/conta_estimacion_emitida\?/, (r) => {
    const u = decodeURIComponent(r.request().url()), { d, h } = entre(u, 'fecha')
    return json(r, EMITIDAS.filter(([, f]) => f >= d && f <= h).map(([n, f, base, ret]) => ({
      id: `a1300000-0000-4000-8000-0000000e1${String(n).padStart(3, '0')}`, ejercicio: ANIO, numero: n, factura: `E-${n}`, fecha: f, actividad_id: ACT, actividad_erp10: 1,
      cliente_nombre: `CLIENTE DE EJEMPLO ${n}, S.L.`, cliente_nif: 'B00000000', grupo: '01', concepto: 'Traducciones', tramos: [{ base, pct: 21, cuota: Math.round(base * 21) / 100 }],
      base, iva: Math.round(base * 21) / 100, retencion_pct: 15, retencion: ret, total: base + Math.round(base * 21) / 100 - ret, cobro_fecha: null, cobro_importe: null, cobro_datos: null,
      creado_por_nombre: 'ERP10', creado_en: f,
    })))
  })
  const otroId = (tipo: string, n: number) => `a1300000-0000-4000-8000-0000000e${tipo === 'gasto' ? '2' : '3'}${String(n).padStart(3, '0')}`
  await page.route(/\/rest\/v1\/conta_otro_movimiento\?/, (r) => {
    const u = decodeURIComponent(r.request().url()), { d, h } = entre(u, 'fecha')
    const tipo = u.includes('tipo=eq.ingreso') ? 'ingreso' : 'gasto'
    return json(r, (tipo === 'gasto' ? GASTOS : INGRESOS).filter(([, f]) => f >= d && f <= h).map(([n, f, , , en]) => ({
      id: otroId(tipo, n), account_id: CUENTA_A.id, company_id: Q, tipo, ejercicio: ANIO, numero: n, fecha: f, actividad_id: ACT, tercero_nombre: `PROVEEDOR DE EJEMPLO ${n}`, tercero_nif: 'B00000000',
      cobro_fecha: null, cobro_medio: null, cobro_vence: null, cobro_datos: null, creado_en: `${en}T09:00:00Z`, creado_por_nombre: 'Usuario de ejemplo',
    })))
  })
  await page.route(/\/rest\/v1\/conta_otro_movimiento_linea\?/, (r) => json(r, [
    ...GASTOS.map(([n, , g, imp]) => ({ movimiento_id: otroId('gasto', n), posicion: 1, grupo: g, concepto: 'Gasto de ejemplo', importe: imp })),
    ...INGRESOS.map(([n, , g, imp]) => ({ movimiento_id: otroId('ingreso', n), posicion: 1, grupo: g, concepto: 'Ingreso de ejemplo', importe: imp })),
  ]))
  // Lo del 130: los modelos, la ficha, el despacho y el bloqueo de meses.
  await page.route(/\/rest\/v1\/conta_modelo_fraccionado\?/, (r) => json(r, r.request().url().includes(`ejercicio=eq.${ANIO}`) ? estado.modelos : []))
  await page.route(/\/rest\/v1\/conta_estimacion_ejercicio\?/, (r) => uno(r, [{ rendimiento_anterior: 18412.6 }]))
  await page.route(/\/rest\/v1\/conta_despacho_modelos\?/, (r) => uno(r, []))
  await page.route(/\/rest\/v1\/conta_estimacion_amortizacion\?/, (r) => json(r, [{ actividad_id: ACT, importe: 337.74 }]))
  await page.route(/\/rest\/v1\/treasury_account\?select=iban/, (r) => json(r, [{ iban: 'ES9199990000000000000000', kind: 'bank', is_active: true }]))
  await page.route(/\/rest\/v1\/fiscal_period_lock\?/, (r) => (r.request().method() !== 'GET' ? r.fallback() : json(r, estado.bloqueos.slice(-1).map((m) => ({ month: m })))))
  // Las funciones: guardan lo que les llega y contestan con su frase.
  const cuerpo = (r: Route) => JSON.parse(r.request().postData() ?? '{}') as Record<string, unknown>
  await page.route(/\/rest\/v1\/rpc\/conta_banco_est_contador/, (r) => {
    const b = cuerpo(r)
    return json(r, String(b.p_desde).slice(5, 7) === '10'
      ? { cargos_sin_gasto: { n: 6, importe: 478.67 }, por_aprobar: { n: 4, importe: 187.29, comisiones: 1, comisiones_importe: 2.72 }, abonos_sin_ingreso: { n: 3, importe: 1682.4 } }
      : { cargos_sin_gasto: { n: 0, importe: 0 }, por_aprobar: { n: 0, importe: 0, comisiones: 0, comisiones_importe: 0 }, abonos_sin_ingreso: { n: 0, importe: 0 } })
  })
  await page.route(/\/rest\/v1\/rpc\/conta_modelo_estado/, (r) => {
    const b = cuerpo(r); estado.llamadas.push({ fn: 'estado', cuerpo: b })
    estado.modelos = [...estado.modelos.filter((m) => m.trimestre !== b.p_trimestre), fila(Number(b.p_trimestre), String(b.p_estado), b.p_estado === 'revisado' ? { casillas: b.p_casillas, revisado_por_nombre: 'Usuario de ejemplo', revisado_en: F('12-14T10:00:00Z') } : {})]
    return json(r, { estado: b.p_estado, texto: b.p_estado === 'revisado' ? `Revisado: el 130 del ${b.p_trimestre}T de ${ANIO}, 89,20 € (casilla 19). Ya se puede marcar como presentado.` : `Vuelto a borrador: el 130 del ${b.p_trimestre}T de ${ANIO}.` })
  })
  await page.route(/\/rest\/v1\/rpc\/conta_modelo_presentar/, (r) => {
    const b = cuerpo(r); estado.llamadas.push({ fn: 'presentar', cuerpo: b })
    const m = estado.modelos.find((x) => x.trimestre === b.p_trimestre)!
    Object.assign(m, { estado: 'presentado', presentado_el: b.p_fecha, justificante: b.p_justificante, csv: b.p_csv, tipo_declaracion: b.p_tipo, presentado_en: F('12-14T11:00:00Z'), presentado_por_nombre: 'Usuario de ejemplo' })
    return json(r, { estado: 'presentado', proponer_bloqueo: true, bloquear_hasta: F('12-01'), texto: `Presentado: el 130 del 4T de ${ANIO}, el ${String(b.p_fecha).split('-').reverse().join('/')}, justificante ${b.p_justificante}, CSV ${b.p_csv}.` })
  })
  await page.route(/\/rest\/v1\/rpc\/conta_modelo_bloquear_hasta/, (r) => {
    const b = cuerpo(r); estado.llamadas.push({ fn: 'bloquear', cuerpo: b }); estado.bloqueos.push(String(b.p_hasta))
    return json(r, { meses: 3, texto: `Bloqueado: 3 meses, de octubre a diciembre de ${ANIO}. Para cambiar algo de esos meses, primero se desbloquea el mes (queda anotado quién y cuándo).` })
  })
  await page.route(/\/rest\/v1\/rpc\/conta_modelo_deshacer_presentado/, (r) => {
    const b = cuerpo(r); estado.llamadas.push({ fn: 'deshacer', cuerpo: b })
    const m = estado.modelos.find((x) => x.trimestre === b.p_trimestre)!
    Object.assign(m, { estado: 'revisado', antes: { presentado_el: m.presentado_el, justificante: m.justificante }, presentado_el: null, justificante: null, csv: null, presentado_en: null })
    return json(r, { estado: 'revisado', texto: `Deshecho: el 130 del ${b.p_trimestre}T de ${ANIO} ya no está presentado (era del 20/01/${ANIO + 1}, justificante 1300000000044); vuelve a revisado.` })
  })
  return estado
}

test('M130 · El modelo 130: las cifras de la maqueta, de dónde sale cada casilla, lo que no cuadra, el banco, revisar, el fichero, presentar, bloquear y deshacer', async ({ page }, info) => {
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
  const sim = await simular(page, Q)
  mkdirSync(DIR, { recursive: true })

  const m = page.locator('[data-prueba="modelo-130"]')
  const casilla = (n: string) => m.getByLabel(`Casilla ${n}`, { exact: true })
  // El marco de Sumied (el de la pantalla aprobada): la prueba lo comprueba antes de medir; si no está, «marco equivocado».
  const marcoDeSumied = async (donde: string) => {
    const cinta = elMarco(page)
    const esta = await cinta.waitFor({ state: 'visible', timeout: 40_000 }).then(() => true).catch(() => false)
    expect(esta, `marco equivocado en ${donde}: no es el marco de Sumied (sin la cinta de arriba; ¿la barra de Folvy?). No se mide el 130.`).toBe(true)
    await expect(m, `marco equivocado en ${donde}: el 130 no está dentro de la ventana de Sumied`).toBeVisible({ timeout: 40_000 })
  }
  const abrir = async (t: number, ancho = 1366, alto = 768) => {
    await page.setViewportSize({ width: ancho, height: alto })
    await page.goto(`/conta/estimacion/modelo-130?empresa=${Q}&anio=${ANIO}&t=${t}&aspecto=nuevo`, { timeout: 30_000 })
    await marcoDeSumied(`el 130 del ${t}T a ${ancho}`)
    await expect(m.locator('.m1-comp').first()).toBeVisible({ timeout: 40_000 })
  }

  // 1 · El 3T presentado: las cifras de la maqueta, DECLARADA, y el gasto que llegó después del 2T cuenta en el 3T.
  await abrir(3)
  // En el menú: Impuestos › «IRPF · 130».
  await expect((await abrirArea(page, 'impuestos')).locator('[data-prueba="menu-ir-m130"]')).toContainText('130')
  await cerrarElMenu(page)
  await expect(casilla('01')).toHaveText('29.223,12')
  await expect(casilla('02')).toHaveText('7.303,37')
  await expect(casilla('05')).toHaveText('561,06')
  await expect(casilla('06')).toHaveText('3.720,00')
  await expect(casilla('07')).toHaveText('102,89')
  await expect(m.locator('[data-prueba="estado-130"]')).toHaveText('Presentado')
  await expect(m.locator('[data-prueba="banda-130"]')).toContainText('DECLARADA')
  await expect(m.locator('[data-prueba="banda-130"]')).toContainText('1300000000033')
  await expect(m.locator('[data-prueba="resultado-130"]')).toHaveText('102,89 €')
  await expect(m).toContainText('Nada ha cambiado en los libros desde que se presentó el 16/10')
  await expect(m).toContainText('1 gasto entró después de presentar el 130 de su trimestre y cuenta desde el primer día del siguiente (O-4 12/05/')
  await expect(m).toContainText('tecleada en la ficha de la actividad')
  await page.screenshot({ path: `${DIR}/10_modelo130_3T_presentado_1366.png` })

  // 2 · De dónde sale la casilla 02: los grupos, la amortización y el 5 % (con el tope).
  await m.getByRole('button', { name: 'Libro de gastos ›' }).click()
  const panel = page.getByRole('dialog', { name: /De dónde sale · Casilla 02/ })
  await expect(panel).toContainText('253,31')
  await expect(panel).toContainText('23.073,42')
  await expect(panel).toContainText('1.153,67')
  await expect(panel).toContainText('7.303,37')
  await expect(panel.getByRole('button', { name: /Abrir el libro, acumulado al 3T/ })).toBeVisible()
  await page.screenshot({ path: `${DIR}/13_modelo130_de_donde_sale_02_1366.png` })
  await panel.getByRole('button', { name: 'Cerrar' }).click()

  // 3 · El 2T presentado ya no cuadra: un ingreso apuntado después. Lo presentado al lado de lo de hoy; el 3T lo recoge.
  await abrir(2)
  const noCuadra = m.locator('[data-prueba="no-cuadra-130"]')
  await expect(noCuadra).toContainText('Lo presentado ya no cuadra con los libros.')
  await expect(noCuadra).toContainText('20.558,12')
  await expect(noCuadra).toContainText('20.658,12')
  await expect(noCuadra).toContainText('el siguiente trimestre lo recoge')
  await expect(casilla('01')).toHaveText('20.558,12')
  await expect(m.locator('.m1-cas[data-casilla="01"] .v')).toHaveAttribute('data-cambia', 'si')
  await page.screenshot({ path: `${DIR}/11_modelo130_2T_no_cuadra_1366.png` })

  // 4 · El 4T en borrador, con el aviso del banco (avisa, no bloquea).
  await abrir(4)
  await expect(casilla('01')).toHaveText('34.628,12')
  await expect(casilla('02')).toHaveText(CUARTO.c02)
  await expect(casilla('05')).toHaveText('663,95')
  await expect(casilla('06')).toHaveText(CUARTO.c06)
  await expect(casilla('07')).toHaveText('89,20')
  await expect(casilla('19')).toHaveText('89,20')
  const banco = m.locator('[data-prueba="aviso-banco-130"]')
  await expect(banco).toContainText('6 cargos del banco sin gasto')
  await expect(banco).toContainText('478,67')
  await expect(banco).toContainText('4 gastos por aprobar')
  await expect(banco).toContainText('comisión de GoCardless')
  await expect(m.locator('[data-prueba="estado-130"]')).toHaveText('Borrador')
  await expect(m.getByRole('button', { name: /Presentar · primero revisado/ })).toBeDisabled()
  await page.screenshot({ path: `${DIR}/28_modelo130_4T_aviso_banco_1366.png` })

  // 5 · Revisar (regla 8: la frase), el fichero oficial y presentar con justificante y CSV.
  await m.getByRole('button', { name: 'Marcar como revisado' }).click()
  await expect(m.getByRole('status')).toContainText('Revisado: el 130 del 4T')
  await expect(m.locator('[data-prueba="estado-130"]')).toHaveText('Revisado')
  expect((sim.llamadas.find((x) => x.fn === 'estado')?.cuerpo.p_casillas as Record<string, number>)['07']).toBe(89.2)
  // El IBAN, el de la cuenta del banco de la empresa (como la maqueta).
  await expect(m.getByLabel('IBAN')).toHaveValue('ES91 9999 0000 0000 0000 0000')
  await expect(m).toContainText('Domiciliación · cuenta acabada en 0000')
  const bajada = page.waitForEvent('download')
  await m.getByRole('button', { name: 'Fichero para la AEAT' }).click()
  const f = await bajada
  expect(f.suggestedFilename()).toMatch(new RegExp(`^130_.*_${ANIO}_4T\\.txt$`))
  const texto = readFileSync(await f.path(), 'latin1')
  expect(texto.startsWith(`<T1300${ANIO}4T0000><AUX>`)).toBe(true)
  const pagina = texto.slice(texto.indexOf('<T13001000>'), texto.indexOf('</T13001000>') + 12)
  expect(pagina.length).toBe(600)
  expect(pagina.slice(12, 13)).toBe('U')
  expect(pagina.slice(108, 125)).toBe('00000000003462812')
  expect(pagina.slice(414, 431)).toBe('00000000000008920')
  expect(pagina.slice(445, 479).trim()).toBe('ES9199990000000000000000')
  await expect(m.getByRole('status')).toContainText(`Descargado 130_`)

  await m.getByRole('button', { name: /Marcar como presentado/ }).click()
  const pres = page.getByRole('dialog', { name: 'Marcar como presentado' })
  await pres.getByLabel('N.º justificante').fill('1300000000044')
  await pres.getByLabel('CSV').fill('ejemplocsv000004')
  await pres.getByRole('button', { name: 'Marcar como presentado' }).click()
  await expect(m.getByRole('status')).toContainText('Presentado: el 130 del 4T')
  expect(sim.llamadas.find((x) => x.fn === 'presentar')?.cuerpo).toMatchObject({ p_justificante: '1300000000044', p_csv: 'EJEMPLOCSV000004', p_tipo: 'U', p_iban: 'ES9199990000000000000000' })
  await expect(m.locator('[data-prueba="banda-130"]')).toContainText('DECLARADA')

  // 6 · La propuesta de bloquear los meses (la hace el administrativo) y deshacer el presentado.
  const propuesta = m.locator('[data-prueba="proponer-bloqueo"]')
  await expect(propuesta).toContainText('Puedes bloquear hasta diciembre')
  await propuesta.getByRole('button', { name: 'Bloquear hasta diciembre' }).click()
  await expect(m.getByRole('status')).toContainText('Bloqueado: 3 meses')
  await expect(m).toContainText('Bloqueado hasta diciembre')
  await m.getByRole('button', { name: 'Deshacer el presentado' }).click()
  await expect(m.getByRole('status')).toContainText('ya no está presentado')
  await expect(m.locator('[data-prueba="estado-130"]')).toHaveText('Revisado')

  // 7 · A 1920, las tres de la maqueta.
  sim.modelos = sim.modelos.filter((x) => x.trimestre !== 4)
  for (const [t, nombre] of [[3, '10_modelo130_3T_presentado'], [2, '11_modelo130_2T_no_cuadra'], [4, '28_modelo130_4T_aviso_banco']] as const) {
    await abrir(t, 1920, 1080)
    await expect(casilla('07')).not.toHaveText('')
    await page.screenshot({ path: `${DIR}/${nombre}_1920.png` })
  }

  // 8 · P130b · El 2T presentado FUERA de Sumied (origen erp10): un trimestre cerrado. Lo presentado, tal cual, sin
  // «ya no cuadra», sin rojos ni naranjas; la diferencia con los libros, en neutro y plegada.
  Object.assign(sim.modelos.find((x) => x.trimestre === 2)!, { origen: 'erp10' })
  await abrir(2)
  await expect(casilla('01')).toHaveText('20.558,12')
  await expect(m.locator('[data-prueba="no-cuadra-130"]')).toHaveCount(0)
  await expect(m.locator('.m1-cas[data-casilla="01"] .v')).not.toHaveAttribute('data-cambia', 'si')
  const info130 = m.locator('[data-prueba="libros-130-informativo"]')
  await expect(info130).toContainText('Presentado fuera de Sumied, con estas cifras.')
  await expect(m.locator('.m1-comp .d[data-c="mal"], .m1-comp .d[data-c="av"]')).toHaveCount(0)
  await expect(m).toContainText('se enseña tal cual, sin recalcular')
  await info130.getByText('Ver la comparación con los libros').click()
  await expect(info130).toContainText('20.658,12')
  await page.screenshot({ path: `${DIR}/12_modelo130_2T_presentado_fuera_1920.png` })
  expect(errores, 'errores de la página').toEqual([])
})
