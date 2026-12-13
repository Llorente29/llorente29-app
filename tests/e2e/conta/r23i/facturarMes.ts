// tests/e2e/conta/r23i/facturarMes.ts
//
// R23i · Lo que necesita «Facturar el mes» para pintarse en el paso 4 con «Facturar con Sumied» encendido: lo de la e2e del
// R22/R23 (tests/e2e/conta/r23/emitir.spec.ts, `simular`), tal cual, y la numeración de Sumied encendida. No es una prueba:
// solo simula la base y Cegid (page.route), con datos inventados (T11).
import { expect, type Page, type Route } from '@playwright/test'

export type Fila = Record<string, unknown>
export const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '*/*' }, body: JSON.stringify(cuerpo) })
export const objeto = (r: Route, x: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(x) })
const MES = '2026-11'
const LARGO = 'GESTION LABORAL Y FISCAL MENSUAL DE LA EMPRESA DE PRUEBA'
const LABORAL_PARTE = 'GESTION LABORAL TRABAJADOR UNO Y TRABAJADORA DOS'
const LABORAL_NO_PARTE = 'GESTION LABORAL TRABAJADOR TRES Y TRABAJADORA CUATRO'
const TRAMITE = 'OTROS TRAMITES CONSTITUCION SOCIEDAD'

/** F3 · Con «Facturar con Sumied», la pantalla abre en «1 Lo cobrado»: revisar, emitir, comprobar y enviar están en «3 Revisar y emitir». */
export async function alPaso3(page: Page) {
  await page.locator('[data-prueba="f3-paso-3"]').click({ timeout: 40_000 })
}
/** F3 · Lo que antes era «Paso N de 5»: dentro de «3 Revisar y emitir», el paso N de siempre es el activo. */
export async function pasoActivo(page: Page, n: number) {
  await alPaso3(page)
  await expect(page.locator(`[data-prueba="paso-${n}"]`)).toHaveAttribute('data-activo', 'si', { timeout: 30_000 })
}

/** F3b-2 · `mes`: el mes de los cobros (por defecto, noviembre de 2026, como siempre; diciembre para el paso 3 nuevo). */
export async function simularFacturarMes(page: Page, Q: string, mes = MES) {
  await simular(page, Q, false, false, false, mes)
  await page.route(/\/rest\/v1\/rpc\/conta_numeracion_sumied/, (r) => objeto(r, { encendido: true, desde: '2026-11-28', quien: 'Admin Norte', cuando: '2026-11-28T10:00:00Z', ejercicio: 2026,
    cegid_leido_at: '2026-11-28T10:00:00Z',
    series: [{ serie: '1', ultimo_cegid: 2749, ultimo_sumied: 2753, siguiente: 2754, siguiente_texto: '2026/1/2754', con_formato: true, cegid_por_delante: false }] }))
}

async function simular(page: Page, Q: string, laboral = false, tramite = false, dos = false, mes = MES) {
  await page.route(/\/rest\/v1\/company\?/, async (r) => {
    if (r.request().method() !== 'GET') return r.continue()
    const resp = await r.fetch().catch(() => null)
    if (!resp) return
    let cuerpo: unknown = await resp.json().catch(() => null)
    const cambiar = (x: Fila) => {
      if (String(x.id) !== Q) return x
      const y: Fila = { ...x, sector: 'gestoria', is_hospitality: false, tax_id: 'B00000000', fiscal_street: 'Calle Inventada 1', fiscal_postal_code: '28000', fiscal_city: 'Madrid', email: 'gestoria@ejemplo.test' }
      for (const k of ['legal_name', 'trade_name', 'name', 'nombre', 'commercial_name']) if (k in y) y[k] = 'Gestoría de Prueba Norte, S.L.'
      return y
    }
    cuerpo = Array.isArray(cuerpo) ? cuerpo.map((x) => cambiar(x as Fila)) : cuerpo && typeof cuerpo === 'object' ? cambiar(cuerpo as Fila) : cuerpo
    return r.fulfill({ response: resp, body: JSON.stringify(cuerpo) })
  })
  // Cinco cobros de cuatro clientes, ya mandados a Cegid: 101 (121,00), 102 (dos de 60,50), 103 (145,20) y 104 (242,00).
  // R22d · Con `laboral`, la 103 lleva además dos líneas de laboral con dos trabajadores cada una: 40,00 de base (se
  // parte en 20,00 + 20,00) y 25,01 (no se reparte justo: no se parte).
  const deQuien: [string, number, number, string, string?][] = [['1', 101, 121, 'GESTION MENSUAL'], ['2', 102, 60.5, 'GESTION MENSUAL'], ['3', 102, 60.5, LARGO], ['4', 103, 145.2, 'GESTION MENSUAL'], ['5', 104, 242, 'GESTION MENSUAL'],
    ...(laboral ? [['6', 103, 48.4, LABORAL_PARTE, '0008'], ['7', 103, 30.26, LABORAL_NO_PARTE, '0008']] as [string, number, number, string, string][] : []),
    // R22e · Con `tramite`, la 105: un trámite de 1.000,00 € de «Otros trámites» (puede llevar suplidos).
    ...(tramite ? [['8', 105, 1000, TRAMITE, '0039']] as [string, number, number, string, string][] : []),
    // R22f · Con `dos`, la 106: «GESTION LABORAL (2)», dos trabajadores sin nombre en una línea de 40,00 de base.
    ...(dos ? [['9', 106, 48.4, 'GESTION LABORAL (2)', '0008']] as [string, number, number, string, string][] : [])]
  const cobros = deQuien.map(([g, , importe]) => ({ gc_id: `PM${g}`, estado: 'paid_out', fecha: `${mes}-04`, importe, suscripcion_gc_id: `SB${g}`, mandato_gc_id: `MD${g}`, motivo_es: null }))
  const suscripciones = deQuien.map(([g]) => ({ gc_id: `SB${g}`, nombre: 'GESTORIA MENSUAL', gc_cliente_id: `CU${g}` }))
  const mandatos = deQuien.map(([g]) => ({ gc_id: `MD${g}`, gc_cliente_id: `CU${g}`, cuenta_final: `1${g}`, cuenta_pais: g === '5' ? 'BE' : 'ES' }))
  const enlaces = deQuien.map(([g, c]) => ({ gc_cliente_id: `CU${g}`, party_id: `p${c}`, estado: 'atado' }))
  const nombres: Record<number, string> = { 101: 'Construcciones Ficticias, S.A.', 102: 'Talleres de Prueba, S.L.', 103: 'Cliente Nuevo de Prueba, S.L.', 104: 'Reformas de Prueba, S.L.',
    ...(tramite ? { 105: 'Sociedad Nueva de Prueba, S.L.' } as Record<number, string> : {}), ...(dos ? { 106: 'Laboral de Prueba, S.L.' } as Record<number, string> : {}) }
  const nif = (c: number) => `B0000${c}00`.slice(0, 9)
  const fichas = Object.entries(nombres).map(([c, name]) => ({ id: `p${c}`, name, tax_id: nif(Number(c)) }))
  const enlaces430 = Object.keys(nombres).map((c) => ({ entity_id: `p${c}`, company_account: { code: `43000${c}` } }))
  const clientesCegid = Object.entries(nombres).map(([c, nombre]) => ({ codigo: Number(c), nombre_comercial: null, nombre_fiscal: nombre, nif: nif(Number(c)), conceptos: [] as Fila[], leido_at: '2026-11-27T02:00:00Z' }))
  const conceptosCegid = [{ codigo: '00001', descripcion: 'GESTORÍA MENSUAL', por_iva: 21, con_retencion: false, iva_incluido: false }, { codigo: '0008', descripcion: 'GESTION LABORAL', por_iva: 21, con_retencion: false, iva_incluido: false },
    { codigo: '0039', descripcion: 'OTROS TRAMITES Y GESTIONES', por_iva: 21, con_retencion: false, iva_incluido: false }]
  const factura = (codigo: number, cliente: number, total: number, fecha: number) => ({ ejercicio: 2026, serie: '1', codigo, cliente, nif: null, fecha_cegid: fecha, total, retencion: 0, porcentaje_retencion: null, lineas: [] })
  // Octubre: 101 y 102 igual que ahora; 104 con 121,00 (ahora 242,00); 103, ninguna.
  const facturas = [factura(2700, 101, 121, 20261005), factura(2701, 102, 121, 20261005), factura(2702, 104, 121, 20261005)]
  await page.route(/\/rest\/v1\/(conta_cegid_cliente|conta_cegid_concepto|conta_cegid_factura|conta_cegid_cuota_revisada)\?/, (r) => {
    const t = /\/rest\/v1\/([a-z_]+)\?/.exec(r.request().url())![1]
    if (/offset=1000|range=1000/.test(r.request().url()) || (r.request().headers()['range'] ?? '').startsWith('1000')) return json(r, [])
    return json(r, t === 'conta_cegid_cliente' ? clientesCegid : t === 'conta_cegid_concepto' ? conceptosCegid : t === 'conta_cegid_factura' ? facturas : [])
  })
  const TABLAS: Record<string, unknown[]> = { conta_gc_cobro: cobros, conta_gc_suscripcion: suscripciones, conta_gc_mandato: mandatos, conta_gc_enlace: enlaces, party: fichas, customer_fiscal: [],
    company_account_link: enlaces430,
    // R22f · El código de Cegid de la ficha de la 106 (conta_cobro_cliente.codigo_cliente): de ahí salen sus trabajadores.
    conta_cobro_cliente: dos ? [{ party_id: 'p106', gc_cliente_id: 'CU9', codigo_cliente: 106 }] : [], conta_gc_cliente: [], conta_cegid_concepto_elegido: [] }
  await page.route(/\/rest\/v1\/(conta_gc_cobro|conta_gc_suscripcion|conta_gc_mandato|conta_gc_enlace|party|customer_fiscal|company_account_link|conta_cobro_cliente|conta_gc_cliente|conta_cegid_concepto_elegido)\?/, (r) => {
    if (r.request().method() !== 'GET') return r.fallback()
    const t = /\/rest\/v1\/([a-z_]+)\?/.exec(r.request().url())![1]
    if (/offset=1000|range=1000/.test(r.request().url()) || (r.request().headers()['range'] ?? '').startsWith('1000')) return json(r, [])
    return json(r, TABLAS[t])
  })
  const mandadas = deQuien.map(([g, cliente, total, texto, concepto], i) => ({ gc_cobro_id: `PM${g}`, cliente, incidencia: i + 1, estado: 'mandada', total, serie: '1', serie_factura: null, origen_clave: null,
    concepto: concepto ?? '00001', texto, base: Math.round((total / 1.21) * 100) / 100 }))
  await page.route(/\/rest\/v1\/conta_cegid_incidencia\?/, (r) => json(r, (r.request().headers()['range'] ?? '').startsWith('1000') || /offset=1000/.test(r.request().url()) ? [] : mandadas))
  const pedidas: Fila[] = []
  await page.route(/\/functions\/v1\/conta-cegid-mandar/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    pedidas.push(b)
    if (b.accion === 'banco_leer') return objeto(r, { ok: true, cobros: [], facturados: {}, frase: 'Leído.' })
    return objeto(r, { ok: false, error: 'La prueba no simula esto.' })
  })
  await page.route(/\/rest\/v1\/conta_factura_pendiente\?/, (r) => json(r, []))
  // R22c · «Tarifa y paquetes»: ningún servicio con su «Qué incluye» escrito (sin explicación debajo del nombre).
  await page.route(/\/rest\/v1\/conta_servicio\?/, (r) => json(r, []))
  // R22b · Lo revisado de cada factura: nada todavía (la prueba de los botones lo simula con su estado).
  await page.route(/\/rest\/v1\/conta_factura_revision\?/, (r) => json(r, []))
  // R22e · Los suplidos: ninguno todavía (la prueba de los suplidos lo simula con su estado).
  await page.route(/\/rest\/v1\/conta_factura_suplido\?/, (r) => json(r, []))
  // R22f · Las correcciones: ninguna todavía (la prueba de «Corregir» lo simula con su estado). Y los trabajadores de
  // cada cliente en Sumied: ninguno (la de «Corregir» los simula).
  await page.route(/\/rest\/v1\/conta_factura_correccion\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/conta_linea\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/conta_factura_visto_bueno\?/, (r) => ((r.request().headers()['accept'] ?? '').includes('vnd.pgrst.object')
    ? r.fulfill({ status: 406, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST116', message: 'Sin filas' }) }) : json(r, [])))
  await page.route(/\/rest\/v1\/rpc\/conta_factura_/, (r) => { pedidas.push({ accion: r.request().url() }); return objeto(r, { id: 'x', frase: 'Apuntado.' }) })
  return { pedidas }
}
