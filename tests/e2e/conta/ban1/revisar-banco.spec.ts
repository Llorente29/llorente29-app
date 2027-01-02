/// <reference lib="dom" />
// tests/e2e/conta/ban1/revisar-banco.spec.ts
//
// BAN1 · «Revisar el banco» de un autónomo en estimación (maqueta aprobada de autónomos, #banco; capturas 25 a 36):
//   · se llega desde Ingresos / Gastos › Banco › «Revisar el banco» (la cinta de estimación);
//   · los contadores, las pestañas y, a 1366, la tabla con 6 filas o más a la vista y la barra fija «N marcados ·
//     Procesar» siempre visible, sin nada cortado; a 1920, todo;
//   · la propuesta de Sumied (★) ya puesta en cada fila; «Marcar todas las propuestas», la barra con el recuento por
//     acción, el resumen antes de confirmar, procesar (la frase con lo hecho, regla 8) y Deshacer;
//   · «Aprobar como gasto» abre la ficha de otros gastos rellenada, con «Aprobar también los próximos iguales» (± 10 % de
//     serie, decisión de Julio 13/12) y «Aún no está en el libro»;
//   · «Pedir la factura»: el paso a paso y el correo; sin correo conectado y apagado, dice qué falta y no deja enviar;
//   · PED1 (27/12): encenderlo, enviar, enterarse de que NO ha salido, corregirlo y enviarlo de verdad;
//   · «Por aprobar» con lo que se sale del margen, «Aprobar lo propuesto» con eso sin marcar, y las reglas de los dos tipos.
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad. Lo del banco y lo de estimación se SIMULA en
// lo que lee el navegador (el régimen, los movimientos, las revisiones, las reglas y las funciones): staging no recibe nada.
// Todo inventado (T11). Las capturas van a docs/conta/capturas/ban1 (artefacto «capturas» del run).

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { rest } from '../api'
import { encender } from '../d5/comun'
import { elMenuDeEstimacion } from '../menuNuevo'

const DIR = 'docs/conta/capturas/ban1'
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '*/*' }, body: JSON.stringify(cuerpo) })
const uno = (r: Route, filas: unknown[]) => (r.request().headers().accept?.includes('vnd.pgrst.object') ? json(r, filas[0] ?? null) : json(r, filas))

const ACT = 'a0700000-0000-4000-8000-0000000a0701'
const TES = 'b1700000-0000-4000-8000-000000000001'
const GG = [['03', 'OTROS CONSUMOS'], ['08', 'SEGURIDAD SOCIAL EMPRESA'], ['11', 'GASTOS DE MANUTENCIÓN'], ['18', 'OTROS SERVICIOS EXTERIORES'], ['21', 'GASTOS FINANCIEROS']]
const GI = [['01', 'INGRESOS DE EXPLOTACIÓN'], ['07', 'OTROS INGRESOS']]
const mid = (n: number) => `b1700000-0000-4000-8000-${String(n).padStart(12, '0')}`
const rid = (n: number) => `b1710000-0000-4000-8000-${String(n).padStart(12, '0')}`
const eid = (n: number) => `b1720000-0000-4000-8000-${String(n).padStart(12, '0')}`
const R1 = 'b1730000-0000-4000-8000-000000000001', R3 = 'b1730000-0000-4000-8000-000000000003'
const ANIO = 2026

/** Los datos inventados son del 4T de 2026: la pantalla abre en el trimestre de hoy, así que se eligen. */
async function elegir4T2026(page: Page) {
  await page.getByRole('combobox', { name: 'Ejercicio' }).selectOption('2026', { timeout: 40_000 })
  await page.getByRole('group', { name: 'Trimestre' }).getByRole('button', { name: '4T' }).click()
}
const T4 = (md: string) => `${ANIO}-${md}`

// [n, fecha, importe, concepto]: sin casar (1–9), por aprobar (10–11), casados (20–21), por regla (30) y a mano (33).
const M: [number, string, number, string][] = [
  [1, T4('10-20'), -14.52, 'ADEUDO DOMINIOS EJEMPLO SL · RENOV. ANUAL'], [2, T4('10-21'), 412.0, 'DEVOLUCION AEAT IRPF'], [3, T4('11-02'), -200.0, 'REINTEGRO CAJERO OF. 0000'],
  [4, T4('11-15'), -48.4, 'ADEUDO COWORKING EJEMPLO SL · SALA REUNIONES'], [5, T4('11-22'), -52.4, 'PAGO TARJ ESTACION SERVICIO EJEMPLO'], [6, T4('11-28'), -18.15, 'ADEUDO TELEFONIA DE MUESTRA SA · CONSUMO EXTRA'],
  [7, T4('11-30'), 380.0, 'TRANSF. DE EDITORIAL DE EJEMPLO SL'], [8, T4('12-09'), -145.2, 'TRANSF. A ASESORIA DE EJEMPLO SL · FRAS NOV DIC'], [9, T4('12-09'), 890.4, 'TRANSF. DE DESPACHO DE PRUEBA SLP'],
  [10, T4('10-27'), -96.3, 'RECIBO TESORERIA GENERAL SEGURIDAD SOCIAL'], [11, T4('10-31'), -6.0, 'COMISION MANTENIMIENTO CUENTA'],
  [20, T4('12-05'), -50.0, 'ADEUDO TELEFONIA DE MUESTRA SA'], [21, T4('12-05'), 742.0, 'TRANSF. DE AGENCIA DE MUESTRA SA'],
  [30, T4('11-30'), -310.5, 'RECIBO TESORERIA GENERAL SEGURIDAD SOCIAL'], [33, T4('10-02'), -9.68, 'ADEUDO DOMINIOS EJEMPLO SL · RENOV. DOMINIO 2'],
]
type Rev = Record<string, unknown> & { movement_id: string; estado: string }
const rev = (n: number, estado: string, fuente: string, x: Record<string, unknown> = {}): Rev => ({
  movement_id: mid(n), estado, salida: null, fuente, regla_id: null, otro_id: null, documento: null, documento_ids: null, propuesta: null, porque: 'porque', fuera_margen: false,
  peticion_id: null, lote: null, quien_nombre: 'Usuario de ejemplo', cuando: `${ANIO}-12-10T09:00:00Z`, ...x,
})
function revisionesIniciales(): Rev[] {
  return [
    rev(10, 'por_aprobar', 'regla', { regla_id: R1, fuera_margen: true, salida: 'gasto', propuesta: { salida: 'gasto', grupo: '08', concepto: 'Cuota de autónomos', destino: 'otro' }, porque: 'Regla 1 aprueba sola 310,50 € ± 5 %: este importe (96,30 €) se sale del margen. Revísalo.' }),
    rev(11, 'por_aprobar', 'regla', { regla_id: R3, salida: 'gasto', propuesta: { salida: 'gasto', grupo: '21', concepto: 'Comisión de mantenimiento', destino: 'otro' }, porque: 'Regla 3 (solo propone): «COMISION MANTENIMIENTO» → Otros gastos · grupo 21. No entra en el libro hasta que una persona lo apruebe.' }),
    rev(20, 'casado', 'sumied', { salida: 'factura', documento: 'recibida', documento_ids: [rid(52)], porque: 'Mismo importe (50,00 €) que la factura recibida TM-52, y es la única: casarla solo la marca como pagada.' }),
    rev(21, 'casado', 'sumied', { salida: 'factura', documento: 'emitida', documento_ids: [eid(35)], porque: 'Mismo importe (742,00 €) que la factura expedida 2026/T/35, y es la única: casarla solo la marca como cobrada.' }),
    rev(30, 'aprobado', 'regla', { salida: 'gasto', regla_id: R1, otro_id: 'b1740000-0000-4000-8000-000000000012', porque: 'Regla 1: «TESORERIA GENERAL» de 310,50 € ± 5 %, dentro del margen. La aprobó Usuario de ejemplo el 03/02.' }),
    rev(33, 'aprobado', 'persona', { salida: 'gasto', otro_id: 'b1740000-0000-4000-8000-000000000009', porque: 'Aprobado a mano por Usuario de ejemplo.' }),
  ]
}

type Peticion = { id: string; para: string; movimientos: string[]; creada_en: string; estado: string; enviada_en: string | null; fallo: string | null; recordatorio_el: string | null; recordada_en: null; recordatorio_fallo: null; contesto_en: null; respuesta: null }
async function simular(page: Page, Q: string) {
  const estado = { revisiones: revisionesIniciales(), procesadas: [] as unknown[], deshechos: 0, pedir: null as unknown,
    // PED1 · Lo que dice la base de los correos: nace sin correo conectado y apagado.
    como: { encendido: false, puedo_encender: true, desde: null as string | null, del_despacho: [] as string[] }, peticiones: [] as Peticion[] }
  await page.route(/\/rest\/v1\/company_tax_profile\?/, async (r) => {
    if (r.request().method() !== 'GET') return r.fallback()
    const resp = await r.fetch().catch(() => null)
    const d = resp ? await resp.json().catch(() => null) : null
    const poner = (x: Record<string, unknown> | null) => ({ ...(x ?? { company_id: Q, account_id: CUENTA_A.id, chart_kind: 'pymes', account_digits: 8, tax_forms: [] }), tax_regime: 'directa_simplificada' })
    return json(r, Array.isArray(d) ? (d.length ? d.map(poner) : [poner(null)]) : poner(d))
  })
  await page.route(/\/rest\/v1\/conta_grupo_estimacion\?/, (r) => json(r, (r.request().url().includes('tipo=eq.gastos') ? GG : GI).map(([codigo, descripcion]) => ({ codigo, descripcion, tipo_oficial: descripcion, casilla_130: '02', no_computa: false }))))
  await page.route(/\/rest\/v1\/company_activity\?/, (r) => (r.request().method() !== 'GET' ? r.fallback() : json(r, [{
    id: ACT, account_id: CUENTA_A.id, company_id: Q, kind: 'professional', iae_code: '2_774', description: 'Traductores e intérpretes', started_on: '2019-03-01', ended_on: null, is_main: true,
    erp10_number: 1, vat_regime: 'general', income_group: '01', expense_group: '03',
  }])))
  await page.route(/\/rest\/v1\/conta_erp10_libro_ingresos\?/, (r) => uno(r, [{ modo: 'libro_ingresos', actividad: '1', grupos: { '*': '01' }, cambiado_en: `${ANIO}-12-01T10:00:00Z`, cambiado_por_nombre: 'Usuario de ejemplo' }]))
  // El banco: la cuenta, los movimientos del trimestre, las revisiones, las reglas y lo pedido.
  await page.route(/\/rest\/v1\/treasury_account\?select=id%2Cname%2Cshort_name%2Ciban%2Ckind%2Cis_active/, (r) => json(r, [{ id: TES, name: 'Banco de Ejemplo · Cuenta corriente', short_name: null, iban: 'ES0099990000000000000000', kind: 'bank', is_active: true }]))
  await page.route(/\/rest\/v1\/bank_movement\?select=id%2Ctreasury_account_id%2Cop_date/, (r) => {
    const u = decodeURIComponent(r.request().url())
    const d = /op_date=gte\.([0-9-]+)/.exec(u)?.[1] ?? '0000', h = /op_date=lte\.([0-9-]+)/.exec(u)?.[1] ?? '9999'
    return json(r, M.filter(([, f]) => f >= d && f <= h).map(([n, f, i, c]) => ({ id: mid(n), treasury_account_id: TES, op_date: f, amount: i, bank_concept: c, clean_concept: c, status: 'pendiente' })))
  })
  await page.route(/\/rest\/v1\/conta_banco_revision\?/, (r) => {
    const u = decodeURIComponent(r.request().url())
    const ids = /movement_id=in\.\(([^)]*)\)/.exec(u)?.[1]?.split(',').map((x) => x.replace(/"/g, ''))
    return json(r, ids ? estado.revisiones.filter((x) => ids.includes(x.movement_id)) : estado.revisiones.filter((x) => ['casado', 'aprobado'].includes(x.estado) && x.documento_ids))
  })
  await page.route(/\/rest\/v1\/conta_banco_regla_est\?/, (r) => json(r, [
    { id: R1, numero: 1, contiene: 'TESORERIA GENERAL', signo: 'cargo', aprueba: true, salida: 'gasto', grupo: '08', concepto: 'Cuota de autónomos', importe: 310.5, margen_pct: 5, aprobada_por_nombre: 'Usuario de ejemplo', aprobada_en: `${ANIO}-02-03T10:00:00Z`, creada_por_nombre: 'Usuario de ejemplo', borrada_en: null },
    { id: R3, numero: 3, contiene: 'COMISION MANTENIMIENTO', signo: 'cargo', aprueba: false, salida: 'gasto', grupo: '21', concepto: 'Comisión de mantenimiento', importe: null, margen_pct: 10, aprobada_por_nombre: null, aprobada_en: null, creada_por_nombre: 'Usuario de ejemplo', borrada_en: null },
  ]))
  await page.route(/\/rest\/v1\/conta_banco_peticion\?/, (r) => json(r, estado.peticiones))
  await page.route(/\/rest\/v1\/rpc\/conta_banco_pedir_como/, (r) => json(r, { ...estado.como, peticiones: estado.peticiones, guardados: { peticiones: 0, facturas: 0 } }))
  await page.route(/\/rest\/v1\/rpc\/conta_banco_pedir_encender/, (r) => { estado.como.encendido = true; return json(r, 'Encendido.') })
  // BAN2 · Sin remesas de GoCardless ni comisiones en este juego (las prueba ban2/remesas.spec.ts).
  await page.route(/\/rest\/v1\/conta_gc_payout\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/conta_banco_comision\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/rpc\/conta_banco_est_comisiones_factura/, (r) => json(r, { en_factura: 0, liberadas: 0, dobles: 0, texto: '' }))
  await page.route(/\/rest\/v1\/company\?select=email/, (r) => uno(r, [{ email: 'titular@ejemplo.test' }]))
  await page.route(/\/rest\/v1\/conta_estimacion_grupo\?select=documento_id%2Cnumero/, (r) => json(r, [52, 61, 62].map((n) => ({ documento_id: rid(n), numero: n }))))
  await page.route(/\/rest\/v1\/supplier_invoice\?select=id%2Cinvoice_number%2Ccode%2Cinvoice_date%2Cissuer_name%2Cgrand_total/, (r) => json(r, [
    { id: rid(52), invoice_number: 'TM-52', code: null, invoice_date: T4('12-01'), issuer_name: 'TELEFONÍA DE MUESTRA, S.A.', grand_total: 50, doc_kind: 'invoice' },
    { id: rid(61), invoice_number: '2026/A/0110', code: null, invoice_date: T4('11-01'), issuer_name: 'ASESORÍA DE EJEMPLO, S.L.', grand_total: 72.6, doc_kind: 'invoice' },
    { id: rid(62), invoice_number: '2026/A/0120', code: null, invoice_date: T4('12-01'), issuer_name: 'ASESORÍA DE EJEMPLO, S.L.', grand_total: 72.6, doc_kind: 'invoice' },
  ]))
  await page.route(/\/rest\/v1\/customer_invoice\?select=id%2Cnumber_text/, (r) => json(r, [
    { id: eid(36), number_text: '2026/T/36', series_code: 'T', number: 36, issue_date: T4('12-03'), customer: { nombre: 'DESPACHO DE PRUEBA, S.L.P.' }, total: 890.4 },
  ]))
  // BAN4 · Una expedida del libro que vino de Cegid: su número se ve en lo casado.
  await page.route(/\/rest\/v1\/conta_estimacion_emitida\?select=id%2Cfactura/, (r) => json(r, [{ id: eid(35), factura: '2026/T/35', numero: 35, fecha: T4('11-20'), cliente_nombre: 'AGENCIA DE MUESTRA, S.A.', total: 742 }]))
  await page.route(/\/rest\/v1\/conta_otro_movimiento\?select=id%2Cnumero%2Ctipo/, (r) => json(r, [{ id: 'b1740000-0000-4000-8000-000000000012', numero: 12, tipo: 'gasto' }, { id: 'b1740000-0000-4000-8000-000000000009', numero: 9, tipo: 'gasto' }]))
  await page.route(/\/rest\/v1\/conta_otro_movimiento_linea\?select=movimiento_id%2Cgrupo%2Cposicion/, (r) => json(r, [{ movimiento_id: 'b1740000-0000-4000-8000-000000000012', grupo: '08', posicion: 1 }, { movimiento_id: 'b1740000-0000-4000-8000-000000000009', grupo: '18', posicion: 1 }]))
  // Las funciones: la pasada no cambia nada; procesar y deshacer guardan lo que les llega y contestan con su frase.
  await page.route(/\/rest\/v1\/rpc\/conta_banco_est_pasada/, (r) => json(r, { por_regla: 0, fuera_margen: 0, propuestos: 0, casados: 0, llegadas: 0, texto: 'Pasada hecha.' }))
  await page.route(/\/rest\/v1\/rpc\/conta_banco_est_procesar/, (r) => {
    const b = JSON.parse(r.request().postData() ?? '{}') as { p_lineas: { movimiento: string; accion: string }[]; p_pedir: { para: string; enviar?: boolean } | null }
    estado.procesadas.push(b.p_lineas); estado.pedir = b.p_pedir
    const n = b.p_lineas.length
    if (b.p_pedir?.enviar) {
      const id = `b1760000-0000-4000-8000-${String(estado.peticiones.length + 1).padStart(12, '0')}`, movimientos = b.p_lineas.map((l) => l.movimiento)
      estado.peticiones = [...estado.peticiones.filter((p) => !p.movimientos.some((m) => movimientos.includes(m))), { id, para: b.p_pedir.para, movimientos, creada_en: `${ANIO}-12-27T09:00:00Z`, estado: 'saliendo', enviada_en: null, fallo: null,
        recordatorio_el: `${ANIO + 1}-01-03`, recordada_en: null, recordatorio_fallo: null, contesto_en: null, respuesta: null }]
      estado.revisiones = [...estado.revisiones.filter((x) => !movimientos.includes(x.movement_id)), ...movimientos.map((m) => ({ ...rev(1, 'pedida', 'persona', { salida: 'pedir', peticion_id: id }), movement_id: m }))]
      return json(r, { lote: 'b1750000-0000-4000-8000-000000000002', peticion: id, enviando: true, texto: `${n} ${n === 1 ? 'factura pedida' : 'facturas pedidas'} en un correo que está saliendo para ${b.p_pedir.para}.` })
    }
    return json(r, { lote: 'b1750000-0000-4000-8000-000000000001', texto: `Procesados ${n} ${n === 1 ? 'movimiento' : 'movimientos'}: aprobados 1 gasto · 14,52 €; apartados 2 · 612,00 €; 2 facturas pedidas en un correo preparado para titular@ejemplo.test (guardado: NO se ha enviado); casados con facturas del libro 2 · 1.035,60 €.` })
  })
  await page.route(/\/rest\/v1\/rpc\/conta_banco_est_deshacer/, (r) => { estado.deshechos++; return json(r, { deshechos: 7, texto: 'Deshecho: 7 movimientos vuelven como estaban; lo que había entrado en el libro ya no está.' }) })
  return estado
}

test('BAN1 · Revisar el banco: la propuesta en cada fila, en bloque con resumen y Deshacer, la ficha, pedir la factura y las reglas', async ({ page }, info) => {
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

  // 1 · La pantalla (en la cinta, Ingresos / Gastos › Banco › «Revisar el banco»).
  await page.goto(`/conta/estimacion/revisar-el-banco?empresa=${Q}`, { timeout: 30_000 })
  await elegir4T2026(page)
  await expect(page.getByRole('heading', { name: 'Revisar el banco' })).toBeVisible({ timeout: 40_000 })
  await expect(page.getByText('Nada entra en el libro ni en el 130 sin que alguien lo apruebe.')).toBeVisible({ timeout: 30_000 })
  // El menú ya es el de estimación (el contexto de la empresa ha llegado), sin diario ni mayor.
  await elMenuDeEstimacion(page)

  // 2 · Contadores y pestañas; a 1366, 6 filas o más a la vista y la barra de abajo entera.
  await expect(page.getByRole('button', { name: /Cargos sin gasto\s*6/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /Por aprobar\s*2/ })).toBeVisible()
  await expect(page.getByRole('tab', { name: /Pendientes\s*9/ })).toBeVisible()
  const filas = page.locator('.bn-tabla tbody tr')
  await expect(filas).toHaveCount(9)
  const vistas = await filas.evaluateAll((trs) => {
    const caja = (trs[0].closest('.au-tabla-scroll') as HTMLElement).getBoundingClientRect()
    return trs.filter((t) => { const b = t.getBoundingClientRect(); return b.top >= caja.top - 1 && b.bottom <= caja.bottom + 1 }).length
  })
  expect(vistas, 'a 1366 se ven al menos 6 filas enteras').toBeGreaterThanOrEqual(6)
  const barra = page.locator('.bn-barra-inf')
  await expect(barra).toBeInViewport({ ratio: 1 })
  // La propuesta de Sumied ya puesta (★), con su porqué en palabras.
  await expect(page.getByRole('combobox', { name: /^Acción del 21\/10/ })).toHaveValue('no_ingreso')
  await expect(page.getByRole('combobox', { name: /^Acción del 02\/11/ })).toHaveValue('personal')
  await expect(page.getByRole('combobox', { name: /^Acción del 09\/12/ }).first()).toHaveValue('buscar')
  await expect(page.locator('.bn-tabla')).toContainText('Retirada de efectivo en cajero')
  await page.screenshot({ path: `${DIR}/25_revisar-banco-1366.png` })
  // C2 (Julio, 21/12) · «Cargos sin gasto» deja la lista solo con los cargos; otra vez, todos.
  const cargos = page.getByRole('button', { name: /Cargos sin gasto/ })
  await cargos.click()
  await expect(cargos, 'C2 · el contador, pulsado').toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-prueba="solo-signo"]')).toContainText('Solo cargos')
  const importes = await page.locator('.bn-tabla tbody tr td[data-signo]').evaluateAll((tds) => tds.map((td) => td.getAttribute('data-signo')))
  expect(importes.length, 'C2 · algún cargo a la vista').toBeGreaterThan(0)
  expect(new Set(importes), 'C2 · solo cargos').toEqual(new Set(['cargo']))
  await cargos.click()
  await expect(filas, 'C2 · otra vez, todos').toHaveCount(9)
  // R6 · Buscar por concepto o importe.
  const buscar = page.locator('[data-prueba="buscar-banco"]')
  await buscar.fill('cowork')
  await expect(filas, 'R6 · por concepto').toHaveCount(1)
  await buscar.fill('52,40')
  await expect(filas, 'R6 · por importe').toHaveCount(1)
  await expect(filas.first()).toContainText('ESTACION SERVICIO')
  await buscar.fill('')
  await expect(filas).toHaveCount(9)
  // C3 · Ordenar por importe: el más grande, arriba.
  await page.locator('.bn-tabla thead').getByRole('button', { name: /^Importe/ }).click()
  await expect(filas.first(), 'C3 · el mayor importe primero').toContainText('890,40')
  await page.locator('.bn-tabla thead').getByRole('button', { name: /^Importe/ }).click()
  await page.locator('.bn-tabla thead').getByRole('button', { name: /^Importe/ }).click()
  // R3 · El teclado: ↓ elige la siguiente y P la marca como personal, sin ratón.
  await filas.nth(0).click()
  await page.keyboard.press('ArrowDown')
  await expect(filas.nth(1), 'R3 · ↓ elige la siguiente').toHaveAttribute('aria-selected', 'true')
  const accion1 = filas.nth(1).locator('select')
  const antes = await accion1.inputValue()
  await page.keyboard.press('p')
  await expect(accion1, 'R3 · P, «Es personal»').toHaveValue('personal')
  await accion1.selectOption(antes)
  await page.getByText('Marcar todas las propuestas').click()
  await page.getByText('Marcar todas las propuestas').click()

  // 3 · En bloque: marcar todas las propuestas → el recuento → el resumen antes de confirmar → procesar → Deshacer.
  await page.getByText('Marcar todas las propuestas').click()
  await expect(barra).toContainText('7 marcados')
  await expect(barra).toContainText('Personal 1')
  await page.screenshot({ path: `${DIR}/34_lista-marcadas-1366.png` })
  await barra.getByRole('button', { name: 'Procesar 7 marcados…' }).click()
  const resumen = page.getByRole('dialog', { name: 'Procesar 7 movimientos' })
  await expect(resumen).toContainText('Qué pasa')
  await expect(resumen).toContainText('Vas a aprobar')
  await expect(resumen).toContainText('NO se envía: queda guardado')
  await expect(resumen).toContainText('Faltan 2 cosas: conectar el correo del despacho y encender el envío. Si procesas ahora, queda guardado sin enviar.')
  await expect(resumen).not.toContainText('Julio')
  // Las cifras y la acción, en una línea (sin partirse a 1366).
  // (Se mira el TEXTO de cada celda, no la celda: la fila crece con «Qué pasa», que sí va en varias líneas.)
  const lineas1 = await resumen.locator('.bn-resumen td.au-num, .bn-resumen td:first-child').evaluateAll((tds) => tds.map((td) => {
    const r = document.createRange(); r.selectNodeContents(td)
    return { texto: td.textContent ?? '', lineas: new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size }
  }))
  expect(lineas1.filter((x) => x.texto.trim() && x.lineas > 1), 'cifras y acciones en una sola línea').toEqual([])
  await expect(resumen.getByRole('textbox')).toHaveValue('titular@ejemplo.test')
  await page.screenshot({ path: `${DIR}/35_resumen-antes-de-procesar-1366.png` })
  await resumen.getByRole('button', { name: 'Procesar 7 movimientos' }).click()
  const hecho = page.locator('.bn-aviso').filter({ hasText: 'Procesados' })
  await expect(hecho).toContainText('Procesados 7 movimientos: aprobados 1 gasto · 14,52 €', { timeout: 20_000 })
  const lineas = estado.procesadas[0] as { accion: string; movimiento: string; facturas?: string[] }[]
  expect(lineas.map((l) => l.accion).sort()).toEqual(['buscar', 'buscar', 'gasto', 'no_ingreso', 'pedir', 'pedir', 'personal'])
  expect(lineas.find((l) => l.movimiento === mid(8))?.facturas).toEqual([rid(61), rid(62)])
  expect(estado.pedir).toMatchObject({ para: 'titular@ejemplo.test', asunto: 'Nos faltan 2 facturas de tu banco' })
  await page.screenshot({ path: `${DIR}/39_resultado-con-deshacer-1366.png` })
  await hecho.getByRole('button', { name: 'Deshacer' }).click()
  await expect(page.locator('.bn-aviso[data-tono="ok"]')).toContainText('Deshecho: 7 movimientos vuelven como estaban')
  expect(estado.deshechos).toBe(1)

  // 4 · «Aprobar como gasto»: la ficha de otros gastos rellenada, con «los próximos iguales» (± 10 % de serie).
  await page.getByRole('row', { name: /20\/10/ }).click()
  // R7 (Julio, 21/12): el botón del panel marca la acción como la fila; la ficha se abre con «Cambiar grupo, concepto o tercero…».
  await page.getByRole('button', { name: '★ Aprobar como gasto' }).click()
  await expect(page.getByRole('combobox', { name: /^Acción del 20\/10/ }), 'R7 · el panel marca la acción en la fila').toHaveValue('gasto')
  await page.locator('[data-prueba="cambiar-ficha"]').click()
  const ficha = page.getByRole('dialog', { name: 'Introducción de otros gastos' })
  await expect(ficha).toContainText('Aún no está en el libro: entra al aprobarlo.')
  await expect(ficha.getByRole('combobox', { name: 'Grupo de gasto' })).toHaveValue('18')
  await ficha.getByText('Aprobar también los próximos iguales').click()
  await expect(ficha.getByRole('button', { name: '± 10 %' })).toHaveAttribute('aria-pressed', 'true')
  await expect(ficha).toContainText('se puede quitar en Reglas')
  await page.screenshot({ path: `${DIR}/26_aprobar-como-gasto-1366.png` })
  await ficha.getByRole('button', { name: 'Aprobar como gasto' }).click()
  await expect(hecho).toContainText('Procesados 1 movimiento', { timeout: 20_000 })
  const l1 = (estado.procesadas[1] as { accion: string; grupo: string; proximos?: { margen: number; contiene: string } }[])[0]
  expect(l1).toMatchObject({ accion: 'gasto', grupo: '18', proximos: { margen: 10, contiene: 'DOMINIOS EJEMPLO SL' } })

  // 4b · Un abono sin ordenante no ofrece la regla (Julio, 13/12): «TRANSFER INMEDIATA» sola casaría con todas.
  await page.getByRole('row', { name: /21\/10/ }).click()
  await expect(page.locator('.bn-lado')).toContainText('no dice quién lo envía')
  await expect(page.locator('.bn-lado').getByRole('button', { name: 'Guardar la regla' })).toHaveCount(0)

  // 5 · «Pedir la factura»: el paso a paso, el correo tal cual y el envío apagado.
  await page.getByRole('row', { name: /28\/11/ }).click()
  await page.getByRole('button', { name: /Pedir la factura al cliente/ }).click()
  const pedir = page.getByRole('dialog', { name: 'Pedir la factura al cliente' })
  await expect(pedir).toContainText('Cómo funciona, paso a paso')
  await expect(pedir).toContainText('Falta conectar el correo del despacho')
  await expect(pedir.getByRole('button', { name: 'Enviar ahora' }), 'PED1 · sin poder salir, no se puede enviar').toBeDisabled()
  await expect(pedir).not.toContainText('Julio')
  await expect(resumen).toHaveCount(0)
  await expect(pedir.getByLabel('Vista previa del correo')).toContainText('TELEFONIA DE MUESTRA SA')
  await expect(pedir.getByRole('button', { name: 'Guardar sin enviar' })).toBeEnabled()
  await page.screenshot({ path: `${DIR}/27_pedir-la-factura-1366.png` })
  await pedir.getByRole('button', { name: 'Cancelar' }).click()

  // 6 · Por aprobar: lo de fuera del margen, dicho; «Aprobar lo propuesto» lo trae sin marcar. Y lo casado con el libro.
  await page.getByRole('tab', { name: /Por aprobar/ }).click()
  await expect(page.locator('.bn-zona')).toContainText('Fuera del margen')
  await expect(page.locator('.bn-zona')).toContainText('Pagos y cobros casados con lo que ya está en el libro · 2')
  await expect(page.locator('.bn-zona')).toContainText('Factura expedida 2026/T/35')
  await page.screenshot({ path: `${DIR}/30_por-aprobar-1366.png` })
  await page.getByRole('button', { name: 'Aprobar lo propuesto…' }).click()
  const prop = page.getByRole('dialog', { name: 'Aprobar lo propuesto' })
  await expect(prop.getByRole('checkbox', { name: /27\/10/ })).not.toBeChecked()
  await expect(prop.getByRole('checkbox', { name: /31\/10/ })).toBeChecked()
  await page.screenshot({ path: `${DIR}/36_aprobar-lo-propuesto-1366.png` })
  await prop.getByRole('button', { name: 'Cancelar' }).click()

  // 7 · Las reglas, de los dos tipos, y lo aprobado por regla con quién la aprobó.
  await page.getByRole('tab', { name: /Reglas/ }).click()
  await expect(page.locator('.bn-zona')).toContainText('Aprueba sola')
  await expect(page.locator('.bn-zona')).toContainText('Solo propone')
  await expect(page.getByRole('button', { name: 'Quitar la aprobación' })).toBeVisible()
  await page.screenshot({ path: `${DIR}/31_reglas-1366.png` })
  await page.getByRole('tab', { name: /Aprobados por regla/ }).click()
  await expect(page.locator('.bn-zona')).toContainText('otro gasto n.º 12')
  await page.screenshot({ path: `${DIR}/33_aprobados-por-regla-1366.png` })

  // 8 · A 1920, todo a la vista.
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.getByRole('tab', { name: /Pendientes/ }).click()
  await expect(page.locator('.bn-barra-inf')).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: `${DIR}/25_revisar-banco-1920.png` })

  expect(errores, 'sin errores de la página').toEqual([])
})

test('PED1 · Pedir la factura: dice qué falta, avisa si el correo no ha salido y solo dice «Enviado» cuando lo está', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Contabilidad de estimación, en el ordenador')
  test.setTimeout(150_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  const s = await entrarComo(page, CUENTA_A.email)
  const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
  const Q = r.datos?.[0]?.id
  if (!Q) throw new Error(`La cuenta de prueba A no tiene empresa (HTTP ${r.status}).`)
  await encender(page, ['conta_nucleo'])
  const estado = await simular(page, Q)
  estado.como = { encendido: false, puedo_encender: true, desde: 'despacho@ejemplo.test', del_despacho: ['despacho@ejemplo.test'] }
  mkdirSync(DIR, { recursive: true })
  await page.goto(`/conta/estimacion/revisar-el-banco?empresa=${Q}`, { timeout: 30_000 })
  await elegir4T2026(page)
  await expect(page.locator('.bn-tabla tbody tr')).toHaveCount(9, { timeout: 40_000 })

  // 1 · Falta encender: se dice, se enciende ahí mismo y entonces deja enviar.
  await page.getByRole('row', { name: /28\/11/ }).click()
  await page.getByRole('button', { name: /Pedir la factura al cliente/ }).click()
  const pedir = page.getByRole('dialog', { name: 'Pedir la factura al cliente' })
  await expect(pedir).toContainText('Falta 1 cosa: encender el envío.')
  await expect(pedir.getByRole('button', { name: 'Enviar ahora' })).toBeDisabled()
  await page.screenshot({ path: `${DIR}/40_pedir-que-falta-1366.png` })
  await pedir.getByRole('button', { name: 'Encenderlo' }).click()
  await expect(pedir).toContainText('Todo listo: puede salir.')
  // Un correo del propio despacho se avisa y se puede enviar.
  await pedir.getByLabel('Para', { exact: true }).fill('despacho@ejemplo.test')
  await expect(pedir).toContainText('Es un correo del propio despacho')
  await expect(pedir.getByRole('button', { name: 'Enviar ahora' })).toBeEnabled()
  await pedir.getByLabel('Para', { exact: true }).fill('titular@ejemplo.test')
  await page.screenshot({ path: `${DIR}/41_pedir-todo-listo-1366.png` })

  // 2 · Se envía y falla: se entera ahí mismo, y la petición queda a la vista como no enviada.
  await pedir.getByRole('button', { name: 'Enviar ahora' }).click()
  const envio = page.locator('[data-prueba="resultado-envio"]')
  await expect(envio).toContainText('aún no está enviado')
  expect(estado.pedir).toMatchObject({ para: 'titular@ejemplo.test', enviar: true, recordatorio: true })
  estado.peticiones[0] = { ...estado.peticiones[0], estado: 'fallida', fallo: 'El buzón del cliente no existe.' }
  await expect(envio).toContainText('No ha salido. El buzón del cliente no existe.', { timeout: 20_000 })
  await envio.getByRole('button', { name: 'Ver las pedidas' }).click()
  const sinSalir = page.locator('[data-prueba="sin-salir"]')
  await expect(sinSalir).toContainText('su correo no ha salido')
  await expect(page.locator('.bn-aviso[data-tono="ok"]'), 'ningún aviso verde que lo contradiga').toHaveCount(0)
  await expect(page.locator('.bn-zona .bn-tabla')).toContainText('No ha salido')
  await page.screenshot({ path: `${DIR}/42_pedidas-sin-salir-1366.png` })

  // 3 · Se corrige, se vuelve a enviar y sale: ahora sí lo dice, con su recordatorio.
  await sinSalir.getByRole('button', { name: 'Revisar y enviar' }).click()
  await pedir.getByRole('button', { name: 'Enviar ahora' }).click()
  await expect(envio).toContainText('aún no está enviado')
  estado.peticiones[0] = { ...estado.peticiones[0], estado: 'enviada', enviada_en: `${ANIO}-12-27T09:01:00Z` }
  await expect(envio).toContainText(`Enviado a titular@ejemplo.test. 2 facturas pedidas. Si no contesta, el 03/01/${ANIO + 1} sale un recordatorio.`, { timeout: 20_000 })
  await expect(sinSalir).toHaveCount(0)
  await expect(page.locator('.bn-zona .bn-tabla')).toContainText('Enviada 27/12 10:01')
  await page.screenshot({ path: `${DIR}/43_pedidas-enviada-1366.png` })
})
