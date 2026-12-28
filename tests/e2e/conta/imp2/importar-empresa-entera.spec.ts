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
import { encender } from '../d5/comun'
import { elMarco } from '../empresa'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const DIR = 'docs/conta/capturas/imp2'
const RUTA = '/conta/administracion/importacion-empresa'
const EMPRESA = 'TITULAR DE PRUEBA IMP2'
const ESTADO = { company_id: 'c01a0000-0000-4000-8000-00000000f001', run_id: 'c01a0000-0000-4000-8000-00000000f002', registro_id: 'c01a0000-0000-4000-8000-00000000f003',
  asientos: { traidos: 0, yaEstaban: 0, rechazados: [] }, libros: { textos: [], avisos: [], error: null }, terceros: { bancos: 1, bancosSinIban: 0, terceros: 3 }, actividades: { nuevas: 2, atadas: 0, ya: 0, avisos: [] } }

// Los datos de la simulación, coherentes entre sí como los da la función de verdad (todo sale del mismo fichero): lo que
// cuenta la frase = lo que suman las filas de los libros = las filas de las tablas 010 y 019 del inventario; los ejercicios
// de los libros, dentro de los de la empresa (2023–2024).
const ANIOS = '2023–2024'
const tablas = (rojas: boolean) => [
  { tabla: '002', filas: 2, que: 'Actividades (número, epígrafe, fechas, grupos por defecto)', estado: 'trae_imp2', porque: null, rojo: false },
  { tabla: '004', filas: 29, que: 'Grupos de gastos (01–29)', estado: 'config', porque: 'ya están en Sumied: son los mismos grupos', rojo: false },
  { tabla: '010', filas: 3, que: 'Facturas recibidas', estado: 'trae_imp2', porque: null, rojo: false },
  ...(rojas ? [{ tabla: '016', filas: 1, que: 'Bienes de inversión (inmovilizado del autónomo)', estado: 'no', porque: 'Sumied aún no tiene fichas de inmovilizado ni de bienes de inversión', rojo: true }] : []),
  { tabla: '019', filas: 2, que: 'Otros gastos (sin factura)', estado: 'trae_imp2', porque: null, rojo: false },
]
const linea = (libro: string, ejercicio: number, trimestre: number, f: [number, number], s: [number, number], faltan: unknown[] = []) =>
  ({ libro, ejercicio, trimestre, fichero: { n: f[0], total: f[1] }, sumied: { n: s[0], total: s[1] }, faltan, distintos: [], cuadra: f[0] === s[0] && f[1] === s[1] })
const CON_DIFERENCIAS = {
  cuadra: false,
  frase: 'Importada con diferencias: 2 recibidas de 3 · 124,50 € de 245,50 € · 2 otros gastos · 120,37 €, igual que en ERP10. 1 tabla con datos que Sumied no trae: mira el detalle.',
  libros: { cuadra: false, lineas: [
    linea('recibida', 2023, 1, [1, 48.4], [1, 48.4]),
    linea('recibida', 2024, 1, [2, 197.1], [1, 76.1], [{ numero: 'n.º 1 del 2024, actividad 2', total: 121, porque: 'los importes de sus grupos suman 100 € y su base 110 €; no entra' }]),
    linea('otro_gasto', 2024, 1, [2, 120.37], [2, 120.37]),
  ] },
  asientos: null, tablas: tablas(true), pagosSinAplicar: {},
}
const CUADRA = {
  cuadra: true, frase: 'Importada: 3 recibidas · 245,50 €, igual que en ERP10 · 2 otros gastos · 120,37 €, igual que en ERP10.',
  libros: { cuadra: true, lineas: [linea('recibida', 2023, 1, [1, 48.4], [1, 48.4]), linea('recibida', 2024, 1, [2, 197.1], [2, 197.1]), linea('otro_gasto', 2024, 1, [2, 120.37], [2, 120.37])] },
  asientos: null, tablas: tablas(false), pagosSinAplicar: {},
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
      texto: `Dada de alta, inactiva · tipo de régimen «Directa simplificada» (mira en su ficha si es normal) · 3 proveedores y clientes · ${ANIOS}. ${(comprobacion as { frase: string }).frase}` } }])
  })
  return llamadas
}

/**
 * El marco de Sumied (el que ve el despacho, el de la maqueta 18a1): el núcleo con su cinta, y «Importación empresa» dentro. La prueba lo pone ella (interruptor conta_nucleo y aspecto nuevo en el perfil y en la dirección)
 * y lo comprueba antes de medir nada, como el REC1: si no está, falla diciendo «marco equivocado».
 */
async function marcoDeSumied(page: Page, donde: string) {
  const esta = await elMarco(page).waitFor({ state: 'visible', timeout: 40_000 }).then(() => true).catch(() => false)
  expect(esta, `marco equivocado en ${donde}: no es el marco de Sumied (sin la cinta de arriba; ¿la barra de Folvy?). No se mide ni se fotografía.`).toBe(true)
  await expect(page.locator('[aria-label="Importación empresa"]').first(), `marco equivocado en ${donde}: no se ve «Importación empresa» dentro del marco de Sumied`).toBeVisible()
}

/** Lo que dice la pantalla tiene que dar las mismas cifras en sus tres sitios: la frase, los libros y lo que trae el fichero. */
async function mismasCifras(page: Page) {
  const comp = page.locator('[data-prueba="imp2-comprobacion"]')
  const frase = (await page.locator('[data-prueba="imp2-frase"]').textContent()) ?? ''
  const filas = await comp.getByRole('table', { name: 'Libros: ERP10 contra Sumied' }).locator('tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent ?? '')))
  const enErp10 = (nombre: string) => filas.filter((f) => f[0] === nombre).reduce((s, f) => s + Number(/^(\d+)/.exec(f[3])?.[1] ?? 0), 0)
  const delFichero = async (t: string) => Number(await comp.locator(`tr[data-tabla="${t}"] td`).nth(1).textContent())
  const deLaFrase = (palabra: string) => { const m = new RegExp(`(\\d+) ${palabra}(?: de (\\d+))?`).exec(frase); return m ? Number(m[2] ?? m[1]) : 0 }
  for (const [nombre, palabra, tabla] of [['Facturas recibidas', 'recibidas?', '010'], ['Otros gastos', 'otros? gastos?', '019']] as const) {
    const n = enErp10(nombre)
    expect(n, `${nombre}: los libros suman ${n} y la frase dice ${deLaFrase(palabra)}`).toBe(deLaFrase(palabra))
    expect(n, `${nombre}: los libros suman ${n} y el fichero trae ${await delFichero(tabla)}`).toBe(await delFichero(tabla))
  }
  const [desde, hasta] = ANIOS.split('–').map(Number)
  for (const f of filas) expect(Number(f[1]), `un libro del ${f[1]}, fuera de los ejercicios de la empresa (${ANIOS})`).toBeGreaterThanOrEqual(desde)
  for (const f of filas) expect(Number(f[1])).toBeLessThanOrEqual(hasta)
}

async function importar(page: Page) {
  await encender(page, ['conta_nucleo'])
  await page.goto(`${RUTA}?aspecto=nuevo`, { waitUntil: 'load' })
  await marcoDeSumied(page, 'al abrir «Importación empresa»')
  const v = page.locator('[aria-label="Importación empresa"]').first()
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
  await entrarComo(page, CUENTA_A.email, { aspecto: 'nuevo' })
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
  await mismasCifras(page)
  const roja = libros.locator('tr[data-cuadra="no"]')
  await expect(roja).toHaveCount(1)
  await expect(roja).toContainText('Facturas recibidas')
  await expect(roja).toContainText('2 · 197,10 €')
  await expect(roja).toContainText('Falta n.º 1 del 2024, actividad 2 (121,00 €): los importes de sus grupos suman 100 € y su base 110 €; no entra.')
  await expect(libros.locator('tr[data-cuadra="si"]').first()).toContainText('Igual')
  const tb = comp.getByRole('table', { name: 'Tablas del fichero' })
  await expect(tb.locator('tbody tr')).toHaveCount(5)
  await expect(tb.locator('tr.imp2-rojo')).toContainText('No se trae: Sumied aún no tiene fichas de inmovilizado')
  await expect(tb.locator('tbody tr').first()).toContainText('Entra')
  // Ningún nombre técnico en lo que lee el usuario (de la base, de una función o de una columna de ERP10).
  expect(await comp.innerText()).not.toMatch(/conta_|_erp10|vat_rate|withholding|\b(TIP|NUMFAC|RUTINT|GDOC|CONDOC|FACPAG|IMPG\d)\b/)
  // GRP1 · Lo repartido en varios grupos ya no «espera»: entra con sus líneas.
  expect(await comp.innerText()).not.toMatch(/espera a que Sumied admita varios grupos/)
  mkdirSync(DIR, { recursive: true })
  for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
    await page.setViewportSize({ width: ancho, height: alto })
    await marcoDeSumied(page, `la comprobación a ${ancho}`)
    await expect(comp).toBeVisible()
    await page.screenshot({ path: `${DIR}/1_comprobacion-con-diferencias-${ancho}.png` })
  }
  expect(errores).toEqual([])
})

test('IMP2 · una empresa que cuadra: «igual que en ERP10», en verde', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Administración del despacho, en el ordenador')
  test.setTimeout(150_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  await entrarComo(page, CUENTA_A.email, { aspecto: 'nuevo' })
  await simular(page, CUADRA)
  await importar(page)
  const frase = page.locator('[data-prueba="imp2-frase"]')
  await expect(frase).toHaveText(CUADRA.frase, { timeout: 40_000 })
  await expect(frase).toHaveClass(/a01-ok/)
  await expect(page.locator('[data-prueba="imp2-comprobacion"] tr.imp2-rojo')).toHaveCount(0)
  await expect(page.getByRole('table', { name: 'Libros: ERP10 contra Sumied' }).locator('tbody tr')).toHaveCount(3)
  await mismasCifras(page)
  for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
    await page.setViewportSize({ width: ancho, height: alto })
    await marcoDeSumied(page, `la comprobación igual a ${ancho}`)
    await page.screenshot({ path: `${DIR}/2_comprobacion-igual-${ancho}.png` })
  }
})
