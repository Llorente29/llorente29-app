/// <reference lib="dom" />
// tests/e2e/conta/r21/texto-factura.spec.ts
//
// R21t · «Texto en la factura» al elegir concepto en «Facturar el mes» (Julio, 12/12): un cobro suelto de GoCardless cuyo
// texto no está en la tabla aprobada («APLAZAMIENTO DE DEUDA SEGURIDAD SOCIAL 17 11 26», 60,50 €).
//   · «Otro concepto» abre con el 0039 ya elegido y, debajo y de su misma anchura, «Texto en la factura» ya escrito con el
//     texto de GoCardless legible («Aplazamiento de deuda Seguridad Social 17/11/26»), editable, con su ayuda en gris; como
//     pasa de las 45 letras del título de ERP10, dice lo que se queda en el título.
//   · «Confirmar este concepto» guarda el concepto y el texto (conta_cegid_elegir_concepto con p_texto) y lo dice con
//     contenido: «Se facturará con el 0039 …: "…", 60,50 €.». Era el único caso: el paso 2 queda hecho y abre el 3; la
//     confirmación se ve en «Ver los 1 casos».
//
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad. Lo que la pantalla LEE se simula (como en
// facturar-mes.spec.ts), con datos inventados (T11). Nada se escribe: lo que se confirma lo contesta la simulación.

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo, type Sesion } from '../sesion'
import { rest } from '../api'

const DIR = 'docs/conta/capturas/r21'
const MES = '2026-11'
const TEXTO_GC = 'APLAZAMIENTO DE DEUDA SEGURIDAD SOCIAL 17 11 26'
const TEXTO_LIMPIO = 'Aplazamiento de deuda Seguridad Social 17/11/26'

async function empresa(s: Sesion): Promise<string> {
  const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
  const id = (r.datos ?? [])[0]?.id
  if (!id) throw new Error(`La cuenta de prueba A no tiene empresas (HTTP ${r.status}).`)
  return id
}

type Fila = Record<string, unknown>
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '*/*' }, body: JSON.stringify(cuerpo) })
const objeto = (r: Route, x: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(x) })

/** Una gestoría con un cobro de GoCardless de cuota (con su concepto) y un cobro suelto cuyo texto no está en la tabla. */
async function simular(page: Page, Q: string) {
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
  const cobros = [
    { gc_id: 'PM1', estado: 'paid_out', fecha: `${MES}-03`, importe: 121, suscripcion_gc_id: 'SB1', mandato_gc_id: 'MD1', motivo_es: null, descripcion: null },
    // El cobro suelto (sin suscripción): su texto es el de GoCardless.
    { gc_id: 'PM3', estado: 'paid_out', fecha: `${MES}-17`, importe: 60.5, suscripcion_gc_id: null, mandato_gc_id: 'MD3', motivo_es: null, descripcion: TEXTO_GC },
  ]
  const suscripciones = [{ gc_id: 'SB1', nombre: 'GESTORIA MENSUAL', gc_cliente_id: 'CU1' }]
  const mandatos = ['1', '3'].map((g) => ({ gc_id: `MD${g}`, gc_cliente_id: `CU${g}`, cuenta_final: `1${g}` }))
  const enlaces = ['1', '3'].map((g) => ({ gc_cliente_id: `CU${g}`, party_id: `p${g}`, estado: 'atado' }))
  const fichas = [['p1', 'Construcciones Ficticias, S.A.', 'A00000000'], ['p3', 'Servicios Inventados, S.L.', 'B00000003']].map(([id, name, tax_id]) => ({ id, name, tax_id }))
  const enlaces430 = [['p1', '43000101'], ['p3', '43000103']].map(([entity_id, code]) => ({ entity_id, company_account: { code } }))
  const clientesCegid = [[101, 'Construcciones Ficticias, S.A.', 'A00000000'], [103, 'Servicios Inventados, S.L.', 'B00000003']]
    .map(([codigo, nombre, nif]) => ({ codigo, nombre_comercial: null, nombre_fiscal: nombre, nif, conceptos: [] as Fila[], leido_at: '2026-11-27T02:00:00Z' }))
  const conceptosCegid = [['00001', 'GESTORÍA MENSUAL'], ['0039', 'OTROS TRAMITES Y GESTIONES']]
    .map(([codigo, descripcion]) => ({ codigo, descripcion, por_iva: 21, con_retencion: false, iva_incluido: false }))
  await page.route(/\/rest\/v1\/(conta_cegid_cliente|conta_cegid_concepto|conta_cegid_factura|conta_cegid_cuota_revisada)\?/, (r) => {
    const t = /\/rest\/v1\/([a-z_]+)\?/.exec(r.request().url())![1]
    return json(r, t === 'conta_cegid_cliente' ? clientesCegid : t === 'conta_cegid_concepto' ? conceptosCegid : [])
  })
  await page.route(/\/functions\/v1\/conta-cegid-leer/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    if (b.accion === 'leer') return objeto(r, { ok: true, que: b.que, pagina: b.pagina, leidas: 2, total: 2, ultima: true })
    return objeto(r, { ok: true, que: b.que, desde: b.desde, hechos: 2, ultima: true })
  })
  const elegidos: Fila[] = []
  const TABLAS: Record<string, unknown[]> = { conta_gc_cobro: cobros, conta_gc_suscripcion: suscripciones, conta_gc_mandato: mandatos, conta_gc_enlace: enlaces, party: fichas, customer_fiscal: [],
    company_account_link: enlaces430, conta_cobro_cliente: [], conta_gc_cliente: [], conta_cegid_concepto_elegido: elegidos }
  await page.route(/\/rest\/v1\/(conta_gc_cobro|conta_gc_suscripcion|conta_gc_mandato|conta_gc_enlace|party|customer_fiscal|company_account_link|conta_cobro_cliente|conta_gc_cliente|conta_cegid_concepto_elegido)\?/, (r) => {
    if (r.request().method() !== 'GET') return r.fallback()
    const t = /\/rest\/v1\/([a-z_]+)\?/.exec(r.request().url())![1]
    if (/offset=1000|range=1000/.test(r.request().url()) || (r.request().headers()['range'] ?? '').startsWith('1000')) return json(r, [])
    return json(r, TABLAS[t])
  })
  await page.route(/\/rest\/v1\/conta_cegid_incidencia\?/, (r) => json(r, []))
  await page.route(/\/functions\/v1\/conta-cegid-mandar/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    if (b.accion === 'banco_leer') return objeto(r, { ok: true, cobros: [], facturados: {}, frase: 'Leído.' })
    return objeto(r, { ok: false, error: 'La prueba no simula esto.' })
  })
  await page.route(/\/rest\/v1\/conta_factura_pendiente\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/conta_factura_visto_bueno\?/, (r) => {
    const uno = (r.request().headers()['accept'] ?? '').includes('vnd.pgrst.object')
    return uno ? r.fulfill({ status: 406, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST116', message: 'Sin filas' }) }) : json(r, [])
  })
  // R21t · «Confirmar este concepto»: la función con el texto, simulada (como la contesta la base).
  const confirmados: Fila[] = []
  await page.route(/\/rest\/v1\/rpc\/conta_cegid_elegir_concepto/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    confirmados.push(b)
    elegidos.push({ que: b.p_que, gc_id: b.p_gc_id, concepto: b.p_concepto, texto_factura: b.p_texto })
    return objeto(r, { concepto: b.p_concepto, texto: b.p_texto, frase: `Confirmado: va al concepto ${b.p_concepto} de Cegid, con el texto «${b.p_texto}».` })
  })
  return { confirmados }
}

const foto = async (page: Page, nombre: string) => {
  mkdirSync(DIR, { recursive: true })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: `${DIR}/${nombre}.png`, fullPage: true })
}

test('«Texto en la factura»: «Otro concepto» abre con el 0039 y el texto de GoCardless legible; «Confirmar» lo guarda y lo dice', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Facturar el mes, en el ordenador')
  test.setTimeout(150_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email)
  const Q = await empresa(s)
  const { confirmados } = await simular(page, Q)
  await page.goto(`/conta/ventas/clientes-y-cuotas/facturar?empresa=${Q}&mes=${MES}`, { timeout: 30_000 })
  await expect(page.locator('[data-prueba="paso-visible"]')).toHaveText('Paso 2 de 5', { timeout: 30_000 })
  const caso = page.locator('[data-prueba="caso"]').filter({ hasText: '60,50 €' })
  await expect(caso).toHaveCount(1)
  await expect(caso).toContainText(TEXTO_GC)
  // «Otro concepto»: el 0039 ya elegido y el texto, debajo, ya escrito y legible.
  await caso.getByRole('button', { name: 'Otro concepto' }).click()
  await expect(caso.getByRole('combobox', { name: 'Concepto', exact: true })).toHaveValue('0039')
  const texto = caso.getByRole('textbox', { name: 'Texto en la factura' })
  await expect(texto).toHaveValue(TEXTO_LIMPIO)
  await expect(caso.locator('[data-prueba="texto-factura-campo"]')).toContainText('Es lo que verá el cliente. El concepto decide la cuenta y la serie.')
  // Noviembre aún va a ERP10: el título de su línea se queda en 45 letras, y se dice.
  await expect(caso.locator('[data-prueba="texto-factura-erp10"]')).toContainText('se queda en las 45 primeras letras: «Aplazamiento de deuda Seguridad Social 17/11/»')
  // Debajo del concepto y de su misma anchura.
  const cajaConcepto = await caso.getByRole('combobox', { name: 'Concepto', exact: true }).boundingBox()
  const cajaTexto = await texto.boundingBox()
  expect(cajaConcepto && cajaTexto && Math.abs(cajaConcepto.width - cajaTexto.width) <= 2).toBe(true)
  expect(cajaConcepto && cajaTexto && cajaTexto.y > cajaConcepto.y).toBe(true)
  await caso.scrollIntoViewIfNeeded()
  await foto(page, 'texto-factura-caso-1366')
  // Editable: se cambia y lo que se guarda es lo escrito.
  await texto.fill(`${TEXTO_LIMPIO} (aplazamiento)`)
  await texto.fill(TEXTO_LIMPIO)
  await caso.getByRole('button', { name: 'Confirmar este concepto' }).click()
  // Resuelto el único caso, el paso 2 queda hecho y la pantalla pasa al 3: se vuelve a abrir para ver la confirmación.
  await expect(page.locator('[data-prueba="paso-visible"]')).toHaveText('Paso 3 de 5')
  expect(confirmados).toEqual([{ p_company: Q, p_que: 'cobro', p_gc_id: 'PM3', p_concepto: '0039', p_texto: TEXTO_LIMPIO }])
  await page.getByRole('button', { name: /^Ver los 1 casos$/ }).click()
  await expect(caso.locator('[data-prueba="caso-hecho"]')).toContainText(`Se facturará con el 0039 Otros trámites y gestiones`)
  await expect(caso.locator('[data-prueba="caso-hecho"]')).toContainText(`: "${TEXTO_LIMPIO}", 60,50 €.`)
  await caso.scrollIntoViewIfNeeded()
  await foto(page, 'texto-factura-confirmado-1366')
  expect(confirmados).toEqual([{ p_company: Q, p_que: 'cobro', p_gc_id: 'PM3', p_concepto: '0039', p_texto: TEXTO_LIMPIO }])
  expect(errores).toEqual([])
})
