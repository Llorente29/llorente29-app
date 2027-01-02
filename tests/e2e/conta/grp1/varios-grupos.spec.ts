/// <reference lib="dom" />
// tests/e2e/conta/grp1/varios-grupos.spec.ts
//
// GRP1 · Varios grupos por factura, como ERP10, en la pantalla del AUT1b ya aprobada («Introducción de facturas recibidas»):
//   · el «+» de Importe añade otra línea con su grupo, su concepto y su importe; «×» la quita. Mientras las líneas no suman
//     la base de la factura, se dice cuánto falta y Guardar no se enciende; cuando suman, Guardar manda las líneas a la base
//     (conta_estimacion_guardar_lineas) y confirma con su frase (regla 8);
//   · en la lista, una factura repartida dice «Varios grupos» y, al pasar el ratón, cada grupo con su importe; abierta, se
//     ven sus líneas y la nota dice «repartida en 2 grupos»;
//   · el libro de gastos la reparte por grupo: una fila por línea («4/1», «4/2»), y el total de la factura no cambia;
//   · en el MARCO DE SUMIED (la prueba lo pone y lo comprueba; si no está, «marco equivocado»): a 1366, con dos líneas, la
//     ficha se ve entera y la lista enseña 4 filas o más; a 1920, la ficha entera y todas las filas.
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad; lo de estimación se SIMULA en lo que lee el
// navegador (staging no recibe nada). Todo inventado (T11). Capturas a 1366 y 1920 en docs/conta/capturas/grp1 (artefacto
// «capturas» del run).

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { elMarco } from '../empresa'
import { rest } from '../api'
import { encender } from '../d5/comun'

const DIR = 'docs/conta/capturas/grp1'
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '*/*' }, body: JSON.stringify(cuerpo) })
const uno = (r: Route, filas: unknown[]) => (r.request().headers().accept?.includes('vnd.pgrst.object') ? json(r, filas[0] ?? null) : json(r, filas))

const ACT = 'a0700000-0000-4000-8000-0000000a0911'
const GG = [['03', 'OTROS CONSUMOS', 'Otros consumos de explotación', '02', false], ['13', 'REPARACIONES Y CONSERVACIÓN', 'Reparaciones y conservación', '02', false],
  ['15', 'SUMINISTROS', 'Suministros', '02', false], ['18', 'OTROS SERVICIOS EXTERIORES', 'Otros servicios exteriores', '02', false]]
const PROPUESTA = 'a0700000-0000-4000-8000-0000000e9001'
const REPARTIDA = 'a0700000-0000-4000-8000-0000000e9002'
const gid = (n: number) => `a0700000-0000-4000-8000-0000000e9${String(n).padStart(3, '0')}`

const base = { code: null, discarded_at: null, withholding_amount: 0, due_date: null, paid_at: null, paid_method: null, payment_method: null, raw_document_url: null, supplier_id: null, surcharge_total: 0, inbox_id: null, approved_at: '2026-12-05T09:30:00Z' }
// [id, n.º factura, fecha, proveedor, nif, base, grupo guardado (null: propuesta), n.º del libro]
const F: [string, string, string, string, string, number, string | null, number | null][] = [
  [PROPUESTA, 'P26-0029', '2026-12-12', 'PAPELERÍA DE EJEMPLO, S.L.', 'B00000105', 70, null, null],
  ['a0700000-0000-4000-8000-0000000e9003', 'TM260120', '2026-12-05', 'TELEFONÍA DE MUESTRA, S.A.', 'A00000102', 41.32, '15', 6],
  ['a0700000-0000-4000-8000-0000000e9004', 'SW-0120', '2026-12-02', 'SOFTWARE DE EJEMPLO, S.L.', 'B00000103', 24.79, '18', 5],
  [REPARTIDA, 'CW-260120', '2026-12-01', 'COWORKING DE EJEMPLO, S.L.', 'B00000101', 180, '18', 4],
  ['a0700000-0000-4000-8000-0000000e9005', 'TM260110', '2026-11-05', 'TELEFONÍA DE MUESTRA, S.A.', 'A00000102', 41.32, '15', 3],
  ['a0700000-0000-4000-8000-0000000e9006', 'SW-0110', '2026-11-02', 'SOFTWARE DE EJEMPLO, S.L.', 'B00000103', 24.79, '18', 2],
]
const RECIBIDAS = F.map(([id, num, fecha, prov, nif, b, g]) => ({ ...base, id, status: g ? 'aprobada' : 'en_revision', source: 'manual', doc_kind: 'invoice', invoice_number: num, invoice_date: fecha,
  issuer_name: prov, issuer_tax_id: nif, tax_base_total: b, tax_total: Math.round(b * 21) / 100, grand_total: Math.round(b * 121) / 100, created_at: `${fecha}T09:00:00Z` }))
const GUARDADAS = F.filter((x) => x[6]).map(([id, , , , , , g, n], k) => ({ id: gid(100 + k), documento_id: id, actividad_id: ACT, grupo: g, cambiado_por_nombre: 'Usuario de ejemplo', cambiado_en: '2026-12-09T09:00:00Z', numero: n,
  cobro_vence: null, cobro_fecha: null, cobro_medio: 'Cargo en cuenta', cobro_datos: null, cobro_importe: null, cobro_movimiento_id: null }))
// La repartida: 120 al grupo 18 y 60 al 13 (la base, 180), con el I.V.A. en proporción, como lo deja la base.
interface Linea { grupo_id: string; posicion: number; grupo: string; concepto: string | null; base: number; iva: number; recargo: number; retencion: number }
const LINEAS: Linea[] = GUARDADAS.flatMap((g): Linea[] => {
  const f = F.find((x) => x[0] === g.documento_id)!
  return g.documento_id === REPARTIDA
    ? [{ grupo_id: g.id, posicion: 1, grupo: '18', concepto: null, base: 120, iva: 25.2, recargo: 0, retencion: 0 }, { grupo_id: g.id, posicion: 2, grupo: '13', concepto: 'Limpieza del despacho', base: 60, iva: 12.6, recargo: 0, retencion: 0 }]
    : [{ grupo_id: g.id, posicion: 1, grupo: g.grupo ?? '', concepto: null, base: f[5], iva: Math.round(f[5] * 21) / 100, recargo: 0, retencion: 0 }]
})

async function simular(page: Page, Q: string) {
  const sim: { cuerpo: Record<string, unknown> | null } = { cuerpo: null }
  await page.route(/\/rest\/v1\/company_tax_profile\?/, async (r) => {
    if (r.request().method() !== 'GET') return r.fallback()
    const resp = await r.fetch().catch(() => null)
    const d = resp ? await resp.json().catch(() => null) : null
    const poner = (x: Record<string, unknown> | null) => ({ ...(x ?? { company_id: Q, account_id: CUENTA_A.id, chart_kind: 'pymes', account_digits: 8, tax_forms: [] }), tax_regime: 'directa_simplificada' })
    return json(r, Array.isArray(d) ? (d.length ? d.map(poner) : [poner(null)]) : poner(d))
  })
  await page.route(/\/rest\/v1\/conta_grupo_estimacion\?/, (r) => json(r, (r.request().url().includes('tipo=eq.gastos') ? GG : [['01', 'INGRESOS DE EXPLOTACIÓN', 'Ingresos de explotación', '01', false]])
    .map(([codigo, descripcion, tipo_oficial, casilla_130, no_computa]) => ({ codigo, descripcion, tipo_oficial, casilla_130, no_computa }))))
  // Las facturas son simuladas: la base no las conoce y por qué esperan tampoco (IVA1); aquí se mide la ficha sin ese aviso.
  await page.route(/\/rest\/v1\/rpc\/conta_factura_espera/, (r) => json(r, { espera: false }))
  await page.route(/\/rest\/v1\/company_activity\?/, (r) => (r.request().method() !== 'GET' ? r.fallback() : json(r, [{
    id: ACT, account_id: CUENTA_A.id, company_id: Q, kind: 'professional', iae_code: '2_774', cnae_version: '2025', cnae_code: null, description: 'Actividad de ejemplo',
    started_on: '2019-03-01', ended_on: null, is_main: true, created_at: '2026-01-01T00:00:00Z', created_by: null, erp10_number: 1, vat_regime: 'general', income_group: '01', expense_group: '03',
  }])))
  await page.route(/\/rest\/v1\/conta_erp10_libro_ingresos\?/, (r) => uno(r, [{ modo: 'libro_ingresos', actividad: '1', grupos: { '*': '01' }, cambiado_en: '2026-12-01T10:00:00Z', cambiado_por_nombre: 'Usuario de ejemplo' }]))
  await page.route(/\/rest\/v1\/supplier_invoice\?select=id%2Cstatus%2Cdoc_kind/, (r) => {
    const u = decodeURIComponent(r.request().url())
    if (u.includes('invoice_date=is.null')) return json(r, [])
    const desde = /invoice_date=gte\.(\d{4}-\d\d-\d\d)/.exec(u)?.[1] ?? '0000'
    const hasta = /invoice_date=lte\.(\d{4}-\d\d-\d\d)/.exec(u)?.[1] ?? '9999'
    return json(r, RECIBIDAS.filter((x) => x.invoice_date >= desde && x.invoice_date <= hasta))
  })
  await page.route(/\/rest\/v1\/conta_estimacion_grupo\?/, (r) => json(r, r.request().url().includes('documento=eq.recibida') ? GUARDADAS : []))
  await page.route(/\/rest\/v1\/conta_estimacion_linea\?/, (r) => {
    const u = decodeURIComponent(r.request().url())
    return json(r, LINEAS.filter((l) => u.includes(l.grupo_id)))
  })
  await page.route(/\/rest\/v1\/conta_estimacion_erp10\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/conta_estimacion_emitida\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/document_inbox\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/bank_movement\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/conta_otro_movimiento\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/conta_otro_movimiento_linea\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/rpc\/conta_estimacion_guardar_lineas$/, (r) => {
    sim.cuerpo = JSON.parse(r.request().postData() ?? '{}') as Record<string, unknown>
    return json(r, { numero: 7, grupo: '03', actividad_id: ACT, lineas: 2,
      texto: 'Guardada la factura P26-0029 con el número 7, repartida en 2 grupos: 03 OTROS CONSUMOS 50,00 € · 18 OTROS SERVICIOS EXTERIORES 20,00 €. Su total no cambia. Ya entra en el libro de gastos.' })
  })
  return sim
}

test('GRP1 · una factura repartida en varios grupos: el «+», sus líneas, «Varios grupos» en la lista y el libro por grupo', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Contabilidad de estimación, en el ordenador')
  test.setTimeout(150_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email)
  const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
  const Q = r.datos?.[0]?.id
  if (!Q) throw new Error(`La cuenta de prueba A no tiene empresa (HTTP ${r.status}).`)
  await encender(page, ['conta_nucleo'])
  const sim = await simular(page, Q)
  mkdirSync(DIR, { recursive: true })

  const rec = page.locator('[data-prueba="facturas-gastos"]')
  const lista = rec.locator('table').last()
  // La ficha entera (retención y total sin scroll) y cuántas filas de «Últimas facturas» se ven, como en el AUT1b y el REC1.
  const fichaEntera = async () => rec.getByLabel('Ficha de la factura').evaluate((fi) => {
    const caja = fi.getBoundingClientRect()
    const dentro = (sel: string) => { const x = fi.querySelector(sel)?.getBoundingClientRect(); return !!x && x.bottom <= caja.bottom + 1 && x.bottom <= window.innerHeight }
    return fi.scrollHeight <= fi.clientHeight + 1 && dentro('[data-prueba="total-factura"]') && dentro('[data-prueba="retencion-cuota"]')
  })
  const aLaVista = async () => lista.evaluate((tb) => {
    const caja = (tb.closest('.au-tabla-scroll') as HTMLElement).getBoundingClientRect()
    const fondo = Math.min(caja.bottom, window.innerHeight)
    return [...tb.querySelectorAll('tbody tr')].filter((f) => { const x = f.getBoundingClientRect(); return x.top >= caja.top && x.bottom <= fondo + 1 }).length
  })
  // El marco de Sumied (el de la pantalla aprobada): la prueba lo pone y lo comprueba antes de medir; si no está, «marco equivocado».
  const marcoDeSumied = async (donde: string) => {
    const esta = await elMarco(page).waitFor({ state: 'visible', timeout: 40_000 }).then(() => true).catch(() => false)
    expect(esta, `marco equivocado en ${donde}: no es el marco de Sumied (¿la barra de Folvy?). No se mide la ficha ni las filas.`).toBe(true)
    await expect(rec.getByLabel('Ficha de la factura'), `marco equivocado en ${donde}: la pantalla no está dentro de la ventana de Sumied`).toBeVisible()
  }
  const medir = async (que: string) => info.annotations.push({ type: 'medida', description: `${que}: ficha entera ${await fichaEntera() ? 'sí' : 'no'}, filas a la vista ${await aLaVista()}` })

  // 1 · La propuesta, repartida en dos grupos con el «+»: mientras no suman la base, lo dice y Guardar no se enciende.
  for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
    await page.setViewportSize({ width: ancho, height: alto })
    await page.goto(`/conta/estimacion/facturas-recibidas?empresa=${Q}`, { timeout: 30_000 })
    await marcoDeSumied(`«Facturas recibidas» a ${ancho}`)
    await expect(rec.locator('[data-prueba="aviso-propuesta"]')).toContainText('P26-0029', { timeout: 40_000 })
    const guardar = rec.locator('[data-prueba="aviso-propuesta"]').getByRole('button', { name: 'Guardar' })
    await expect(rec.getByRole('combobox', { name: 'Grupo de gastos' })).toHaveValue('03')
    // Con una línea, la factura entera (como siempre): un solo «+», sin «×».
    await expect(rec.getByRole('button', { name: 'Quitar la línea 2' })).toHaveCount(0)
    await rec.getByRole('button', { name: 'Repartir en otro grupo' }).click()
    await expect(rec.getByRole('textbox', { name: 'Importe de la línea 1' })).toHaveValue('70,00')
    await expect(rec.locator('[data-prueba="reparto"]')).toContainText('Pon el grupo y el importe de cada línea')
    await expect(guardar).toBeDisabled()
    await rec.getByRole('combobox', { name: 'Grupo de gastos de la línea 2' }).selectOption('18')
    await rec.getByRole('textbox', { name: 'Importe de la línea 2' }).fill('20,00')
    await expect(rec.locator('[data-prueba="reparto"]')).toContainText('Las líneas suman 90,00 € y la base es 70,00 €: sobran 20,00 € por repartir.')
    await expect(guardar).toBeDisabled()
    await rec.getByRole('textbox', { name: 'Importe de la línea 1' }).fill('50,00')
    await rec.getByRole('textbox', { name: 'Concepto de la línea 2' }).fill('Encuadernación')
    await expect(rec.locator('[data-prueba="reparto"]')).toContainText('Repartida en 2 grupos: suman 70,00 €, la base.')
    await expect(guardar).toBeEnabled()
    expect(await fichaEntera(), `a ${ancho}, con dos líneas, la ficha se ve entera: retención y total sin scroll`).toBe(true)
    if (ancho === 1366) expect(await aLaVista(), 'a 1366, con dos líneas, «Últimas facturas» enseña al menos 4 filas').toBeGreaterThanOrEqual(4)
    else expect(await aLaVista(), 'a 1920, todas las filas de la lista a la vista').toBe(await lista.locator('tbody tr').count())
    await medir(`1_dos-lineas-${ancho}`)
    await page.screenshot({ path: `${DIR}/1_dos-lineas-${ancho}.png` })
  }
  await page.setViewportSize({ width: 1366, height: 768 })

  // 2 · Guardar manda las dos líneas y confirma con la frase de la base.
  await rec.locator('[data-prueba="aviso-propuesta"]').getByRole('button', { name: 'Guardar' }).click()
  await expect(rec.getByRole('status')).toContainText('repartida en 2 grupos: 03 OTROS CONSUMOS 50,00 € · 18 OTROS SERVICIOS EXTERIORES 20,00 €')
  expect(sim.cuerpo?.p_lineas).toEqual([{ grupo: '03', concepto: null, importe: '50.00' }, { grupo: '18', concepto: 'Encuadernación', importe: '20.00' }])
  expect(sim.cuerpo?.p_documento_id).toBe(PROPUESTA)
  await medir('2_guardada-1366')
  await page.screenshot({ path: `${DIR}/2_guardada-1366.png` })

  // 3 · La repartida en la lista: «Varios grupos», con cada grupo al pasar el ratón; abierta, sus dos líneas.
  for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
    await page.setViewportSize({ width: ancho, height: alto })
    await marcoDeSumied(`la repartida a ${ancho}`)
    const fila = lista.locator('tr', { hasText: 'CW-260120' })
    await expect(fila.locator('[data-prueba="varios-grupos"]')).toHaveText('Varios grupos')
    await expect(fila.locator('[data-prueba="varios-grupos"]')).toHaveAttribute('title', '18 OTROS SERVICIOS EXTERIORES: 120,00 €\n13 REPARACIONES Y CONSERVACIÓN: 60,00 €')
    await fila.click()
    await expect(rec.getByRole('combobox', { name: 'Grupo de gastos', exact: true })).toHaveValue('18')
    await expect(rec.getByRole('combobox', { name: 'Grupo de gastos de la línea 2' })).toHaveValue('13')
    await expect(rec.getByRole('textbox', { name: 'Importe de la línea 2' })).toHaveValue('60,00')
    await expect(rec.getByRole('textbox', { name: 'Concepto de la línea 2' })).toHaveValue('Limpieza del despacho')
    await expect(rec.getByText(/está en el libro de gastos, repartida en 2 grupos/)).toBeVisible()
    await expect(rec.locator('[data-prueba="total-factura"]')).toHaveText('217,80')
    expect(await fichaEntera(), `a ${ancho}, la repartida guardada se ve entera`).toBe(true)
    if (ancho === 1366) expect(await aLaVista(), 'a 1366, «Últimas facturas» enseña al menos 4 filas').toBeGreaterThanOrEqual(4)
    await medir(`3_repartida-${ancho}`)
    await page.screenshot({ path: `${DIR}/3_repartida-${ancho}.png` })
  }
  await page.setViewportSize({ width: 1366, height: 768 })

  // 4 · El libro de gastos la reparte por grupo: dos filas con su parte, que suman el total de la factura.
  await page.goto(`/conta/estimacion/libro-gastos?empresa=${Q}`, { timeout: 30_000 })
  const libro = page.locator('[data-prueba="libro-gastos"]')
  // Las facturas son de 2026: el libro se abre en el año en curso.
  await page.getByRole('spinbutton', { name: 'Año' }).fill('2026')
  await page.getByRole('group', { name: 'Trimestre' }).getByRole('button', { name: '4T' }).click()
  await expect(libro.locator('table.au-libro tbody tr', { hasText: 'CW-260120' })).toHaveCount(2, { timeout: 40_000 })
  const partes = libro.locator('table.au-libro tbody tr', { hasText: 'CW-260120' })
  await expect(partes.nth(0)).toContainText('/1')
  await expect(partes.nth(0)).toContainText('120,00')
  await expect(partes.nth(0)).toContainText('145,20')
  await expect(partes.nth(1)).toContainText('/2')
  await expect(partes.nth(1)).toContainText('60,00')
  await expect(partes.nth(1)).toContainText('72,60')
  await expect(libro.getByLabel('Totales por grupo')).toContainText('13 · REPARACIONES Y CONSERVACIÓN')
  await page.screenshot({ path: `${DIR}/4_libro-gastos-repartida-1366.png` })
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.screenshot({ path: `${DIR}/4_libro-gastos-repartida-1920.png` })
  console.log(info.annotations.filter((x) => x.type === 'medida').map((x) => `MEDIDA ${x.description}`).join('\n'))

  expect(errores, 'sin errores de la página').toEqual([])
})
