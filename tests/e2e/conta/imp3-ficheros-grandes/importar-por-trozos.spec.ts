/// <reference lib="dom" />
// tests/e2e/conta/imp3-ficheros-grandes/importar-por-trozos.spec.ts
//
// IMP3 · «Importación empresa» con una empresa grande: los libros entran por TROZOS, cada uno en su llamada, y si la función se
// cae en un trozo, la pantalla lo repite una vez y, si vuelve a caerse, dice en qué trozo se ha parado; «Importar» la sigue
// desde ese trozo, sin volver a dar de alta. Contra staging (la sesión, el marco y la pantalla de verdad, con el administrador
// de la cuenta A); la función conta-importar-empresa se SIMULA aquí, con lo que contesta de verdad, llamada a llamada, y la
// caída como la da Supabase (un 546 sin cuerpo). Todo inventado (T11). Capturas a 1366 y 1920 en docs/conta/capturas/imp3.

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { encender } from '../d5/comun'
import { elMarco } from '../empresa'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const DIR = 'docs/conta/capturas/imp3'
const RUTA = '/conta/administracion/importacion-empresa'
const EMPRESA = 'TITULAR DE PRUEBA IMP3'
const ESTADO = { company_id: 'c01a0000-0000-4000-8000-00000000f101', run_id: 'c01a0000-0000-4000-8000-00000000f102', registro_id: 'c01a0000-0000-4000-8000-00000000f103',
  asientos: { traidos: 0, yaEstaban: 0, rechazados: [] }, libros: { textos: [], avisos: [], error: null }, terceros: { bancos: 1, bancosSinIban: 0, terceros: 3 }, actividades: { nuevas: 1, atadas: 0, ya: 0, avisos: [] } }
const TROZOS = ['Facturas recibidas de 2025 · trozo 1 de 3', 'Facturas emitidas de 2025 · trozo 2 de 3', 'Facturas emitidas de 2025 a 2026 · trozo 3 de 3']
const linea = (libro: string, trimestre: number, n: number, total: number) => ({ libro, ejercicio: 2025, trimestre, fichero: { n, total }, sumied: { n, total }, faltan: [], distintos: [], cuadra: true })
const COMPROBACION = {
  cuadra: true, frase: 'Importada: 1200 emitidas · 54.000,00 €, igual que en ERP10 · 300 recibidas · 9.000,00 €, igual que en ERP10.',
  libros: { cuadra: true, lineas: [linea('emitida', 1, 1200, 54000), linea('recibida', 1, 300, 9000)] }, asientos: null,
  tablas: [{ tabla: '009', filas: 1200, que: 'Facturas emitidas', estado: 'trae_imp2', porque: null, rojo: false }, { tabla: '010', filas: 300, que: 'Facturas recibidas', estado: 'trae_imp2', porque: null, rojo: false }],
  pagosSinAplicar: {},
}

const sse = (r: Route, pasos: unknown[]) => r.fulfill({ status: 200, contentType: 'text/event-stream; charset=utf-8', body: pasos.map((p) => `data: ${JSON.stringify(p)}\n\n`).join('') })
const campo = (cuerpo: string, nombre: string) => new RegExp(`name="${nombre}"\\r\\n\\r\\n([^\\r]*)`).exec(cuerpo)?.[1] ?? null

/** La función, llamada a llamada. `caidas`: cuántas veces se cae el trozo 2 (un 546 sin cuerpo, como «CPU Time exceeded»). */
async function simular(page: Page, caidas: { n: number }) {
  const llamadas: string[] = []
  await page.route('**/rest/v1/conta_erp10_empresa_importada?*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }))
  await page.route('**/functions/v1/conta-importar-empresa', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, body: 'ok' })
    const cuerpo = r.request().postDataBuffer()?.toString('latin1') ?? ''
    const fase = campo(cuerpo, 'fase')
    const trozo = Number(campo(cuerpo, 'trozo') ?? 0)
    const fichero = /filename="([^"]+)"/.exec(cuerpo)?.[1] ?? 'ESTE00001.zip'
    llamadas.push(fase === 'libros' ? `libros ${trozo}` : String(fase))
    if (fase === 'alta') return sse(r, [
      { fichero, fase: 'leyendo' }, { fichero, fase: 'dando_de_alta', empresa: EMPRESA, nif: '00000000T', tipo: 'Estimación', asientos: 0 },
      { fichero, fase: 'terceros' }, { fichero, fase: 'siguiente', siguiente: 'libros', trozo: 0, estado: ESTADO }])
    if (fase === 'libros') {
      if (trozo === 1 && caidas.n > 0) { caidas.n--; return r.fulfill({ status: 546, contentType: 'application/json', body: '{"code":"WORKER_LIMIT","message":"CPU Time exceeded"}' }) }
      const sig = trozo + 1 < TROZOS.length ? { siguiente: 'libros', trozo: trozo + 1 } : { siguiente: 'fin' }
      return sse(r, [{ fichero, fase: 'leyendo' }, { fichero, fase: 'trozo', trozo, trozos: TROZOS.length, texto: TROZOS[trozo] },
        { fichero, fase: 'libros', texto: `Traídas ${(trozo + 1) * 500} facturas emitidas y 0 otros ingresos.` }, { fichero, fase: 'siguiente', ...sig, estado: ESTADO }])
    }
    return sse(r, [{ fichero, fase: 'leyendo' }, { fichero, fase: 'comprobando' }, { fichero, fase: 'fin', resultado: {
      fichero, ok: true, codigo: 1, empresa: EMPRESA, nif: '00000000T', tipo: 'Estimación', company_id: ESTADO.company_id, comprobacion: COMPROBACION,
      texto: `Dada de alta, inactiva · tipo de régimen «Directa simplificada» (mira en su ficha si es normal) · 3 proveedores y clientes · 2025–2026. ${COMPROBACION.frase}` } }])
  })
  return llamadas
}

async function marcoDeSumied(page: Page, donde: string) {
  const esta = await elMarco(page).waitFor({ state: 'visible', timeout: 40_000 }).then(() => true).catch(() => false)
  expect(esta, `marco equivocado en ${donde}: no es el marco de Sumied (sin la cinta de arriba; ¿la barra de Folvy?). No se mide ni se fotografía.`).toBe(true)
  await expect(page.locator('[aria-label="Importación empresa"]').first(), `marco equivocado en ${donde}: no se ve «Importación empresa» dentro del marco de Sumied`).toBeVisible()
}

test('IMP3 · por trozos: si la función se cae en un trozo, se para ahí y «Importar» sigue desde ese trozo', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Administración del despacho, en el ordenador')
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await page.setViewportSize({ width: 1366, height: 768 })
  await entrarComo(page, CUENTA_A.email, { aspecto: 'nuevo' })
  const llamadas = await simular(page, { n: 2 })
  await encender(page, ['conta_nucleo'])
  await page.goto(`${RUTA}?aspecto=nuevo`, { waitUntil: 'load' })
  await marcoDeSumied(page, 'al abrir «Importación empresa»')
  await page.locator('input[type="file"][accept=".zip"]').setInputFiles({ name: 'ESTE00001.zip', mimeType: 'application/zip', buffer: Buffer.from('PK inventado') })
  const boton = page.getByRole('button', { name: 'Importar', exact: true })
  await boton.click()

  // El trozo 2 se cae dos veces: la fila dice dónde se ha parado y qué hacer; nada de «No ha contestado nada».
  const fila = page.locator('tr[data-estado="parado"]')
  await expect(fila).toBeVisible({ timeout: 40_000 })
  await expect(fila).toContainText('Se ha parado en «trozo 2 de los libros» (la función no ha contestado). Lo ya importado se queda y no se duplica: pulsa «Importar» para seguir desde ahí.')
  await expect(fila.locator('td.a01-no')).toHaveCount(1)
  await expect(page.locator('[data-prueba="a01b-total"]')).toContainText('1 parada: pulsa «Importar» para seguir')
  await expect(page.getByText('No ha contestado nada')).toHaveCount(0)
  expect(llamadas).toEqual(['alta', 'libros 0', 'libros 1', 'libros 1'])
  await expect(boton).toBeEnabled()
  mkdirSync(DIR, { recursive: true })
  for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
    await page.setViewportSize({ width: ancho, height: alto })
    await marcoDeSumied(page, `la importación parada a ${ancho}`)
    await page.screenshot({ path: `${DIR}/1_parada-en-un-trozo-${ancho}.png` })
  }
  await page.setViewportSize({ width: 1366, height: 768 })

  // «Importar» otra vez: sigue en el trozo 2 (sin volver a dar de alta) y acaba con su comprobación.
  await boton.click()
  await expect(page.locator('[data-prueba="imp2-frase"]')).toHaveText(COMPROBACION.frase, { timeout: 40_000 })
  await expect(page.locator('tr[data-estado="hecho"]')).toHaveCount(1)
  expect(llamadas).toEqual(['alta', 'libros 0', 'libros 1', 'libros 1', 'libros 1', 'libros 2', 'fin'])
  for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
    await page.setViewportSize({ width: ancho, height: alto })
    await marcoDeSumied(page, `la importación seguida a ${ancho}`)
    await page.screenshot({ path: `${DIR}/2_seguida-y-comprobada-${ancho}.png` })
  }
  expect(errores).toEqual([])
})

test('IMP3 · una caída suelta no para nada: se repite el trozo y sigue sola', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Administración del despacho, en el ordenador')
  test.setTimeout(150_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  await entrarComo(page, CUENTA_A.email, { aspecto: 'nuevo' })
  const llamadas = await simular(page, { n: 1 })
  await encender(page, ['conta_nucleo'])
  await page.goto(`${RUTA}?aspecto=nuevo`, { waitUntil: 'load' })
  await marcoDeSumied(page, 'al abrir «Importación empresa»')
  await page.locator('input[type="file"][accept=".zip"]').setInputFiles({ name: 'ESTE00001.zip', mimeType: 'application/zip', buffer: Buffer.from('PK inventado') })
  await page.getByRole('button', { name: 'Importar', exact: true }).click()
  await expect(page.locator('[data-prueba="imp2-frase"]')).toHaveText(COMPROBACION.frase, { timeout: 40_000 })
  await expect(page.locator('tr[data-estado="parado"]')).toHaveCount(0)
  expect(llamadas).toEqual(['alta', 'libros 0', 'libros 1', 'libros 1', 'libros 2', 'fin'])
})
