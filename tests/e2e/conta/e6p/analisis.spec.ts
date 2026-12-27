/// <reference lib="dom" />
// tests/e2e/conta/e6p/analisis.spec.ts
//
// E6p · Contabilidad › Listados › Analítica › «Análisis» (maqueta E6, estados 7 y a), con la cuenta A (hostelería).
// conta_informe_cliente (E6d, #1026) se contesta aquí con lo que devuelve para la empresa inventada de su prueba de
// staging (las cifras de octubre de 2026 de Llorente29 Food): así la e2e no depende de que la tanda del #1026 esté en
// staging. Lo que hace la función lo prueba su propia prueba SQL (supabase/staging/sql/20261214_e6d_informe_cliente_prueba.sql).
//   1. Resumen: las cifras de arriba, «¿Cuánto se lleva cada cosa?», los avisos, los 12 meses y que falta el canal; las
//      pestañas que aún no están, apagadas; la función se pide para la empresa activa, el mes anterior y el modelo abreviado.
//   2. Cuenta de resultados: las columnas de la maqueta, el oficial y por grupos; «Hasta subcuenta», PDF, Excel y «Enviar
//      al cliente», apagados; una cifra de «Por grupos» abre el mayor de esas cuentas.
//   3. Si la base no contesta, lo dice y deja volver a leer.
//   4. (Julio, 08/12) A 1366, «Análisis» se ve siempre en la cinta de Listados; a «Más ▾» pasa antes «Formato AEAT».
//   5. E6i · PDF baja «el informe para el cliente» del mes: con el nombre del despacho y la cifra de ingresos; sin despacho,
//      con el de la empresa. Excel baja el libro con el mismo nombre. La fila de la cuenta se contesta con la de staging
//      cambiando solo lo del despacho (nombre, colores, logotipo), para no depender de cómo esté puesta en staging.

import { readFileSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { NUCLEO } from '../k02/comun'
import { TESORERIA_FOODINT } from '../../../unit/modules/conta/e6p/datosBalanceTesoreria'
import { elMarco } from '../empresa'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const RUTA = '/conta/listados/analitica/analisis'
const OCTUBRE = JSON.parse(readFileSync('tests/unit/modules/conta/e6d/informe_octubre_prueba.json', 'utf8')) as unknown
const json = (r: Route, cuerpo: unknown, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(cuerpo) })
const mesAnterior = () => {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())
  const t = Number(hoy.slice(0, 4)) * 12 + Number(hoy.slice(5, 7)) - 2
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}-01`
}

async function abrir(page: Page) {
  await page.goto(RUTA, { waitUntil: 'load' })
  const tabs = page.getByRole('tablist', { name: 'Pestañas del análisis' })
  await expect(tabs).toBeVisible({ timeout: 40_000 })
  return tabs
}

test('E6p · Resumen con las cifras de octubre; las pestañas que aún no están, apagadas', async ({ page }) => {
  test.setTimeout(120_000)
  await entrarComo(page, CUENTA_A.email)
  const pedidos: Record<string, unknown>[] = []
  await page.route('**/rest/v1/rpc/conta_informe_cliente', (r) => { pedidos.push(r.request().postDataJSON()); return json(r, OCTUBRE) })
  const tabs = await abrir(page)

  await expect(tabs.getByRole('tab', { name: 'Resumen' })).toHaveAttribute('aria-selected', 'true')
  // Las que aún no están (las que se encienden las prueban sus e2e: e6ci, …).
  for (const n of ['Presupuesto']) {
    const t = tabs.getByRole('tab', { name: n })
    await expect(t).toBeDisabled()
    await expect(t).toHaveAttribute('title', 'Aún no está en Sumied')
  }
  const cifras = page.getByRole('list', { name: 'Cifras del mes' })
  await expect(cifras).toContainText('75.803,36 €', { timeout: 40_000 })
  await expect(cifras).toContainText('22.620,69 €')
  await expect(cifras).toContainText('29,8 % de lo ingresado')
  expect(pedidos.length).toBeGreaterThan(0)
  expect(pedidos[0]).toMatchObject({ p_mes: mesAnterior(), p_modelo: 'abreviado' })
  expect(typeof pedidos[0].p_company).toBe('string')

  const reparto = page.getByRole('table', { name: 'Cuánto se lleva cada cosa' })
  await expect(reparto).toContainText('Local E6d uno')
  await expect(reparto).toContainText('Sin asignar')
  await expect(reparto).toContainText('Materia prima + personal')
  await expect(page.getByRole('list', { name: 'Avisos del mes' })).toContainText('27.496,05 € de gasto sin local.')
  await expect(page.getByRole('list', { name: 'Avisos del mes' })).toContainText('Faltan las nóminas de febrero 2026.')
  await expect(page.getByRole('img', { name: /Resultado de los últimos 12 meses/ })).toBeVisible()
  await expect(page.getByRole('region', { name: '¿Qué deja cada 100 € vendidos?' }).getByRole('note')).toContainText('Falta el canal en los gastos')
  await expect(page.getByRole('button', { name: 'Enviar al cliente (Aún no está en Sumied)' })).toBeDisabled()

  await page.getByRole('group', { name: 'Ver por' }).getByRole('button', { name: /^Por marca$/ }).click()
  await expect(reparto).toContainText('Marca E6d')
})

test('E6p · Cuenta de resultados: oficial y por grupos; lo que aún no está, apagado; una cifra abre su mayor', async ({ page }) => {
  test.setTimeout(120_000)
  await entrarComo(page, CUENTA_A.email)
  await page.route('**/rest/v1/rpc/conta_informe_cliente', (r) => json(r, OCTUBRE))
  const tabs = await abrir(page)
  await expect(page.getByRole('list', { name: 'Cifras del mes' })).toContainText('75.803,36 €', { timeout: 40_000 })
  await tabs.getByRole('tab', { name: 'Cuenta de resultados' }).click()

  const pyg = page.getByRole('table', { name: 'Cuenta de pérdidas y ganancias' })
  await expect(pyg.locator('thead th')).toHaveText(['Cuenta de pérdidas y ganancias', 'Octubre', '% ventas', 'Acumulado 2026', '% ventas', 'Acumulado 2025', 'Variación'])
  await expect(pyg.getByRole('row', { name: /1\. Importe neto de la cifra de negocios/ })).toContainText('75.803,36')
  await expect(pyg.getByRole('row', { name: /D\) Resultado del ejercicio/ })).toContainText('22.620,69')
  await expect(pyg.getByRole('row', { name: /D\) Resultado del ejercicio/ })).toContainText('−39.158,17')
  await expect(page.getByRole('button', { name: 'Enviar al cliente (Aún no está en Sumied)' })).toBeDisabled()
  for (const n of ['PDF', 'Excel']) await expect(page.getByRole('button', { name: n, exact: true })).toBeEnabled()
  const vistas = page.getByRole('group', { name: 'Cómo se ve la cuenta de resultados' })
  await expect(vistas.getByRole('button', { name: 'Hasta subcuenta' })).toBeDisabled()
  await expect(pyg.locator('button.an-cifra')).toHaveCount(0)

  await vistas.getByRole('button', { name: 'Por grupos de cuentas' }).click()
  await expect(pyg.getByRole('row', { name: /^60 Compras/ })).toContainText('−11.560,13')
  await pyg.getByRole('button', { name: '−11.560,13' }).first().click()
  await expect(page).toHaveURL(/\/conta\/libros\/mayor\/libro-mayor\?cuenta=60&ejercicio=2026/, { timeout: 20_000 })
})

test('E6p · si la base no contesta, lo dice y deja volver a leer', async ({ page }) => {
  test.setTimeout(120_000)
  await entrarComo(page, CUENTA_A.email)
  let veces = 0
  await page.route('**/rest/v1/rpc/conta_informe_cliente', (r) => {
    veces++
    return veces === 1 ? json(r, { code: 'P0001', message: 'Prueba E6p: la base no contesta.' }, 400) : json(r, OCTUBRE)
  })
  await abrir(page)
  const alerta = page.getByRole('alert').filter({ hasText: 'No se ha podido leer el análisis' })
  await expect(alerta).toBeVisible({ timeout: 40_000 })
  await alerta.getByRole('button', { name: 'Volver a leer' }).click()
  await expect(page.getByRole('list', { name: 'Cifras del mes' })).toContainText('75.803,36 €', { timeout: 40_000 })
})

test('E6p · a 1366, «Análisis» se ve siempre en la cinta de Listados; a «Más ▾» pasa antes lo de menos uso', async ({ page }, info) => {
  // La cinta es del marco del núcleo (ordenador), con la persona del núcleo de k02 (el interruptor conta_nucleo encendido).
  test.skip(info.project.name === 'movil', 'La cinta del núcleo es de ordenador')
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  await entrarComo(page, NUCLEO.email)
  await page.route('**/rest/v1/rpc/conta_informe_cliente', (r) => json(r, OCTUBRE))
  await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
  await expect(elMarco(page)).toBeVisible({ timeout: 30_000 })
  await page.getByRole('tablist', { name: 'La cinta' }).getByRole('tab', { name: 'Listados' }).click()
  // Con el aspecto nuevo, a 1366 la cinta nace plegada: se deja fija para ver sus botones.
  const ver = page.locator('.pl-ver-cinta')
  if (await ver.count() && (await ver.getAttribute('aria-expanded')) === 'false') {
    await ver.click()
    const fija = page.getByRole('button', { name: 'Dejar fija' })
    if (await fija.count()) await fija.click()
  }
  const botones = page.locator('#k-cinta-botones')
  await expect(botones.getByRole('group', { name: 'Analítica' }).getByRole('button', { name: /^Análisis/ })).toBeInViewport()
  const mas = botones.getByRole('button', { name: 'Más', exact: true })
  if (await mas.count()) {
    await mas.click()
    const enMas = page.getByRole('group', { name: 'Más botones' })
    await expect(enMas).toBeVisible()
    await expect(enMas).not.toContainText('Análisis')
    // Lo primero que pasa a «Más ▾» es «Formato AEAT».
    await expect(enMas).toContainText('Formato AEAT')
  }
})

// ── E6i · El informe para el cliente, en PDF y en Excel ──────────────────────────────────────────────────────────────────

/** El texto de un PDF, por pdfjs (el mismo lector que usa Sumied). */
async function textoDelPdf(b: Buffer): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await pdfjs.getDocument({ data: new Uint8Array(b), useSystemFonts: false }).promise
  let t = ''
  for (let i = 1; i <= doc.numPages; i++) t += (await (await doc.getPage(i)).getTextContent()).items.map((x) => ('str' in x ? x.str : '')).join(' ') + '\n'
  return t.replace(/\s+/g, ' ')
}

/** Las filas de una tabla leídas con select=* (la cuenta o la empresa): las de staging, con lo que se dice cambiado. */
async function filaCambiada(page: Page, tabla: 'accounts' | 'company', cambio: Record<string, unknown>) {
  await page.route(new RegExp(`/rest/v1/${tabla}\\?.*select=(\\*|%2A)`), async (r) => {
    const resp = await r.fetch()
    const cuerpo = await resp.json().catch(() => null) as unknown
    const cambiar = (f: unknown) => (f && typeof f === 'object' ? { ...(f as Record<string, unknown>), ...cambio } : f)
    return r.fulfill({ response: resp, json: Array.isArray(cuerpo) ? cuerpo.map(cambiar) : cambiar(cuerpo) })
  })
}

/** La fila de la cuenta (accounts, select=*), la de staging con lo del despacho cambiado. */
async function cuentaConDespacho(page: Page, despacho: Record<string, unknown>) {
  await filaCambiada(page, 'accounts', despacho)
}

async function bajarPdf(page: Page) {
  const bajada = page.waitForEvent('download', { timeout: 60_000 })
  await page.getByRole('button', { name: 'PDF', exact: true }).click()
  const d = await bajada
  const ruta = await d.path()
  return { nombre: d.suggestedFilename(), texto: await textoDelPdf(readFileSync(ruta)) }
}

test('E6i · PDF: el informe para el cliente de octubre, con el nombre del despacho y los ingresos; Excel, el libro', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'El informe se baja en el ordenador')
  test.setTimeout(180_000)
  await entrarComo(page, CUENTA_A.email)
  await page.route('**/rest/v1/rpc/conta_informe_cliente', (r) => json(r, OCTUBRE))
  await cuentaConDespacho(page, { name: 'Asesoría E2E E6i', despacho_color_principal: '#00828a', despacho_color_acento: '#12bfae', contacto_email: 'hola@asesoria-e2e.invalid',
    logo_url: null, despacho_empresa_id: null, despacho_pie: null })
  await abrir(page)
  await expect(page.getByRole('list', { name: 'Cifras del mes' })).toContainText('75.803,36 €', { timeout: 40_000 })

  const pdf = await bajarPdf(page)
  expect(pdf.nombre).toBe('Informe_octubre_2026_PRUEBA_E6D_INFORME.pdf')
  expect(pdf.texto).toContain('Asesoría E2E E6i')
  expect(pdf.texto).toContain('Octubre, en pocas palabras')
  expect(pdf.texto).toContain('75.803 €')
  expect(pdf.texto).toContain('75.803,36')
  expect(pdf.texto).toContain('D) Resultado del ejercicio 22.620,69')
  expect(pdf.texto).toContain('27.496,05 € de gasto sin local.')
  expect(pdf.texto).toContain('hola@asesoria-e2e.invalid')
  await expect(page.getByRole('status').filter({ hasText: 'Bajado: Informe_octubre_2026_PRUEBA_E6D_INFORME.pdf' })).toBeVisible()

  const bajada = page.waitForEvent('download', { timeout: 60_000 })
  await page.getByRole('button', { name: 'Excel', exact: true }).click()
  const x = await bajada
  expect(x.suggestedFilename()).toBe('Informe_octubre_2026_PRUEBA_E6D_INFORME.xlsx')
  expect(readFileSync(await x.path()).subarray(0, 2).toString('latin1')).toBe('PK')
})

test('E6i · sin despacho, el PDF sale con el nombre de la propia empresa', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'El informe se baja en el ordenador')
  test.setTimeout(180_000)
  await entrarComo(page, CUENTA_A.email)
  await page.route('**/rest/v1/rpc/conta_informe_cliente', (r) => json(r, OCTUBRE))
  await cuentaConDespacho(page, { name: 'Cuenta E2E sin despacho', logo_url: null, despacho_empresa_id: null, despacho_color_principal: null, despacho_color_acento: null, despacho_pie: null })
  // La empresa, con un nombre conocido y sin logotipo (el de staging puede ser cualquiera).
  await filaCambiada(page, 'company', { legal_name: 'Empresa E2E E6i, S.L.', logo_path: null })
  const tabs = await abrir(page)
  await expect(page.getByRole('list', { name: 'Cifras del mes' })).toContainText('75.803,36 €', { timeout: 40_000 })
  // Ya pintado el marco: desde aquí, la cuenta no es una asesoría.
  await page.route('**/rest/v1/rpc/conta_despacho_soy', (r) => json(r, { asesoria: false, clientes: 0 }))
  await tabs.getByRole('tab', { name: 'Cuenta de resultados' }).click()

  const pdf = await bajarPdf(page)
  expect(pdf.texto).not.toContain('Cuenta E2E sin despacho')
  expect(pdf.texto).not.toContain('Asesoría')
  expect(pdf.texto).toContain('Empresa E2E E6i, S.L.')
  expect(pdf.texto).toContain('75.803,36')
  expect(pdf.texto).toContain('conviene mirar esto primero')
})

// ── E6pdf · El informe completo, como la maqueta (Informe_octubre_2026_LLORENTE29_FOOD.pdf) ──────────────────────────────
// conta_informe_cliente y conta_informe_plataformas se contestan con las cifras de octubre de 2026 de la maqueta (nombres
// cambiados: tests/unit/modules/conta/e6pdf), así la e2e no depende de que la tanda «conta-e6-informe-pdf-completo» esté en
// staging (lo que hace la función lo prueba supabase/staging/sql/20261215_e6pdf_informe_plataformas_prueba.sql).
//   6. El PDF: diagnóstico, cuenta de resultados con «Lo bueno» y «Lo que pesa», balance con indicadores, marcas,
//      plataformas (24.145,81 = 45 % de 53.279,68, sin el reparto), por local con lo común sin repartir, recomendaciones y glosario.
//   7. Sin las funciones de plataformas y de caja en la base, el PDF sale igual (sin la página de caja) y dice que
//      la tabla de plataformas falta.

const COMPLETO = JSON.parse(readFileSync('tests/unit/modules/conta/e6pdf/informe_completo.json', 'utf8')) as unknown
const PLATAFORMAS = JSON.parse(readFileSync('tests/unit/modules/conta/e6pdf/plataformas_completo.json', 'utf8')) as unknown

async function paginasDelPdf(b: Buffer): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await pdfjs.getDocument({ data: new Uint8Array(b), useSystemFonts: false }).promise
  const out: string[] = []
  for (let i = 1; i <= doc.numPages; i++) out.push((await (await doc.getPage(i)).getTextContent()).items.map((x) => ('str' in x ? x.str : '')).join(' ').replace(/\s+/g, ' '))
  return out
}

/** La cuenta (accounts, select=*), la de staging con lo del despacho cambiado. */
async function conDespachoE6pdf(page: Page) {
  await page.route(/\/rest\/v1\/accounts\?.*select=(\*|%2A)/, async (r) => {
    const resp = await r.fetch()
    const cuerpo = await resp.json().catch(() => null) as unknown
    const cambio = { name: 'Asesoría E2E E6pdf', despacho_color_principal: '#00828a', despacho_color_acento: '#12bfae', contacto_email: 'hola@asesoria-e2e.invalid', logo_url: null, despacho_empresa_id: null, despacho_pie: null }
    const cambiar = (f: unknown) => (f && typeof f === 'object' ? { ...(f as Record<string, unknown>), ...cambio } : f)
    return r.fulfill({ response: resp, json: Array.isArray(cuerpo) ? cuerpo.map(cambiar) : cambiar(cuerpo) })
  })
}

async function bajarPdfCompleto(page: Page): Promise<string[]> {
  await page.goto(RUTA, { waitUntil: 'load' })
  await expect(page.getByRole('list', { name: 'Cifras del mes' })).toContainText('75.803,36 €', { timeout: 40_000 })
  const bajada = page.waitForEvent('download', { timeout: 60_000 })
  await page.getByRole('button', { name: 'PDF', exact: true }).click()
  return paginasDelPdf(readFileSync(await (await bajada).path()))
}

test('E6pdf · el informe completo: diagnóstico, balance, marcas y plataformas, recomendaciones y glosario', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'El informe se baja en el ordenador')
  test.setTimeout(180_000)
  await entrarComo(page, CUENTA_A.email)
  const pedidos: Record<string, unknown>[] = []
  await page.route('**/rest/v1/rpc/conta_informe_cliente', (r) => json(r, COMPLETO))
  await page.route('**/rest/v1/rpc/conta_informe_plataformas', (r) => { pedidos.push(r.request().postDataJSON()); return json(r, PLATAFORMAS) })
  // La previsión de caja, la de Foodint a 08/12 (la de la prueba de #1053), para no depender de la empresa de staging.
  await page.route('**/rest/v1/rpc/conta_tesoreria_prevision', (r) => json(r, TESORERIA_FOODINT))
  await conDespachoE6pdf(page)

  const t = await bajarPdfCompleto(page)
  expect(pedidos[0]).toMatchObject({ p_mes: expect.stringMatching(/^\d{4}-\d{2}-01$/) })
  expect(t[0]).toContain('Asesoría E2E E6pdf')
  expect(t[0]).toContain('En resumen, es un momento delicado:')
  expect(t[0]).toContain('casi el triple que octubre del año pasado (27.350 €)')
  expect(t[0]).toMatch(/Cuenta de pérdidas y ganancias 2 Balance y salud financiera 3 Caja: lo que entra y lo que sale 4 Marcas, locales y plataformas 5 Lo que conviene revisar 6/)
  expect(t[1]).toContain('D) Resultado del ejercicio 22.620,69')
  expect(t[1]).toContain('Lo que pesa')
  expect(t[2]).toContain('Fondos propios (incluye el resultado del año) –37.569 15.314')
  expect(t[2]).toContain('Los indicadores')
  expect(t[3]).toContain('Caja: lo que entra y lo que sale')
  expect(t[3]).toContain('hecha hoy (08/12/2026)')
  expect(t[4]).toContain('Total 13.331,36 10.814,45 24.145,81')
  expect(t[4]).toContain('el 45 % de lo que venden las marcas')
  expect(t[4]).toContain('Uber Eats')
  expect(t[4]).toContain('Ventas de marcas (antes de promociones) 53.279,68')
  expect(t[4]).toContain('Común (sin repartir entre locales)')
  const fin = t.slice(5).join(' ')
  expect(fin).toContain('Reforzar los fondos propios.')
  expect(fin).toContain('Revisar lo que cuestan las plataformas.')
  expect(fin).toContain('Las palabras de este informe')
})

test('E6pdf · sin las funciones de plataformas y de caja en la base, el informe sale y dice que falta esa tabla', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'El informe se baja en el ordenador')
  test.setTimeout(180_000)
  await entrarComo(page, CUENTA_A.email)
  await page.route('**/rest/v1/rpc/conta_informe_cliente', (r) => json(r, COMPLETO))
  await page.route('**/rest/v1/rpc/conta_informe_plataformas', (r) => json(r, { code: 'PGRST202', message: 'Could not find the function' }, 404))
  await page.route('**/rest/v1/rpc/conta_tesoreria_prevision', (r) => json(r, { code: 'PGRST202', message: 'Could not find the function' }, 404))
  await conDespachoE6pdf(page)

  const t = await bajarPdfCompleto(page)
  expect(t[3]).toContain('saldrá aquí en cuanto Sumied lo tenga')
  expect(t[3]).toContain('Común (sin repartir entre locales)')
  expect(t.slice(4).join(' ')).toContain('Reforzar los fondos propios.')
})
