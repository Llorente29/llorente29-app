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
//   · «Traer de ERP10»: primero lo que entraría (ensayo, con las actividades atadas por epígrafe y la que no se ata), después
//     «Traer N», con la frase de la base (regla 8);
//   · en el MARCO DE SUMIED (la prueba lo pone y lo comprueba; si no está, «marco equivocado»): a 1366 la ficha se ve entera
//     y la lista enseña 4 filas o más; a 1920, la ficha entera y todas las filas. Con la barra de Folvy no se miden filas;
//   · lo traído de ERP10 lleva su número de allí al lado del de Sumied («ERP10 1», «Traído de ERP10 · n.º 1»);
//   · en «Otros gastos», lo traído dice «Traído de ERP10»;
//   · AUT2: una sola pantalla. La lista de antes y el enlace a una factura abren la del libro; «Corregir los datos» cambia lo
//     mal leído sin cuentas ni asiento y vuelve a ella; el menú solo tiene una «Facturas recibidas».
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
  { ...base, id: 'a0700000-0000-4000-8000-0000000e1004', status: 'aprobada', source: 'manual', doc_kind: 'invoice', invoice_number: 'TM-1031', invoice_date: '2026-10-31', issuer_name: 'TELEFONÍA DE MUESTRA, S.A.', issuer_tax_id: 'A00000102', tax_base_total: 41.32, tax_total: 8.68, grand_total: 50, created_at: '2026-11-03T09:00:00Z', approved_at: '2026-11-03T09:30:00Z', inbox_id: null },
  { ...base, id: 'a0700000-0000-4000-8000-0000000e1005', status: 'aprobada', source: 'manual', doc_kind: 'invoice', invoice_number: 'P-0507', invoice_date: '2026-10-12', issuer_name: 'PAPELERÍA DE EJEMPLO, S.L.', issuer_tax_id: 'B00000055', tax_base_total: 55, tax_total: 11.55, grand_total: 66.55, created_at: '2026-10-14T09:00:00Z', approved_at: '2026-10-14T09:30:00Z', inbox_id: null },
  { ...base, id: EXTRACTO, status: 'en_revision', source: 'ocr', doc_kind: 'invoice', invoice_number: null, invoice_date: '2026-11-02', issuer_name: 'BANCO DE EJEMPLO', issuer_tax_id: null, tax_base_total: 0, tax_total: 0, grand_total: 212.4, created_at: '2026-12-13T12:11:00Z', approved_at: null, inbox_id: 'a0700000-0000-4000-8000-0000000eb002' },
]

async function simular(page: Page, Q: string) {
  const guardar: { cuerpo: Record<string, unknown> | null; corregido: Record<string, unknown> | null; erp10: unknown[] } = { cuerpo: null, corregido: null, erp10: [] }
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
  await page.route(/\/rest\/v1\/supplier_invoice\?select=id%2Cstatus%2Cdoc_kind/, (r) => json(r, decodeURIComponent(r.request().url()).includes('invoice_date=is.null') ? [] : RECIBIDAS))
  await page.route(/\/rest\/v1\/conta_estimacion_grupo\?/, (r) => json(r, r.request().url().includes('documento=eq.recibida') ? [{
    documento_id: TRAIDA, actividad_id: ACT, grupo: '18', cambiado_por_nombre: 'Usuario de ejemplo', cambiado_en: '2026-12-13T12:00:00Z', numero: 1,
    cobro_vence: null, cobro_fecha: '2026-10-05', cobro_medio: null, cobro_datos: 'Pagada en ERP10', cobro_importe: 64.59, cobro_movimiento_id: null,
  }] : []))
  await page.route(/\/rest\/v1\/conta_estimacion_erp10\?/, (r) => json(r, r.request().url().includes('tipo=eq.otro_gasto')
    ? [{ documento_id: OTRO, ejercicio: 2026, actividad: 1, numero: 1 }] : [{ documento_id: TRAIDA, ejercicio: 2026, actividad: 1, numero: 1 }]))
  // AUT2 · Lo que llegó y aún no es factura se cuenta con HEAD: dos.
  await page.route(/\/rest\/v1\/document_inbox\?/, (r) => (r.request().method() === 'HEAD'
    ? r.fulfill({ status: 200, headers: { 'content-range': '*/2', 'access-control-expose-headers': 'content-range' } }) : json(r, r.request().url().includes('status=eq.no_es_factura')
    ? [{ id: 'a0700000-0000-4000-8000-0000000eb009', file_name: 'extracto-tarjeta-noviembre.pdf', created_at: '2026-12-13T12:12:00Z', reason: 'No he leído número, total ni bases: no parece una factura.' }]
    : [{ id: 'a0700000-0000-4000-8000-0000000eb001', file_name: 'factura-servicios-noviembre.pdf' }, { id: 'a0700000-0000-4000-8000-0000000eb002', file_name: 'movimientos-banco.pdf' }])))
  // AUT2 · De quién es la factura del enlace, y su ficha para corregirla.
  await page.route(/\/rest\/v1\/supplier_invoice\?select=company_id/, (r) => uno(r, [{ company_id: Q, invoice_date: '2026-11-20', created_at: '2026-12-13T12:10:00Z' }]))
  await page.route(/\/rest\/v1\/rpc\/conta_factura_para_revisar$/, (r) => json(r, {
    id: DEL_PDF, account_id: CUENTA_A.id, company_id: Q, estado: 'en_revision', numero: 'SV-1120', fecha: '2026-11-20', vence: null, clase: 'invoice', base: 53.38, cuota: 11.21, recargo: 0, retencion: 0, total: 64.59,
    canal: 'subida', confianza: 'probable', lectura: null, no_repetida: false, tipos: [{ tipo: 21, base: 53.38, cuota: 11.21, recargo: null }], lineas: [], proveedor: null,
    propuesto: { nombre: 'SERVICIOS DE EJEMPLO, S.L.', nif: 'B00000901' }, llegada: null, papel: null, recepcion: null, asiento: null,
  }))
  await page.route(/\/rest\/v1\/rpc\/conta_recibida_guardar$/, (r) => {
    guardar.corregido = JSON.parse(r.request().postData() ?? '{}') as Record<string, unknown>
    return json(r, { guardado: ['Número: SV-1121'], texto: 'Guardado: número SV-1121.', asiento_quitado: false })
  })
  await page.route(/\/rest\/v1\/bank_movement\?/, (r) => json(r, [
    { id: 'a0700000-0000-4000-8000-0000000eaa01', op_date: '2026-11-22', amount: -64.59, clean_concept: 'SERVICIOS DE EJEMPLO', bank_concept: 'RECIBO SERVICIOS DE EJEMPLO', counterparty: null, card_id: null, common_code: '03', status: 'pendiente' },
    { id: 'a0700000-0000-4000-8000-0000000eaa02', op_date: '2026-10-05', amount: -64.59, clean_concept: 'SERVICIOS DE EJEMPLO', bank_concept: 'RECIBO SERVICIOS DE EJEMPLO', counterparty: null, card_id: null, common_code: '03', status: 'pendiente' },
  ]))
  // GRP1 · Guardar va con sus líneas (conta_estimacion_guardar_lineas); una línea, como siempre.
  await page.route(/\/rest\/v1\/conta_estimacion_linea\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/rpc\/conta_estimacion_guardar_lineas$/, (r) => {
    guardar.cuerpo = JSON.parse(r.request().postData() ?? '{}') as Record<string, unknown>
    return json(r, { numero: 2, grupo: '18', actividad_id: ACT, lineas: 1, texto: 'Guardada la factura SV-1120 con el número 2: grupo 18 OTROS SERVICIOS EXTERIORES, pagada el 22/11/2026. Ya entra en el libro de gastos.' })
  })
  await page.route(/\/functions\/v1\/conta-erp10-leer/, (r) => {
    const b = JSON.parse(r.request().postData() ?? '{}') as { accion: string; ensayo: boolean }
    // Solo «Traer de ERP10» (acción estimacion); lo que pida otra pieza de la pantalla sigue su camino.
    if (b.accion !== 'estimacion') return r.fallback()
    guardar.erp10.push(b)
    // GRP1 · Las repartidas en varios grupos entran (con todas sus líneas): la base dice cuántas.
    const comun = { ok: true, ejercicio: null, porEjercicio: [
        { ejercicio: 2026, recibidas: { nuevas: 2, casadas: 1, ya: 0, no_entran: 0, sin_actividad: 1 }, otros: { nuevos: 2, casados: 0, ya: 0, no_entran: 0, sin_actividad: 0 } },
        { ejercicio: 2025, recibidas: { nuevas: 1, casadas: 0, ya: 0, no_entran: 0, sin_actividad: 0 }, otros: { nuevos: 0, casados: 0, ya: 0, no_entran: 0, sin_actividad: 0 } },
        // Un histórico largo (22/12): con tantos ejercicios, «Traer N» quedaba fuera de la pantalla.
        ...[2024, 2023, 2022, 2021, 2020, 2019, 2018].map((ejercicio) => ({ ejercicio, recibidas: { nuevas: 0, casadas: 0, ya: 12, no_entran: 0, sin_actividad: 0 }, otros: { nuevos: 0, casados: 0, ya: 3, no_entran: 0, sin_actividad: 0 } })),
      ], recibidas: { nuevas: 3, casadas: 1, ya: 0, no_entran: 1, proveedores_nuevos: 2, repartidas: 1 }, otros: { nuevos: 2, ya: 0, casados: 0, renumerados: 0, no_entran: 0, repartidos: 0 },
      actividades: { atadas: 2, numeradas: 2, documentos_sin_atar: 1 },
      actividadesAtadas: [
        { numero: 1, atada: true, texto: 'Actividad 1 de ERP10 (epígrafe 799, ACTIVIDAD DE EJEMPLO) → 799 Actividad de ejemplo.' },
        { numero: 2, atada: true, texto: 'Actividad 2 de ERP10 (epígrafe 722, TRANSPORTE DE EJEMPLO) → 722 Transporte de ejemplo.' },
        { numero: 3, atada: false, texto: 'Actividad 3 de ERP10 (epígrafe 659): no se ata porque ninguna actividad viva de Sumied tiene el epígrafe 659; lo suyo no se trae.' },
      ],
      avisos: ['Actividad 3 de ERP10: 1 documento no entra porque esa actividad no está atada a ninguna de Sumied.',
        ...Array.from({ length: 14 }, (_, i) => `Recibida n.º ${i + 2} del 2026 (actividad 1): en los libros de Sumied lleva el número ${i + 40} (el ${i + 2} ya lo tiene otra de ese año); se ven los dos juntos.`)] }
    return json(r, b.ensayo ? { ...comun, ensayo: true, texto: 'Entrarían 4 facturas recibidas (1 ya estaba en Sumied: se guardan con lo de ERP10, sin duplicar) y 2 otros gastos. No entran: 1 (abajo, por qué).' }
      : { ...comun, ensayo: false, texto: 'Traídas 4 facturas recibidas (1 ya estaba en Sumied: guardadas con lo de ERP10, sin duplicar) y 2 otros gastos. No entran: 1 (abajo, por qué).' })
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


  const rec = page.locator('[data-prueba="facturas-gastos"]')
  const lista = rec.locator('table').last()
  // La ficha entera (retención y total sin scroll) y cuántas filas de «Últimas facturas» se ven, como en el AUT1b.
  const fichaEntera = async () => rec.getByLabel('Ficha de la factura').evaluate((fi) => {
    const caja = fi.getBoundingClientRect()
    const dentro = (sel: string) => { const r = fi.querySelector(sel)?.getBoundingClientRect(); return !!r && r.bottom <= caja.bottom + 1 && r.bottom <= window.innerHeight }
    return fi.scrollHeight <= fi.clientHeight + 1 && dentro('[data-prueba="total-factura"]') && dentro('[data-prueba="retencion-cuota"]')
  })
  const aLaVista = async () => lista.evaluate((tb) => {
    const caja = (tb.closest('.au-tabla-scroll') as HTMLElement).getBoundingClientRect()
    const fondo = Math.min(caja.bottom, window.innerHeight)
    return [...tb.querySelectorAll('tbody tr')].filter((f) => { const r = f.getBoundingClientRect(); return r.top >= caja.top && r.bottom <= fondo + 1 }).length
  })
  // El marco de Sumied (el de la pantalla aprobada y el que ve el despacho): el núcleo, con su cinta y su ventana. La prueba lo
  // pone ella (interruptor conta_nucleo, aspecto nuevo en el perfil, en el navegador y en la dirección) y lo comprueba antes de
  // medir nada: si no está, falla diciendo «marco equivocado», no «3 filas». Sin el núcleo se pinta el marco de siempre (la
  // barra de Folvy), y ahí no se miden filas.
  const marcoDeSumied = async (donde: string) => {
    const cinta = page.getByRole('tablist', { name: 'La cinta' })
    const esta = await cinta.waitFor({ state: 'visible', timeout: 40_000 }).then(() => true).catch(() => false)
    expect(esta, `marco equivocado en ${donde}: no es el marco de Sumied (sin la cinta de arriba; ¿la barra de Folvy?). No se mide la ficha ni las filas.`).toBe(true)
    await expect(rec.getByLabel('Ficha de la factura'), `marco equivocado en ${donde}: la pantalla no está dentro de la ventana de Sumied`).toBeVisible()
  }
  // Lo medido en cada captura, para el informe (no para la prueba): ficha entera y filas a la vista.
  const medir = async (que: string) => info.annotations.push({ type: 'medida', description: `${que}: ficha entera ${await fichaEntera() ? 'sí' : 'no'}, filas a la vista ${await aLaVista()}` })

  // 1 · «Facturas recibidas» con «De dónde» (los tres orígenes) y la leída del PDF abierta: propuesta con lo leído, el grupo
  //     de su proveedor (18, el de la traída) y el pago casado con su cargo. Encima de la lista, lo que no es factura.
  for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
    await page.setViewportSize({ width: ancho, height: alto })
    await page.goto(`/conta/estimacion/facturas-recibidas?empresa=${Q}&aspecto=nuevo`, { timeout: 30_000 })
    await marcoDeSumied(`«Facturas recibidas» a ${ancho}`)
    const aviso = rec.locator('[data-prueba="aviso-propuesta"]')
    await expect(aviso).toContainText('leída del PDF factura-servicios-noviembre.pdf', { timeout: 40_000 })
    await expect(aviso).toContainText('Grupo: el de sus últimas facturas.')
    await expect(aviso.getByRole('button', { name: 'Corregir los datos' })).toBeVisible()
    await expect(rec.getByRole('combobox', { name: 'Grupo de gastos' })).toHaveValue('18')
    await expect(rec.getByRole('textbox', { name: 'Datos del pago' })).toHaveValue('Cargo del banco del 22/11/2026: SERVICIOS DE EJEMPLO')
    await expect(rec.getByRole('combobox', { name: 'Medio de pago' })).toHaveValue('Domiciliación')
    await expect(lista.locator('tr', { hasText: 'SV-1120' }).getByTitle('Leída del PDF: factura-servicios-noviembre.pdf')).toHaveText('PDF')
    await expect(lista.locator('tr', { hasText: 'SV-0904' }).getByTitle('Traída de ERP10: n.º 1 del 2026, actividad 1')).toHaveText('ERP10 1')
    await expect(lista.locator('tr', { hasText: 'SV-0904' })).toContainText('Guardada')
    await expect(lista.locator('tr', { hasText: 'TM-1031' }).getByTitle('De Compras')).toHaveText('Compras')
    await expect(lista.locator('tr', { hasText: 'BANCO DE EJEMPLO' })).toContainText('¿Factura?')
    await expect(rec.locator('[data-prueba="no-son-facturas"]')).toHaveText('3 sin factura · Ver')
    await expect(rec.locator('[data-prueba="no-son-facturas"]')).toHaveAttribute('title', /extracto-tarjeta-noviembre\.pdf/)
    await expect(rec.locator('[data-prueba="no-son-facturas"]')).toHaveAttribute('title', /Por aclarar: 2\./)
    expect(await rec.getByRole('group', { name: 'Qué facturas' }).evaluate((g) => g.scrollWidth <= g.clientWidth + 1), `a ${ancho}, «Propuestas por Sumied» se ve entera`).toBe(true)
    await expect(rec.getByRole('button', { name: 'Subir factura' })).toBeVisible()
    expect(await fichaEntera(), `a ${ancho}, la ficha se ve entera: retención y total sin scroll`).toBe(true)
    if (ancho === 1366) expect(await aLaVista(), 'a 1366, «Últimas facturas» enseña al menos 4 filas').toBeGreaterThanOrEqual(4)
    else expect(await aLaVista(), 'a 1920, todas las filas de la lista a la vista').toBe(await lista.locator('tbody tr').count())
    await medir(`1_recibidas-de-donde-${ancho}`)
    await page.screenshot({ path: `${DIR}/1_recibidas-de-donde-${ancho}.png` })
    if (ancho === 1366) await rec.locator('.au-in-lista').screenshot({ path: `${DIR}/1b_aviso-no-son-facturas-1366.png` })
  }
  await page.setViewportSize({ width: 1366, height: 768 })

  // 2 · «Marcar todas» deja fuera lo que quizá no es una factura (a mano sí se puede marcar: tiene su casilla). Se cuenta con
  //     las propuestas que haya en la lista (regla 31): tras «Marcar todas», la fila «¿Factura?» sin marcar y todas las demás
  //     casillas marcadas; el botón dice tantas como ha marcado.
  const conCasilla = await lista.getByRole('checkbox').count()
  const dudosas = await lista.locator('tr', { hasText: '¿Factura?' }).getByRole('checkbox').count()
  expect(dudosas, 'la fila del papel sin número ni N.I.F. tiene su casilla (se puede marcar a mano)').toBe(1)
  await rec.getByRole('button', { name: 'Marcar todas las propuestas' }).click()
  await expect(rec.getByRole('button', { name: 'Desmarcar todas' })).toBeVisible()
  await expect(lista.locator('tr', { hasText: 'BANCO DE EJEMPLO' }).getByRole('checkbox')).not.toBeChecked()
  await expect(lista.locator('tr', { hasText: 'SV-1120' }).getByRole('checkbox')).toBeChecked()
  const marcadas = conCasilla - dudosas
  await expect(lista.getByRole('checkbox', { checked: true }), 'todas las propuestas marcadas menos la «¿Factura?»').toHaveCount(marcadas)
  await expect(rec.getByRole('button', { name: `Guardar ${marcadas} ${marcadas === 1 ? 'marcada' : 'marcadas'}` })).toBeVisible()
  await rec.getByRole('button', { name: 'Desmarcar todas' }).click()
  await expect(lista.getByRole('checkbox', { checked: true })).toHaveCount(0)

  // 3 · Guardar la leída del PDF: va con su grupo y su cargo del banco, y confirma con la frase de la base.
  await rec.locator('[data-prueba="aviso-propuesta"]').getByRole('button', { name: 'Guardar' }).click()
  await expect(rec.getByRole('status')).toContainText('Guardada la factura SV-1120 con el número 2')
  expect(sim.cuerpo?.p_lineas).toEqual([{ grupo: '18', concepto: null, importe: '53.38' }])
  expect((sim.cuerpo?.p_cobro as { movimiento?: string } | undefined)?.movimiento).toBe('a0700000-0000-4000-8000-0000000eaa01')

  // 4 · El papel sin número ni N.I.F.: «¿Es una factura?», con el camino a Documentos, a los dos anchos.
  for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
    await page.setViewportSize({ width: ancho, height: alto })
    await marcoDeSumied(`«¿Es una factura?» a ${ancho}`)
    await lista.locator('tr', { hasText: 'BANCO DE EJEMPLO' }).click()
    await expect(rec.locator('[data-prueba="aviso-no-factura"]')).toContainText('no trae número de factura ni N.I.F. de quien la emite')
    await medir(`2_quiza-no-es-factura-${ancho}`)
    await page.screenshot({ path: `${DIR}/2_quiza-no-es-factura-${ancho}.png` })
  }
  await page.setViewportSize({ width: 1366, height: 768 })

  // 5 · La traída de ERP10: guardada, con su número de allí.
  await lista.locator('tr', { hasText: 'SV-0904' }).click()
  await expect(rec.locator('[data-prueba="traida-erp10"]')).toContainText('Traída de ERP10 (n.º 1 del 2026, actividad 1)')

  // 6 · Con la SV-1120 abierta (la ficha del paso 1, que ya se vio entera), Traer de ERP10: primero lo que entraría (las actividades atadas por epígrafe, y la que no, dicha), después «Traer 6».
  await lista.locator('tr', { hasText: 'SV-1120' }).click()
  await expect(rec.locator('[data-prueba="aviso-propuesta"]')).toContainText('leída del PDF factura-servicios-noviembre.pdf')
  await rec.getByRole('button', { name: 'Traer de ERP10' }).click()
  const caja = rec.locator('[data-prueba="traer-erp10"]')
  await expect(caja).toContainText('todo el histórico')
  await expect(caja).toContainText('Primero miro qué entraría')
  await caja.getByRole('button', { name: 'Mirar qué entraría' }).click()
  await expect(caja).toContainText('Entrarían 4 facturas recibidas')
  await expect(caja.getByLabel('Actividades de ERP10')).toContainText('Actividad 2 de ERP10 (epígrafe 722, TRANSPORTE DE EJEMPLO) → 722 Transporte de ejemplo.')
  await expect(caja.getByLabel('Actividades de ERP10')).toContainText('no se ata porque ninguna actividad viva de Sumied tiene el epígrafe 659')
  await expect(caja).toContainText('Actividad 3 de ERP10: 1 documento no entra')
  await expect(caja).toContainText('De ello, 1 factura va repartida en varios grupos, con todas sus líneas.')
  await expect(caja.getByLabel('Por ejercicio')).toContainText('2026')
  await expect(caja.getByLabel('Por ejercicio')).not.toContainText('Esperan')
  expect(sim.erp10).toEqual([{ company_id: Q, accion: 'estimacion', ensayo: true }])
  expect(await fichaEntera(), 'con «Traer de ERP10» abierto, la ficha sigue entera').toBe(true)
  await medir('3_traer-mirar-1366')
  await page.screenshot({ path: `${DIR}/3_traer-mirar-1366.png` })
  // 22/12 · El botón, entero en la pantalla y sin nada encima (nueve ejercicios y quince avisos), también en una ventana baja y maximizada.
  for (const [ancho, alto] of [[1366, 768], [1366, 600], [1920, 1080]] as const) {
    await page.setViewportSize({ width: ancho, height: alto })
    const aLaVistaEntero = await caja.getByRole('button', { name: 'Traer 6' }).evaluate((b) => {
      const r = b.getBoundingClientRect()
      return r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth && b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
    })
    expect(aLaVistaEntero, `a ${ancho}×${alto}, «Traer 6» se ve entero y se puede pulsar`).toBe(true)
  }
  await expect(caja.getByText('Recibida n.º 15 del 2026')).toHaveCount(1)
  // Esc la cierra también después de mirar (el botón pulsado se apagó mientras miraba); se abre otra vez y se mira de nuevo.
  await page.keyboard.press('Escape')
  await expect(caja).toHaveCount(0)
  await rec.getByRole('button', { name: 'Traer de ERP10' }).click()
  await caja.getByRole('button', { name: 'Mirar qué entraría' }).click()
  await expect(caja).toContainText('Entrarían 4 facturas recibidas')
  await page.setViewportSize({ width: 1920, height: 1080 })
  await medir('3_traer-mirar-1920')
  await page.screenshot({ path: `${DIR}/3_traer-mirar-1920.png` })
  await page.setViewportSize({ width: 1366, height: 768 })
  await caja.getByRole('button', { name: 'Traer 6' }).click()
  await expect(rec.getByRole('status')).toContainText('Traídas 4 facturas recibidas')
  expect((sim.erp10.at(-1) as { ensayo: boolean }).ensayo).toBe(false)
  await medir('4_traer-hecho-1366')
  await page.screenshot({ path: `${DIR}/4_traer-hecho-1366.png` })
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.screenshot({ path: `${DIR}/4_traer-hecho-1920.png` })
  await page.setViewportSize({ width: 1366, height: 768 })

  // 7 · En «Otros gastos», lo traído lo dice.
  await page.goto(`/conta/estimacion/otros-gastos?empresa=${Q}&aspecto=nuevo`, { timeout: 30_000 })
  const og = page.locator('[data-prueba="otros-gasto"]')
  await expect(og.getByLabel('Últimos gastos')).toContainText('Traído de ERP10 · n.º 1', { timeout: 40_000 })
  await page.screenshot({ path: `${DIR}/5_otros-gastos-traido-1366.png` })

  // 8 · AUT2 · Una sola pantalla: la lista de antes y el enlace a una factura abren la del libro.
  await page.goto(`/conta/documentos?ver=por-revisar&empresa=${Q}&aspecto=nuevo`, { timeout: 30_000 })
  await expect(page).toHaveURL(/\/conta\/estimacion\/facturas-recibidas\?ver=propuestas/, { timeout: 40_000 })
  await expect(lista.locator('tr', { hasText: 'SV-1120' })).toBeVisible({ timeout: 40_000 })
  await expect(lista.locator('tr', { hasText: 'SV-0904' }), 'solo lo que falta por guardar').toHaveCount(0)
  await page.goto(`/conta/documentos/recibidas/${DEL_PDF}?ver=por-revisar&empresa=${Q}&aspecto=nuevo`, { timeout: 30_000 })
  await expect(page).toHaveURL(new RegExp(`/conta/estimacion/facturas-recibidas\\?factura=${DEL_PDF}`), { timeout: 40_000 })
  await expect(rec.locator('[data-prueba="aviso-propuesta"]')).toContainText('factura-servicios-noviembre.pdf', { timeout: 40_000 })

  // 9 · «Corregir los datos»: sin cuenta de gasto ni asiento; guarda y vuelve al libro diciéndolo.
  await rec.locator('[data-prueba="aviso-propuesta"]').getByRole('button', { name: 'Corregir los datos' }).click()
  const corregir = page.locator('[data-prueba="corregir-recibida"]')
  await expect(corregir.getByRole('button', { name: 'Guardar los cambios' })).toBeDisabled({ timeout: 40_000 })
  await expect(corregir).not.toContainText(/asiento|Cuenta de gasto/i)
  await page.screenshot({ path: `${DIR}/6_corregir-los-datos-1366.png` })
  await corregir.getByRole('textbox', { name: 'Nº de factura' }).fill('SV-1121')
  await corregir.getByRole('button', { name: 'Guardar los cambios' }).click()
  await expect(rec.getByRole('status')).toContainText('Ya puedes guardarla en el libro.', { timeout: 40_000 })
  expect(sim.corregido?.p_invoice).toBe(DEL_PDF)
  expect(sim.corregido?.p_cambios).toEqual({ numero: 'SV-1121' })
  console.log(info.annotations.filter((x) => x.type === 'medida').map((x) => `MEDIDA ${x.description}`).join('\n'))

  expect(errores, 'sin errores de la página').toEqual([])
})
