/// <reference lib="dom" />
// tests/e2e/conta/bie1/bienes-de-inversion.spec.ts
//
// BIE1 · Los bienes de inversión de un autónomo en estimación (maqueta aprobada de autónomos, #inmovilizado y #libro-bienes):
//   · en una EMPRESA EN ESTIMACIÓN de staging (la autónoma «Ana Prueba Gómez» de la asesoría de la semilla P01, como su
//     administradora), con la CINTA DE ESTIMACIÓN (Ficheros · Ingresos / Gastos · Importaciones · Listados · Favoritos) fija a la
//     vista: «Inmovilizado» está en Ficheros › Generales y «Bienes inversión» en Listados › Libros contables (revisión del #1187);
//   · en el MARCO DE SUMIED (si no está, «marco equivocado»), Ficheros › Generales › «Inmovilizado»: la lista, la ficha y la
//     amortización calculada con las cifras de la maqueta (el portátil de 1.299,00 € al 26 % desde el 18/11 del año pasado:
//     40,71 el año pasado; 84,44 · 168,87 · 253,31 · 337,74 este año), con los 130 presentados y en borrador;
//   · ningún texto cortado en un campo de la ficha, a 1366 y a 1920 (revisión del #1187);
//   · guardar, vender y deshacer: cada botón dice lo que ha hecho (regla 8);
//   · Listados › «Bienes inversión»: el libro con su total y el CUADRE con Inmovilizado y el grupo 22 del libro de gastos, hasta
//     el 4T y hasta el 3T;
//   · el libro de gastos lleva la amortización como «Calculada desde Inmovilizado», en el grupo 22.
// La sesión, el marco, la asesoría y la autónoma son staging y el código de verdad. El régimen (directa simplificada) y los bienes se
// SIMULAN en lo que lee el navegador, como en las demás e2e de autónomos (AUT1, M130): staging no recibe nada. Todo inventado (T11). Las capturas van a docs/conta/capturas/bie1, a 1366 y 1920.

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { correoDePrueba, enCarril, entrarComo } from '../sesion'
import { rest } from '../api'
import { encender } from '../d5/comun'

const DIR = 'docs/conta/capturas/bie1'
// La asesoría de la semilla P01 y su administradora; la autónoma «Ana Prueba Gómez» (self_employed) es la empresa.
const ASESORIA = enCarril('d5ac0000-0000-4000-8000-0000000000a0')
const LAURA = correoDePrueba('p01.laura@p01-prueba.test')
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '*/*' }, body: JSON.stringify(cuerpo) })
const uno = (r: Route, filas: unknown[]) => (r.request().headers().accept?.includes('vnd.pgrst.object') ? json(r, filas[0] ?? null) : json(r, filas))
const ACT = 'b1e10000-0000-4000-8000-0000000e2e01'
const BIEN = 'b1e10000-0000-4000-8000-0000000e2e11'
const ANIO = new Date().getFullYear()
const F = (md: string, a = ANIO) => `${a}-${md}`
const GG = [['08', 'SEGURIDAD SOCIAL EMPRESA', '02'], ['18', 'OTROS SERVICIOS EXTERIORES', '02'], ['22', 'AMORTIZACIÓN INMOV. MATERIAL', '02'], ['23', 'AMORTIZACIÓN INMOV. INMATERIAL', '02']]

async function simular(page: Page, Q: string, CUENTA: string) {
  const estado = { bien: { id: BIEN, account_id: CUENTA, company_id: Q, actividad_id: ACT, codigo: 1, descripcion: 'Ordenador portátil', proveedor: 'TIENDA DE INFORMÁTICA DE EJEMPLO, S.L.', proveedor_nif: 'B00000000',
    fecha_funcionamiento: F('11-18', ANIO - 1), fecha_compra: F('11-18', ANIO - 1), factura_compra: 'TI-0001', precio: 1299, valor_residual: 0, porcentaje: 26, grupo_tabla: 5, inmaterial: false,
    fecha_baja: null as string | null, motivo_baja: null as string | null, importe_venta: null as number | null, observaciones: null, origen: 'sumied' }, llamadas: [] as { fn: string; cuerpo: Record<string, unknown> }[] }
  await page.route(/\/rest\/v1\/company_tax_profile\?/, async (r) => {
    if (r.request().method() !== 'GET') return r.fallback()
    const resp = await r.fetch().catch(() => null)
    const d = resp ? await resp.json().catch(() => null) : null
    const poner = (x: Record<string, unknown> | null) => ({ ...(x ?? { company_id: Q, account_id: CUENTA, chart_kind: 'pymes', account_digits: 8, tax_forms: [] }), tax_regime: 'directa_simplificada', proponer_bloqueo: null })
    return json(r, Array.isArray(d) ? (d.length ? d.map(poner) : [poner(null)]) : poner(d))
  })
  await page.route(/\/rest\/v1\/conta_grupo_estimacion\?/, (r) => json(r, (r.request().url().includes('tipo=eq.gastos') ? GG : [['01', 'INGRESOS DE EXPLOTACIÓN', '01']]).map(([codigo, descripcion, casilla]) => ({ codigo, descripcion, tipo_oficial: descripcion, casilla_130: casilla, no_computa: false }))))
  await page.route(/\/rest\/v1\/company_activity\?/, (r) => (r.request().method() !== 'GET' ? r.fallback() : json(r, [{
    id: ACT, account_id: CUENTA, company_id: Q, kind: 'professional', iae_code: '2_774', description: 'Traductores e intérpretes', started_on: '2019-03-01', ended_on: null, is_main: true,
    erp10_number: 1, vat_regime: 'general', income_group: '01', expense_group: '18',
  }])))
  await page.route(/\/rest\/v1\/conta_erp10_libro_ingresos\?/, (r) => uno(r, []))
  await page.route(/\/rest\/v1\/customer_invoice\?/, (r) => (r.request().method() !== 'GET' ? r.fallback() : json(r, [])))
  await page.route(/\/rest\/v1\/supplier_invoice\?/, (r) => (r.request().method() !== 'GET' ? r.fallback() : json(r, [])))
  await page.route(/\/rest\/v1\/conta_estimacion_(grupo|linea|erp10|emitida|personal)\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/conta_otro_movimiento(_linea)?\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/conta_estimacion_bien\?/, (r) => json(r, [estado.bien]))
  await page.route(/\/rest\/v1\/conta_estimacion_bien_amortizacion\?/, (r) => json(r, []))
  // Los 130 del año: 1T a 3T presentados, el 4T en borrador (como la maqueta).
  await page.route(/\/rest\/v1\/conta_modelo_fraccionado\?/, (r) => json(r, r.request().url().includes(`ejercicio=eq.${ANIO}`) ? [1, 2, 3].map((t) => ({ trimestre: t, estado: 'presentado', origen: 'sumied',
    casillas: Object.fromEntries(Array.from({ length: 19 }, (_, i) => [String(i + 1).padStart(2, '0'), 0])), presentado_el: F(['04-15', '07-14', '10-16'][t - 1]), presentado_en: F(['04-15T10:00:00Z', '07-14T10:00:00Z', '10-16T10:00:00Z'][t - 1]),
    justificante: '1300000000011', csv: 'EJEMPLOCSV000001', tipo_declaracion: 'U' })) : []))
  const cuerpo = (r: Route) => JSON.parse(r.request().postData() ?? '{}') as Record<string, unknown>
  await page.route(/\/rest\/v1\/rpc\/conta_estimacion_bien_guardar/, (r) => {
    const b = cuerpo(r); estado.llamadas.push({ fn: 'guardar', cuerpo: b })
    const p = b.p_bien as Record<string, unknown>
    estado.bien.descripcion = String(p.descripcion)
    return json(r, { id: BIEN, codigo: 1, texto: `Guardado: bien n.º 1, «${String(p.descripcion)}».` })
  })
  await page.route(/\/rest\/v1\/rpc\/conta_estimacion_bien_baja/, (r) => {
    const b = cuerpo(r); estado.llamadas.push({ fn: 'baja', cuerpo: b })
    if (!b.p_fecha) { Object.assign(estado.bien, { fecha_baja: null, motivo_baja: null, importe_venta: null }); return json(r, { texto: 'Deshecho: el bien n.º 1 vuelve a amortizarse.' }) }
    Object.assign(estado.bien, { fecha_baja: b.p_fecha, motivo_baja: b.p_motivo, importe_venta: Number(b.p_importe) })
    return json(r, { texto: `Vendido: el bien n.º 1 deja de amortizarse el ${String(b.p_fecha).split('-').reverse().join('/')} (vendido por 700,00 €).` })
  })
  return estado
}

test('BIE1 · Inmovilizado y el libro de bienes de inversión: las cifras de la maqueta, guardar, vender, deshacer y el cuadre con el libro de gastos', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Contabilidad de estimación, en el ordenador')
  test.setTimeout(180_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, LAURA, { aspecto: 'nuevo' })
  const r = await rest<{ id: string; entity_kind: string }[]>(s, 'GET', `company?select=id,entity_kind&account_id=eq.${ASESORIA}&legal_name=eq.${encodeURIComponent('Ana Prueba Gómez')}`)
  const Q = r.datos?.[0]?.id
  if (!Q) throw new Error(`La asesoría P01 no tiene a la autónoma «Ana Prueba Gómez» (HTTP ${r.status}): ¿falta la semilla P01 en staging?`)
  expect(r.datos[0].entity_kind, 'la empresa de la prueba es una autónoma').toBe('self_employed')
  await encender(page, ['conta_nucleo'])
  const sim = await simular(page, Q, ASESORIA)
  mkdirSync(DIR, { recursive: true })

  const cinta = page.getByRole('tablist', { name: 'La cinta' })
  const inm = page.locator('[data-prueba="inmovilizado"]')
  const marcoDeSumied = async (donde: string, ventana: ReturnType<Page['locator']>) => {
    const esta = await cinta.waitFor({ state: 'visible', timeout: 40_000 }).then(() => true).catch(() => false)
    expect(esta, `marco equivocado en ${donde}: no es el marco de Sumied (sin la cinta de arriba).`).toBe(true)
    await expect(ventana, `marco equivocado en ${donde}: la pantalla no está dentro de la ventana de Sumied`).toBeVisible({ timeout: 40_000 })
    // La cinta de una empresa en estimación (la de ERP10 para autónomos), no la de una sociedad.
    await expect(cinta.getByRole('tab', { name: 'Ficheros', exact: true }), `marco equivocado en ${donde}: la cinta no es la de estimación (Ficheros · Ingresos / Gastos · …)`).toBeVisible({ timeout: 40_000 })
    await expect(cinta.getByRole('tab', { name: 'Definiciones', exact: true })).toHaveCount(0)
    await expect(page.getByText('Ana Prueba Gómez').first()).toBeVisible()
  }
  /** Un botón de la cinta, en su pestaña y su grupo: la pestaña se abre y el botón tiene que estar dentro del grupo. */
  const enLaCinta = async (pestana: string, grupo: string, boton: RegExp) => {
    await cinta.getByRole('tab', { name: pestana, exact: true }).click()
    await expect(page.locator('#k-cinta-botones').getByRole('group', { name: grupo, exact: true }).getByRole('button', { name: boton }),
      `«${boton.source}» tiene que estar en ${pestana} › ${grupo}`).toBeVisible({ timeout: 20_000 })
  }
  /** Ningún texto cortado en los campos de la ficha (lo escrito o lo elegido cabe en el campo). */
  const sinCortes = async (donde: string) => {
    const cortados = await inm.locator('.au-inm-datos').evaluate((raiz) => {
      const lienzo = document.createElement('canvas').getContext('2d')!
      const fuera: string[] = []
      raiz.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input:not([aria-hidden="true"]), select').forEach((c) => {
        const st = getComputedStyle(c)
        if (c.offsetParent === null) return
        lienzo.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`
        const texto = c instanceof HTMLSelectElement ? c.selectedOptions[0]?.text ?? '' : c.value
        const sitio = c.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight) - (c instanceof HTMLSelectElement ? 18 : 0)
        if (lienzo.measureText(texto).width > sitio + 0.5) fuera.push(`${c.getAttribute('aria-label')}: «${texto}»`)
      })
      return fuera
    })
    expect(cortados, `textos cortados en la ficha a ${donde}`).toEqual([])
  }
  const abrirInm = async (ancho: number, alto: number) => {
    await page.setViewportSize({ width: ancho, height: alto })
    await page.goto(`/conta/estimacion/inmovilizado?empresa=${Q}&aspecto=nuevo`, { timeout: 30_000 })
    await marcoDeSumied(`Inmovilizado a ${ancho}`, inm)
    await expect(inm.getByRole('row', { name: /Ordenador portátil/ })).toBeVisible({ timeout: 40_000 })
  }

  // 0 · La cinta, fija a la vista como en la maqueta (Ctrl+F1; al final se deja plegada como estaba), con los dos botones
  //     en su sitio.
  await abrirInm(1366, 768)
  if (await page.getByRole('button', { name: 'Mostrar cinta' }).count()) await page.keyboard.press('Control+F1')
  await expect(page.getByRole('button', { name: 'Plegar la cinta' })).toBeVisible({ timeout: 10_000 })
  await enLaCinta('Listados', 'Libros contables', /^Bienes inversión/)
  await enLaCinta('Ficheros', 'Generales', /^Inmovilizado/)

  // 1 · Inmovilizado: la lista, la ficha y la amortización de la maqueta, con los 130.
  await expect(inm.getByRole('row', { name: /Ordenador portátil/ })).toContainText('1.299,00')
  await expect(inm.getByLabel('Descripción', { exact: true })).toHaveValue('Ordenador portátil')
  await expect(inm.getByLabel('Grupo de gastos', { exact: true })).toHaveValue('22')
  await expect(inm.getByLabel('Precio de compra', { exact: true })).toHaveValue('1.299,00')
  await expect(inm.getByLabel('Fecha de disposición', { exact: true })).toHaveValue(`18/11/${ANIO - 1}`)
  await sinCortes('1366')
  const am = inm.getByLabel('Amortización', { exact: true })
  await expect(am).toContainText(`${ANIO - 1} · del 18/11 al 31/12 (44 días)`)
  await expect(am).toContainText('40,71')
  await expect(am).toContainText('Cuota anual (1.299,00 × 26 %)')
  for (const x of ['84,44', '168,87', '253,31', '337,74']) await expect(am).toContainText(x)
  await expect(am.getByText('En el 130 presentado')).toHaveCount(3)
  await expect(am.getByText('En el 130 en borrador')).toHaveCount(1)
  await page.screenshot({ path: `${DIR}/01_inmovilizado_1366.png` })
  await abrirInm(1920, 1080)
  await enLaCinta('Ficheros', 'Generales', /^Inmovilizado/)
  await sinCortes('1920')
  await page.screenshot({ path: `${DIR}/02_inmovilizado_1920.png` })

  // 2 · Guardar dice lo guardado; vender y deshacer, cada uno con su frase.
  await page.setViewportSize({ width: 1366, height: 768 })
  await inm.getByLabel('Descripción', { exact: true }).fill('Ordenador portátil de trabajo')
  await inm.getByRole('button', { name: 'Guardar' }).click()
  await expect(inm.getByRole('status')).toContainText('Guardado: bien n.º 1, «Ordenador portátil de trabajo».')
  await inm.getByRole('button', { name: 'Vender o dar de baja…' }).click()
  await inm.getByLabel('Fecha de venta', { exact: true }).fill(`15/10/${ANIO}`)
  await inm.getByLabel('Importe de venta', { exact: true }).fill('700,00')
  await inm.getByRole('button', { name: 'Vender', exact: true }).click()
  await expect(inm.getByRole('status')).toContainText(`Vendido: el bien n.º 1 deja de amortizarse el 15/10/${ANIO} (vendido por 700,00 €).`)
  await expect(inm.getByText(`Vendido el 15/10/${ANIO} por 700,00 €`)).toBeVisible()
  await page.screenshot({ path: `${DIR}/03_inmovilizado_vendido_1366.png` })
  await inm.getByRole('button', { name: 'Deshacer' }).click()
  await expect(inm.getByRole('status')).toContainText('Deshecho: el bien n.º 1 vuelve a amortizarse.')
  expect(sim.llamadas.map((x) => x.fn)).toEqual(['guardar', 'baja', 'baja'])

  // 3 · El libro de bienes de inversión: el total y el cuadre, hasta el 4T y hasta el 3T.
  const lb = page.locator('[data-prueba="libro-bienes"]')
  const abrirLibro = async (ancho: number, alto: number) => {
    await page.setViewportSize({ width: ancho, height: alto })
    await page.goto(`/conta/estimacion/libro-bienes?empresa=${Q}&aspecto=nuevo`, { timeout: 30_000 })
    await marcoDeSumied(`el libro de bienes a ${ancho}`, lb)
    await enLaCinta('Listados', 'Libros contables', /^Bienes inversión/)
    await lb.getByRole('button', { name: '4T' }).click()
    await expect(lb.locator('[data-prueba="cuadre"]')).toBeVisible({ timeout: 40_000 })
  }
  await abrirLibro(1366, 768)
  const fila = lb.getByRole('row', { name: /Ordenador portátil/ })
  for (const x of ['1.299,00', '26 %', '40,71', '337,74', '378,45', '920,55']) await expect(fila).toContainText(x)
  await expect(lb.locator('[data-prueba="cuadre"]')).toContainText(`Amortización de ${ANIO} hasta el 4T: 337,74 €`)
  await expect(lb.locator('[data-prueba="cuadre"]')).toContainText('grupo 22 del libro de gastos (337,74 €)')
  await page.screenshot({ path: `${DIR}/04_libro_bienes_1366.png` })
  await lb.getByRole('button', { name: '3T' }).click()
  await expect(lb.locator('[data-prueba="cuadre"]')).toContainText(`hasta el 3T: 253,31 €`)
  await abrirLibro(1920, 1080)
  await page.screenshot({ path: `${DIR}/05_libro_bienes_1920.png` })

  // 4 · El libro de gastos: la amortización «Calculada desde Inmovilizado», en el grupo 22.
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto(`/conta/estimacion/libro-gastos?empresa=${Q}&aspecto=nuevo`, { timeout: 30_000 })
  const lg = page.locator('[data-prueba="libro-gastos"]')
  await marcoDeSumied('el libro de gastos', lg)
  await lg.getByRole('button', { name: '4T' }).click()
  await expect(lg.getByText('Calculada desde Inmovilizado').first()).toBeVisible({ timeout: 40_000 })
  await expect(lg.locator('[data-prueba="libro-amortizacion"]')).toContainText('337,74')
  await page.screenshot({ path: `${DIR}/06_libro_gastos_amortizacion_1366.png` })

  // La cinta, como estaba (plegada).
  await page.keyboard.press('Control+F1')
  await expect(page.getByRole('button', { name: 'Mostrar cinta' })).toBeVisible({ timeout: 10_000 })
  expect(errores, `errores de la página: ${errores.join(' · ')}`).toEqual([])
})
