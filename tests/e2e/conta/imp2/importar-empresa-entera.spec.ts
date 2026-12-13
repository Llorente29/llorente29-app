/// <reference lib="dom" />
// tests/e2e/conta/imp2/importar-empresa-entera.spec.ts
//
// IMP2 · Administración › «Importación empresa» trae la empresa entera y lo comprueba. Contra staging (la sesión, el marco y
// la pantalla de verdad, con el administrador de la cuenta A); la función conta-importar-empresa se SIMULA aquí (staging no
// recibe nada), con lo que contesta de verdad, fase a fase (alta → libros → fin), en eventos «data: {…}». Lo que se mira:
//   · la pantalla encadena las fases: tres llamadas, cada una con su «fase» y el «estado» de la anterior;
//   · al acabar, la comprobación en la misma ventana: la frase arriba; los libros por ejercicio y trimestre (lo que no cuadra,
//     en rojo, con su porqué); y cada tabla del fichero con lo que es y si entra (la que no se trae, en rojo);
//   · una empresa que cuadra dice «igual que en ERP10» en verde.
// Todo inventado (T11). Capturas a 1366 y 1920 en docs/conta/capturas/imp2 (artefacto «capturas» del run).

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const DIR = 'docs/conta/capturas/imp2'
const RUTA = '/conta/administracion/importacion-empresa'
const EMPRESA = 'TITULAR DE PRUEBA IMP2'
const ESTADO = { company_id: 'c01a0000-0000-4000-8000-00000000f001', run_id: 'c01a0000-0000-4000-8000-00000000f002', registro_id: 'c01a0000-0000-4000-8000-00000000f003',
  asientos: { traidos: 0, yaEstaban: 0, rechazados: [] }, libros: { textos: [], avisos: [], error: null }, terceros: { bancos: 1, bancosSinIban: 0, terceros: 3 }, actividades: { nuevas: 2, atadas: 0, ya: 0, avisos: [] } }

const tablas = [
  { tabla: '002', filas: 2, que: 'Actividades (número, epígrafe, fechas, grupos por defecto)', estado: 'trae_imp2', porque: null, rojo: false },
  { tabla: '004', filas: 29, que: 'Grupos de gastos (01–29)', estado: 'config', porque: 'son los de conta_grupo_estimacion, los mismos códigos', rojo: false },
  { tabla: '010', filas: 4, que: 'Facturas recibidas', estado: 'trae_imp2', porque: null, rojo: false },
  { tabla: '016', filas: 1, que: 'Bienes de inversión (inmovilizado del autónomo)', estado: 'no', porque: 'Sumied aún no tiene fichas de inmovilizado ni de bienes de inversión', rojo: true },
  { tabla: '019', filas: 2, que: 'Otros gastos (sin factura)', estado: 'trae_imp2', porque: null, rojo: false },
]
const CON_DIFERENCIAS = {
  cuadra: false,
  frase: 'Importada con diferencias: 3 recibidas de 4 · 124,50 € de 245,50 € · 2 otros gastos · 120,37 €, igual que en ERP10. 1 tabla con datos que Sumied no trae: mira el detalle.',
  libros: { cuadra: false, lineas: [
    { libro: 'recibida', ejercicio: 2023, trimestre: 1, fichero: { n: 1, total: 48.4 }, sumied: { n: 1, total: 48.4 }, faltan: [], distintos: [], cuadra: true },
    { libro: 'recibida', ejercicio: 2024, trimestre: 1, fichero: { n: 2, total: 197.1 }, sumied: { n: 1, total: 76.1 }, faltan: [{ numero: 'n.º 1 del 2024, actividad 2', total: 121, porque: 'repartida en los grupos 14 y 15: espera a que Sumied admita varios grupos' }], distintos: [], cuadra: false },
    { libro: 'otro_gasto', ejercicio: 2024, trimestre: 1, fichero: { n: 2, total: 120.37 }, sumied: { n: 2, total: 120.37 }, faltan: [], distintos: [], cuadra: true },
  ] },
  asientos: null, tablas, pagosSinAplicar: {},
}
const CUADRA = {
  cuadra: true, frase: 'Importada: 10 recibidas · 611,60 €, igual que en ERP10 · 9 otros gastos · 612,14 €, igual que en ERP10.',
  libros: { cuadra: true, lineas: [{ libro: 'recibida', ejercicio: 2025, trimestre: 1, fichero: { n: 10, total: 611.6 }, sumied: { n: 10, total: 611.6 }, faltan: [], distintos: [], cuadra: true }] },
  asientos: null, tablas: tablas.filter((t) => !t.rojo), pagosSinAplicar: {},
}

const sse = (r: Route, pasos: unknown[]) => r.fulfill({ status: 200, contentType: 'text/event-stream; charset=utf-8', body: pasos.map((p) => `data: ${JSON.stringify(p)}\n\n`).join('') })
const campo = (cuerpo: string, nombre: string) => new RegExp(`name="${nombre}"\\r\\n\\r\\n([^\\r]*)`).exec(cuerpo)?.[1] ?? null

async function simular(page: Page, comprobacion: unknown) {
  const llamadas: { fase: string | null; estado: boolean }[] = []
  await page.route('**/rest/v1/conta_erp10_empresa_importada?*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }))
  await page.route('**/functions/v1/conta-importar-empresa', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, body: 'ok' })
    const cuerpo = r.request().postDataBuffer()?.toString('latin1') ?? ''
    const fase = campo(cuerpo, 'fase')
    const fichero = /filename="([^"]+)"/.exec(cuerpo)?.[1] ?? 'ESTE00001.zip'
    llamadas.push({ fase, estado: cuerpo.includes('name="estado"') })
    if (fase === 'alta') return sse(r, [
      { fichero, fase: 'leyendo' }, { fichero, fase: 'dando_de_alta', empresa: EMPRESA, nif: '00000000T', tipo: 'Estimación', asientos: 0 },
      { fichero, fase: 'terceros' }, { fichero, fase: 'siguiente', siguiente: 'libros', estado: ESTADO }])
    if (fase === 'libros') return sse(r, [
      { fichero, fase: 'leyendo' }, { fichero, fase: 'libros', texto: 'Traídas 3 facturas recibidas y 2 otros gastos.' },
      { fichero, fase: 'libros', texto: 'Traídas 0 facturas emitidas y 0 otros ingresos.' }, { fichero, fase: 'siguiente', siguiente: 'fin', estado: ESTADO }])
    return sse(r, [{ fichero, fase: 'leyendo' }, { fichero, fase: 'comprobando' }, { fichero, fase: 'fin', resultado: {
      fichero, ok: true, codigo: 1, empresa: EMPRESA, nif: '00000000T', tipo: 'Estimación', company_id: ESTADO.company_id, comprobacion,
      texto: `Dada de alta, inactiva · tipo de régimen «Directa simplificada» (mira en su ficha si es normal) · 3 proveedores y clientes · 2023–2024. ${(comprobacion as { frase: string }).frase}` } }])
  })
  return llamadas
}

async function importar(page: Page) {
  await page.goto(RUTA, { waitUntil: 'load' })
  const v = page.getByLabel('Importación empresa').first()
  await expect(v).toBeVisible({ timeout: 40_000 })
  await page.locator('input[type="file"][accept=".zip"]').setInputFiles({ name: 'ESTE00001.zip', mimeType: 'application/zip', buffer: Buffer.from('PK inventado') })
  await page.getByRole('button', { name: 'Importar', exact: true }).click()
  return v
}

test('IMP2 · por fases y comprobada: lo que no cuadra, en rojo y con su porqué', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Administración del despacho, en el ordenador')
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await page.setViewportSize({ width: 1366, height: 768 })
  await entrarComo(page, CUENTA_A.email)
  const llamadas = await simular(page, CON_DIFERENCIAS)
  await importar(page)
  const comp = page.locator('[data-prueba="imp2-comprobacion"]')
  await expect(comp).toBeVisible({ timeout: 40_000 })
  // Tres llamadas, encadenadas por lo que dice la función (la segunda y la tercera llevan el estado de la anterior).
  expect(llamadas).toEqual([{ fase: 'alta', estado: false }, { fase: 'libros', estado: true }, { fase: 'fin', estado: true }])
  await expect(page.locator('[data-prueba="imp2-frase"]')).toHaveText(CON_DIFERENCIAS.frase)
  await expect(page.locator('[data-prueba="imp2-frase"]')).toHaveClass(/imp2-rojo/)
  const libros = comp.getByRole('table', { name: 'Libros: ERP10 contra Sumied' })
  await expect(libros.locator('tbody tr')).toHaveCount(3)
  const roja = libros.locator('tr[data-cuadra="no"]')
  await expect(roja).toHaveCount(1)
  await expect(roja).toContainText('Facturas recibidas')
  await expect(roja).toContainText('2 · 197,10 €')
  await expect(roja).toContainText('Falta n.º 1 del 2024, actividad 2 (121,00 €): repartida en los grupos 14 y 15: espera a que Sumied admita varios grupos.')
  await expect(libros.locator('tr[data-cuadra="si"]').first()).toContainText('Igual')
  const tb = comp.getByRole('table', { name: 'Tablas del fichero' })
  await expect(tb.locator('tbody tr')).toHaveCount(5)
  await expect(tb.locator('tr.imp2-rojo')).toContainText('No se trae: Sumied aún no tiene fichas de inmovilizado')
  await expect(tb.locator('tbody tr').first()).toContainText('Entra')
  mkdirSync(DIR, { recursive: true })
  for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
    await page.setViewportSize({ width: ancho, height: alto })
    await expect(comp).toBeVisible()
    await page.screenshot({ path: `${DIR}/1_comprobacion-con-diferencias-${ancho}.png` })
  }
  expect(errores).toEqual([])
})

test('IMP2 · una empresa que cuadra: «igual que en ERP10», en verde', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Administración del despacho, en el ordenador')
  test.setTimeout(150_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  await entrarComo(page, CUENTA_A.email)
  await simular(page, CUADRA)
  await importar(page)
  const frase = page.locator('[data-prueba="imp2-frase"]')
  await expect(frase).toHaveText(CUADRA.frase, { timeout: 40_000 })
  await expect(frase).toHaveClass(/a01-ok/)
  await expect(page.locator('[data-prueba="imp2-comprobacion"] tr.imp2-rojo')).toHaveCount(0)
  for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
    await page.setViewportSize({ width: ancho, height: alto })
    await page.screenshot({ path: `${DIR}/2_comprobacion-igual-${ancho}.png` })
  }
})
