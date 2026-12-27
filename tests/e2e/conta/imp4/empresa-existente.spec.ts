/// <reference lib="dom" />
// tests/e2e/conta/imp4/empresa-existente.spec.ts
//
// IMP4 · «Importación empresa» con una empresa que YA está en el despacho (mismo N.I.F.): la ventana pregunta, en lenguaje de
// oficina, «Esta empresa ya está en el despacho. ¿Traer sus libros de ERP10 a la empresa que ya existe?»; con «Sí, traer sus
// libros» sigue a esa empresa (la llamada del alta lleva «existente») y acaba con su comprobación, sin «Eliminar» en la fila;
// con «No», no se importa y lo dice. Contra staging (la sesión, el marco y la pantalla de verdad, con el administrador de la
// cuenta A); la función conta-importar-empresa se SIMULA aquí con lo que contesta de verdad, llamada a llamada. Todo inventado
// (T11). Capturas a 1366 y 1920 en docs/conta/capturas/imp4.

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { encender } from '../d5/comun'
import { elMarco } from '../empresa'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const DIR = 'docs/conta/capturas/imp4'
const RUTA = '/conta/administracion/importacion-empresa'
const EMPRESA = 'TITULAR DE PRUEBA IMP4'
const ID = 'c01a0000-0000-4000-8000-00000000f401'
const YA = { company_id: ID, nombre: EMPRESA, nif: '00000000T', por: 'nif', importada_el: null }
const ESTADO = { company_id: ID, run_id: 'c01a0000-0000-4000-8000-00000000f402', registro_id: 'c01a0000-0000-4000-8000-00000000f403', existente: true,
  asientos: { traidos: 0, yaEstaban: 0, rechazados: [] }, libros: { textos: [], avisos: [], error: null }, terceros: { bancos: 0, bancosSinIban: 0, terceros: 3 }, actividades: { nuevas: 1, atadas: 1, ya: 0, avisos: [] } }
const linea = (libro: string, ejercicio: number, trimestre: number, n: number, total: number) => ({ libro, ejercicio, trimestre, fichero: { n, total }, sumied: { n, total }, faltan: [], distintos: [], cuadra: true })
const COMPROBACION = {
  cuadra: true, frase: 'Importada: 667 emitidas · 64.503,92 €, igual que en ERP10 · 75 recibidas · 22.426,63 €, igual que en ERP10 · 12 otros gastos · 6.532,68 €, igual que en ERP10.',
  libros: { cuadra: true, lineas: [linea('emitida', 2026, 3, 667, 64503.92), linea('recibida', 2026, 3, 75, 22426.63), linea('otro_gasto', 2026, 3, 12, 6532.68)] }, asientos: null,
  tablas: [{ tabla: '009', filas: 667, que: 'Facturas emitidas', estado: 'trae_imp2', porque: null, rojo: false }, { tabla: '010', filas: 75, que: 'Facturas recibidas', estado: 'trae_imp2', porque: null, rojo: false }],
  pagosSinAplicar: {},
}

const sse = (r: Route, pasos: unknown[]) => r.fulfill({ status: 200, contentType: 'text/event-stream; charset=utf-8', body: pasos.map((p) => `data: ${JSON.stringify(p)}\n\n`).join('') })
const campo = (cuerpo: string, nombre: string) => new RegExp(`name="${nombre}"\\r\\n\\r\\n([^\\r]*)`).exec(cuerpo)?.[1] ?? null

async function simular(page: Page) {
  const llamadas: string[] = []
  await page.route('**/rest/v1/conta_erp10_empresa_importada?*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }))
  await page.route('**/functions/v1/conta-importar-empresa', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, body: 'ok' })
    const cuerpo = r.request().postDataBuffer()?.toString('latin1') ?? ''
    const fase = campo(cuerpo, 'fase')
    const existente = campo(cuerpo, 'existente')
    const fichero = /filename="([^"]+)"/.exec(cuerpo)?.[1] ?? 'ESTE00001.zip'
    llamadas.push(existente ? `${fase} existente` : String(fase))
    const alta = { fichero, fase: 'dando_de_alta', empresa: EMPRESA, nif: '00000000T', tipo: 'Estimación', asientos: 0 }
    if (fase === 'alta' && !existente) return sse(r, [{ fichero, fase: 'leyendo' }, alta, { fichero, fase: 'pregunta', empresa: EMPRESA, nif: '00000000T', tipo: 'Estimación', existe: YA }])
    if (fase === 'alta') return sse(r, [{ fichero, fase: 'leyendo' }, alta, { fichero, fase: 'terceros' }, { fichero, fase: 'siguiente', siguiente: 'libros', trozo: 0, estado: ESTADO }])
    if (fase === 'libros') return sse(r, [{ fichero, fase: 'leyendo' }, { fichero, fase: 'trozo', trozo: 0, trozos: 1, texto: 'Facturas emitidas de 2026 · trozo 1 de 1' },
      { fichero, fase: 'libros', texto: 'Traídas 667 facturas emitidas y 0 otros ingresos.' }, { fichero, fase: 'siguiente', siguiente: 'fin', estado: ESTADO }])
    return sse(r, [{ fichero, fase: 'leyendo' }, { fichero, fase: 'comprobando' }, { fichero, fase: 'fin', resultado: {
      fichero, ok: true, codigo: 1, empresa: EMPRESA, nif: '00000000T', tipo: 'Estimación', company_id: ID, comprobacion: COMPROBACION, existente: true,
      texto: `Traída a la empresa que ya estaba en el despacho (sin cambiar su ficha) · 2026. ${COMPROBACION.frase}` } }])
  })
  return llamadas
}

async function marcoDeSumied(page: Page, donde: string) {
  const esta = await elMarco(page).waitFor({ state: 'visible', timeout: 40_000 }).then(() => true).catch(() => false)
  expect(esta, `marco equivocado en ${donde}: no es el marco de Sumied (sin la cinta de arriba; ¿la barra de Folvy?). No se mide ni se fotografía.`).toBe(true)
  await expect(page.locator('[aria-label="Importación empresa"]').first(), `marco equivocado en ${donde}: no se ve «Importación empresa» dentro del marco de Sumied`).toBeVisible()
}

async function abrirYElegir(page: Page) {
  await page.setViewportSize({ width: 1366, height: 768 })
  await entrarComo(page, CUENTA_A.email, { aspecto: 'nuevo' })
  const llamadas = await simular(page)
  await encender(page, ['conta_nucleo'])
  await page.goto(`${RUTA}?aspecto=nuevo`, { waitUntil: 'load' })
  await marcoDeSumied(page, 'al abrir «Importación empresa»')
  await page.locator('input[type="file"][accept=".zip"]').setInputFiles({ name: 'ESTE00001.zip', mimeType: 'application/zip', buffer: Buffer.from('PK inventado') })
  await page.getByRole('button', { name: 'Importar', exact: true }).click()
  return llamadas
}

test('IMP4 · la empresa ya está en el despacho: pregunta y, con «Sí», trae sus libros a esa empresa', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Administración del despacho, en el ordenador')
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const llamadas = await abrirYElegir(page)

  const pregunta = page.locator('[data-prueba="imp4-pregunta"]')
  await expect(pregunta).toBeVisible({ timeout: 40_000 })
  await expect(pregunta).toContainText('Esta empresa ya está en el despacho')
  await expect(pregunta).toContainText(`«${EMPRESA}» ya está en el despacho con el N.I.F. 00000000T. ¿Traer sus libros de ERP10 a la empresa que ya existe?`)
  await expect(page.locator('tr[data-estado="pregunta"]')).toContainText('Ya está en el despacho: contesta abajo')
  await expect(page.locator('[data-prueba="a01b-total"]')).toContainText('1 ya estaba en el despacho: contesta la pregunta')
  expect(llamadas).toEqual(['alta'])
  mkdirSync(DIR, { recursive: true })
  for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
    await page.setViewportSize({ width: ancho, height: alto })
    await marcoDeSumied(page, `la pregunta a ${ancho}`)
    await page.screenshot({ path: `${DIR}/1_la-pregunta-${ancho}.png` })
  }
  await page.setViewportSize({ width: 1366, height: 768 })

  await page.locator('[data-prueba="imp4-si"]').click()
  await expect(page.locator('[data-prueba="imp2-frase"]')).toHaveText(COMPROBACION.frase, { timeout: 40_000 })
  await expect(pregunta).toHaveCount(0)
  const hecha = page.locator('tr[data-estado="hecho"]')
  await expect(hecha).toContainText('Traída a la empresa que ya estaba en el despacho (sin cambiar su ficha)')
  // La empresa no es de la importación: no se ofrece «Eliminar» en su fila.
  await expect(hecha.locator('[data-prueba="a02-eliminar-link"]')).toHaveCount(0)
  await expect(page.locator('[data-prueba="a01b-total"]')).toContainText('1 fichero · 0 dadas de alta · 1 traída a la empresa que ya estaba · 0 con error')
  expect(llamadas).toEqual(['alta', 'alta existente', 'libros', 'fin'])
  for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
    await page.setViewportSize({ width: ancho, height: alto })
    await marcoDeSumied(page, `la comprobación a ${ancho}`)
    await page.screenshot({ path: `${DIR}/2_traida-y-comprobada-${ancho}.png` })
  }
  expect(errores).toEqual([])
})

test('IMP4 · con «No», no se importa y la fila lo dice', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Administración del despacho, en el ordenador')
  test.setTimeout(150_000)
  const llamadas = await abrirYElegir(page)
  await expect(page.locator('[data-prueba="imp4-pregunta"]')).toBeVisible({ timeout: 40_000 })
  await page.locator('[data-prueba="imp4-no"]').click()
  await expect(page.locator('tr[data-estado="error"]')).toContainText('No se ha importado: la empresa ya estaba en el despacho y no se han traído sus libros.')
  await expect(page.locator('[data-prueba="imp4-pregunta"]')).toHaveCount(0)
  expect(llamadas).toEqual(['alta'])
})
