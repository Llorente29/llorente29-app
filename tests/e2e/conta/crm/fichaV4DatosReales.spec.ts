// tests/e2e/conta/crm/fichaV4DatosReales.spec.ts
//
// Ficha v4 con datos reales · contra staging, como la cuenta A, con los dos clientes INVENTADOS de
// supabase/seeds/conta/seed_ficha_v4_datos_reales_staging.sql:
//   A · «Importados Inventados, S.L.», recién importado: 12 cuotas repetidas (3 + 6 + 3), 9 «Creada en Bitrix24», sin contactos
//       en Bitrix24 y 7 trámites abiertos (3 parados, en «Necesita atención»; 4 al día, en el pie y en sugeridas);
//   B · «Talleres Ejemplo del Levante, S.L.», lleno como la maqueta: 185 €/mes, retención 7 %, domiciliación, dos contactos.
// Comprueba lo que arregla la rama (una sola cifra al mes, Contratado por servicio, trámites en «Necesita atención», Bitrix24
// plegado, contactos de GoCardless, datos fiscales) y saca, de cada cliente, la ficha real AL LADO de la maqueta v4.2
// (docs/conta/crm/ficha_v4_maqueta.html?d=c42): real-*.png, maqueta-*.png y comparar-*.png. La semilla NO tiene
// cobros ni facturas de Sumied (nunca escribe en ellos; solo hay facturas de DiezREC, por NIF), así que «Al mes» sale de las cuotas de GoCardless.
//
// LAS FECHAS (revisión 3, 20/12 · «la bomba de fechas»). La semilla pone el MOVED_TIME de cada trámite RELATIVO al día en que
// se pasó (now() − 48 días…) y, como solo añade, se queda congelada en su primera pasada: cada día que pasa, cada trámite
// lleva un día más, y los «al día» acaban parados. Congelar el reloj del navegador (revisión 2) no basta: FD9 cuenta en el
// servidor con la hora real. Así que la prueba NO fija el reloj: lee el MOVED_TIME sembrado de cada trámite
// (conta_crm_bitrix_crudo, por la cuenta A), calcula con la hora real sus días (por día de Madrid, como la ficha) y cuáles
// pasan de los 30 de su paso, y compara la pantalla con ESAS cifras: cuántos en «Necesita atención», cuántos en el pie, cuáles
// en Sugeridas y los días del mismo trámite en atención y en Trámites. Vale hoy y dentro de un año.
import { test, expect, type Page, type BrowserContext } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { CUENTA_A, STAGING_URL, anonKey, entrarComo, pedirSesion } from '../sesion'

const A_NOMBRE = 'Importados Inventados, S.L.'
const B_NOMBRE = 'Talleres Ejemplo del Levante, S.L.'
const CAPTURAS = 'docs/conta/capturas/crm/ficha-v4-datos-reales'
const MAQUETA = pathToFileURL(resolve('docs/conta/crm/ficha_v4_maqueta.html')).href

/** Los trámites ABIERTOS de la semilla (todos con un paso de 30 días) y lo que llevan hoy, con la hora real. */
const TRAMITES_A: Record<string, string> = {
  'f4a-701': 'Alta en Seguridad Social · trabajador 1', 'f4a-702': 'Alta en Seguridad Social · trabajador 2', 'f4a-703': 'Renovar el certificado digital',
  'f4a-704': 'Declaración de la renta del administrador', 'f4a-705': 'Cambio de domicilio fiscal', 'f4a-706': 'Modelo 036 · alta de actividad',
  'f4a-707': 'Contrato de un trabajador nuevo',
}
const TRAMITES_B: Record<string, string> = { 'f4a-713': 'Preparar el alta del quinto trabajador', 'f4a-714': 'Proponer fecha para revisar el trimestre' }
const DIAS_MAX = 30
const diaMadrid = (t: number) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })
interface TramiteHoy { id: string; titulo: string; dias: number; parado: boolean }
async function tramitesHoy(titulos: Record<string, string>): Promise<TramiteHoy[]> {
  const sesion = await pedirSesion(CUENTA_A.email)
  const bd = createClient(STAGING_URL, anonKey(), { global: { headers: { Authorization: `Bearer ${sesion.access_token}` } }, auth: { persistSession: false, autoRefreshToken: false } })
  const ids = Object.keys(titulos)
  const { data, error } = await bd.from('conta_crm_bitrix_crudo').select('bitrix_id, movido:datos->>MOVED_TIME').eq('account_id', CUENTA_A.id).eq('tipo', 't4000').in('bitrix_id', ids)
  if (error || (data ?? []).length !== ids.length) throw new Error(`No están los MOVED_TIME sembrados (${(data ?? []).length} de ${ids.length}): ${error?.message ?? ''} (¿falta la semilla de la ficha v4?)`)
  const hoy = Date.parse(`${diaMadrid(Date.now())}T00:00:00Z`)
  return (data ?? []).map((f) => {
    const dias = Math.round((hoy - Date.parse(`${diaMadrid(Date.parse(String(f.movido)))}T00:00:00Z`)) / 86_400_000)
    return { id: String(f.bitrix_id), titulo: titulos[String(f.bitrix_id)], dias, parado: dias > DIAS_MAX }
  })
}
/** Regla 30 · El mismo trámite dice los mismos días en «Necesita atención» y en Trámites. */
async function mismosDias(page: Page, titulo: string, dias: number) {
  const fila = page.locator('.f4-atencion .fa-aviso', { hasText: titulo })
  await expect(fila).toHaveCount(1, { timeout: 30_000 })
  await expect(fila).toContainText(`${dias} días`)
  // Revisión 4 · Por la pestaña Trámites, no por el pie «N trámites abiertos en curso» (con todos parados, no hay pie).
  await page.getByRole('tab', { name: /^Trámites/ }).first().click()
  const enTramites = page.locator('#fc-sec-tramites li, #fc-sec-tramites tr', { hasText: titulo }).first()
  await expect(enTramites).toContainText(`${dias} días`, { timeout: 30_000 })
}
/** Revisión 4 · Los iconos de la línea de tiempo son círculos con contorno (como la maqueta), no los cuadrados de 24 px. */
async function iconosEnCirculo(page: Page) {
  const icos = page.getByRole('list', { name: 'Línea de tiempo' }).locator('.f4-ev-ico')
  await expect(icos.first()).toBeVisible({ timeout: 30_000 })
  const formas = await icos.evaluateAll((els) => els.slice(0, 4).map((e) => { const c = getComputedStyle(e); return { radio: c.borderRadius, ancho: c.width, contorno: c.boxShadow } }))
  for (const f of formas) {
    expect(f.radio, 'el icono es un círculo').toBe('50%')
    expect(f.ancho).toBe('32px')
    expect(f.contorno, 'con contorno').not.toBe('none')
  }
}
/** El total de «Lo contratado» es la suma de sus filas (también con una fila de ajuste). Contratado vive en «Más», que no
 *  pinta nada hasta que se abre: se llega por «N servicios» de la cabecera (ir('contratado'), que la despliega) y se vuelve a
 *  Actividad (la foto se saca allí). */
async function totalEsLaSuma(page: Page) {
  await page.locator('.f4-equipo').getByRole('button', { name: /^\d+ servicios?$/ }).click()
  const tabla = page.locator('table[aria-label="Lo contratado"]')
  await expect(tabla).toHaveCount(1, { timeout: 30_000 })
  const cent = (t: string) => Math.round(Number(t.replace(/[^\d,-]/g, '').replace(',', '.')) * 100)
  const filas = (await tabla.locator('tbody td[data-et="Al mes"]').allTextContents()).map(cent)
  const total = cent((await tabla.locator('tfoot td[data-et="Al mes"]').textContent()) ?? '')
  expect(filas.length).toBeGreaterThan(0)
  expect(filas.reduce((a, b) => a + b, 0), `filas ${filas.join(' + ')} frente al total ${total}`).toBe(total)
  await page.getByRole('tab', { name: /^Actividad/ }).first().click()
  await expect(page.getByRole('tab', { name: /^Actividad/ }).first()).toHaveAttribute('aria-selected', 'true')
}

async function abrirFicha(page: Page, nombre: string) {
  await page.goto('/conta/crm/clientes')
  await expect(page.getByRole('tab', { name: /^Todos \d/ })).toBeVisible({ timeout: 45_000 })
  await page.getByRole('textbox', { name: 'Buscar clientes' }).fill(nombre)
  const enlace = page.locator('a.cl-a-ficha', { hasText: nombre })
  await expect(enlace).toBeVisible({ timeout: 30_000 })
  await enlace.click()
  await expect(page.getByRole('heading', { name: nombre, level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByLabel('Cifras del cliente').getByRole('button', { name: /^Al mes/ })).not.toContainText('…', { timeout: 30_000 })
}
/** D1 · Las cifras de la cabecera a 15 px (al menos 14) y sin cortarse. */
async function cifrasEnteras(page: Page) {
  const medidas = await page.locator('.f4-cifra dd:not(.f4-tenue):not(.f4-cifra-extra):not(.f4-cifra-pie)').evaluateAll((els) =>
    els.map((e) => ({ texto: e.textContent ?? '', px: parseFloat(getComputedStyle(e).fontSize), cabe: e.scrollWidth <= e.clientWidth })))
  expect(medidas.length).toBeGreaterThan(0)
  for (const m of medidas) {
    expect(m.px, `tamaño de «${m.texto}»`).toBeGreaterThanOrEqual(14)
    expect(m.cabe, `«${m.texto}» se corta`).toBe(true)
  }
}
/** En cuántas filas van las cuatro cifras (revisión 2: en fila; 2×2 solo si la columna mide menos de 260 px). */
async function filasDeCifras(page: Page): Promise<number> {
  const tops = await page.locator('.f4-cifras .f4-cifra').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)))
  return new Set(tops).size
}
/** Revisión 2 (20/12) · A 1920 la columna izquierda mide 300 px y la maqueta pone las cuatro EN FILA (los importes con
 *  céntimos, compactos: «310 €»). Con la ventana estrecha (una sola columna ancha), también en fila. En los dos casos, a
 *  15 px, sin cortarse y sin salirse a lo ancho. */
async function cifrasEnLosDosAnchos(page: Page) {
  await cifrasEnteras(page)
  expect(await filasDeCifras(page)).toBe(1)
  await page.setViewportSize({ width: 800, height: ALTO })
  await page.waitForTimeout(300)
  await cifrasEnteras(page)
  expect(await filasDeCifras(page)).toBe(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await page.setViewportSize({ width: ANCHO, height: ALTO })
  await page.waitForTimeout(300)
}
/** «Ver como» arranca en «Todo» (C7). */
async function verComoTodo(page: Page) {
  await expect(page.getByRole('button', { name: 'Ver como: Todo' })).toBeVisible()
}
async function oscuro(page: Page) {
  await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'oscuro'))
  await page.waitForTimeout(500)   // las transiciones de color: la foto, ya en oscuro
}
/** D6 · La ficha real y la maqueta v4.2 al MISMO tamaño (1920 × 960), y las dos juntas en una sola imagen (la real a la izquierda). */
const ANCHO = 1920, ALTO = 960
async function comparar(page: Page, context: BrowserContext, cliente: string, tema: 'claro' | 'oscuro') {
  // Revisión 3 · La foto, desde arriba: las comprobaciones de antes (Contratado, Trámites) dejan la página desplazada, y la
  // ventana y cada contenedor con scroll vuelven a 0. La cabecera y «Necesita atención» tienen que verse.
  await page.evaluate(() => { window.scrollTo(0, 0); for (const e of Array.from(document.querySelectorAll<HTMLElement>('*'))) if (e.scrollTop > 0) e.scrollTop = 0 })
  await expect(page.locator('.f4 .f4-nombre').first()).toBeInViewport()
  await expect(page.locator('.f4-atencion')).toBeInViewport()
  await page.mouse.move(700, 450)
  await page.waitForTimeout(600)
  const real = await page.screenshot({ path: `${CAPTURAS}/real-${cliente}-${tema}.png` })
  const m = await context.newPage()
  await m.setViewportSize({ width: ANCHO, height: ALTO })
  await m.goto(`${MAQUETA}?d=c42&tema=${tema}`)
  await m.waitForTimeout(600)
  const maq = await m.screenshot({ path: `${CAPTURAS}/maqueta-${cliente}-${tema}.png` })
  await m.close()
  const j = await context.newPage()
  await j.setViewportSize({ width: ANCHO * 2 + 40, height: ALTO + 40 })
  const img = (b: Buffer, t: string) => `<figure style="margin:0"><figcaption style="font:600 14px sans-serif;margin:4px 0">${t}</figcaption><img style="width:${ANCHO}px;border:1px solid #888" src="data:image/png;base64,${b.toString('base64')}"></figure>`
  await j.setContent(`<body style="margin:8px;background:${tema === 'oscuro' ? '#111' : '#fff'};color:${tema === 'oscuro' ? '#eee' : '#111'};display:flex;gap:16px">${img(real, 'Real · staging, cliente inventado')}${img(maq, 'Maqueta v4.2')}</body>`)
  await j.screenshot({ path: `${CAPTURAS}/comparar-${cliente}-${tema}.png`, fullPage: true })
  await j.close()
}

test('ficha v4 con datos reales · recién importado: una cifra, Contratado por servicio, trámites y Bitrix24 plegado', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'ordenador', 'Es de ordenador: la ficha a 1920 px frente a la maqueta')
  test.setTimeout(240_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await page.setViewportSize({ width: ANCHO, height: ALTO })
  // Lo que lleva hoy cada trámite sembrado, con la hora real (arriba, «Las fechas»).
  const ts = await tramitesHoy(TRAMITES_A)
  const parados = ts.filter((t) => t.parado)
  const alDia = ts.filter((t) => !t.parado)
  await entrarComo(page, CUENTA_A.email)
  await abrirFicha(page, A_NOMBRE)

  // «Al mes» y el total de Contratado son UNA cifra: 3 × 45 + 6 × 24,20 + 3 × 9,90 = 309,90 € (sin nota de cargo: las cuotas).
  // En la cabecera, compacta («310 €», revisión 2 · g) con el exacto en el title y en su nombre accesible.
  const alMes = page.getByLabel('Cifras del cliente').getByRole('button', { name: /^Al mes: 309,90 €/ })
  await expect(alMes).toContainText('310 €')
  await expect(alMes).toHaveAttribute('title', /^309,90 € · /)
  // Revisión 3 · El panel Contratado lo escribe igual que la cabecera («310 €/mes»), con el exacto en el title.
  const contratado = page.getByLabel('Contratado', { exact: true })
  await expect(contratado.locator('.f4-contratado-total')).toHaveText('310 €/mes')
  await expect(contratado.locator('.f4-contratado-total')).toHaveAttribute('title', /^309,90 €\/mes/)
  // Una línea por servicio, no una por suscripción (12 → 3)
  for (const s of ['Servicios Contables - Fiscal', 'Gestión laboral', 'Vigilancia de notificaciones']) {
    await expect(contratado.getByText(s, { exact: false })).toHaveCount(1)
  }
  // «Necesita atención» es solo lo que urge (opción b, 20/12): los trámites PARADOS (MOVED_TIME de más de 30 días: el día de
  // la semilla, 3). Los que van al día no entran: se cuentan en el pie y salen como sugeridas.
  const atencion = page.locator('.f4-atencion')
  await expect(atencion.getByRole('heading', { name: 'Necesita atención' })).toBeVisible({ timeout: 30_000 })
  await expect(atencion.locator('.f4-cuenta')).toHaveText(String(parados.length), { timeout: 30_000 })
  // Los parados que ya avisa FD9 salen con su aviso («Trámite parado N días»), sin repetirse con el de la ficha.
  await expect(atencion.getByText(/^(Trámite parado \d+ días|«.+» lleva \d+ días)/).first()).toBeVisible()
  // La insignia no dice «al día» con trámites en atención (revisión 2 · e).
  await expect(page.getByText('Activo · al día')).toHaveCount(0)
  if (alDia.length) await expect(atencion.getByRole('button', { name: `${alDia.length} ${alDia.length === 1 ? 'trámite abierto en curso' : 'trámites abiertos en curso'}` })).toBeVisible()
  // D3 · Uno que está en «Necesita atención» no se repite como sugerida; uno al día, sí
  // Revisión 4 · Se ven 3 (VISIBLES_ATENCION); con más parados, «N más · Ver todos» los enseña todos (regla 7).
  if (parados.length > 3) await atencion.locator('button.fa-resto', { hasText: `${parados.length - 3} más` }).click()
  for (const t of parados) {
    await expect(atencion.locator('.fa-aviso', { hasText: t.titulo })).toHaveCount(1)
    await expect(page.locator('.f4-sug', { hasText: t.titulo })).toHaveCount(0)
  }
  // La sugerida, con el título limpio (revisión 2 · j): sin «Avanzar «…»». El más reciente (f4a-707), mientras vaya al día.
  const reciente = ts.find((t) => t.id === 'f4a-707')!
  if (!reciente.parado) await expect(page.locator('.f4-sug', { hasText: reciente.titulo })).toHaveCount(1)
  await expect(page.locator('.f4-sug', { hasText: 'Avanzar' })).toHaveCount(0)
  await cifrasEnLosDosAnchos(page)
  // Regla 30 (revisión 2 · a, p) · 48 días en «Necesita atención» y 48 en Trámites; y el total de Contratado, la suma de sus filas.
  await totalEsLaSuma(page)
  const t701 = ts.find((t) => t.id === 'f4a-701')!
  await mismosDias(page, t701.titulo, t701.dias)
  await page.getByRole('tab', { name: /^Actividad/ }).first().click()
  await expect(page.getByRole('tab', { name: /^Actividad/ }).first()).toHaveAttribute('aria-selected', 'true')
  await verComoTodo(page)
  await iconosEnCirculo(page)
  // La actividad: lo importado de Bitrix24, plegado en UNA línea con sus 9 elementos (regla 7: se despliega, no se esconde)
  const lineaTiempo = page.getByRole('list', { name: 'Línea de tiempo' })
  await expect(page.getByText(/Importado de Bitrix24 · \d+ elementos/)).toBeVisible({ timeout: 30_000 })
  await expect(lineaTiempo.getByText(/^Creada en Bitrix24/)).toHaveCount(0)
  await page.getByText(/Importado de Bitrix24 · \d+ elementos/).click()
  await expect(lineaTiempo.getByText(/Creada en Bitrix24/)).toHaveCount(9)
  // Y se vuelve a plegar antes de la foto (D4)
  await page.getByRole('button', { name: /Plegar lo importado de Bitrix24/ }).click()
  await expect(lineaTiempo.getByText(/^Creada en Bitrix24/)).toHaveCount(0)
  // Bitrix24 no se dice dos veces (revisión 2 · k): con solo lo importado, la línea plegada y ninguna píldora «Bitrix24».
  await expect(page.getByRole('tablist', { name: 'Qué ver en la línea de tiempo' }).getByRole('tab', { name: /^Bitrix24/ })).toHaveCount(0)
  // Contactos: ninguno en Bitrix24; el de GoCardless, sí
  await expect(page.locator('.f4-personas')).toContainText('Paula Importada')
  // «Cliente desde»: la fecha MÁS ANTIGUA (su primera factura de DiezREC, de marzo de 2024, o su suscripción), no la última
  await expect(page.getByText(/Cliente desde mar 2024/)).toBeVisible()
  // Las facturas que se ven son las de DiezREC (por NIF); la semilla no escribe ninguna de Sumied ni cobros
  await comparar(page, context, 'recien-importado', 'claro')
  await oscuro(page)
  await comparar(page, context, 'recien-importado', 'oscuro')
  expect(errores, `Errores de la página: ${errores.join(' · ')}`).toEqual([])
})

test('ficha v4 con datos reales · lleno como la maqueta: 185 €/mes, retención, forma de cobro y contactos', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'ordenador', 'Es de ordenador: la ficha a 1920 px frente a la maqueta')
  test.setTimeout(240_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await page.setViewportSize({ width: ANCHO, height: ALTO })
  // Lo que llevan hoy sus dos trámites (con la hora real): los que van al día son sus sugeridas.
  const alDiaB = (await tramitesHoy(TRAMITES_B)).filter((t) => !t.parado)
  await entrarComo(page, CUENTA_A.email)
  await abrirFicha(page, B_NOMBRE)

  await expect(page.getByLabel('Cifras del cliente').getByRole('button', { name: /^Al mes/ })).toContainText('185')
  const contratado = page.getByLabel('Contratado', { exact: true })
  await expect(contratado).toContainText('185')
  await expect(contratado.getByText('Servicios Contables - Fiscal')).toHaveCount(1)
  await expect(contratado.getByText('Gestión laboral')).toHaveCount(1)
  await expect(page.locator('.f4-personas')).toContainText('Marta Inventada')
  await expect(page.locator('.f4-personas')).toContainText('Luis Ficticio')
  await expect(page.getByText(/Cliente desde abr 2019/)).toBeVisible()
  // Los datos de la maqueta, cada uno por su etiqueta (D2)
  const datos = page.getByLabel('Datos del cliente')
  await expect(datos.locator('[data-dato="forma_cobro"]')).toContainText('Domiciliación', { timeout: 30_000 })
  await expect(datos.locator('[data-dato="retencion"]')).toContainText(/7 ?%/)
  await expect(datos.locator('[data-dato="iva"]')).toContainText('21 %')
  await expect(datos.locator('[data-dato="certificado"]')).toContainText(/Sello electrónico · (caduca|caducó) el/)
  await expect(datos.locator('dt').first()).toHaveText('Razón social')
  // Las dos sugeridas de la maqueta: sus dos trámites de Bitrix24 que van al día
  await expect(page.locator('.f4-sug')).toHaveCount(alDiaB.length, { timeout: 30_000 })
  for (const t of alDiaB) await expect(page.locator('.f4-sug', { hasText: t.titulo })).toHaveCount(1)
  // GoCardless no mete a la propia empresa como persona de contacto (D5)
  await expect(page.locator('.f4-personas')).not.toContainText('Talleres Levante')
  // «Debe»: comprobado y sin deuda, «0 €» (D1)
  await expect(page.getByLabel('Cifras del cliente').locator('[data-cifra="debe"]')).toContainText("0 €")
  await cifrasEnteras(page)
  expect(await filasDeCifras(page)).toBe(1)
  await totalEsLaSuma(page)
  await verComoTodo(page)
  await iconosEnCirculo(page)
  await comparar(page, context, 'lleno', 'claro')
  await oscuro(page)
  await comparar(page, context, 'lleno', 'oscuro')
  expect(errores, `Errores de la página: ${errores.join(' · ')}`).toEqual([])
})
