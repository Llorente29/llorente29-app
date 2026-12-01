/// <reference lib="dom" />
// tests/e2e/conta/r22/revisar-facturas.spec.ts
//
// R22a · «Revisar las N facturas» del paso 4 de «Facturar el mes», a 1366: noviembre ya mandado a Cegid (cuatro clientes,
// uno con dos líneas iguales, uno sin facturas anteriores y uno con otro importe). Se prueba cada
// botón: abrir la revisión, «Con avisos (3)» (R23r: antes «Para mirar») y cada aviso lleva a su factura con lo marcado en ámbar, Anterior/Siguiente,
// las flechas del teclado, el buscador, el filtro «Ver: Todas · Sin revisar · Con avisos» (R23r), «Descargar para QBO» (el PDF y el Excel) y «Volver
// al paso 4».
//
// R22c · Con la factura de QBO de la maqueta aprobada: el servicio con su mes, el IBAN oculto con el país del mandato,
// «Pagado el …» y «Pendiente de pago», y nada del revisor dentro de la factura (a 1366 y a 1920): eso va al lado.
//
// R22d · Un texto de más de 45 letras ya no va a «Para mirar» (emite Sumied, Cegid ya no corta). Y la laboral con dos
// trabajadores en una línea, a 1366: en partes iguales se parte en uno por línea con el total igual y la nota en el
// panel; si no se reparte justo, no se parte y va a «Para mirar».
//
// R22e · Los suplidos, a 1366 y a 1920: un trámite de 1.000,00 € (cliente 105) con «Puede llevar suplidos»; «Es suplido
// (sin IVA)» todo y una parte, un importe que no cuadra al céntimo, «Está bien» con el suplido, y «Quitar el suplido».
//
// R22f · «Corregir» en cada línea (sustituye a «Hay un error»), a 1366 y a 1920: la laboral «GESTION LABORAL (2)» sale
// como dos «Trabajador sin nombre» y se corrige con sus nombres (los de Sumied, para elegir) y otro mes; «No se factura»
// la saca de la factura y del total facturado; cada corrección se deshace. «Es suplido» se abre desde el menú.
//
// R22g · «Añadir un texto», a 1366 y a 1920: un cliente con dos vigilancias de notificaciones de 15,00 € (con la forma de
// los de noviembre: una «Vigilancia de Notificaciones» y otra con el nombre de la empresa detrás) sale con «Dos líneas
// iguales»; en la segunda, «Añadir un texto» propone el nombre limpio, se guarda, sale en la factura detrás del mes y
// el aviso se va; «Cambiar» y vaciarlo lo quita. El PDF se baja con la factura así.
//
// R23k · «Cambiar el cliente» de una factura (con la frase de confirmación) y «Repartir entre dos clientes» una línea
// (propone la mitad, dice lo que se queda y lo que se va), a 1366 y a 1920. Lo de Cegid se simula: nada sale a Cegid.
//
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad. Lo que la pantalla LEE se simula (como en
// ../r21/facturar-mes.spec.ts), con datos inventados (T11). Nada se escribe: ni en Sumied ni en Cegid.

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo, type Sesion } from '../sesion'
import { rest } from '../api'

const DIR = 'docs/conta/capturas/r22'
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

type Fila = Record<string, unknown>
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '*/*' }, body: JSON.stringify(cuerpo) })
const objeto = (r: Route, x: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(x) })

const TRAMITE = 'OTROS TRAMITES CONSTITUCION SOCIEDAD'
const VIG_EMPRESA = 'Vigilancia de Notificaciones ABC EJEMPLO BUSINESS CONSULTING SOCIEDAD LIMITADA'

async function simular(page: Page, Q: string, laboral = false, tramite = false, dos = false, vig = false) {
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
    ...(dos ? [['9', 106, 48.4, 'GESTION LABORAL (2)', '0008']] as [string, number, number, string, string][] : []),
    // R22g · Con `vig`, la 107: dos vigilancias de notificaciones de 15,00 € de base, iguales en la factura.
    ...(vig ? [['10', 107, 18.15, 'Vigilancia de Notificaciones', '0021'], ['11', 107, 18.15, VIG_EMPRESA, '0021']] as [string, number, number, string, string][] : [])]
  const cobros = deQuien.map(([g, , importe]) => ({ gc_id: `PM${g}`, estado: 'paid_out', fecha: `${MES}-04`, importe, suscripcion_gc_id: `SB${g}`, mandato_gc_id: `MD${g}`, motivo_es: null }))
  const suscripciones = deQuien.map(([g]) => ({ gc_id: `SB${g}`, nombre: 'GESTORIA MENSUAL', gc_cliente_id: `CU${g}` }))
  const mandatos = deQuien.map(([g]) => ({ gc_id: `MD${g}`, gc_cliente_id: `CU${g}`, cuenta_final: `1${g}`, cuenta_pais: g === '5' ? 'BE' : 'ES' }))
  const enlaces = deQuien.map(([g, c]) => ({ gc_cliente_id: `CU${g}`, party_id: `p${c}`, estado: 'atado' }))
  const nombres: Record<number, string> = { 101: 'Construcciones Ficticias, S.A.', 102: 'Talleres de Prueba, S.L.', 103: 'Cliente Nuevo de Prueba, S.L.', 104: 'Reformas de Prueba, S.L.',
    ...(tramite ? { 105: 'Sociedad Nueva de Prueba, S.L.' } as Record<number, string> : {}), ...(dos ? { 106: 'Laboral de Prueba, S.L.' } as Record<number, string> : {}),
    ...(vig ? { 107: 'ABC Ejemplo Business Consulting, S.L.' } as Record<number, string> : {}) }
  const nif = (c: number) => `B0000${c}00`.slice(0, 9)
  const fichas = Object.entries(nombres).map(([c, name]) => ({ id: `p${c}`, name, tax_id: nif(Number(c)) }))
  const enlaces430 = Object.keys(nombres).map((c) => ({ entity_id: `p${c}`, company_account: { code: `43000${c}` } }))
  const clientesCegid = Object.entries(nombres).map(([c, nombre]) => ({ codigo: Number(c), nombre_comercial: null, nombre_fiscal: nombre, nif: nif(Number(c)), conceptos: [] as Fila[], leido_at: '2026-11-27T02:00:00Z' }))
  const conceptosCegid = [{ codigo: '00001', descripcion: 'GESTORÍA MENSUAL', por_iva: 21, con_retencion: false, iva_incluido: false }, { codigo: '0008', descripcion: 'GESTION LABORAL', por_iva: 21, con_retencion: false, iva_incluido: false },
    { codigo: '0039', descripcion: 'OTROS TRAMITES Y GESTIONES', por_iva: 21, con_retencion: false, iva_incluido: false },
    { codigo: '0021', descripcion: 'VIGILANCIA DE NOTIFICACIONES', por_iva: 21, con_retencion: false, iva_incluido: false }]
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
    // R23k · «Cambiar el cliente» y «Repartir entre dos clientes»: lo que haría conta-cegid-mandar, en lo leído.
    if (b.accion === 'cambiar_cliente') {
      let n = 0
      for (const x of mandadas) if (x.cliente === Number(b.de)) { x.cliente = Number(b.a); x.incidencia += 100; n++ }
      return objeto(r, { ok: true, hechas: n, frase: `Hecho: la factura (${n} líneas) es ahora del cliente ${b.a}; en Cegid se quitó la del cliente de antes y se mandó la del nuevo. Vuelve a mirarla.` })
    }
    if (b.accion === 'repartir') {
      const x = mandadas.find((m) => m.gc_cobro_id === b.clave)!
      const otra = Number(b.cent) / 100
      mandadas.push({ ...x, gc_cobro_id: `${x.gc_cobro_id}:reparto`, cliente: Number(b.a), incidencia: 900, total: otra, base: Math.round((otra / 1.21) * 100) / 100 })
      x.total = Math.round((x.total - otra) * 100) / 100; x.base = Math.round((x.total / 1.21) * 100) / 100
      const eur = (n: number) => new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)
      return objeto(r, { ok: true, frase: `Repartido: ${eur(x.total)} € se quedan en la factura del cliente ${x.cliente} y ${eur(otra)} € van a la del cliente ${b.a}. Vuelve a mirar las dos.` })
    }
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

const foto = async (page: Page, nombre: string, completa = true) => {
  mkdirSync(DIR, { recursive: true })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: `${DIR}/${nombre}.png`, fullPage: completa })
}

test('«Revisar las 4 facturas» a 1366: para mirar, navegar, buscar, filtrar y bajar el PDF y el Excel para QBO', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Facturar el mes, en el ordenador')
  test.setTimeout(150_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email)
  const Q = await empresa(s)
  const { pedidas } = await simular(page, Q)
  await page.goto(`/conta/ventas/clientes-y-cuotas/facturar?empresa=${Q}&mes=${MES}`, { timeout: 30_000 })
  await expect(page.locator('[data-prueba="paso-visible"]')).toHaveText('Paso 4 de 5', { timeout: 30_000 })
  await expect(page.locator('[data-prueba="cifra-cegid"]')).toHaveText('629,20 € · 4 facturas')

  // Abrir la revisión.
  await page.getByRole('button', { name: 'Revisar las 4 facturas' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Revisar las facturas de noviembre de 2026' })).toBeVisible()
  await expect(page.locator('[data-prueba="total"]')).toHaveText('629,20 €')
  await expect(page.locator('[data-prueba="numero"]')).toHaveText('4')
  await expect(page.locator('[data-prueba="no-cuadran"]')).toHaveCount(0)
  await expect(page.locator('[data-prueba="no-cuadra-paso4"]')).toHaveCount(0)
  await expect(page.locator('[data-prueba="cual"]')).toHaveText('Factura 1 de 4')
  const hoja = page.locator('[data-prueba="factura"]')
  await expect(hoja.locator('[data-prueba="cliente"]')).toHaveText('Construcciones Ficticias, S.A.')
  // R22c · La factura de la maqueta aprobada: el servicio con su mes (QBO cobra a mes vencido), sin número ni fecha
  // todavía, pagada el día del cobro, con el IBAN oculto; y nada del revisor dentro.
  await expect(page.locator('[data-prueba="revisor"]')).toContainText('Borrador: el número y la fecha se ponen al emitir')
  await expect(hoja.locator('[data-prueba="numero-factura"]')).toHaveText('Nº se pone al emitir')
  await expect(hoja.locator('[data-prueba="fecha-factura"]')).toHaveText('Fecha: Se pone al emitir')
  await expect(hoja.locator('[data-prueba="linea"]')).toHaveCount(1)
  await expect(hoja.locator('[data-prueba="linea"]')).toContainText('Gestoría mensual · octubre 2026')
  await expect(hoja.locator('[data-prueba="servicio"]')).toHaveText(['Gestoría mensual'])
  await expect(hoja.locator('[data-prueba="forma-de-pago"]')).toContainText('Domiciliación bancaria SEPA')
  await expect(hoja.locator('[data-prueba="iban"]')).toHaveText('IBAN ES•• •••• •••• •••• •••• ••11')
  await expect(hoja.locator('[data-prueba="pagado"]')).toContainText('Pagado el 04/11/2026')
  await expect(hoja.locator('[data-prueba="pagado"]')).toContainText('−121,00 €')
  await expect(hoja.locator('[data-prueba="pendiente"]')).toContainText('Pendiente de pago')
  await expect(hoja.locator('[data-prueba="pendiente"]')).toContainText('0,00 €')
  for (const fuera of ['Concepto de Cegid', 'VERI*FACTU', 'GoCardless', 'GESTION MENSUAL']) await expect(hoja).not.toContainText(fuera)
  await expect(page.locator('[data-prueba="revisor"] [data-prueba="concepto"]')).toHaveText(['Concepto de Cegid 00001 · GESTORÍA MENSUAL · serie 1'])
  await expect(hoja.locator('[data-prueba="total-factura"]')).toHaveText('121,00 €')
  await expect(hoja.locator('[data-prueba="base"]')).toHaveText('100,00 €')
  await expect(hoja.locator('[data-prueba="iva"]')).toHaveText('21,00 €')

  // «Con avisos (3)» (R23r: antes «Para mirar»; cuenta las facturas sin revisar con avisos): dos líneas iguales (las dos
  // de 102 salen «Gestoría mensual · octubre 2026»), el cliente sin facturas anteriores y el importe distinto. R22d: el
  // texto de más de 45 letras ya no.
  const mirar = page.locator('[data-prueba="con-avisos"]')
  await expect(mirar).toHaveText('Con avisos (3)')
  await expect(mirar).toHaveAttribute('title', 'Avisos para QBO; no salen en la factura del cliente')
  await expect(page.locator('[data-prueba="sin-revisar"]')).toHaveText('Sin revisar (4)')
  await mirar.click()
  const avisos = page.locator('[data-prueba="aviso"]')
  await expect(avisos).toHaveCount(3)
  await expect(page.locator('[data-prueba="lista-mirar"]')).not.toContainText('45 letras')
  await foto(page, 'barra-para-mirar-1366', false)
  // Las dos líneas iguales llevan a la 102, con la segunda en ámbar.
  await avisos.filter({ hasText: 'Talleres de Prueba' }).click()
  await expect(page.locator('[data-prueba="lista-mirar"]')).toHaveCount(0)
  await expect(page.locator('[data-prueba="cual"]')).toHaveText('Factura 2 de 4')
  await expect(hoja.locator('[data-prueba="linea"]')).toHaveCount(2)
  await expect(hoja.locator('[data-prueba="servicio"]')).toHaveText(['Gestoría mensual', 'Gestoría mensual'])
  // Lo del revisor, fuera de la factura: la línea marcada, con su texto de GoCardless entero y sin corte.
  await expect(hoja).not.toContainText(LARGO)
  const marcada = page.locator('[data-prueba="revisor"] [data-prueba="origen-linea"][data-marca="si"]')
  await expect(marcada).toHaveCount(1)
  await expect(marcada.locator('[data-prueba="texto"]')).toHaveText(LARGO)
  await expect(page.locator('[data-prueba="revisor"]')).not.toContainText('45 letras')
  await expect(hoja.locator('[data-prueba="total-factura"]')).toHaveText('121,00 €')
  await foto(page, 'factura-borrador-1366')
  // El importe distinto lleva a la 104, con el total en ámbar y lo de antes.
  await mirar.click()
  await avisos.filter({ hasText: 'Reformas de Prueba' }).click()
  await expect(page.locator('[data-prueba="cual"]')).toHaveText('Factura 4 de 4')
  await expect(page.locator('[data-prueba="avisos-factura"] [data-prueba="antes"]')).toHaveText('Antes: octubre 121,00 €')
  await expect(hoja).not.toContainText('Antes:')
  // El IBAN oculto con el país real de la cuenta de su mandato.
  await expect(hoja.locator('[data-prueba="iban"]')).toHaveText('IBAN BE•• •••• •••• •••• •••• ••15')
  await foto(page, 'factura-importe-1366')

  // Anterior / Siguiente y las flechas.
  await expect(page.locator('[data-prueba="siguiente"]')).toBeDisabled()
  await page.locator('[data-prueba="anterior"]').click()
  await expect(page.locator('[data-prueba="cual"]')).toHaveText('Factura 3 de 4')
  await expect(hoja.locator('[data-prueba="cliente"]')).toHaveText('Cliente Nuevo de Prueba, S.L.')
  await page.locator('[data-prueba="siguiente"]').click()
  await expect(page.locator('[data-prueba="cual"]')).toHaveText('Factura 4 de 4')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('[data-prueba="cual"]')).toHaveText('Factura 2 de 4')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('[data-prueba="cual"]')).toHaveText('Factura 3 de 4')

  // El buscador y el filtro (R23r: «Ver: Todas · Sin revisar · Con avisos»).
  const buscar = page.getByRole('searchbox', { name: 'Buscar cliente' })
  await buscar.fill('reformas')
  await expect(page.locator('[data-prueba="cual"]')).toHaveText('Factura 1 de 1')
  await expect(hoja.locator('[data-prueba="cliente"]')).toHaveText('Reformas de Prueba, S.L.')
  await buscar.fill('nadie así')
  await expect(page.locator('[data-prueba="sin-resultados"]')).toHaveText('Ningún cliente con «nadie así».')
  await buscar.fill('')
  await page.locator('[data-prueba="filtro-con-avisos"]').click()
  await expect(page.locator('[data-prueba="cual"]')).toHaveText(/de 3$/)
  await page.locator('[data-prueba="filtro-todas"]').click()
  await expect(page.locator('[data-prueba="cual"]')).toHaveText(/de 4$/)

  // «Descargar para QBO»: el PDF con las 4 y el Excel.
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.locator('[data-prueba="bajar-pdf"]').click()])
  expect(pdf.suggestedFilename()).toMatch(/^Facturas-2026-11-.*-borrador\.pdf$/)
  await expect(page.locator('[data-prueba="frase-bajar"]')).toContainText('con 4 facturas')
  const [xlsx] = await Promise.all([page.waitForEvent('download'), page.locator('[data-prueba="bajar-excel"]').click()])
  expect(xlsx.suggestedFilename()).toMatch(/\.xlsx$/)
  await expect(page.locator('[data-prueba="frase-bajar"]')).toContainText('5 líneas de 4 facturas')

  // «Volver al paso 4».
  await page.locator('[data-prueba="volver"]').click()
  await expect(page.locator('[data-prueba="paso-visible"]')).toHaveText('Paso 4 de 5')
  // Nada se ha mandado ni escrito: solo se ha leído.
  expect(pedidas.filter((p) => p.accion !== 'banco_leer')).toEqual([])
  expect(errores).toEqual([])
})

// ── R22d · La laboral con dos trabajadores en una línea, a 1366 ──────────────────────────────────────────────────────
test('R22d · la laboral con dos trabajadores a 1366: partida en uno por línea con el total igual; la que no se reparte justo, a «Para mirar»', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Facturar el mes, en el ordenador')
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email)
  const Q = await empresa(s)
  const { pedidas } = await simular(page, Q, true)
  await page.goto(`/conta/ventas/clientes-y-cuotas/facturar?empresa=${Q}&mes=${MES}`, { timeout: 30_000 })
  await expect(page.locator('[data-prueba="paso-visible"]')).toHaveText('Paso 4 de 5', { timeout: 30_000 })
  // 629,20 + 48,40 + 30,26: la base y el total de cada factura no cambian por partir.
  await expect(page.locator('[data-prueba="cifra-cegid"]')).toHaveText('707,86 € · 4 facturas')
  await page.getByRole('button', { name: 'Revisar las 4 facturas' }).click()
  await expect(page.locator('[data-prueba="total"]')).toHaveText('707,86 €')
  await expect(page.locator('[data-prueba="no-cuadran"]')).toHaveCount(0)
  const buscar = page.getByRole('searchbox', { name: 'Buscar cliente' })
  await buscar.fill('cliente nuevo')
  await expect(page.locator('[data-prueba="cual"]')).toHaveText('Factura 1 de 1')
  const hoja = page.locator('[data-prueba="factura"]')
  await expect(hoja.locator('[data-prueba="cliente"]')).toHaveText('Cliente Nuevo de Prueba, S.L.')
  // En la factura: el grupo «Gestión laboral · octubre 2026» y un trabajador por línea; la de 25,01 entera.
  await expect(hoja.locator('[data-prueba="grupo"]')).toHaveCount(1)
  await expect(hoja.locator('[data-prueba="grupo"]')).toContainText('Gestión laboral · octubre 2026')
  const trabajadores = hoja.locator('[data-prueba="trabajador"]')
  await expect(trabajadores).toHaveCount(3)
  await expect(trabajadores.nth(0)).toContainText('Trabajador Uno')
  await expect(trabajadores.nth(0)).toContainText('20,00 €')
  await expect(trabajadores.nth(1)).toContainText('Trabajadora Dos')
  await expect(trabajadores.nth(1)).toContainText('20,00 €')
  await expect(trabajadores.nth(2)).toContainText('Trabajador Tres y Trabajadora Cuatro')
  await expect(trabajadores.nth(2)).toContainText('25,01 €')
  await expect(hoja.locator('[data-prueba="base"]')).toHaveText('185,01 €')
  await expect(hoja.locator('[data-prueba="iva"]')).toHaveText('38,85 €')
  await expect(hoja.locator('[data-prueba="total-factura"]')).toHaveText('223,86 €')
  for (const fuera of ['partida', 'GESTION LABORAL']) await expect(hoja).not.toContainText(fuera)
  // En el panel: la línea de GoCardless entera, con «Partida en 2 trabajadores»; la otra, en ámbar.
  const origen = page.locator('[data-prueba="revisor"] [data-prueba="origen-linea"]')
  await expect(origen).toHaveCount(3)
  const partida = origen.filter({ has: page.locator('[data-prueba="partida"]') })
  await expect(partida).toHaveCount(1)
  await expect(partida.locator('[data-prueba="texto"]')).toHaveText(LABORAL_PARTE)
  await expect(partida.locator('[data-prueba="partida"]')).toHaveText('Partida en 2 trabajadores')
  await expect(partida).toContainText('Gestión laboral · octubre 2026 › Trabajador Uno · Trabajadora Dos')
  const marcada = page.locator('[data-prueba="revisor"] [data-prueba="origen-linea"][data-marca="si"]')
  await expect(marcada).toHaveCount(1)
  await expect(marcada.locator('[data-prueba="texto"]')).toHaveText(LABORAL_NO_PARTE)
  await expect(page.locator('[data-prueba="avisos-factura"]')).toContainText('Dos trabajadores en una línea')
  await expect(page.locator('[data-prueba="avisos-factura"]')).toContainText(LABORAL_NO_PARTE)
  await foto(page, 'laboral-partida-1366')
  // En «Para mirar», la que no se parte; la partida, no.
  await buscar.fill('')
  const mirar = page.locator('[data-prueba="con-avisos"]')
  await mirar.click()
  const avisos = page.locator('[data-prueba="aviso"]')
  await expect(avisos.filter({ hasText: 'Dos trabajadores' })).toHaveCount(1)
  await expect(page.locator('[data-prueba="lista-mirar"]')).not.toContainText(LABORAL_PARTE)
  // Nada se ha mandado ni escrito.
  expect(pedidas.filter((p) => p.accion !== 'banco_leer')).toEqual([])
  expect(errores).toEqual([])
})

// ── R22b · «Está bien», «Hay un error» y «Todo correcto: QBO da el visto bueno», a 1366 y a 1920 ─────────────────────
// Lo revisado y el visto bueno se simulan con su estado (lo que la base guardaría): así se ve que cada botón manda lo que
// tiene que mandar y que la pantalla enseña lo que la base contesta. La base de verdad la prueba
// supabase/staging/sql/20261128_r22b_revision_qbo_prueba.sql.
async function simularRevision(page: Page) {
  const guardadas = new Map<number, Fila>()
  let visto: Fila | null = null
  const llamadas: { que: string; cuerpo: Fila }[] = []
  await page.route(/\/rest\/v1\/conta_factura_revision\?/, (r) => json(r, [...guardadas.values()]))
  await page.route(/\/rest\/v1\/conta_factura_visto_bueno\?/, (r) => {
    if ((r.request().headers()['accept'] ?? '').includes('vnd.pgrst.object')) {
      return visto ? objeto(r, visto) : r.fulfill({ status: 406, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST116', message: 'Sin filas' }) })
    }
    return json(r, visto ? [visto] : [])
  })
  await page.route(/\/rest\/v1\/rpc\/conta_factura_revisar$/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    llamadas.push({ que: 'revisar', cuerpo: b })
    guardadas.set(Number(b.p_cliente), { cliente: b.p_cliente, serie: b.p_serie, total: Number(b.p_total), estado: b.p_estado, frase: b.p_frase ?? null, quien: 'Persona de Prueba', at: '2026-11-28T10:15:00Z' })
    return objeto(r, { id: `r${guardadas.size}`, frase: b.p_estado === 'bien' ? `Apuntado: la factura del cliente ${b.p_cliente} está bien.` : `Apuntado: la factura del cliente ${b.p_cliente} tiene un error. Sale en Pendientes.` })
  })
  await page.route(/\/rest\/v1\/rpc\/conta_factura_revision_todo_correcto$/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    llamadas.push({ que: 'todo_correcto', cuerpo: b })
    visto = { serie: '1', total: Number(b.p_total), facturas: b.p_facturas, quien: 'Persona de Prueba', at: '2026-11-28T10:20:00Z' }
    return objeto(r, { id: 'v1', frase: 'QBO da el visto bueno a las 4 facturas. Apuntado: Cegid da 629,20 € en 4 facturas de la serie 1 de noviembre. Listado para QBO.' })
  })
  return { llamadas }
}

for (const ancho of [1366, 1920]) {
  test(`«Está bien» y «Todo correcto» a ${ancho} (sin «Hay un error»): cada botón, el teclado y el avance`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Facturar el mes, en el ordenador')
    test.setTimeout(150_000)
    await page.setViewportSize({ width: ancho, height: ancho === 1366 ? 768 : 1080 })
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))
    const s = await entrarComo(page, CUENTA_A.email)
    const Q = await empresa(s)
    const { pedidas } = await simular(page, Q)
    const { llamadas } = await simularRevision(page)
    await page.goto(`/conta/ventas/clientes-y-cuotas/facturar?empresa=${Q}&mes=${MES}`, { timeout: 30_000 })
    await expect(page.locator('[data-prueba="paso-visible"]')).toHaveText('Paso 4 de 5', { timeout: 30_000 })
    await page.getByRole('button', { name: 'Revisar las 4 facturas' }).click()
    const cual = page.locator('[data-prueba="cual"]')
    const avance = page.locator('[data-prueba="avance-texto"]')
    const estado = page.locator('[data-prueba="estado-factura"]')
    const fraseRev = page.locator('[data-prueba="frase-revision"]')
    const darVisto = page.locator('[data-prueba="dar-visto-bueno"]')
    await expect(cual).toHaveText('Factura 1 de 4')
    await expect(avance).toHaveText('Revisadas 0 de 4')
    await expect(estado).toHaveText('Sin revisar.')
    // R22c · A este ancho también: la factura es la del cliente, sin nada del revisor dentro; lo del revisor, al lado.
    await expect(page.locator('[data-prueba="factura"]')).toBeVisible()
    for (const fuera of ['Concepto de Cegid', 'VERI*FACTU', 'GoCardless']) await expect(page.locator('[data-prueba="factura"]')).not.toContainText(fuera)
    await expect(page.locator('[data-prueba="panel-revisor"]')).toContainText('Concepto de Cegid 00001')
    await expect(darVisto).toHaveCount(0)

    // «Está bien» (el botón): la 101, y pasa a la siguiente sin revisar.
    await page.locator('[data-prueba="esta-bien"]').click()
    // R23v · La frase verde era de la 101: en la siguiente ya no sale como si fuera suya; arriba, en gris, «la anterior».
    await expect(fraseRev).toHaveCount(0)
    await expect(page.locator('[data-prueba="frase-anterior"]')).toHaveText('✓ Hecho: la factura anterior, la de Construcciones Ficticias, S.A., quedó como «Está bien».')
    await expect(cual).toHaveText('Factura 2 de 4')
    await expect(avance).toHaveText('Revisadas 1 de 4')
    expect(llamadas[0]).toEqual({ que: 'revisar', cuerpo: { p_company: Q, p_mes: `${MES}-01`, p_serie: '1', p_cliente: 101, p_total: '121.00', p_estado: 'bien', p_frase: null } })

    // R22f · Ya no hay «Hay un error» (ni la tecla E): se corrige la línea («Corregir», la prueba de abajo).
    await expect(page.locator('[data-prueba="hay-un-error"]')).toHaveCount(0)
    await expect(page.locator('[data-prueba="panel-revisor"]')).toContainText('o corrige la línea que esté mal')
    await page.keyboard.press('e')
    await expect(page.locator('[data-prueba="que-esta-mal"]')).toHaveCount(0)
    expect(llamadas).toHaveLength(1)

    // R23r · Lo pendiente: «Sin revisar (3)»; «Con avisos (3)» (la 101 no tiene avisos: 102, 103 y 104).
    const sinRevisar = page.locator('[data-prueba="sin-revisar"]')
    const conAvisos = page.locator('[data-prueba="con-avisos"]')
    await expect(sinRevisar).toHaveText('Sin revisar (3)')
    await expect(conAvisos).toHaveText('Con avisos (3)')

    // El teclado: B (bien) en la 102 (con avisos) y pasa a la 103. Los contadores bajan y la 102 ya no sale como pendiente.
    await page.keyboard.press('b')
    await expect(cual).toHaveText('Factura 3 de 4')
    await expect(sinRevisar).toHaveText('Sin revisar (2)')
    await expect(conAvisos).toHaveText('Con avisos (2)')
    await conAvisos.click()
    await expect(page.locator('[data-prueba="lista-mirar"]')).not.toContainText('Talleres de Prueba')
    await conAvisos.click()
    // En su panel, sus avisos en gris, ya vistos.
    await page.keyboard.press('ArrowLeft')
    await expect(cual).toHaveText('Factura 2 de 4')
    await expect(page.locator('[data-prueba="avisos-factura"]')).toHaveAttribute('data-visto', 'si')
    await expect(page.locator('[data-prueba="avisos-vistos"]')).toHaveText('Visto por Persona de Prueba el 28/11. No hace falta volver a mirarlos.')
    await foto(page, `avisos-vistos-${ancho}`, false)

    // «Sin revisar (2)»: solo las que faltan; B en la 103 y queda la 104; «Está bien» en la última: no queda ninguna.
    await sinRevisar.click()
    await expect(page.locator('[data-prueba="filtro-sin-revisar"]')).toHaveAttribute('aria-pressed', 'true')
    await expect(cual).toHaveText('Factura 1 de 2')
    await foto(page, `sin-revisar-${ancho}`, false)
    await page.keyboard.press('b')
    await expect(cual).toHaveText('Factura 1 de 1')
    await expect(page.locator('[data-prueba="factura"] [data-prueba="cliente"]')).toHaveText('Reformas de Prueba, S.L.')
    await expect(avance).toHaveText('Revisadas 3 de 4')
    await expect(darVisto).toHaveCount(0)
    await page.locator('[data-prueba="esta-bien"]').click()
    await expect(avance).toHaveText('Revisadas 4 de 4')
    await expect(sinRevisar).toHaveText('No queda ninguna sin revisar')
    await expect(page.locator('[data-prueba="sin-resultados"]')).toContainText('No queda ninguna sin revisar.')
    await expect(conAvisos).toHaveCount(0)
    await expect(page.locator('[data-prueba="hay-errores"]')).toHaveCount(0)
    await expect(page.locator('[data-prueba="todo-correcto"]')).toContainText('Las 4 facturas están bien.')
    await foto(page, `todo-correcto-${ancho}`, false)
    await darVisto.click()
    await expect(page.locator('[data-prueba="frase-visto-bueno"]')).toHaveText('QBO da el visto bueno a las 4 facturas. Apuntado: Cegid da 629,20 € en 4 facturas de la serie 1 de noviembre. Listado para QBO.')
    expect(llamadas.at(-1)).toEqual({ que: 'todo_correcto', cuerpo: { p_company: Q, p_mes: `${MES}-01`, p_serie: '1', p_total: '629.20', p_facturas: 4 } })
    await expect(page.locator('[data-prueba="todo-correcto"]')).toContainText('El visto bueno ya está dado: Persona de Prueba, el 28/11, 11:20.')

    // El visto bueno es el del paso 4: al volver, «Facturar el mes» está en el paso 5.
    await page.locator('[data-prueba="volver"]').click()
    await expect(page.locator('[data-prueba="paso-visible"]')).toHaveText('Paso 5 de 5')
    await expect(page.locator('[data-prueba="pendientes"]')).toHaveText('Pendientes: 0')
    // Ni Cegid ni las demás funciones: solo lo revisado y el visto bueno.
    expect(pedidas.filter((p) => p.accion !== 'banco_leer')).toEqual([])
    expect(llamadas.map((x) => x.que)).toEqual(['revisar', 'revisar', 'revisar', 'revisar', 'todo_correcto'])
    expect(errores).toEqual([])
  })
}

// ── R22e · Los suplidos, a 1366 y a 1920 ────────────────────────────────────────────────────────────────────────────
// Los suplidos y lo revisado se simulan con su estado (lo que la base guardaría, con la hora de verdad): así se ve que
// cada botón manda lo que tiene que mandar y que la factura enseña lo que la base contesta. La base de verdad la prueba
// supabase/staging/sql/20261128_r22e_suplidos_prueba.sql.
async function simularSuplidos(page: Page) {
  const filas: Fila[] = []
  const revisadas = new Map<number, Fila>()
  const llamadas: { que: string; cuerpo: Fila }[] = []
  await page.route(/\/rest\/v1\/conta_factura_suplido\?/, (r) => json(r, filas))
  await page.route(/\/rest\/v1\/conta_factura_revision\?/, (r) => json(r, [...revisadas.values()]))
  await page.route(/\/rest\/v1\/rpc\/conta_factura_suplido_marcar$/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    llamadas.push({ que: 'marcar', cuerpo: b })
    const ahora = new Date().toISOString()
    for (const x of filas) if (x.clave === b.p_clave && !x.deshecho_at) x.deshecho_at = ahora
    filas.push({ cliente: b.p_cliente, serie: b.p_serie, clave: b.p_clave, importe: Number(b.p_importe), frase: b.p_frase, quien: 'Persona de Prueba', at: ahora, deshecho_at: null })
    // Como _conta_gestoria_euros: con el punto de los miles también en 1.000 (es-ES no lo pone con 4 cifras).
    const eur = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' } as Intl.NumberFormatOptions).format(Number(b.p_importe))
    return objeto(r, { id: `s${filas.length}`, frase: `Apuntado: ${eur} € de suplido (sin IVA), «${b.p_frase}», en la factura del cliente ${b.p_cliente}.` })
  })
  await page.route(/\/rest\/v1\/rpc\/conta_factura_suplido_deshacer$/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    llamadas.push({ que: 'deshacer', cuerpo: b })
    for (const x of filas) if (x.clave === b.p_clave && !x.deshecho_at) x.deshecho_at = new Date().toISOString()
    return objeto(r, { frase: `Quitado el suplido de la factura del cliente ${b.p_cliente}: la línea vuelve a ir entera con IVA.` })
  })
  await page.route(/\/rest\/v1\/rpc\/conta_factura_revisar$/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    llamadas.push({ que: 'revisar', cuerpo: b })
    revisadas.set(Number(b.p_cliente), { cliente: b.p_cliente, serie: b.p_serie, total: Number(b.p_total), estado: b.p_estado, frase: null, quien: 'Persona de Prueba', at: new Date().toISOString() })
    return objeto(r, { id: 'r1', frase: `Apuntado: la factura del cliente ${b.p_cliente} está bien.` })
  })
  return { llamadas }
}

for (const ancho of [1366, 1920]) {
  test(`R22e · los suplidos a ${ancho}: «Es suplido» todo y una parte, el total igual a lo cobrado, revisarla y «Quitar el suplido»`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Facturar el mes, en el ordenador')
    test.setTimeout(150_000)
    await page.setViewportSize({ width: ancho, height: ancho === 1366 ? 768 : 1080 })
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))
    const s = await entrarComo(page, CUENTA_A.email)
    const Q = await empresa(s)
    const { pedidas } = await simular(page, Q, false, true)
    const { llamadas } = await simularSuplidos(page)
    await page.goto(`/conta/ventas/clientes-y-cuotas/facturar?empresa=${Q}&mes=${MES}`, { timeout: 30_000 })
    await expect(page.locator('[data-prueba="paso-visible"]')).toHaveText('Paso 4 de 5', { timeout: 30_000 })
    await expect(page.locator('[data-prueba="cifra-cegid"]')).toHaveText('1.629,20 € · 5 facturas')
    await page.getByRole('button', { name: 'Revisar las 5 facturas' }).click()
    await page.getByRole('searchbox', { name: 'Buscar cliente' }).fill('sociedad nueva')
    await expect(page.locator('[data-prueba="cual"]')).toHaveText('Factura 1 de 1')
    const hoja = page.locator('[data-prueba="factura"]')
    const panel = page.locator('[data-prueba="panel-revisor"]')
    const base = hoja.locator('[data-prueba="base"]')
    const iva = hoja.locator('[data-prueba="iva"]')
    const totalF = hoja.locator('[data-prueba="total-factura"]')
    const lineaSup = hoja.locator('[data-prueba="linea-suplido"]')
    const frase = panel.locator('[data-prueba="frase-correccion"]')
    await expect(hoja.locator('[data-prueba="cliente"]')).toHaveText('Sociedad Nueva de Prueba, S.L.')
    // Antes: todo con IVA (826,45 + 173,55) y «Puede llevar suplidos» en el panel y en «Para mirar».
    await expect(base).toHaveText('826,45 €')
    await expect(iva).toHaveText('173,55 €')
    await expect(totalF).toHaveText('1.000,00 €')
    await expect(lineaSup).toHaveCount(0)
    await expect(page.locator('[data-prueba="avisos-factura"]')).toContainText('Puede llevar suplidos')
    await expect(page.locator('[data-prueba="avisos-factura"]')).toContainText('«Otros trámites» de 1.000,00 €')

    // «Es suplido (sin IVA)»: el panel de la derecha de la maqueta, con «Todo» por defecto. Sin «Qué es», lo pide y no
    // manda nada.
    await panel.locator('[data-prueba="corregir"]').click()
    await panel.locator('[data-prueba="es-suplido"]').click()
    // El panel «Es suplido» va en el body, encima de todo (no dentro del panel del revisor).
    const caja = page.locator('[data-prueba="caja-suplido"]')
    const importe = caja.locator('[data-prueba="importe-suplido"]')
    const que = caja.locator('[data-prueba="frase-suplido"]')
    await expect(caja.getByRole('heading', { name: 'Es suplido (sin IVA)' })).toBeVisible()
    await expect(caja).toContainText('Otros trámites y gestiones · 1.000,00 € cobrados')
    await expect(caja.locator('[data-prueba="suplido-todo"]')).toBeChecked()
    await expect(caja).toContainText('Todo: 1.000,00 €')
    await expect(importe).toHaveCount(0)
    await expect(que).toBeFocused()
    await caja.locator('[data-prueba="guardar-suplido"]').click()
    await expect(caja.locator('[data-prueba="falta-suplido"]')).toHaveText('Escribe qué es: sale en la factura (por ejemplo: Notaría y registro).')
    expect(llamadas).toEqual([])
    await foto(page, `suplido-dialogo-${ancho}`, false)
    // Escape cierra sin guardar.
    await que.press('Escape')
    await expect(caja).toHaveCount(0)

    // Todo suplido: la línea sale en «Suplidos», sin IVA; base e IVA a 0 y el total, lo cobrado.
    await panel.locator('[data-prueba="corregir"]').click()
    await panel.locator('[data-prueba="es-suplido"]').click()
    await que.fill('Notaría y registro constitución')
    await caja.locator('[data-prueba="guardar-suplido"]').click()
    await expect(frase).toHaveText('Apuntado: 1.000,00 € de suplido (sin IVA), «Notaría y registro constitución», en la factura del cliente 105.')
    expect(llamadas[0]).toEqual({ que: 'marcar', cuerpo: { p_company: Q, p_mes: `${MES}-01`, p_serie: '1', p_cliente: 105, p_clave: 'PM8', p_importe: '1000.00', p_frase: 'Notaría y registro constitución' } })
    await expect(lineaSup).toHaveCount(1)
    await expect(lineaSup).toContainText('Suplidos · Notaría y registro constitución')
    await expect(lineaSup).toContainText('Sin IVA: pagado en nombre del cliente')
    await expect(lineaSup.locator('[data-prueba="importe-suplido"]')).toHaveText('1.000,00 €')
    await expect(hoja.locator('[data-prueba="linea"]')).toHaveCount(0)
    await expect(base).toHaveText('0,00 €')
    await expect(iva).toHaveText('0,00 €')
    await expect(hoja.locator('[data-prueba="suplidos"]')).toHaveText('1.000,00 €')
    await expect(totalF).toHaveText('1.000,00 €')
    await expect(hoja.locator('[data-prueba="pendiente"]')).toContainText('0,00 €')
    await expect(panel.locator('[data-prueba="suplido-marcado"]')).toContainText('Suplido: 1.000,00 € · Notaría y registro constitución')
    await expect(page.locator('[data-prueba="avisos-factura"]')).not.toContainText('Puede llevar suplidos')
    await foto(page, `suplido-todo-${ancho}`)

    // Una parte (con honorarios): un importe que no deja el resto al céntimo, no; 400,00, sí.
    await panel.locator('[data-prueba="cambiar-suplido"]').click()
    await expect(que).toHaveValue('Notaría y registro constitución')
    await caja.locator('[data-prueba="suplido-parte"]').check()
    await expect(importe).toHaveValue('1.000,00')
    await expect(caja.locator('[data-prueba="resto-suplido"]')).toHaveText('Todo es suplido: no quedan honorarios.')
    await importe.fill('400,04')
    await que.fill('Tasas del registro')
    await expect(caja.locator('[data-prueba="falta-suplido"]')).toHaveText('Con 400,04 € de suplido, el resto no sale al céntimo con el IVA del 21 %: pon 400,03 € o 400,05 €.')
    await caja.locator('[data-prueba="guardar-suplido"]').click()
    expect(llamadas).toHaveLength(1)
    await importe.fill('400')
    await expect(caja.locator('[data-prueba="resto-suplido"]')).toHaveText('El resto, 600,00 €, son honorarios: 495,87 € + IVA')
    await expect(caja.locator('[data-prueba="falta-suplido"]')).toHaveCount(0)
    await foto(page, `suplido-una-parte-${ancho}`, false)
    await importe.press('Enter')
    await expect(frase).toHaveText('Apuntado: 400,00 € de suplido (sin IVA), «Tasas del registro», en la factura del cliente 105.')
    expect(llamadas[1].cuerpo).toMatchObject({ p_clave: 'PM8', p_importe: '400.00', p_frase: 'Tasas del registro' })
    await expect(hoja.locator('[data-prueba="linea"]')).toHaveCount(1)
    await expect(hoja.locator('[data-prueba="linea"] [data-prueba="importe"]')).toHaveText('495,87 €')
    await expect(lineaSup).toContainText('Suplidos · Tasas del registro')
    await expect(base).toHaveText('495,87 €')
    await expect(iva).toHaveText('104,13 €')
    await expect(hoja.locator('[data-prueba="suplidos"]')).toHaveText('400,00 €')
    await expect(totalF).toHaveText('1.000,00 €')
    await expect(panel.locator('[data-prueba="suplido-marcado"]')).toContainText('(el resto, 600,00 €, con IVA)')
    await foto(page, `suplido-parte-${ancho}`)

    // Se revisa como cualquier otra: «Está bien», con el total de siempre.
    await page.locator('[data-prueba="esta-bien"]').click()
    await expect(page.locator('[data-prueba="estado-factura"]')).toContainText('Está bien.')
    expect(llamadas[2]).toEqual({ que: 'revisar', cuerpo: { p_company: Q, p_mes: `${MES}-01`, p_serie: '1', p_cliente: 105, p_total: '1000.00', p_estado: 'bien', p_frase: null } })

    // «Quitar el suplido»: la línea vuelve entera con IVA, y la revisión de antes ya no vale.
    await panel.locator('[data-prueba="quitar-suplido"]').click()
    await expect(frase).toHaveText('Quitado el suplido de la factura del cliente 105: la línea vuelve a ir entera con IVA.')
    expect(llamadas[3]).toEqual({ que: 'deshacer', cuerpo: { p_company: Q, p_mes: `${MES}-01`, p_serie: '1', p_cliente: 105, p_clave: 'PM8' } })
    await expect(lineaSup).toHaveCount(0)
    await expect(base).toHaveText('826,45 €')
    await expect(iva).toHaveText('173,55 €')
    await expect(totalF).toHaveText('1.000,00 €')
    await expect(hoja.locator('[data-prueba="suplidos"]')).toHaveCount(0)
    await expect(page.locator('[data-prueba="estado-factura"]')).toContainText('Ha cambiado: después de revisarla se marcó o se quitó un suplido.')
    await expect(panel.locator('[data-prueba="corregir"]')).toBeVisible()
    // Ni Cegid ni las demás funciones.
    expect(pedidas.filter((p) => p.accion !== 'banco_leer')).toEqual([])
    expect(llamadas.map((x) => x.que)).toEqual(['marcar', 'marcar', 'revisar', 'deshacer'])
    expect(errores).toEqual([])
  })
}

// ── R22f · «Corregir» en cada línea, a 1366 y a 1920 ────────────────────────────────────────────────────────────────
// Las correcciones se simulan con su estado (lo que la base guardaría, con la hora de verdad): así se ve que cada botón
// manda lo que tiene que mandar y que la factura cambia con lo que la base contesta. La base de verdad la prueba
// supabase/staging/sql/20261129_r22f_correcciones_prueba.sql.
async function simularCorrecciones(page: Page) {
  const filas: Fila[] = []
  const llamadas: { que: string; cuerpo: Fila }[] = []
  await page.route(/\/rest\/v1\/conta_factura_correccion\?/, (r) => json(r, filas))
  // Los trabajadores que Sumied ya tiene de la 106 (su ficha en «Clientes y cuotas»); un «(2)» no se propone.
  await page.route(/\/rest\/v1\/conta_linea\?/, (r) => json(r, [{ party_id: 'p106', empleado_nombre: 'TRABAJADORA DE PRUEBA', hasta: null }, { party_id: 'p106', empleado_nombre: 'TRABAJADOR DE EJEMPLO', hasta: null },
    { party_id: 'p106', empleado_nombre: '(2)', hasta: null }]))
  await page.route(/\/rest\/v1\/rpc\/conta_factura_correccion_guardar$/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    llamadas.push({ que: 'guardar', cuerpo: b })
    const ahora = new Date().toISOString()
    for (const x of filas) if (x.clave === b.p_clave && x.tipo === b.p_tipo && !x.deshecho_at) x.deshecho_at = ahora
    filas.push({ cliente: b.p_cliente, serie: b.p_serie, clave: b.p_clave, tipo: b.p_tipo, datos: b.p_datos, quien: 'Persona de Prueba', at: ahora, deshecho_at: null })
    const d = b.p_datos as Fila
    return objeto(r, { id: `c${filas.length}`, frase: b.p_tipo === 'servicio' ? `Apuntada la corrección de la línea en la factura del cliente ${b.p_cliente}.`
      : `Apuntado: la línea no se factura, ya está en la ${d.factura}. Sale de la factura del cliente ${b.p_cliente}.` })
  })
  await page.route(/\/rest\/v1\/rpc\/conta_factura_correccion_deshacer$/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    llamadas.push({ que: 'deshacer', cuerpo: b })
    for (const x of filas) if (x.clave === b.p_clave && x.tipo === b.p_tipo && !x.deshecho_at) x.deshecho_at = new Date().toISOString()
    return objeto(r, { frase: b.p_tipo === 'no_se_factura' ? `Deshecho: la línea vuelve a la factura del cliente ${b.p_cliente}.` : `Deshecha la corrección: la línea vuelve a salir como viene en la factura del cliente ${b.p_cliente}.` })
  })
  return { llamadas }
}

for (const ancho of [1366, 1920]) {
  test(`R22f · «Corregir» a ${ancho}: la laboral «(2)» con sus nombres y otro mes, «No se factura» y «Deshacer»`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Facturar el mes, en el ordenador')
    test.setTimeout(150_000)
    await page.setViewportSize({ width: ancho, height: ancho === 1366 ? 768 : 1080 })
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))
    const s = await entrarComo(page, CUENTA_A.email)
    const Q = await empresa(s)
    const { pedidas } = await simular(page, Q, false, false, true)
    const { llamadas } = await simularCorrecciones(page)
    await page.goto(`/conta/ventas/clientes-y-cuotas/facturar?empresa=${Q}&mes=${MES}`, { timeout: 30_000 })
    await expect(page.locator('[data-prueba="paso-visible"]')).toHaveText('Paso 4 de 5', { timeout: 30_000 })
    await page.getByRole('button', { name: 'Revisar las 5 facturas' }).click()
    await page.getByRole('searchbox', { name: 'Buscar cliente' }).fill('laboral de prueba')
    await expect(page.locator('[data-prueba="cual"]')).toHaveText('Factura 1 de 1')
    const hoja = page.locator('[data-prueba="factura"]')
    const panel = page.locator('[data-prueba="panel-revisor"]')
    const frase = panel.locator('[data-prueba="frase-correccion"]')
    const totalF = hoja.locator('[data-prueba="total-factura"]')
    await expect(page.locator('[data-prueba="correcciones-este"]')).toHaveText('0')
    // «(2)»: dos trabajadores sin nombre a 20,00, nunca un trabajador «2»; y en «Para mirar».
    await expect(hoja).toContainText('Trabajador sin nombre')
    await expect(hoja.getByText('Trabajador sin nombre')).toHaveCount(2)
    await expect(totalF).toHaveText('48,40 €')
    await expect(page.locator('[data-prueba="avisos-factura"]')).toContainText('Laboral sin nombre de trabajador')
    await expect(page.locator('[data-prueba="hay-un-error"]')).toHaveCount(0)

    // «Corregir» abre el menú; en la laboral, sin «Es suplido».
    await panel.locator('[data-prueba="corregir"]').click()
    const menu = panel.locator('[data-prueba="menu-corregir"]')
    await expect(menu).toContainText('El servicio o el mes')
    await expect(menu).toContainText('No se factura')
    await expect(menu.locator('[data-prueba="es-suplido"]')).toHaveCount(0)
    await foto(page, `corregir-menu-${ancho}`, false)

    // «El servicio o el mes»: los dos trabajadores sin nombre, a 20,00; sin nombres no guarda.
    await menu.locator('[data-prueba="corregir-servicio"]').click()
    const caja = page.locator('[data-prueba="caja-servicio"]')
    await expect(caja.getByRole('heading', { name: 'El servicio o el mes' })).toBeVisible()
    await expect(caja.locator('[data-prueba="viene"]')).toHaveText('GESTION LABORAL (2) · 48,40 €')
    await expect(caja.locator('[data-prueba="nombre-trabajador"]')).toHaveCount(2)
    await expect(caja.locator('[data-prueba="importe-trabajador"]').first()).toHaveValue('20,00')
    await caja.locator('[data-prueba="guardar-servicio"]').click()
    await expect(caja.locator('[data-prueba="falta-servicio"]')).toHaveText('Escribe el nombre de cada trabajador, o quita el que sobre.')
    expect(llamadas).toEqual([])
    // Los de Sumied, para elegir (el «(2)» no); «+ Añadir trabajador» y «×» reparten; la suma, igual que la línea.
    const propuestos = caja.locator('[data-prueba="propuesto"]')
    await expect(propuestos).toHaveText(['Trabajadora de Prueba', 'Trabajador de Ejemplo'])
    await propuestos.first().click()
    await caja.locator('[data-prueba="nombre-trabajador"]').nth(1).fill('Persona Escrita a Mano')
    await caja.locator('[data-prueba="anadir-trabajador"]').click()
    const importes = caja.locator('[data-prueba="importe-trabajador"]')
    await expect(importes).toHaveCount(3)
    for (const [k, v] of ['13,33', '13,33', '13,34'].entries()) await expect(importes.nth(k)).toHaveValue(v)
    await caja.locator('[data-prueba="quitar-trabajador"]').last().click()
    await expect(caja.locator('[data-prueba="suma-trabajadores"]')).toHaveText('Suma 40,00 € · igual que la línea (sin IVA)')
    await caja.locator('[data-prueba="importe-trabajador"]').first().fill('25')
    await expect(caja.locator('[data-prueba="suma-trabajadores"]')).toHaveText('Suma 45,00 € y la línea es de 40,00 € (sin IVA): sobran 5,00 €.')
    await caja.locator('[data-prueba="repartir"]').click()
    await caja.locator('[data-prueba="mes-servicio"]').selectOption('2026-09')
    await foto(page, `corregir-servicio-${ancho}`, false)
    await caja.locator('[data-prueba="guardar-servicio"]').click()
    await expect(frase).toHaveText('Apuntada la corrección de la línea en la factura del cliente 106.')
    expect(llamadas[0]).toEqual({ que: 'guardar', cuerpo: { p_company: Q, p_mes: `${MES}-01`, p_serie: '1', p_cliente: 106, p_clave: 'PM9', p_tipo: 'servicio',
      p_datos: { mes: '2026-09', trabajadores: [{ nombre: 'Trabajadora de Prueba', importe: '20.00' }, { nombre: 'Persona Escrita a Mano', importe: '20.00' }] } } })
    // La factura cambia al momento: los dos nombres y septiembre; el total, el mismo; ya no en «Para mirar».
    await expect(hoja).toContainText('Gestión laboral · septiembre 2026')
    await expect(hoja).toContainText('Trabajadora de Prueba')
    await expect(hoja).toContainText('Persona Escrita a Mano')
    await expect(hoja.getByText('Trabajador sin nombre')).toHaveCount(0)
    await expect(totalF).toHaveText('48,40 €')
    await expect(panel.locator('[data-prueba="servicio-corregido"]')).toContainText('Corregido: Gestión laboral · septiembre 2026 · 2 trabajadores')
    await expect(page.locator('[data-prueba="avance-texto"]')).toHaveText('Revisadas 0 de 5 · 1 corregida')
    await expect(page.locator('[data-prueba="correcciones-este"]')).toHaveText('1')
    await foto(page, `corregir-corregido-${ancho}`)

    // «Deshacer»: vuelve como viene.
    await panel.locator('[data-prueba="deshacer-servicio"]').click()
    await expect(frase).toHaveText('Deshecha la corrección: la línea vuelve a salir como viene en la factura del cliente 106.')
    expect(llamadas[1]).toEqual({ que: 'deshacer', cuerpo: { p_company: Q, p_mes: `${MES}-01`, p_serie: '1', p_cliente: 106, p_clave: 'PM9', p_tipo: 'servicio' } })
    await expect(hoja.getByText('Trabajador sin nombre')).toHaveCount(2)

    // «No se factura»: pide la factura; con ella, la factura no se emite y sale del total facturado.
    await panel.locator('[data-prueba="corregir"]').click()
    await panel.locator('[data-prueba="corregir-no-se-factura"]').click()
    const fuera = page.locator('[data-prueba="caja-no-se-factura"]')
    await fuera.locator('[data-prueba="guardar-no-se-factura"]').click()
    await expect(fuera.locator('[data-prueba="falta-no-se-factura"]')).toHaveText('Escribe en qué factura está ya (por ejemplo 2026/1/0412).')
    await fuera.locator('[data-prueba="factura-ya"]').fill('2026/1/0412')
    await foto(page, `corregir-no-se-factura-${ancho}`, false)
    await fuera.locator('[data-prueba="factura-ya"]').press('Enter')
    await expect(frase).toHaveText('Apuntado: la línea no se factura, ya está en la 2026/1/0412. Sale de la factura del cliente 106.')
    expect(llamadas[2].cuerpo).toMatchObject({ p_cliente: 106, p_clave: 'PM9', p_tipo: 'no_se_factura', p_datos: { motivo: 'ya_facturado', factura: '2026/1/0412' } })
    await expect(page.locator('[data-prueba="no-se-emite"]')).toBeVisible()
    await expect(panel.locator('[data-prueba="no-se-factura-marcado"]')).toContainText('No se factura: Ya facturado en la 2026/1/0412.')
    await expect(page.locator('[data-prueba="no-se-factura"]')).toContainText('48,40 €')
    await expect(page.locator('[data-prueba="no-se-factura"]')).toContainText('1 línea · se factura 629,20 €')
    await foto(page, `corregir-no-se-emite-${ancho}`)
    await panel.locator('[data-prueba="deshacer-no-se-factura"]').click()
    await expect(frase).toHaveText('Deshecho: la línea vuelve a la factura del cliente 106.')
    await expect(page.locator('[data-prueba="no-se-emite"]')).toHaveCount(0)
    await expect(totalF).toHaveText('48,40 €')
    // Ni Cegid ni las demás funciones.
    expect(pedidas.filter((p) => p.accion !== 'banco_leer')).toEqual([])
    expect(llamadas.map((x) => x.que)).toEqual(['guardar', 'deshacer', 'guardar', 'deshacer'])
    expect(errores).toEqual([])
  })
}

// ── R22g · «Añadir un texto», a 1366 y a 1920 ─────────────────────────────────────────────────────────────────────
// Con el mismo estado de las correcciones que el R22f. La base de verdad la prueba
// supabase/staging/sql/20261129_r22g_texto_en_la_linea_prueba.sql.
for (const ancho of [1366, 1920]) {
  test(`R22g · «Añadir un texto» a ${ancho}: el nombre propuesto, la línea en la factura y en el PDF, y quitarlo`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Facturar el mes, en el ordenador')
    test.setTimeout(150_000)
    await page.setViewportSize({ width: ancho, height: ancho === 1366 ? 768 : 1080 })
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))
    const s = await entrarComo(page, CUENTA_A.email)
    const Q = await empresa(s)
    const { pedidas } = await simular(page, Q, false, false, false, true)
    const { llamadas } = await simularCorrecciones(page)
    await page.goto(`/conta/ventas/clientes-y-cuotas/facturar?empresa=${Q}&mes=${MES}`, { timeout: 30_000 })
    await expect(page.locator('[data-prueba="paso-visible"]')).toHaveText('Paso 4 de 5', { timeout: 30_000 })
    await page.getByRole('button', { name: 'Revisar las 5 facturas' }).click()
    await page.getByRole('searchbox', { name: 'Buscar cliente' }).fill('abc ejemplo')
    await expect(page.locator('[data-prueba="cual"]')).toHaveText('Factura 1 de 1')
    const hoja = page.locator('[data-prueba="factura"]')
    const panel = page.locator('[data-prueba="panel-revisor"]')
    const frase = panel.locator('[data-prueba="frase-correccion"]')
    const avisos = page.locator('[data-prueba="avisos-factura"]')
    // Las dos líneas, iguales: «Dos líneas iguales» en «Para mirar».
    await expect(hoja.getByText('Vigilancia de notificaciones', { exact: true })).toHaveCount(2)
    await expect(avisos).toContainText('Dos líneas iguales')

    // «Corregir» de la segunda: «Añadir un texto», debajo de «El servicio o el mes».
    const linea = panel.locator('[data-prueba="origen-linea"]').filter({ hasText: 'ABC EJEMPLO' })
    await linea.locator('[data-prueba="corregir"]').click()
    const menu = linea.locator('[data-prueba="menu-corregir"]')
    await expect(menu.getByRole('menuitem').nth(0)).toContainText('El servicio o el mes')
    await expect(menu.getByRole('menuitem').nth(1)).toContainText('Añadir un texto')
    await expect(menu.locator('[data-prueba="anadir-texto"]')).toContainText('Sale en la factura del cliente, junto al servicio')
    await foto(page, `texto-menu-${ancho}`, false)
    await menu.locator('[data-prueba="anadir-texto"]').click()
    const caja = page.locator('[data-prueba="caja-texto"]')
    await expect(caja.getByRole('heading', { name: 'Añadir un texto' })).toBeVisible()
    await expect(caja.locator('[data-prueba="viene"]')).toHaveText(`${VIG_EMPRESA} · 18,15 €`)
    // El texto propuesto, escrito y seleccionado.
    const campo = caja.locator('[data-prueba="texto-linea"]')
    await expect(campo).toHaveValue('ABC Ejemplo Business Consulting, S.L.')
    await expect(campo).toBeFocused()
    expect(await campo.evaluate((x: HTMLInputElement) => [x.selectionStart, x.selectionEnd])).toEqual([0, 'ABC Ejemplo Business Consulting, S.L.'.length])
    await expect(campo).toHaveAttribute('maxlength', '80')
    await foto(page, `texto-caja-${ancho}`, false)
    await caja.locator('[data-prueba="guardar-texto"]').click()
    await expect(frase).toHaveText('Apuntada la corrección de la línea en la factura del cliente 107.')
    expect(llamadas[0]).toEqual({ que: 'guardar', cuerpo: { p_company: Q, p_mes: `${MES}-01`, p_serie: '1', p_cliente: 107, p_clave: 'PM11', p_tipo: 'servicio',
      p_datos: { texto: 'ABC Ejemplo Business Consulting, S.L.' } } })
    // En la factura, detrás del mes; el aviso, fuera; en la línea, el texto con «Cambiar».
    await expect(hoja).toContainText('Vigilancia de notificaciones · octubre 2026 · ABC Ejemplo Business Consulting, S.L.')
    await expect(avisos).not.toContainText('Dos líneas iguales')
    await expect(linea.locator('[data-prueba="texto-de-la-linea"]')).toContainText('Texto en la factura: «ABC Ejemplo Business Consulting, S.L.»')
    await expect(linea.locator('[data-prueba="cambiar-texto"]')).toHaveText('Cambiar')
    await expect(hoja.locator('[data-prueba="total-factura"]')).toHaveText('36,30 €')
    await foto(page, `texto-en-la-linea-${ancho}`)

    // El PDF, con la factura así.
    const [pdf] = await Promise.all([page.waitForEvent('download'), page.locator('[data-prueba="bajar-pdf"]').click()])
    expect(pdf.suggestedFilename()).toMatch(/^Facturas-2026-11-.*-borrador\.pdf$/)
    if (ancho === 1366) await pdf.saveAs(`${DIR}/texto-factura-1366.pdf`)

    // «Cambiar» y vaciarlo: se quita (era lo único corregido: se deshace) y el aviso vuelve.
    await linea.locator('[data-prueba="cambiar-texto"]').click()
    await expect(caja.locator('[data-prueba="texto-linea"]')).toHaveValue('ABC Ejemplo Business Consulting, S.L.')
    await caja.locator('[data-prueba="texto-linea"]').fill('')
    await caja.locator('[data-prueba="guardar-texto"]').click()
    await expect(frase).toHaveText('Deshecha la corrección: la línea vuelve a salir como viene en la factura del cliente 107.')
    expect(llamadas[1]).toEqual({ que: 'deshacer', cuerpo: { p_company: Q, p_mes: `${MES}-01`, p_serie: '1', p_cliente: 107, p_clave: 'PM11', p_tipo: 'servicio' } })
    await expect(hoja).not.toContainText('octubre 2026 · ABC Ejemplo')
    await expect(avisos).toContainText('Dos líneas iguales')
    // Nada se emite ni va a Cegid.
    expect(pedidas.filter((p) => p.accion !== 'banco_leer')).toEqual([])
    expect(llamadas.map((x) => x.que)).toEqual(['guardar', 'deshacer'])
    expect(errores).toEqual([])
  })
}

for (const ancho of [1366, 1920]) {
  test(`R23k · «Cambiar el cliente» y «Repartir entre dos clientes» a ${ancho}`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Facturar el mes, en el ordenador')
    test.setTimeout(150_000)
    await page.setViewportSize({ width: ancho, height: ancho === 1366 ? 768 : 1080 })
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))
    const s = await entrarComo(page, CUENTA_A.email)
    const Q = await empresa(s)
    const { pedidas } = await simular(page, Q)
    await page.goto(`/conta/ventas/clientes-y-cuotas/facturar?empresa=${Q}&mes=${MES}`, { timeout: 30_000 })
    await expect(page.locator('[data-prueba="paso-visible"]')).toHaveText('Paso 4 de 5', { timeout: 30_000 })
    await page.getByRole('button', { name: 'Revisar las 4 facturas' }).click()
    await expect(page.locator('[data-prueba="numero"]')).toHaveText('4')

    // «Cambiar el cliente»: la de Reformas (104, 242,00 €) es de Talleres (102).
    await page.locator('.r22-buscar').fill('Reformas')
    await expect(page.locator('[data-prueba="factura"] [data-prueba="cliente"]')).toHaveText('Reformas de Prueba, S.L.')
    await page.locator('[data-prueba="cambiar-cliente"]').click()
    const caja = page.locator('[data-prueba="caja-cambiar-cliente"]')
    await expect(caja.getByRole('heading', { name: 'Cambiar el cliente' })).toBeVisible()
    await expect(caja.locator('[data-prueba="si-cambiar"]')).toBeDisabled()
    await caja.locator('[data-prueba="buscar-cliente"]').fill('talleres')
    await expect(caja.locator('[data-prueba="opcion-cliente"]')).toHaveCount(1)
    await caja.locator('[data-prueba="opcion-cliente"]').click()
    await expect(caja.locator('[data-prueba="frase-confirmar-cambio"]')).toHaveText(
      'Vas a pasar esta factura de Reformas de Prueba, S.L. a Talleres de Prueba, S.L.: se quita de Cegid la de Reformas de Prueba, S.L. y se manda a Cegid la de Talleres de Prueba, S.L. ¿Cambiar?')
    await foto(page, `cambiar-cliente-${ancho}`, false)
    await caja.locator('[data-prueba="si-cambiar"]').click()
    await expect(caja).toHaveCount(0)
    await expect(page.locator('[data-prueba="frase-cambio"]')).toContainText('es ahora del cliente 102')
    expect(pedidas).toContainEqual(expect.objectContaining({ accion: 'cambiar_cliente', mes: MES, serie: '1', de: 104, a: 102 }))
    // Después de cambiar, se ve la factura del cliente nuevo (sin el buscador de antes), y hay una factura menos.
    await expect(page.locator('[data-prueba="factura"] [data-prueba="cliente"]')).toHaveText('Talleres de Prueba, S.L.')
    await expect(page.locator('.r22-buscar')).toHaveValue('')
    await expect(page.locator('[data-prueba="numero"]')).toHaveText('3')

    // «Repartir entre dos clientes»: el cobro de 145,20 € del 103, la mitad para el 101.
    await page.locator('.r22-buscar').fill('Cliente Nuevo')
    await expect(page.locator('[data-prueba="factura"] [data-prueba="cliente"]')).toHaveText('Cliente Nuevo de Prueba, S.L.')
    await page.locator('[data-prueba="revisor"] [data-prueba="corregir"]').first().click()
    await page.locator('[data-prueba="repartir"]').click()
    const rep = page.locator('[data-prueba="caja-repartir"]')
    await expect(rep.locator('[data-prueba="importe-repartir"]')).toHaveValue('72,60')
    await rep.locator('[data-prueba="buscar-cliente"]').fill('101')
    await rep.locator('[data-prueba="opcion-cliente"]').click()
    await expect(rep.locator('[data-prueba="como-queda-reparto"]')).toContainText('Se quedan 72,60 € en la factura de Cliente Nuevo de Prueba, S.L. y van 72,60 € a la de Construcciones Ficticias, S.A.')
    await rep.locator('[data-prueba="importe-repartir"]').fill('70,04')
    await expect(rep.locator('[data-prueba="falta-repartir"]')).toContainText('no sale al céntimo')
    await expect(rep.locator('[data-prueba="si-repartir"]')).toBeDisabled()
    await rep.locator('[data-prueba="importe-repartir"]').fill('72,60')
    await foto(page, `repartir-${ancho}`, false)
    await rep.locator('[data-prueba="si-repartir"]').click()
    await expect(rep).toHaveCount(0)
    await expect(page.locator('[data-prueba="frase-correccion"]')).toContainText('Repartido')
    expect(pedidas).toContainEqual(expect.objectContaining({ accion: 'repartir', mes: MES, clave: 'PM4', a: 101, cent: 7260 }))
    await page.locator('.r22-buscar').fill('Construcciones')
    await expect(page.locator('[data-prueba="revisor"] [data-prueba="parte-repartida"]')).toHaveText('Parte de un cobro repartido con otro cliente')
    await expect(page.locator('[data-prueba="factura"] [data-prueba="total-factura"]')).toHaveText('193,60 €')
    await foto(page, `parte-repartida-${ancho}`, false)
    expect(errores).toEqual([])
  })
}
