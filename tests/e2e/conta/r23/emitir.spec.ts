/// <reference lib="dom" />
// tests/e2e/conta/r23/emitir.spec.ts
//
// R23 · PR 3 · «Emitir las facturas» de «Facturar el mes» con «Facturar con Sumied» encendido, a 1366 y a 1920: noviembre
// mandado a Cegid (los cuatro clientes de la e2e del R22) y retirado. Se prueba cada botón:
//   1. sin el visto bueno de QBO, no se puede emitir y lo dice;
//   2. con él: la línea de aviso («Al emitir … ya no se pueden volver a mandar a Cegid»), el total, el número de facturas
//      y la primera y la última numeración («De la 2026/1/2750 a la 2026/1/2753»);
//   3. «Volver a mandar a Cegid» (discreto) sale mientras no se haya emitido nada, y lo pide;
//   4. R23g (Julio, 30/11): ya no hay «Emitir solo esta para probar»: el mes se emite de una vez. (Antes: emitía UNA y su PDF; después
//      ya no sale «Volver a mandar a Cegid» y la emitida está en la lista con su número y su PDF;
//   5. R23g · «Emitir lo nuevo: 5 facturas, 665,50 €» (A32): vuelve a leer Cegid, comprueba en seco y pregunta («Vas a emitir 4 facturas, de la
//      2026/1/2751 a la 2026/1/2753 y la 2026/3/135, por 544,50 €. ¿Emitir?»); con el sí, retira y lo pide a la base, que emite
//      en segundo plano: la barra dice por dónde va y, al acabar, se hacen los PDF con lo guardado. Con Contasimple (serie 3).
// R23o · Con «Facturar con Sumied» encendido desde noviembre, los pasos 3 a 5 son «Revisar las facturas», «Emitir las facturas»
// y «Comprobar las facturas emitidas»: sin el visto bueno, el mes abre en el paso 3 (sin «Mandar a Cegid»); con él, en el 4.
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad. Lo que la pantalla LEE y ESCRIBE se simula
// (la base, Cegid y el almacén de los PDF), con datos inventados (T11): nunca se emite una factura de verdad en una prueba.
import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo, type Sesion } from '../sesion'
import { rest } from '../api'

const DIR = 'docs/conta/capturas/r23'
const MES = '2026-11'
const LARGO = 'GESTION LABORAL Y FISCAL MENSUAL DE LA EMPRESA DE PRUEBA'
const LABORAL_PARTE = 'GESTION LABORAL TRABAJADOR UNO Y TRABAJADORA DOS'
const LABORAL_NO_PARTE = 'GESTION LABORAL TRABAJADOR TRES Y TRABAJADORA CUATRO'

async function empresa(s: Sesion): Promise<string> {
  const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
  const id = (r.datos ?? [])[0]?.id
  if (!id) throw new Error(`La cuenta de prueba A no tiene empresas (HTTP ${r.status}).`)
  return id
}

// ── Lo de la e2e del R22 (revisar-facturas.spec.ts), tal cual ────────────────────────────────────────────────────────────
type Fila = Record<string, unknown>
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '*/*' }, body: JSON.stringify(cuerpo) })
const objeto = (r: Route, x: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(x) })

const TRAMITE = 'OTROS TRAMITES CONSTITUCION SOCIEDAD'

async function simular(page: Page, Q: string, laboral = false, tramite = false, dos = false) {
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
  const cobros = deQuien.map(([g, , importe]) => ({ gc_id: `PM${g}`, estado: 'paid_out', fecha: `${MES}-04`, importe, suscripcion_gc_id: `SB${g}`, mandato_gc_id: `MD${g}`, motivo_es: null }))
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
  return { pedidas, mandadas }
}


// ── R23f · Una relación de cobros y facturas inventada (T11), como la devuelve conta_qbo_relacion_del_mes ───────────────────
function relacionInventada(cuadra: boolean, emitidas: readonly Fila[]): Fila {
  const num = (c: number): string | null => { const x0 = emitidas.find((x) => x.cliente === c); const n = (x0?.customer_invoice as Fila | undefined)?.number_text ?? x0?.numero; return n == null ? null : String(n) }
  const cobro = (clave: string, fecha: string, via: string, cliente: number | null, nombre: string | null, cent: number, que: 'nueva' | 'existente' | 'pendiente', factura: string | null, porque: string) => ({
    clave, fecha, via, cliente, nombre, importe_cent: cent, nueva_cent: que === 'nueva' ? cent : 0, existente_cent: que === 'existente' ? cent : 0, pendiente_cent: que === 'pendiente' ? cent : 0,
    diferencia_cent: 0, donde: que, partes: [{ que, cent, factura, porque, propuesta: null }] })
  const cobros = [
    cobro('PM1', `${MES}-04`, 'GoCardless', 101, 'Construcciones Ficticias, S.A.', 12100, 'nueva', num(101), 'En su factura del mes.'),
    cobro('PM2', `${MES}-04`, 'GoCardless', 102, 'Talleres de Prueba, S.L.', 12100, 'nueva', num(102), 'En su factura del mes.'),
    cobro('PM4', `${MES}-04`, 'GoCardless', 103, 'Cliente Nuevo de Prueba, S.L.', 14520, 'nueva', num(103), 'En su factura del mes.'),
    cobro('PM5', `${MES}-04`, 'GoCardless', 104, 'Reformas de Prueba, S.L.', 24200, 'nueva', num(104), 'En su factura del mes.'),
    cobro('mov:00000000-0000-4000-8000-000000000001', `${MES}-17`, 'Banco', 105, 'Sociedad Nueva de Prueba, S.L.', 60810, 'existente', '2026/1/2745', 'QBO dijo qué factura paga.'),
    cobro('tpv:2026-11-19T10:00:00Z|121.00', `${MES}-19`, 'Tarjeta', null, null, 12100, 'pendiente', null, 'No se sabe quién paga.'),
  ]
  const tot = (k: string) => cobros.reduce((t, c) => t + Number((c as Fila)[k]), 0)
  const cobrado = tot('importe_cent') + (cuadra ? 0 : 100)
  const fact = [101, 102, 103, 104].map((c) => ({ numero: num(c), fecha: num(c) ? '2026-12-04' : null, cliente: c, nombre: null, total_cent: c === 101 ? 12100 : c === 102 ? 12100 : c === 103 ? 14520 : 24200,
    origen: 'sumied', estado: num(c) ? 'emitida' : 'por_emitir', serie: '1' }))
  const facturas = [...fact, { numero: '2026/1/2745', fecha: '2026-11-17', cliente: 105, nombre: 'Sociedad Nueva de Prueba, S.L.', total_cent: 60810, origen: 'cegid', estado: 'emitida', serie: '1' }]
  const eur = (c: number) => `${(c / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' } as Intl.NumberFormatOptions)} €`
  const dif = cobrado - tot('nueva_cent') - tot('existente_cent') - tot('pendiente_cent')
  return { mes: MES, facturas, total_facturas: facturas.reduce((t, f) => t + f.total_cent, 0), total_cobros: cobrado, cobrado_cent: cobrado,
    con_factura_nueva_cent: tot('nueva_cent'), con_factura_existente_cent: tot('existente_cent'), pendiente_cent: tot('pendiente_cent'), diferencia_cent: dif, cuadra: dif === 0,
    cobros, fuera: [{ clave: 'mov:00000000-0000-4000-8000-000000000002', fecha: `${MES}-11`, via: 'Banco', importe_cent: 5000, porque: 'QBO dijo que no es un cobro de un cliente.' }],
    leido_at: '2026-11-30T10:00:00Z', frase: `Cobrado ${eur(cobrado)} · con factura … · diferencia ${eur(dif)}` }
}

// ── R23 · Lo de emitir: la numeración, el mes, el visto bueno, Cegid, la emisión y el PDF ─────────────────────────────────
async function simularEmitir(page: Page, vb = { total: 629.2, facturas: 4 }) {
  const e = { vistoBueno: false, retirado: true, emitidas: [] as Fila[], pedidas: [] as Fila[], pdfs: [] as Buffer[], comprobarFalla: null as number | null,
    trabajo: null as null | { lecturas: number; serie1: Fila[]; contasimple: boolean }, relacionCuadra: true, guardadas: [] as Fila[],
    // F27 · ERP10 antes de emitir: que no conteste, una factura hecha fuera en su contabilidad (la 2026/2/37), o solo en su
    // facturación (aún sin contabilizar); y si ya se ha traído.
    erp10Falla: false, erp10Contabilizada: false, erp10Facturada: false, traida: false }
  const de = (serie: string) => e.emitidas.filter((x) => x.serie === serie).length
  // R23f · La relación de cobros y facturas del mes (conta_qbo_relacion_del_mes): cuadra, salvo que la prueba diga otra cosa.
  await page.route(/\/rest\/v1\/rpc\/conta_qbo_relacion_del_mes/, (r) => objeto(r, relacionInventada(e.relacionCuadra, e.emitidas)))
  await page.route(/\/rest\/v1\/rpc\/conta_qbo_relacion_guardar/, (r) => {
    e.pedidas.push({ accion: 'guardar_relacion' }); e.guardadas.push({ quien: 'Admin Norte', at: '2026-11-30T10:00:00Z' })
    return objeto(r, { id: 'rel-1', at: '2026-11-30T10:00:00Z', frase: 'Guardada la relación de noviembre de 2026 con su fecha: Cobrado 1.358,30 € · con factura 1.237,30 € · pendiente de aplicar 121,00 € · diferencia 0,00 €.' })
  })
  await page.route(/\/rest\/v1\/conta_qbo_relacion_guardada\?/, (r) => json(r, e.guardadas.slice(-1)))
  await page.route(/\/rest\/v1\/rpc\/conta_numeracion_sumied/, (r) => objeto(r, { encendido: true, desde: '2026-11-28', quien: 'Admin Norte', cuando: '2026-11-28T10:00:00Z', ejercicio: 2026,
    cegid_leido_at: '2026-11-28T10:00:00Z',
    series: [{ serie: '1', ultimo_cegid: 2749, ultimo_sumied: 2749 + de('1'), siguiente: 2750 + de('1'), siguiente_texto: `2026/1/${2750 + de('1')}`, con_formato: true, cegid_por_delante: false },
      { serie: '3', ultimo_cegid: 134, ultimo_sumied: 134 + de('3'), siguiente: 135 + de('3'), siguiente_texto: `2026/3/${135 + de('3')}`, con_formato: true, cegid_por_delante: false }] }))
  // Como contesta la base a una lectura de «una o ninguna» (maybeSingle): una lista con la fila, o vacía.
  await page.route(/\/rest\/v1\/conta_factura_visto_bueno\?/, (r) => json(r, e.vistoBueno ? [{ serie: '1', total: vb.total, facturas: vb.facturas, quien: 'Admin Norte', at: '2026-11-29T09:00:00Z' }] : []))
  await page.route(/\/rest\/v1\/conta_factura_sumied_mes\?/, (r) => json(r, e.retirado ? [{ retirada_at: '2026-11-29T09:00:00Z', retiradas: 5, quedan_en_cegid: 0, emitida_at: e.emitidas.length ? '2026-12-04T09:00:00Z' : null }] : []))
  await page.route(/\/rest\/v1\/rpc\/conta_factura_sumied_puede_volver/, (r) => objeto(r, e.emitidas.length
    ? { puede: false, porque: 'Sumied ya ha emitido facturas de 2026-11: ya no se puede volver a mandar a Cegid.' } : { puede: true, retiradas: 5, porque: null }))
  await page.route(/\/rest\/v1\/conta_factura_sumied_emitida\?/, (r) => json(r, e.emitidas.map((x) => ({ cliente: x.cliente, serie: x.serie, invoice_id: x.invoice_id, prueba: x.prueba,
    customer_invoice: { number_text: x.numero, issue_date: x.fecha, total: Number(x.total_cent) / 100, pdf_path: x.pdf ? 'x.pdf' : null } }))))
  const emitir = (serie: string, fs: Fila[], prueba: boolean) => fs.map((f, i) => {
    const numero = serie === '1' ? `2026/1/${2750 + de('1') + i}` : `2026/3/${135 + de('3') + i}`
    const base = (f.lineas as Fila[]).reduce((t, l) => t + Number(l.base_cent), 0), iva = (f.lineas as Fila[]).reduce((t, l) => t + Number(l.iva_cent), 0)
    const sup = ((f.suplidos ?? []) as Fila[]).reduce((t, x) => t + Number(x.cent), 0)
    return { cliente: f.cliente, serie, invoice_id: `inv-${serie}-${f.cliente}`, numero, fecha: '2026-12-04', prueba, base_cent: base, iva_cent: iva, total_cent: base + iva + sup,
      suplidos: ((f.suplidos ?? []) as Fila[]).map((x) => ({ frase: x.frase, cent: x.cent })), datos: { ...(f.pdf as Fila), mes_servicio: 'octubre 2026' }, pdf: false }
  })
  await page.route(/\/rest\/v1\/rpc\/conta_qbo_emitir/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    e.pedidas.push({ accion: 'emitir', ...b })
    const hechas = emitir('1', b.p_facturas as Fila[], b.p_prueba === true)
    e.emitidas.push(...hechas)
    return objeto(r, { emitidas: hechas.map((h) => ({ cliente: h.cliente, factura: h.invoice_id, numero: h.numero, fecha: h.fecha, total_cent: h.total_cent })), n: hechas.length,
      frase: `Emitidas ${hechas.length} ${hechas.length === 1 ? 'factura' : 'facturas'} de la serie 1 de 2026-11: de la ${hechas[0].numero} a la ${hechas[hechas.length - 1].numero}.` })
  })
  // R23g · Contasimple (serie 3), como la arma la base: una factura, la del 107.
  const CONTASIMPLE = { cliente: 107, nombre: 'Software de Prueba, S.L.', cobros: ['PM20'], total_cent: 3630, suplidos: [],
    lineas: [{ concepto: 'Contasimple · octubre 2026', base_cent: 3000, iva_cent: 630 }],
    pdf: { filas: [{ tipo: 'linea', nombre: 'Contasimple', mes: 'octubre 2026', explicacion: null, cantidad: 1, precioCent: 3000, importeCent: 3000 }],
      pago: { forma: 'Domiciliación bancaria SEPA', detalle: null }, pagado: { fecha: '2026-11-04', cent: 3630 } } }
  // R23o · «Lo que se factura en el mes», en el paso 3: ninguna factura simplificada este mes.
  await page.route(/\/rest\/v1\/rpc\/conta_qbo_simplificadas_del_mes/, (r) => objeto(r, { mes: MES, serie_lista: true, ejercicio: 2026, siguiente: 1, simplificadas: [] }))
  await page.route(/\/rest\/v1\/rpc\/conta_qbo_contasimple_del_mes/, (r) => objeto(r, { facturas: de('3') ? [] : [CONTASIMPLE], fuera: [], n: de('3') ? 0 : 1, cent: de('3') ? 0 : 3630, mes_servicio: 'octubre 2026' }))
  // R23g · El trabajo de emitir en segundo plano: comprobando, emitiendo (la mitad) y hecho, una lectura cada vez.
  const avance = () => {
    const t = e.trabajo
    if (!t) return { estado: 'nada' }
    const n = t.serie1.length + (t.contasimple ? 1 : 0)
    t.lecturas++
    if (t.lecturas === 3) { e.emitidas.push(...emitir('1', t.serie1, false)); if (t.contasimple) e.emitidas.push(...emitir('3', [CONTASIMPLE], false)) }
    const serie = (s: string, k: number) => { const xs = e.emitidas.filter((x) => x.serie === s && !x.prueba); return { serie: s, n: k, hechas: xs.length, primera: xs[0]?.numero ?? null, ultima: xs.at(-1)?.numero ?? null } }
    if (t.lecturas === 1) return { estado: 'comprobando', n, hechas: 0, series: [] }
    if (t.lecturas === 2) return { estado: 'emitiendo', n, hechas: 0, series: [] }
    return { estado: 'hecho', n, hechas: n, series: [serie('1', t.serie1.length), ...(t.contasimple ? [serie('3', 1)] : [])], texto: `Emitidas las ${n} facturas de 2026-11.` }
  }
  await page.route(/\/rest\/v1\/rpc\/conta_qbo_emision_avance/, (r) => objeto(r, avance()))
  await page.route(/\/rest\/v1\/rpc\/conta_qbo_emision_pedir/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    e.pedidas.push({ accion: 'pedir', ...b })
    e.trabajo = { lecturas: 0, serie1: (b.p_serie1 as Fila).facturas as Fila[], contasimple: b.p_contasimple === true }
    return objeto(r, avance())
  })
  await page.route(/\/rest\/v1\/rpc\/conta_qbo_pdf_de_emitidas/, (r) => objeto(r, e.emitidas.map((x) => ({ invoice_id: x.invoice_id, serie: x.serie, cliente: x.cliente, numero: x.numero, fecha: x.fecha,
    customer: { nombre: `Cliente ${x.cliente}, S.L.`, nif: 'B00000000', calle: 'Calle Inventada 1', cp: '28000', ciudad: 'Madrid' }, base_cent: x.base_cent, iva_cent: x.iva_cent, total_cent: x.total_cent,
    retencion_cent: 0, con_pdf: x.pdf, datos: x.datos, suplidos: x.suplidos }))))
  await page.route(/\/rest\/v1\/rpc\/conta_venta_pdf_guardar/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    const x = e.emitidas.find((y) => y.invoice_id === b.p_id)
    if (x) x.pdf = true
    e.pedidas.push({ accion: 'pdf' })
    return objeto(r, { ruta: 'x.pdf', ya_estaba: false })
  })
  await page.route(/\/storage\/v1\/object\/conta-documentos\//, (r) => { const b = r.request().postDataBuffer(); if (b) e.pdfs.push(b); return objeto(r, { Key: 'conta-documentos/x.pdf' }) })
  // Respuesta 6 · El lote en seco antes de retirar: bien, salvo que la prueba diga qué cliente falla.
  await page.route(/\/rest\/v1\/rpc\/conta_qbo_comprobar/, (r) => {
    e.pedidas.push({ accion: 'comprobar' })
    return objeto(r, e.comprobarFalla == null ? { ok: true, fallos: [], lote: null, frase: 'Comprobadas: se pueden emitir.' }
      : { ok: false, fallos: [{ cliente: e.comprobarFalla, porque: `Al cliente ${e.comprobarFalla} le falta la dirección en su ficha: no se emite.` }], lote: null, frase: '1 factura no se puede emitir.' })
  })
  // R23d · Las 521 de los clientes con suplidos: ninguna (salvo que la prueba de los suplidos diga otra cosa).
  await page.route(/\/rest\/v1\/rpc\/conta_qbo_cuentas_suplido/, (r) => objeto(r, { siguiente: '52100001', clientes: [] }))
  await page.route(/\/functions\/v1\/conta-cegid-mandar/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    if (b.accion === 'retirar') { e.pedidas.push(b); e.retirado = true; return objeto(r, { ok: true, frase: 'Retiradas de Cegid las 5 líneas de 2026-11 (629,20 €). Comprobado en Cegid: no queda ninguna.' }) }
    if (b.accion === 'volver_a_mandar') { e.pedidas.push(b); return objeto(r, { ok: true, frase: 'Vuelto a mandar a Cegid: las 5 líneas de 2026-11 (629,20 €), las mismas que se retiraron. Factura Cegid.' }) }
    return r.fallback()
  })
  // R23g · Justo antes de emitir, la última factura de cada serie, leída ahora de Cegid. F27 · Con la 2 (las rectificativas):
  // la 36, o la 37 si QBO la ha hecho a mano en ERP10.
  await page.route(/\/functions\/v1\/conta-cegid-leer/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    if (b.accion !== 'ultimas') return r.fallback()
    e.pedidas.push(b)
    const ultimo: Record<string, number> = { 1: 2749, 2: e.erp10Facturada || e.erp10Contabilizada ? 37 : 36, 3: 134 }
    return objeto(r, { ok: true, ejercicio: 2026, leido_at: new Date().toISOString(), leidas: (b.series as string[]).map((x) => ({ serie: x, ultimo: ultimo[x] ?? null })),
      frase: 'Leído de Cegid ahora: serie 1, la 2026/1/2749; serie 3, la 2026/3/134.' })
  })
  // F27 · «Traer lo nuevo de ERP10» antes de emitir: lo que Sumied ya conoce, las páginas de ERP10 y lo que entra.
  await page.route(/\/rest\/v1\/rpc\/conta_traer_lo_nuevo_conocidos/, (r) => objeto(r, { inicio: '2026-11-01', de_sumied: [], traidos: e.traida ? ['2026|1|4100'] : [] }))
  await page.route(/\/rest\/v1\/rpc\/conta_traer_lo_nuevo$/, (r) => {
    e.pedidas.push({ accion: 'traer_lo_nuevo' }); e.traida = true
    return objeto(r, { carga: 'carga-f27', asientos: 1, saltados: 0, emitidas: 1, recibidas: 0, cuentas_nuevas: 0, proveedores_nuevos: 0, clientes_nuevos: 0, mirar: [],
      texto: 'Traído de ERP10 y validado: 1 asiento, con 1 factura emitida.' })
  })
  const SUBS_F27 = [['43000901', 'CLIENTE INVENTADO'], ['70500000', 'PRESTACIONES DE SERVICIOS'], ['47700000', 'HP IVA REPERCUTIDO']].map(([codigo, nombre]) => ({ codigo, nombre,
    nombreComercial: '', nif: codigo === '43000901' ? 'B12345678' : '', direccion: '', codigoPostal: '', poblacion: '', provincia: '', pais: '' }))
  const ASIENTO_F27 = { serie: '1', documento: 4100, fecha: 20261120, tipo: 1, concepto: 'FRA HECHA A MANO EN ERP10',
    lineas: [{ cuenta: '43000901', concepto: '', debe: 4840, haber: 0 }, { cuenta: '70500000', concepto: '', debe: 0, haber: 4000 }, { cuenta: '47700000', concepto: '', debe: 0, haber: 840 }] }
  const FACTURA_F27 = { serie: '1', documento: 4100, fecha: 20261120, fechaFactura: 20261120, fechaOperacion: null, cuenta: '43000901', numero: '2026/2/37', nombre: 'CLIENTE INVENTADO',
    nif: 'B12345678', claveTipo: 'F1', tipoErp: 1, tramos: [{ base: 4000, tipo: 21, cuota: 840 }], total: 4840, retencion: null }
  await page.route(/\/functions\/v1\/conta-erp10-leer/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    if (b.accion !== 'traer') return r.fallback()
    e.pedidas.push({ accion: 'erp10_traer', que: b.que, mes: b.mes })
    if (e.erp10Falla) return r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'ERP10 no contesta en esta prueba' }) })
    const hay = e.erp10Contabilizada && !e.traida
    const filas = b.que === 'subcuentas' ? (hay ? SUBS_F27 : []) : b.mes === '2026-11' && hay ? [b.que === 'apuntes' ? ASIENTO_F27 : FACTURA_F27] : []
    return objeto(r, { pagina: { que: b.que, ejercicio: b.ejercicio, mes: b.mes ?? null, pagina: b.pagina, filas, total: filas.length, ultima: true, primera: null } })
  })
  // F27 · Lo último de cada serie en Sumied (lo emitido y lo traído): la 2952, la 36 (la 37, traída) y la 144, como QBO el 10/12.
  await page.route(/\/rest\/v1\/customer_invoice\?.*select=number/, (r) => {
    const u = decodeURIComponent(r.request().url())
    const n = /series_code=in\.\(2,20262\)/.test(u) ? (e.traida ? 37 : 36) : /series_code=in\.\(1,20261\)/.test(u) ? 2952 : /series_code=in\.\(3,20263\)/.test(u) ? 144 : null
    return json(r, n == null ? [] : [{ number: n }])
  })
  return e
}

// ── R23u · Lo revisado: todas las facturas del mes, revisadas (la serie 1, de lo mandado, y Contasimple), salvo las que diga la
// prueba. Sin ellas revisadas, no se emite (EmitirQbo: «Faltan N facturas por revisar»).
async function revisadas(page: Page, mandadas: readonly Fila[], otras: readonly { cliente: number; serie: string; total: number }[] = [{ cliente: 107, serie: '3', total: 36.3 }]) {
  const por = new Map<number, number>()
  for (const m of mandadas) por.set(Number(m.cliente), Math.round(((por.get(Number(m.cliente)) ?? 0) + Number(m.total)) * 100) / 100)
  const filas: Fila[] = [...[...por].map(([cliente, total]) => ({ cliente, serie: '1', total })), ...otras].map((x) => ({ ...x, estado: 'bien', frase: null, quien: 'Admin Norte',
    at: '2026-11-29T09:00:00Z', por_decision: null, decision_at: null }))
  await page.route(/\/rest\/v1\/conta_factura_revision\?/, (r) => json(r, filas))
  return filas
}

const foto = async (page: Page, nombre: string) => {
  mkdirSync(DIR, { recursive: true })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: `${DIR}/${nombre}.png`, fullPage: true })
}

for (const tam of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }] as const) {
  test(`R23 · «Emitir las facturas» a ${tam.width}: el aviso, la numeración, volver a Cegid, la de prueba y el resto`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Facturar el mes, en el ordenador')
    test.setTimeout(180_000)
    await page.setViewportSize(tam)
    const errores: string[] = []
    page.on('pageerror', (x) => errores.push(x.message))
    const s = await entrarComo(page, CUENTA_A.email)
    const Q = await empresa(s)
    const { mandadas } = await simular(page, Q)
    const e = await simularEmitir(page)
    await revisadas(page, mandadas)
    await page.goto(`/conta/ventas/clientes-y-cuotas/facturar?empresa=${Q}&mes=${MES}`, { timeout: 30_000 })

    // 1 · R23o · Sin el visto bueno de QBO, el paso 3 «Revisar las facturas»: el cuadre, «Revisar las 4 facturas» y «Cobros y
    // facturas del mes», sin «Mandar a Cegid» y sin hablar de Cegid. El paso 4 no se abre.
    await expect(page.locator('[data-prueba="paso-visible"]')).toHaveText('Paso 3 de 5', { timeout: 30_000 })
    const paso3 = page.locator('[data-prueba="paso-3"]')
    await expect(page.locator('#r21-paso-3')).toHaveText('Revisar las facturas')
    // R23p · El cuadre del paso es uno solo, el de la tarjeta «Lo que se factura en noviembre»: sin listas dentro del paso.
    const tarjeta = paso3.locator('[data-prueba="resumen-tarjeta"]')
    await expect(tarjeta.locator('[data-prueba="resumen-linea"]')).toContainText('Cobrado 1.358,30 € · diferencia 0,00 €', { timeout: 30_000 })
    await expect(paso3.locator('[data-prueba="cuadre"]')).toHaveCount(0)
    await expect(paso3.locator('table.r21-tabla')).toHaveCount(0)
    // Las 4 de la serie 1 y la de Contasimple (serie 3), cada serie con lo suyo (R23q: la de la serie 1 es la del botón
    // «Revisar las 4 facturas»; las dos juntas, las de «Ver las 5»); la cifra es la del cuadre (lo cobrado en ellas).
    await expect(tarjeta.locator('[data-prueba="resumen-fila-normales"]')).toContainText('4 de la serie 1 · 1 de Contasimple')
    await expect(tarjeta.locator('[data-prueba="ver-normales"]')).toHaveText('Ver las 5')
    await expect(tarjeta.locator('[data-prueba="resumen-fila-normales"]')).toContainText('629,20 €')
    await expect(tarjeta.locator('[data-prueba="resumen-fila-pagos"]')).toContainText('608,10 €')
    await expect(tarjeta.locator('[data-prueba="resumen-fila-pendientes"]')).toContainText('121,00 €')
    // R23v · Tres botones claros: las facturas en PDF, el resumen en PDF y el Excel con todos los conceptos.
    await expect(tarjeta.getByRole('button', { name: 'Facturas (PDF)' })).toBeVisible()
    await expect(tarjeta.getByRole('button', { name: 'Resumen (PDF)' })).toBeVisible()
    await expect(tarjeta.locator('[data-prueba="para-qbo"]')).toHaveText('Para QBO: las facturas en PDF y el Excel con todos los conceptos.')
    const [xlsx] = await Promise.all([page.waitForEvent('download'), tarjeta.locator('[data-prueba="bajar-resumen-excel"]').click()])
    expect(xlsx.suggestedFilename()).toMatch(/^Facturas-de-noviembre-2026-.+\.xlsx$/)
    const [pdf] = await Promise.all([page.waitForEvent('download'), tarjeta.locator('[data-prueba="bajar-facturas-pdf"]').click()])
    expect(pdf.suggestedFilename()).toMatch(/^Facturas-2026-11-.+\.pdf$/)
    // «Ver la» abre su lista en un panel aparte, con el nombre de la factura; «Cerrar» vuelve al paso.
    await tarjeta.locator('[data-prueba="ver-pagos"]').click()
    const panel = page.locator('[data-prueba="resumen-panel"]')
    await expect(panel).toBeVisible()
    await expect(panel.locator('table.r21-tabla')).toContainText('2026/1/2745')
    await expect(panel.locator('table.r21-tabla')).not.toContainText('Sin cliente')
    await foto(page, `resumen-panel-pagos-${tam.width}`)
    await panel.locator('[data-prueba="cerrar-panel"]').click()
    await expect(panel).toHaveCount(0)
    // R23u · «Revisar las N facturas» revisa todas: las 4 de la serie 1 y la de Contasimple.
    await expect(paso3.locator('[data-prueba="revisar"]').getByRole('button')).toHaveText('Revisar las 5 facturas')
    await expect(paso3.locator('[data-prueba="desglose-revisar"]')).toHaveText('4 de la serie 1 · 1 de Contasimple.')
    await expect(paso3.locator('[data-prueba="abrir-relacion"]')).toBeVisible()
    await expect(paso3.locator('[data-prueba="visto-bueno-qbo"]')).toContainText('Falta el visto bueno de QBO')
    await expect(page.locator('#r21-paso-4')).toHaveText('Emitir las facturas')
    await expect(page.locator('#r21-paso-5')).toHaveText('Comprobar las facturas emitidas')
    await expect(page.locator('[data-prueba="emitir-sumied"]')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /a Cegid/ })).toHaveCount(0)
    for (const n of [3, 4, 5]) await expect(page.locator(`[data-prueba="paso-${n}"]`)).not.toContainText('Cegid')
    await foto(page, `pasos-sumied-revisar-${tam.width}`)

    // 2 · Con el visto bueno: el paso 4 «Emitir las facturas», con su cifra y su botón; dentro, el aviso, el total, el número de
    // facturas y la numeración.
    e.vistoBueno = true
    await page.reload()
    await expect(page.locator('[data-prueba="paso-visible"]')).toHaveText('Paso 4 de 5', { timeout: 30_000 })
    await expect(page.locator('[data-prueba="paso-3"]')).toHaveAttribute('data-hecho', 'si')
    await expect(page.locator('[data-prueba="cifra-emitir"]')).toHaveText('629,20 € · 4 facturas')
    for (const n of [3, 4, 5]) await expect(page.locator(`[data-prueba="paso-${n}"]`)).not.toContainText('Cegid')
    await foto(page, `pasos-sumied-emitir-${tam.width}`)
    await page.locator('[data-prueba="emitir-sumied"]').getByRole('button', { name: 'Emitir las facturas' }).click()
    await expect(page.locator('[data-prueba="aviso-sin-vuelta"]')).toHaveText('Al emitir, las facturas de noviembre las hace Sumied y ya no se pueden volver a mandar a Cegid.', { timeout: 30_000 })
    await expect(page.locator('[data-prueba="resumen-emitir"]')).toHaveText('4 facturas · 629,20 € · De la 2026/1/2750 a la 2026/1/2753')
    // R23g · Contasimple, en la serie 3, con su numeración.
    await expect(page.locator('[data-prueba="resumen-contasimple"]')).toHaveText('Contasimple: 1 factura · 36,30 € · La 2026/3/135')
    await expect(page.getByRole('table', { name: 'Contasimple que se emite' })).toContainText('Contasimple · octubre 2026')
    await expect(page.locator('[data-prueba="emitir-todo"]')).toHaveText('Emitir lo nuevo: 5 facturas, 665,50 €')
    await expect(page.locator('[data-prueba="emitir-todo"]')).toBeEnabled()
    // QBO cobra a mes vencido: las facturas de noviembre son del servicio de octubre, igual que en la revisión.
    const seEmite = page.getByRole('table', { name: 'Lo que se emite' })
    await expect(seEmite).toContainText('octubre 2026')
    await expect(seEmite).not.toContainText('noviembre 2026')
    await foto(page, `emitir-${tam.width}`)

    // 3 · «Volver a mandar a Cegid», mientras no se haya emitido nada.
    await page.locator('[data-prueba="volver-a-cegid"]').click()
    await expect(page.locator('[data-prueba="emitir-hecho"]')).toContainText('Vuelto a mandar a Cegid: las 5 líneas')
    expect(e.pedidas.some((x) => x.accion === 'volver_a_mandar')).toBe(true)

    // 4 · R23g (Julio, 30/11): no se puede emitir una factura suelta: no hay «Emitir solo esta para probar».
    await expect(page.getByRole('button', { name: 'Emitir solo esta para probar' })).toHaveCount(0)
    await expect(page.locator('#r23-prueba')).toHaveCount(0)

    // 5 · R23g · El mes entero, con Contasimple: lee Cegid, comprueba, pregunta y, con el sí, la base emite en segundo plano.
    await page.locator('[data-prueba="emitir-todo"]').click()
    await expect(page.locator('[data-prueba="frase-confirmar"]')).toHaveText('Vas a emitir 5 facturas, de la 2026/1/2750 a la 2026/1/2753 y la 2026/3/135, por 665,50 €, con fecha 30/11/2026. ¿Emitir?', { timeout: 30_000 })
    expect(e.pedidas.find((x) => x.accion === 'ultimas')?.series).toEqual(['1', '2', '3'])
    await expect(page.locator('[data-prueba="erp10-leido"]')).toHaveText(/^ERP10 leído hoy a las \d\d:\d\d · nada hecho fuera$/)
    expect(e.pedidas.some((x) => x.accion === 'pedir')).toBe(false)
    await foto(page, `confirmar-${tam.width}`)
    await page.getByRole('button', { name: 'Sí, emitir' }).click()
    await expect(page.locator('[data-prueba="avance-emitir"]').getByRole('progressbar')).toBeVisible({ timeout: 30_000 })
    await expect(page.locator('[data-prueba="emitir-hecho"]')).toContainText('Emitidas las 5 facturas: serie 1: de la 2026/1/2750 a la 2026/1/2753 · Contasimple (serie 3): la 2026/3/135.', { timeout: 60_000 })
    await expect(page.locator('[data-prueba="emitir-hecho"]')).toContainText('PDF hecho de 5 de 5')
    expect(e.pedidas.filter((x) => x.accion === 'emitir')).toEqual([])
    const conceptos = ((e.pedidas.find((x) => x.accion === 'pedir')!.p_serie1 as Fila).facturas as { lineas: { concepto: string }[] }[]).flatMap((f) => f.lineas.map((l) => l.concepto))
    expect(conceptos.every((c) => !c.includes('noviembre'))).toBe(true)
    expect(conceptos.some((c) => c.includes('octubre 2026'))).toBe(true)
    await expect(page.locator('[data-prueba="volver-a-cegid"]')).toHaveCount(0)
    const pedir = e.pedidas.find((x) => x.accion === 'pedir')!
    expect(pedir.p_contasimple).toBe(true)
    const s1 = (pedir.p_serie1 as Fila).facturas as Fila[]
    expect(s1).toHaveLength(4)
    expect(s1.every((f) => Array.isArray((f.pdf as Fila).filas) && ((f.pdf as Fila).filas as Fila[]).length > 0)).toBe(true)
    await expect(page.locator('[data-prueba="nada-que-emitir"]')).toBeVisible()
    await expect(page.getByRole('table', { name: 'Facturas emitidas' }).getByRole('row')).toHaveCount(6)
    await expect(page.getByRole('table', { name: 'Facturas emitidas' })).toContainText('2026/3/135')
    await foto(page, `emitidas-${tam.width}`)

    // 6 · R23o · De vuelta en «Facturar el mes»: emitido y con sus PDF, el mes está facturado.
    await page.getByRole('button', { name: '‹ Volver a «Facturar el mes»' }).click()
    await expect(page.locator('[data-prueba="fin"]')).toContainText('5 facturas emitidas por Sumied', { timeout: 30_000 })
    await expect(page.locator('[data-prueba="paso-5"]')).toHaveAttribute('data-hecho', 'si')
    await foto(page, `pasos-sumied-fin-${tam.width}`)
    expect(errores, 'errores de la página').toEqual([])
  })
}

// ── F27 · Antes de emitir, Sumied vuelve a leer ERP10 (Julio, 10/12) ──────────────────────────────────────────────────────
async function abrirEmitir(page: Page) {
  const s = await entrarComo(page, CUENTA_A.email)
  const Q = await empresa(s)
  const { mandadas } = await simular(page, Q)
  const e = await simularEmitir(page)
  await revisadas(page, mandadas)
  e.vistoBueno = true
  await page.goto(`/conta/ventas/clientes-y-cuotas/facturar?empresa=${Q}&mes=${MES}`, { timeout: 30_000 })
  await expect(page.locator('[data-prueba="paso-visible"]')).toHaveText('Paso 4 de 5', { timeout: 30_000 })
  await page.locator('[data-prueba="emitir-sumied"]').getByRole('button', { name: 'Emitir las facturas' }).click()
  await expect(page.locator('[data-prueba="emitir-todo"]')).toBeEnabled({ timeout: 30_000 })
  return e
}

for (const tam of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }] as const) {
  test(`F27 · ERP10 no contesta a ${tam.width}: no se emite y lo dice arriba, en rojo`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Facturar el mes, en el ordenador')
    test.setTimeout(180_000)
    await page.setViewportSize(tam)
    const errores: string[] = []
    page.on('pageerror', (x) => errores.push(x.message))
    const e = await abrirEmitir(page)
    e.erp10Falla = true
    await page.locator('[data-prueba="emitir-todo"]').click()
    await expect(page.locator('[data-prueba="erp10-fallo"]')).toHaveText('No he podido leer ERP10 (ERP10 no contesta en esta prueba). Las facturas no se han emitido.', { timeout: 30_000 })
    await expect(page.locator('[data-prueba="confirmar-emitir"]')).toHaveCount(0)
    expect(e.pedidas.some((x) => x.accion === 'ultimas' || x.accion === 'pedir' || x.accion === 'traer_lo_nuevo')).toBe(false)
    await foto(page, `f27-erp10-no-contesta-${tam.width}`)
    expect(errores, 'errores de la página').toEqual([])
  })

  test(`F27 · una factura nueva en ERP10 a ${tam.width}: la trae antes de emitir, lo dice y numera después`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Facturar el mes, en el ordenador')
    test.setTimeout(180_000)
    await page.setViewportSize(tam)
    const errores: string[] = []
    page.on('pageerror', (x) => errores.push(x.message))
    const e = await abrirEmitir(page)
    e.erp10Contabilizada = true
    await page.locator('[data-prueba="emitir-todo"]').click()
    await expect(page.locator('[data-prueba="frase-confirmar"]')).toContainText('Vas a emitir 5 facturas, de la 2026/1/2750 a la 2026/1/2753', { timeout: 60_000 })
    await expect(page.locator('[data-prueba="erp10-leido"]')).toHaveText(/^ERP10 leído hoy a las \d\d:\d\d · 1 factura hecha fuera traída \(2026\/2\/37\)$/)
    await expect(page.locator('[data-prueba="erp10-sin-contabilizar"]')).toHaveCount(0)
    await expect(page.locator('[data-prueba="erp10-fallo"]')).toHaveCount(0)
    // Primero se trae y después se lee la numeración, con la serie 2 (la base numera desde el mayor de ERP10 y de Sumied).
    const i = (a: string) => e.pedidas.findIndex((x) => x.accion === a)
    expect(i('traer_lo_nuevo')).toBeGreaterThanOrEqual(0)
    expect(i('traer_lo_nuevo')).toBeLessThan(i('ultimas'))
    expect(e.pedidas.find((x) => x.accion === 'ultimas')?.series).toEqual(['1', '2', '3'])
    await foto(page, `f27-erp10-traida-${tam.width}`)
    expect(errores, 'errores de la página').toEqual([])
  })
}

test('F27 · a 1366, una factura de ERP10 aún sin contabilizar: no se inventa, se dice', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Facturar el mes, en el ordenador')
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  const e = await abrirEmitir(page)
  e.erp10Facturada = true
  await page.locator('[data-prueba="emitir-todo"]').click()
  await expect(page.locator('[data-prueba="frase-confirmar"]')).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('[data-prueba="erp10-leido"]')).toHaveText(/· nada hecho fuera$/)
  await expect(page.locator('[data-prueba="erp10-sin-contabilizar"]')).toHaveText('En la facturación de ERP10 hay facturas que aún no están en la contabilidad: 2026/2/37')
  expect(e.pedidas.some((x) => x.accion === 'traer_lo_nuevo')).toBe(false)
  await foto(page, 'f27-erp10-sin-contabilizar-1366')
})

// ── R23d · Los suplidos: su línea sin IVA, la 521 que hay que elegir y el PDF con «Suplidos» ───────────────────────────────
/** El texto de un PDF, por pdfjs (el mismo lector que usa Sumied). */
async function textoDelPdf(b: Buffer): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await pdfjs.getDocument({ data: new Uint8Array(b), useSystemFonts: false }).promise
  let t = ''
  for (let i = 1; i <= doc.numPages; i++) t += (await (await doc.getPage(i)).getTextContent()).items.map((x) => ('str' in x ? x.str : '')).join(' ') + '\n'
  return t.replace(/\s+/g, ' ')
}

test('R23d · «Emitir las facturas» a 1366 con un suplido: su línea sin IVA, elegir su 521 y el PDF con «Suplidos»', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Facturar el mes, en el ordenador')
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  const s = await entrarComo(page, CUENTA_A.email)
  const Q = await empresa(s)
  // El trámite de la 105 (1.000,00 €) lleva 300,00 € de suplido (notaría y registro): el resto es base 578,51 + IVA 121,49.
  const { mandadas } = await simular(page, Q, false, true)
  await page.route(/\/rest\/v1\/conta_factura_suplido\?/, (r) => json(r, [{ cliente: 105, serie: '1', clave: 'PM8', importe: 300, frase: 'Notaría y registro', quien: 'Admin Norte', at: '2026-11-29T08:00:00Z', deshecho_at: null }]))
  const e = await simularEmitir(page, { total: 1629.2, facturas: 5 })
  await revisadas(page, mandadas)
  // Dos 521 con su nombre y ninguna cuadra con el suplido: hay que elegir.
  await page.route(/\/rest\/v1\/rpc\/conta_qbo_cuentas_suplido/, (r) => objeto(r, { siguiente: '52100001', clientes: [{ cliente: 105, nombre: 'Cliente 105', cuentas: [
    { id: 'c76', code: '52100076', name: 'CONSTITUCION DE SOCIEDADES CLIENTE DE PRUEBA, SL', saldo_cent: 0 },
    { id: 'c77', code: '52100077', name: 'Suplidos CLIENTE DE PRUEBA, SL', saldo_cent: 12000 }] }] }))
  // R23o · El visto bueno de QBO, dado ya: «Facturar el mes» abre en el paso 4, «Emitir las facturas».
  e.vistoBueno = true
  await page.goto(`/conta/ventas/clientes-y-cuotas/facturar?empresa=${Q}&mes=${MES}`, { timeout: 30_000 })
  await expect(page.locator('[data-prueba="paso-visible"]')).toHaveText('Paso 4 de 5', { timeout: 30_000 })
  await page.locator('[data-prueba="emitir-sumied"]').getByRole('button', { name: 'Emitir las facturas' }).click()

  // La línea «Suplidos», sin IVA y fuera de la base; sin elegir su 521 no se emite, y se dice al lado del botón.
  await expect(page.locator('[data-prueba="resumen-emitir"]')).toHaveText('5 facturas · 1.629,20 € · De la 2026/1/2750 a la 2026/1/2754', { timeout: 30_000 })
  const sup = page.locator('[data-prueba="linea-suplido"]')
  await expect(sup).toContainText('Suplidos · Notaría y registro')
  await expect(sup).toContainText('300,00 € sin IVA y fuera de la base')
  await expect(page.locator('[data-prueba="bloqueo-emitir"]')).toContainText('tiene más de una cuenta de suplidos (521) y ninguna cuadra con su saldo')
  await expect(page.locator('[data-prueba="emitir-todo"]')).toBeDisabled()
  // R23g · Lo que la comprobación en seco encuentra sale ANTES del botón, cada factura con qué falla y dónde se arregla, y
  // «Emitir» no se puede pulsar mientras haya algo (la facturación del mes sale de una vez).
  e.comprobarFalla = 105
  await sup.getByRole('combobox').selectOption('c77')
  const inc = page.locator('[data-prueba="incidencias"]')
  await expect(inc).toContainText('Antes de emitir, arregla esto · 1', { timeout: 30_000 })
  await expect(inc.locator('[data-prueba="incidencia"]')).toContainText('Al cliente 105 le falta la dirección en su ficha')
  await expect(inc.locator('[data-prueba="incidencia"]')).toContainText('se arregla en su ficha de cliente')
  await expect(page.locator('[data-prueba="emitir-todo"]')).toBeDisabled()
  await expect(page.locator('[data-prueba="bloqueo-emitir"]')).toContainText('Hay 1 factura con algo que arreglar')
  await inc.scrollIntoViewIfNeeded()
  await foto(page, 'emitir-incidencias-1366')
  expect(e.pedidas.filter((x) => x.accion === 'retirar' || x.accion === 'emitir')).toEqual([])
  // Arreglada, se vuelve a comprobar y ya se puede.
  e.comprobarFalla = null
  await sup.getByRole('combobox').selectOption('')
  await sup.getByRole('combobox').selectOption('c77')
  await expect(page.locator('[data-prueba="incidencias"]')).toHaveCount(0, { timeout: 30_000 })
  await expect(page.locator('[data-prueba="bloqueo-emitir"]')).toHaveCount(0)
  await expect(page.locator('[data-prueba="emitir-todo"]')).toBeEnabled()
  await sup.scrollIntoViewIfNeeded()
  await foto(page, 'emitir-suplido-1366')

  // R23g · El mes entero (ya no hay «la de prueba»): pregunta, y el suplido de la 105 va con la 521 elegida y da lo cobrado al céntimo.
  await page.locator('[data-prueba="emitir-todo"]').click()
  await expect(page.locator('[data-prueba="frase-confirmar"]')).toContainText('Vas a emitir 6 facturas, de la 2026/1/2750 a la 2026/1/2754 y la 2026/3/135', { timeout: 30_000 })
  await page.getByRole('button', { name: 'Sí, emitir' }).click()
  await expect(page.locator('[data-prueba="emitir-hecho"]')).toContainText('PDF hecho de 6 de 6', { timeout: 60_000 })
  const f = (((e.pedidas.find((x) => x.accion === 'pedir')!.p_serie1 as Fila).facturas) as Fila[]).find((x) => x.cliente === 105)!
  expect(f.suplidos).toEqual([{ frase: 'Notaría y registro', cent: 30000, cuenta_id: 'c77' }])
  expect(f.lineas).toEqual([expect.objectContaining({ base_cent: 57851, iva_cent: 12149 })])

  // El PDF que se guarda con la factura: su línea «Suplidos», fuera de la base, y el total de lo cobrado.
  expect(e.pdfs).toHaveLength(6)
  mkdirSync(DIR, { recursive: true })
  const textos = await Promise.all(e.pdfs.map((b) => textoDelPdf(b)))
  const texto = textos.find((t) => t.includes('Notaría y registro'))!
  expect(texto).toContain('Suplidos')
  expect(texto).toContain('2026/1/2754')
  for (const x of ['578,51', '121,49', '300,00', '1.000,00']) expect(texto).toContain(x)
  // R23g · El PDF, hecho con lo guardado en la factura: con el periodo del servicio debajo de la fecha.
  expect(texto).toContain('Periodo del servicio:')
})

// ── R23f · «Cobros y facturas del mes»: cada cobro y dónde está, la lista de QBO con número y fecha, y no se emite si no cuadra ──
test('R23f · «Cobros y facturas del mes» a 1366: el cuadre, cada cobro en su sitio, las facturas con su número y su fecha', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Facturar el mes, en el ordenador')
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  const errores: string[] = []
  page.on('pageerror', (x) => errores.push(x.message))
  const s = await entrarComo(page, CUENTA_A.email)
  const Q = await empresa(s)
  const { mandadas } = await simular(page, Q)
  // R23o · Sin el visto bueno de QBO, el mes está en el paso 3, «Revisar las facturas»: ahí, «Cobros y facturas del mes».
  const e = await simularEmitir(page)
  await revisadas(page, mandadas)
  await page.goto(`/conta/ventas/clientes-y-cuotas/facturar?empresa=${Q}&mes=${MES}`, { timeout: 30_000 })
  await expect(page.locator('[data-prueba="paso-visible"]')).toHaveText('Paso 3 de 5', { timeout: 30_000 })

  // 1 · Desde «Facturar el mes», el cuadre arriba, en una línea, y las tres cifras.
  await page.locator('[data-prueba="abrir-relacion"]').getByRole('button', { name: 'Cobros y facturas del mes' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Cobros y facturas de noviembre de 2026' })).toBeVisible({ timeout: 30_000 })
  await expect(page.locator('[data-prueba="cuadre"]')).toContainText('Cobrado 1.358,30 € · con factura 1.237,30 € · pendiente de aplicar 121,00 € · diferencia 0,00 €')
  await expect(page.locator('[data-prueba="cuadre"]')).toHaveAttribute('data-cuadra', 'si')
  await expect(page.locator('[data-prueba="cifra-existente"]')).toContainText('608,10 €')

  // 2 · Cada cobro, con dónde está: en su factura, pagando una que ya existía, o falta saber de quién es.
  const tabla = page.locator('[data-prueba="tabla-cobros"]')
  await expect(tabla.locator('[data-prueba="cobro"]')).toHaveCount(6)
  await expect(tabla).toContainText('Paga la 2026/1/2745, que ya existía')
  await expect(tabla).toContainText('En su factura de este mes (aún sin número: se pone al emitir)')
  await page.locator('[data-prueba="filtro-pendiente"]').click()
  await expect(tabla.locator('[data-prueba="cobro"]')).toHaveCount(1)
  await expect(tabla).toContainText('Falta saber de quién es o qué paga: No se sabe quién paga.')
  await page.locator('[data-prueba="filtro-todos"]').click()
  await expect(page.locator('[data-prueba="fuera"]')).toContainText('No son cobros de un cliente · 1 · 50,00 €')
  await foto(page, 'relacion-cobros-1366')

  // 3 · Se baja en Excel y en PDF, y se guarda con su fecha.
  const [excel] = await Promise.all([page.waitForEvent('download'), page.locator('[data-prueba="bajar-cobros-excel"]').click()])
  expect(excel.suggestedFilename()).toMatch(/^cobros-y-facturas-2026-11-.+\.xlsx$/i)
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.locator('[data-prueba="bajar-cobros-pdf"]').click()])
  expect(pdf.suggestedFilename()).toMatch(/\.pdf$/)
  await page.locator('[data-prueba="guardar"]').click()
  await expect(page.locator('[data-prueba="frase"]')).toContainText('Guardada la relación de noviembre de 2026 con su fecha')
  await expect(page.locator('[data-prueba="guardada"]')).toContainText('Guardada por última vez el 30/11/2026')
  expect(e.pedidas.filter((x) => x.accion === 'guardar_relacion')).toHaveLength(1)

  // 4 · Las facturas del mes, la lista de QBO: las de Sumied y las de Cegid, con su número y su fecha.
  await page.locator('[data-prueba="pestana-facturas"]').click()
  const fs = page.locator('[data-prueba="tabla-facturas"]')
  await expect(fs.locator('[data-prueba="factura"]')).toHaveCount(5)
  await expect(fs.locator('[data-prueba="factura"][data-estado="por_emitir"]')).toHaveCount(4)
  await expect(fs).toContainText('2026/1/2745')
  await expect(fs).toContainText('17/11/2026')
  await expect(fs).toContainText('Cegid')
  const [lista] = await Promise.all([page.waitForEvent('download'), page.locator('[data-prueba="bajar-facturas-excel"]').click()])
  expect(lista.suggestedFilename()).toMatch(/^facturas-2026-11-.+\.xlsx$/i)
  await foto(page, 'relacion-facturas-1366')

  // 5 · Si no cuadra, se ve en rojo y «Emitir las facturas» no deja emitir (lo dice antes que lo del visto bueno).
  e.relacionCuadra = false
  await page.locator('[data-prueba="volver"]').click()
  await page.locator('[data-prueba="abrir-relacion"]').getByRole('button', { name: 'Cobros y facturas del mes' }).click()
  await expect(page.locator('[data-prueba="cuadre"]')).toHaveAttribute('data-cuadra', 'no', { timeout: 30_000 })
  await expect(page.locator('[data-prueba="guardar"]')).toBeDisabled()
  // Con el visto bueno, el paso 4 abre «Emitir las facturas».
  e.vistoBueno = true
  await page.reload()
  await expect(page.locator('[data-prueba="paso-visible"]')).toHaveText('Paso 4 de 5', { timeout: 30_000 })
  await page.locator('[data-prueba="emitir-sumied"]').getByRole('button', { name: 'Emitir las facturas' }).click()
  await expect(page.locator('[data-prueba="bloqueo-emitir"]')).toContainText('Los cobros y las facturas del mes no cuadran', { timeout: 30_000 })
  await expect(page.locator('[data-prueba="emitir-todo"]')).toBeDisabled()
  expect(errores, 'errores de la página').toEqual([])
})

// ── R23u (Julio, 01/12) · «Revisar las N facturas» revisa TODAS las del mes, a 1366 y a 1920 ─────────────────────────────────
// Las 4 de la serie 1, dos de Contasimple (serie 3: la 107 de GoCardless y la 108, la línea de Contasimple de un cobro del banco,
// como la 3/54 de QBO) y una simplificada (serie S, sin destinatario, con su nota interna). La 108 está sin revisar: «Emitir»
// lo dice y no deja; en la revisión, «Sin revisar (1)» lleva a ella, con «Está bien»; la simplificada está «Revisada al decidir».
for (const tam of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }] as const) {
  test(`R23u · «Revisar las 7 facturas» a ${tam.width}: la serie 1, Contasimple (la del banco) y una simplificada`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Facturar el mes, en el ordenador')
    test.setTimeout(180_000)
    await page.setViewportSize(tam)
    const errores: string[] = []
    page.on('pageerror', (x) => errores.push(x.message))
    const s = await entrarComo(page, CUENTA_A.email)
    const Q = await empresa(s)
    const { mandadas } = await simular(page, Q)
    const e = await simularEmitir(page)
    const filas = await revisadas(page, mandadas)
    // Lo que apunta «Está bien», para que al volver a leer salga revisada.
    await page.route(/\/rest\/v1\/rpc\/conta_factura_revisar$/, (r) => {
      const b = (r.request().postDataJSON() ?? {}) as Fila
      filas.push({ cliente: b.p_cliente, serie: b.p_serie, total: Number(b.p_total), estado: 'bien', frase: null, quien: 'Admin Norte', at: new Date().toISOString(), por_decision: null, decision_at: null })
      return objeto(r, { id: 'r-108', frase: `Apuntado: la factura del cliente ${String(b.p_cliente)} está bien.` })
    })
    const BANCO = { cliente: 108, nombre: 'Transportes de Prueba, S.L.', cobros: ['mov:00000000-0000-4000-8000-000000000108:l3'], total_cent: 2420, suplidos: [],
      lineas: [{ concepto: 'Contasimple · octubre 2026', base_cent: 2000, iva_cent: 420 }],
      pdf: { filas: [{ tipo: 'linea', nombre: 'Contasimple', mes: 'octubre 2026', explicacion: null, cantidad: 1, precioCent: 2000, importeCent: 2000 }],
        pago: { forma: 'Transferencia bancaria', detalle: null }, pagado: { fecha: '2026-11-16', cent: 2420 } } }
    const GC = { cliente: 107, nombre: 'Software de Prueba, S.L.', cobros: ['PM20'], total_cent: 3630, suplidos: [],
      lineas: [{ concepto: 'Contasimple · octubre 2026', base_cent: 3000, iva_cent: 630 }],
      pdf: { filas: [{ tipo: 'linea', nombre: 'Contasimple', mes: 'octubre 2026', explicacion: null, cantidad: 1, precioCent: 3000, importeCent: 3000 }],
        pago: { forma: 'Domiciliación bancaria SEPA', detalle: 'IBAN ES•• •••• •••• •••• •••• 0020' }, pagado: { fecha: '2026-11-04', cent: 3630 } } }
    await page.route(/\/rest\/v1\/rpc\/conta_qbo_contasimple_del_mes/, (r) => objeto(r, { facturas: [GC, BANCO], fuera: [], n: 2, cent: 6050, mes_servicio: 'octubre 2026' }))
    await page.route(/\/rest\/v1\/rpc\/conta_qbo_simplificadas_del_mes/, (r) => objeto(r, { mes: MES, serie_lista: true, ejercicio: 2026, siguiente: 1, simplificadas: [
      { clave: 'tpv:2026-11-09T14:43:54Z|60.00', fecha: '2026-11-09', via: 'Tarjeta', cent: 6000, abonado: true, concepto: null, texto: 'Cita online, consultas',
        nota: 'Pagó con tarjeta en la web y no dio su NIF', quien: 'Admin Norte', at: '2026-11-30T17:21:48Z', invoice_id: null }] }))
    await page.goto(`/conta/ventas/clientes-y-cuotas/facturar?empresa=${Q}&mes=${MES}`, { timeout: 30_000 })

    // 1 · El botón del paso 3: las 7, con su desglose.
    await expect(page.locator('[data-prueba="paso-visible"]')).toHaveText('Paso 3 de 5', { timeout: 30_000 })
    const paso3 = page.locator('[data-prueba="paso-3"]')
    await expect(paso3.locator('[data-prueba="revisar"]').getByRole('button')).toHaveText('Revisar las 7 facturas', { timeout: 30_000 })
    await expect(paso3.locator('[data-prueba="desglose-revisar"]')).toHaveText('4 de la serie 1 · 2 de Contasimple · 1 simplificada.')

    // 2 · Con el visto bueno dado antes, «Emitir» no deja: falta una por revisar (la 108).
    e.vistoBueno = true
    await page.reload()
    await expect(page.locator('[data-prueba="paso-visible"]')).toHaveText('Paso 4 de 5', { timeout: 30_000 })
    await page.locator('[data-prueba="emitir-sumied"]').getByRole('button', { name: 'Emitir las facturas' }).click()
    await expect(page.locator('[data-prueba="bloqueo-emitir"]')).toHaveText('Falta 1 factura por revisar de las 7: revísalas en «Revisar las facturas» («Sin revisar»). Hasta que estén todas, no se emite.', { timeout: 30_000 })
    await expect(page.locator('[data-prueba="emitir-todo"]')).toBeDisabled()
    await foto(page, `r23u-emitir-sin-revisar-${tam.width}`)
    e.vistoBueno = false
    await page.reload()

    // 3 · La revisión: 7 facturas, «Sin revisar (1)» es la 108 de Contasimple, con su forma de pago y su «Está bien».
    await expect(page.locator('[data-prueba="paso-visible"]')).toHaveText('Paso 3 de 5', { timeout: 30_000 })
    await page.locator('[data-prueba="paso-3"] [data-prueba="revisar"]').getByRole('button').click()
    await expect(page.getByRole('heading', { level: 1, name: 'Revisar las facturas de noviembre de 2026' })).toBeVisible({ timeout: 30_000 })
    await expect(page.locator('[data-prueba="numero"]')).toHaveText('7')
    await expect(page.locator('[data-prueba="desglose"]')).toHaveText('4 de la serie 1 · 2 de Contasimple · 1 simplificada')
    await expect(page.locator('[data-prueba="avance-texto"]')).toHaveText('Revisadas 6 de 7')
    await expect(page.locator('[data-prueba="filtro-todas"]')).toHaveText('Todas (7)')
    await page.locator('[data-prueba="sin-revisar"]').click()
    await expect(page.locator('[data-prueba="cual"]')).toHaveText('Factura 1 de 1')
    await expect(page.locator('[data-prueba="serie-factura"]')).toContainText('Factura de Contasimple (serie 3)')
    const factura = page.locator('.r22-trabajo')
    await expect(factura).toContainText('Transportes de Prueba, S.L.')
    await expect(factura).toContainText('Transferencia bancaria')
    await expect(factura).toContainText('24,20')
    await expect(page.locator('[data-prueba="cambiar-cliente"]')).toHaveCount(0)
    await expect(page.locator('[data-prueba="panel-revisor"]').getByRole('button', { name: /^Corregir/ })).toHaveCount(0)
    await foto(page, `r23u-revisar-contasimple-${tam.width}`)
    await page.locator('[data-prueba="esta-bien"]').click()
    await expect(page.locator('[data-prueba="sin-revisar"]')).toHaveText('No queda ninguna sin revisar', { timeout: 30_000 })
    await expect(page.locator('[data-prueba="avance-texto"]')).toHaveText('Revisadas 7 de 7')
    await expect(page.locator('[data-prueba="dar-visto-bueno"]')).toBeVisible()

    // 4 · La simplificada: sin destinatario, con su nota interna (no sale en la factura) y «Revisada al decidir».
    await page.locator('[data-prueba="filtro-todas"]').click()
    await page.getByRole('searchbox', { name: 'Buscar cliente' }).fill('simplificada')
    await expect(page.locator('[data-prueba="cual"]')).toHaveText('Factura 1 de 1')
    await expect(page.locator('[data-prueba="serie-factura"]')).toContainText('Factura simplificada (serie S), sin destinatario')
    await expect(page.locator('[data-prueba="nota-simplificada"]')).toHaveText('Nota interna de QBO (no sale en la factura): Pagó con tarjeta en la web y no dio su NIF')
    await expect(page.locator('[data-prueba="revisada-al-decidir"]')).toContainText('factura simplificada (sin destinatario)')
    await expect(page.locator('[data-prueba="esta-bien"]')).toHaveCount(0)
    await expect(page.locator('.r22-trabajo')).toContainText('Cita online, consultas')
    await foto(page, `r23u-revisar-simplificada-${tam.width}`)

    // 5 · «Descargar para QBO (PDF)» lleva las 7, en el orden de la revisión.
    await page.getByRole('searchbox', { name: 'Buscar cliente' }).fill('')
    const descarga = page.waitForEvent('download')
    await page.locator('[data-prueba="bajar-pdf"]').click()
    await descarga
    await expect(page.locator('[data-prueba="frase-bajar"]')).toContainText('con 7 facturas (4 de la serie 1 · 2 de Contasimple · 1 simplificada)', { timeout: 30_000 })
    expect(errores).toEqual([])
  })
}
