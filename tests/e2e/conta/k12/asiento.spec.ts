/// <reference lib="dom" />
// tests/e2e/conta/k12/asiento.spec.ts
//
// K12 · Las piezas comunes de ERP10 y el asiento general (maqueta nucleo_19), CONTRA STAGING DE VERDAD, con la cuenta
// del núcleo (semilla K02, `conta_nucleo` encendido). Cada prueba crea su empresa (pymes, 8 cifras, el ejercicio 2026 y
// el plan activado con company_chart_activate): no depende del orden ni de lo que dejó otra. A 1456 × 816 (las
// capturas) y a 1366 × 768:
//   1. Un asiento de pago con dos apuntes, SOLO CON EL TECLADO: fecha, concepto, la subcuenta del acreedor con su
//      atajo y el debe; la del banco, y el haber que propone Sumied; Intro en la línea vacía lo graba y lo valida. Y
//      validado, se cambia (el concepto) con el mismo número.
//   2. Uno con descuadre no se graba: la casilla del descuadre en ámbar, y en la base nada.
//   3. Uno con local y plataforma: llegan a la línea del asiento.
//   4. El separador movido (y plegado con «‹») se mantiene al volver a entrar: está en la base, no en el navegador.
//   5. A 1366 × 768 la pantalla cabe entera, y cada pieza cabe (también con siete apuntes: la lista se desplaza).
//   6. Regla 31: el mismo asiento con la pantalla nueva y con la de hoy (el interruptor apagado en esa página) deja
//      las mismas filas.
// Nombres e importes inventados (T11).

import { test, expect, type Page } from '@playwright/test'
import { CARRIL, entrarComo, type Sesion } from '../sesion'
import { cifInventado, rest } from '../api'
import { NUCLEO, noRueda, zonaActiva } from '../k02/comun'
import { irPorElMenu } from '../menuNuevo'

test.skip(CARRIL === null, 'Escribe y valida asientos en una empresa de la cuenta del núcleo: necesita su carril.')
test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const DIR = 'docs/conta/capturas/k12'
const NUEVO = '/conta/libros/diario/nuevo'

interface Empresa { id: string; acreedor: string; banco: string; gasto: string }

/** Una empresa de la cuenta del núcleo para esta prueba, con su plan activado; y tres subcuentas de él. */
async function crearEmpresa(s: Sesion, que: string): Promise<Empresa> {
  const r = await rest<{ id: string }[]>(s, 'POST', 'company', {
    account_id: NUCLEO.id, legal_name: `Asiento K12 e2e ${que} ${Date.now()}`, tax_id: cifInventado(), tax_id_type: 'nif_es', entity_kind: 'company',
    setup_step: 'hecho', setup_completed_at: new Date().toISOString(),
  })
  expect(r.status, `se crea la empresa: ${JSON.stringify(r.datos).slice(0, 200)}`).toBe(201)
  const id = r.datos[0].id
  const p = await rest(s, 'POST', 'company_tax_profile', { account_id: NUCLEO.id, company_id: id, tax_territory: 'peninsula_baleares', chart_kind: 'pymes', account_digits: 8, tax_forms: ['303'] })
  expect(p.status, `su perfil fiscal: ${JSON.stringify(p.datos).slice(0, 200)}`).toBe(201)
  const y = await rest(s, 'POST', 'fiscal_year', { account_id: NUCLEO.id, company_id: id, code: '2026', starts_on: '2026-01-01', ends_on: '2026-12-31', created_by: s.user.id })
  expect(y.status, `el ejercicio 2026: ${JSON.stringify(y.datos).slice(0, 200)}`).toBe(201)
  const a = await rest(s, 'POST', 'rpc/company_chart_activate', { p_company: id, p_comun_proveedores: false, p_quien_nombre: 'Prueba e2e K12' })
  expect(a.status, `el plan activado: ${JSON.stringify(a.datos).slice(0, 200)}`).toBeLessThan(300)
  const c = await rest<{ code: string }[]>(s, 'GET', `company_account?select=code&company_id=eq.${id}&order=code`)
  const codigos = (c.datos ?? []).map((x) => x.code)
  const deApunte = (pre: string) => codigos.find((k) => k.startsWith(pre) && !codigos.some((o) => o !== k && o.startsWith(k)))
  const acreedor = ['410', '400', '523'].map(deApunte).find(Boolean)
  const [banco, gasto] = ['572', '621'].map(deApunte)
  expect([acreedor, banco, gasto], `el plan activado tiene una 410 (o 400), una 572 y una 621 de apunte: ${codigos.join(' ')}`).not.toContain(undefined)
  return { id, acreedor: acreedor!, banco: banco!, gasto: gasto! }
}

/** Enciende local, marca y plataforma en la empresa: apagadas no salen en el asiento, y la plataforma viene apagada. */
async function conAnalitica(s: Sesion, empresa: string) {
  const ejes = [['local', 'Local', 'Locales'], ['marca', 'Marca', 'Marcas'], ['plataforma', 'Plataforma', 'Plataformas']]
  const r = await rest(s, 'POST', 'conta_eje_analitico', ejes.map(([eje, nombre, plural], i) => (
    { account_id: NUCLEO.id, company_id: empresa, eje, activo: true, nombre, nombre_plural: plural, posicion: i + 1 })))
  expect(r.status, `la analítica encendida: ${JSON.stringify(r.datos).slice(0, 200)}`).toBe(201)
}

/** El atajo de ERP10 de una subcuenta: «410.0» para la 41000000, «572.1» para la 57200001. */
const atajo = (codigo: string) => `${codigo.slice(0, 3)}.${codigo.slice(3).replace(/^0+/, '') || '0'}`

/** Lo que guarda un asiento, sin lo que cambia de uno a otro (ids, número, quién y cuándo). */
async function filas(s: Sesion, entryId: string) {
  const r = await rest<Record<string, unknown>[]>(s, 'GET',
    `journal_entry?select=series,entry_date,concept,source_type,status,journal_line(position,debit,credit,concept,location_id,is_common,brand_id,company_account(code))&id=eq.${entryId}`)
  const e = r.datos[0]
  const lineas = ((e.journal_line ?? []) as Record<string, unknown>[]).sort((a, b) => Number(a.position) - Number(b.position))
    .map((l) => ({ ...l, cuenta: (l.company_account as { code: string }).code, company_account: undefined }))
  return { ...e, journal_line: lineas }
}

const elegirEmpresa = (page: Page, cuenta: string, empresa: string) =>
  page.addInitScript(([clave, valor]) => { window.localStorage.setItem(clave, valor) }, [`folvy.conta.empresa.${cuenta}`, empresa] as const)

const ventana = (page: Page) => zonaActiva(page).locator('.agp')

async function abrirNuevo(page: Page) {
  await page.goto('/conta', { waitUntil: 'load' })
  await irPorElMenu(page, 'contabilidad', 'nuevo')
  await expect(zonaActiva(page).getByRole('heading', { name: 'Introducción de asientos' })).toBeVisible({ timeout: 40_000 })
  await expect(ventana(page).locator('#ag-ed-subcuenta')).toBeVisible({ timeout: 40_000 })
}

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF')
/** El separador sale con el documento: se adjunta un justificante. */
async function adjuntar(page: Page) {
  await ventana(page).getByLabel('Justificante', { exact: true }).setInputFiles({ name: 'justificante-k12.pdf', mimeType: 'application/pdf', buffer: PDF })
  await expect(ventana(page).getByRole('separator', { name: 'El separador entre la pantalla y el documento' })).toBeVisible({ timeout: 40_000 })
}

function vigilar(page: Page): string[] {
  const errores: string[] = []
  page.on('pageerror', (e) => { errores.push(e.message); console.log(`[error de la página] ${e.message}`) })
  return errores
}

/** Cada recuadro, cada botón y cada casilla dentro de la ventana; y los rótulos, los botones y lo que pone el programa, enteros. */
async function cadaPiezaCabe(page: Page, donde: string) {
  const r = await ventana(page).evaluate((v) => {
    const vw = window.innerWidth, vh = window.innerHeight
    const mal: string[] = []
    const nombre = (el: Element) => el.getAttribute('aria-label') || el.id || el.textContent || ''
    const piezas = [...v.querySelectorAll<HTMLElement>('section, button, input, .agp-rotulo, .pl-campo, th')].filter((el) => el.offsetParent && !el.closest('tbody') && !el.querySelector('.cx-oculto'))
    for (const el of piezas) {
      const b = el.getBoundingClientRect()
      if (b.right > vw + 1 || b.bottom > vh + 1 || b.left < -1) mal.push(`${el.tagName} «${nombre(el)}» fuera (${Math.round(b.left)},${Math.round(b.top)} – ${Math.round(b.right)},${Math.round(b.bottom)})`)
      const esCasilla = el instanceof HTMLInputElement
      if ((esCasilla ? el.readOnly && el.value : el.matches('button, th, .agp-rotulo')) && el.scrollWidth > el.clientWidth + 1) mal.push(`${el.tagName} «${nombre(el)}» se corta (${el.scrollWidth} > ${el.clientWidth})`)
    }
    return { mal, n: piezas.length }
  })
  console.log(`[K12] ${donde}: ${r.n} piezas medidas`)
  expect(r.n, `${donde}: hay piezas que medir`).toBeGreaterThan(20)
  expect(r.mal, `${donde}: cada pieza cabe`).toEqual([])
}

const escribe = async (page: Page, t: string) => { await page.keyboard.type(t); await page.keyboard.press('Enter') }
const intro = async (page: Page, n = 1) => { for (let k = 0; k < n; k++) await page.keyboard.press('Enter') }

/**
 * El asiento de pago, solo con el teclado: fecha, concepto; el acreedor con su atajo, Intro por concepto, local,
 * marca y plataforma, y el debe; el banco con su atajo, Intro hasta el haber que propone Sumied, e Intro.
 */
async function pagoConElTeclado(page: Page, e: Empresa, haber = '', debe = '63,60', concepto = 'Pago de la factura de prueba K12') {
  await expect(ventana(page).locator('#ag-fecha')).toBeFocused({ timeout: 10_000 })
  await page.keyboard.press('Control+A'); await escribe(page, '12/11/2026')
  await expect(ventana(page).locator('#ag-concepto')).toBeFocused()
  await escribe(page, concepto)
  await intro(page, 2) // documento externo, observaciones
  await expect(ventana(page).locator('#ag-ed-subcuenta')).toBeFocused()
  await escribe(page, atajo(e.acreedor))
  await expect(ventana(page).locator('#ag-ed-concepto')).toHaveValue(concepto)
  const ejes = await ventana(page).locator('#ag-ed-local, #ag-ed-marca, #ag-ed-plataforma').count()
  await intro(page, 1 + ejes) // concepto, y los ejes encendidos
  await expect(ventana(page).locator('#ag-ed-debe')).toBeFocused()
  await escribe(page, debe)
  await expect(ventana(page).getByRole('table', { name: 'Apuntes del asiento' }).locator('tr[data-fila]')).toHaveCount(1)
  await expect(ventana(page).locator('#ag-ed-subcuenta')).toBeFocused()
  // La nueva trae en ámbar lo que falta para cuadrar (X14 · 2: en negativo, también en negativo).
  await expect(ventana(page).locator('#ag-ed-haber')).toHaveValue(debe)
  await expect(ventana(page).locator('.agp-caja[data-viene="propuesto"] #ag-ed-haber')).toHaveCount(1)
  await escribe(page, atajo(e.banco))
  await intro(page, 2 + ejes) // concepto, los ejes encendidos y debe (vacío)
  await expect(ventana(page).locator('#ag-ed-haber')).toBeFocused()
  if (haber) { await page.keyboard.press('Control+A'); await page.keyboard.type(haber) }
  await intro(page)
  await expect(ventana(page).getByRole('table', { name: 'Apuntes del asiento' }).locator('tr[data-fila]')).toHaveCount(2)
  await expect(ventana(page).locator('#ag-ed-subcuenta')).toBeFocused()
}

test.beforeEach(async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 1440) < 768, 'El núcleo es de ordenador (reglas comunes).')
  test.setTimeout(300_000)
  await page.setViewportSize({ width: 1456, height: 816 })
})

test('K12 · 1 · un asiento de pago con dos apuntes, solo con el teclado; y validado, se cambia con el mismo número', async ({ page }) => {
  const errores = vigilar(page)
  const s = await entrarComo(page, NUCLEO.email)
  const e = await crearEmpresa(s, '1')
  await elegirEmpresa(page, NUCLEO.id, e.id)
  await abrirNuevo(page)
  await page.screenshot({ path: `${DIR}/asiento-nuevo-1456.png` })
  await pagoConElTeclado(page, e)
  await expect(ventana(page).locator('#ag-descuadre')).toHaveText('0,00')
  await expect(ventana(page).locator('#ag-total-debe')).toHaveText('63,60')
  await page.screenshot({ path: `${DIR}/asiento-escrito-1456.png` })
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.waitForTimeout(300)
  await noRueda(page, 'el asiento escrito a 1366 × 768')
  await cadaPiezaCabe(page, 'el asiento escrito a 1366 × 768')
  await page.screenshot({ path: `${DIR}/asiento-escrito-1366.png` })
  await ventana(page).locator('#ag-ed-subcuenta').focus()
  // Intro en la línea vacía: graba y valida.
  await intro(page)
  const hecho = ventana(page).getByRole('status').filter({ hasText: /^Guardado y validado: 4 \/ \d{4} · Pago de la factura de prueba K12 · 63,60 al debe y al haber\./ })
  await expect(hecho).toBeVisible({ timeout: 60_000 })
  const id = (await hecho.getByRole('link', { name: 'Verlo' }).getAttribute('href'))!.split('/').pop()!
  const f = (await filas(s, id)) as unknown as { status: string; entry_date: string; journal_line: { cuenta: string; debit: number; credit: number }[] }
  expect(f.status).toBe('validado')
  expect(f.entry_date).toBe('2026-11-12')
  expect(f.journal_line.map((l) => [l.cuenta, Number(l.debit), Number(l.credit)])).toEqual([[e.acreedor, 63.6, 0], [e.banco, 0, 63.6]])
  const [{ number: numero }] = (await rest<{ number: number }[]>(s, 'GET', `journal_entry?select=number&id=eq.${id}`)).datos

  // Validado y a mano: se cambia (el concepto) y sigue siendo el mismo número.
  await page.setViewportSize({ width: 1456, height: 816 })
  await page.goto(`/conta/libros/diario/${id}`, { waitUntil: 'load' })
  await expect(ventana(page).locator('#ag-documento')).toHaveValue(String(numero), { timeout: 40_000 })
  await expect(ventana(page).locator('#ag-ed-subcuenta')).toBeVisible({ timeout: 30_000 })
  await ventana(page).locator('#ag-concepto').fill('Pago de la factura de prueba K12, cambiado')
  await ventana(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(ventana(page).getByRole('status').filter({ hasText: `Cambiado: el asiento ${numero} sigue siendo el ${numero}` })).toBeVisible({ timeout: 60_000 })
  const [x] = (await rest<{ number: number; concept: string; status: string }[]>(s, 'GET', `journal_entry?select=number,concept,status&id=eq.${id}`)).datos
  expect(x).toEqual({ number: numero, concept: 'Pago de la factura de prueba K12, cambiado', status: 'validado' })
  await page.screenshot({ path: `${DIR}/asiento-cambiado-1456.png` })
  expect(errores).toEqual([])
})

test('K12 · 7 · X14 · 2 · un asiento en negativo (un abono, como en ERP10): cuadra, propone en negativo y se valida', async ({ page }) => {
  const errores = vigilar(page)
  const s = await entrarComo(page, NUCLEO.email)
  const e = await crearEmpresa(s, '7')
  // Staging recibe la 1132 (journal_line admite negativos) de verdad al fusionar: desde la rama solo se prueba en ROLLBACK
  // (cambia y quita restricciones). Hasta entonces, esta prueba se salta y lo dice; la de la noche sobre main la corre.
  const [cta] = (await rest<{ id: string }[]>(s, 'GET', `company_account?select=id&company_id=eq.${e.id}&code=eq.${e.banco}`)).datos
  const [ej] = (await rest<{ id: string }[]>(s, 'GET', `fiscal_year?select=id&company_id=eq.${e.id}&code=eq.2026`)).datos
  const sonda = await rest<{ id: string }[]>(s, 'POST', 'journal_entry', { account_id: NUCLEO.id, company_id: e.id, fiscal_year_id: ej.id, series: 4,
    entry_date: '2026-11-12', concept: 'Sonda K12 · 7', source_type: 'manual', status: 'borrador', created_by_name: 'Prueba e2e K12' })
  expect(sonda.status, `la sonda: ${JSON.stringify(sonda.datos).slice(0, 200)}`).toBe(201)
  const linea = await rest(s, 'POST', 'journal_line', { account_id: NUCLEO.id, company_id: e.id, entry_id: sonda.datos[0].id, position: 1,
    company_account_id: cta.id, debit: -1, credit: 0, concept: 'Sonda', is_common: true })
  await rest(s, 'DELETE', `journal_line?entry_id=eq.${sonda.datos[0].id}`, undefined, 'return=minimal')
  await rest(s, 'DELETE', `journal_entry?id=eq.${sonda.datos[0].id}`, undefined, 'return=minimal')
  test.skip(linea.status !== 201 && JSON.stringify(linea.datos).includes('journal_line_debe_o_haber'),
    'Staging aún no admite líneas en negativo: la 1132 (X14 · 2) llega a staging al fusionar. La base la prueba la de staging.')
  expect(linea.status, `una línea en negativo en staging: ${JSON.stringify(linea.datos).slice(0, 200)}`).toBe(201)
  await elegirEmpresa(page, NUCLEO.id, e.id)
  await abrirNuevo(page)
  await pagoConElTeclado(page, e, '', '-63,60', 'Abono en negativo de prueba K12')
  await expect(ventana(page).locator('#ag-descuadre')).toHaveText('0,00')
  await expect(ventana(page).locator('#ag-total-debe')).toHaveText('-63,60')
  await page.screenshot({ path: `${DIR}/asiento-negativo-1456.png` })
  await ventana(page).locator('#ag-ed-subcuenta').focus()
  await intro(page)
  const hecho = ventana(page).getByRole('status').filter({ hasText: /^Guardado y validado: 4 \/ \d{4} · Abono en negativo de prueba K12/ })
  await expect(hecho).toBeVisible({ timeout: 60_000 })
  const id = (await hecho.getByRole('link', { name: 'Verlo' }).getAttribute('href'))!.split('/').pop()!
  const f = (await filas(s, id)) as unknown as { status: string; journal_line: { cuenta: string; debit: number; credit: number }[] }
  expect(f.status).toBe('validado')
  expect(f.journal_line.map((l) => [l.cuenta, Number(l.debit), Number(l.credit)])).toEqual([[e.acreedor, -63.6, 0], [e.banco, 0, -63.6]])
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto(`/conta/libros/diario/${id}`, { waitUntil: 'load' })
  await expect(ventana(page).locator('#ag-total-debe')).toHaveText('-63,60', { timeout: 40_000 })
  await page.screenshot({ path: `${DIR}/asiento-negativo-1366.png` })
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.screenshot({ path: `${DIR}/asiento-negativo-1920.png` })
  expect(errores).toEqual([])
})

test('K12 · 2 · con descuadre no se graba: el descuadre en ámbar y nada en la base', async ({ page }) => {
  const errores = vigilar(page)
  const s = await entrarComo(page, NUCLEO.email)
  const e = await crearEmpresa(s, '2')
  await elegirEmpresa(page, NUCLEO.id, e.id)
  await abrirNuevo(page)
  await pagoConElTeclado(page, e, '63,50')
  await expect(ventana(page).locator('#ag-descuadre')).toHaveText('0,10')
  await expect(ventana(page).locator('.agp-descuadre')).toHaveAttribute('data-tono', 'falta')
  // Intro en la línea vacía y el botón de guardar: no graba (la nueva trae en ámbar lo que falta; se deja vacía).
  await ventana(page).locator('#ag-ed-haber').fill('')
  await ventana(page).locator('#ag-ed-subcuenta').focus()
  await intro(page)
  await ventana(page).getByRole('button', { name: 'Guardar', exact: true }).click()
  await page.waitForTimeout(1500)
  await expect(ventana(page).getByRole('status').filter({ hasText: /^Guardado/ })).toHaveCount(0)
  const r = await rest<{ id: string }[]>(s, 'GET', `journal_entry?select=id&company_id=eq.${e.id}`)
  expect(r.datos, 'con descuadre no se ha grabado nada').toEqual([])
  await page.screenshot({ path: `${DIR}/asiento-descuadre-1456.png` })
  expect(errores).toEqual([])
})

test('K12 · 3 · con local y plataforma: llegan a la línea del asiento', async ({ page }) => {
  const errores = vigilar(page)
  const s = await entrarComo(page, NUCLEO.email)
  const e = await crearEmpresa(s, '3')
  await conAnalitica(s, e.id)
  const nombreLocal = `Local K12 e2e ${Date.now()}`
  const l = await rest<{ id: string }[]>(s, 'POST', 'locations', { account_id: NUCLEO.id, name: nombreLocal })
  expect(l.status, `el local de la prueba: ${JSON.stringify(l.datos).slice(0, 200)}`).toBe(201)
  const local = l.datos[0].id
  const canales = await rest<{ id: string; name: string }[]>(s, 'GET', `sales_channel?select=id,name&account_id=eq.${NUCLEO.id}&order=name&limit=1`)
  expect(canales.datos.length, 'la cuenta del núcleo tiene una plataforma (semilla K06)').toBeGreaterThan(0)
  const plataforma = canales.datos[0]
  try {
    await elegirEmpresa(page, NUCLEO.id, e.id)
    await abrirNuevo(page)
    const v = ventana(page)
    // La empresa de la prueba solo tiene el ejercicio 2026: la fecha, dentro de él (de serie sale la de hoy).
    await v.locator('#ag-fecha').fill('12/11/2026')
    await v.locator('#ag-concepto').fill('Gasto con local y plataforma K12')
    await v.locator('#ag-ed-subcuenta').fill(atajo(e.gasto)); await v.locator('#ag-ed-subcuenta').press('Enter')
    await v.locator('#ag-ed-local').fill(nombreLocal); await v.locator('#ag-ed-local').press('Enter')
    await v.locator('#ag-ed-plataforma').fill(plataforma.name); await v.locator('#ag-ed-plataforma').press('Enter')
    await v.locator('#ag-ed-debe').fill('50'); await v.locator('#ag-ed-debe').press('Enter')
    await v.locator('#ag-ed-subcuenta').fill(atajo(e.banco)); await v.locator('#ag-ed-subcuenta').press('Enter')
    await v.locator('#ag-ed-haber').press('Enter')
    const lista = v.getByRole('table', { name: 'Apuntes del asiento' })
    await expect(lista.locator('tr[data-fila]')).toHaveCount(2)
    await expect(lista.locator('tr[data-fila]').first()).toContainText(nombreLocal)
    await expect(lista.locator('tr[data-fila]').first()).toContainText(plataforma.name)
    await page.screenshot({ path: `${DIR}/asiento-local-plataforma-1456.png` })
    await v.getByRole('button', { name: 'Guardar', exact: true }).click()
    const hecho = v.getByRole('status').filter({ hasText: /^Guardado y validado/ })
    await expect(hecho).toBeVisible({ timeout: 60_000 })
    const id = (await hecho.getByRole('link', { name: 'Verlo' }).getAttribute('href'))!.split('/').pop()!
    const lineas = await rest<{ position: number; location_id: string | null; channel_id: string | null; is_common: boolean }[]>(s, 'GET',
      `journal_line?select=position,location_id,channel_id,is_common&entry_id=eq.${id}&order=position`)
    expect(lineas.datos.map((x) => [x.location_id, x.channel_id])).toEqual([[local, plataforma.id], [local, plataforma.id]])
  } finally {
    await rest(s, 'PATCH', `locations?id=eq.${local}`, { active: false }, 'return=minimal')
  }
  expect(errores).toEqual([])
})

test('K12 · 4 · el separador movido y plegado se mantiene al volver a entrar (en la base)', async ({ page }) => {
  const errores = vigilar(page)
  const s = await entrarComo(page, NUCLEO.email)
  const e = await crearEmpresa(s, '4')
  await elegirEmpresa(page, NUCLEO.id, e.id)
  try {
    await abrirNuevo(page)
    await adjuntar(page)
    const sep = ventana(page).getByRole('separator', { name: 'El separador entre la pantalla y el documento' })
    const antes = Number(await sep.getAttribute('aria-valuenow'))
    const b = (await sep.boundingBox())!
    await page.mouse.move(b.x + b.width / 2, b.y + 40)
    await page.mouse.down()
    await page.mouse.move(b.x + b.width / 2 + 140, b.y + 40, { steps: 8 })
    await page.mouse.up()
    const movido = Number(await sep.getAttribute('aria-valuenow'))
    expect(movido, `el documento mengua al llevar el separador a la derecha (${antes} → ${movido})`).toBeLessThan(antes)
    await expect.poll(async () => (await rest<{ reparto_documento: number | null }[]>(s, 'GET',
      `conta_user_pref?select=reparto_documento&account_id=eq.${NUCLEO.id}&user_id=eq.${s.user.id}`)).datos[0]?.reparto_documento ?? null,
    { message: 'el ancho se guarda en la base', timeout: 15_000 }).not.toBeNull()
    // En otra página nueva (sin nada del navegador de antes): lo mismo.
    await page.evaluate(() => { for (const k of Object.keys(window.localStorage)) if (k.includes('reparto')) window.localStorage.removeItem(k) })
    await abrirNuevo(page)
    await adjuntar(page)
    await expect.poll(async () => Number(await ventana(page).getByRole('separator', { name: 'El separador entre la pantalla y el documento' }).getAttribute('aria-valuenow')),
      { message: 'al volver a entrar, el mismo ancho', timeout: 15_000 }).toBe(movido)
    // Plegado con «‹»: al volver a entrar, plegado.
    await ventana(page).getByRole('button', { name: 'Plegar la pantalla' }).click()
    await expect(ventana(page).locator('.kp-con-documento')).toHaveAttribute('data-plegada', 'si')
    await page.waitForTimeout(800)
    await abrirNuevo(page)
    await adjuntar(page)
    await expect(ventana(page).locator('.kp-con-documento')).toHaveAttribute('data-plegada', 'si', { timeout: 15_000 })
    await page.screenshot({ path: `${DIR}/asiento-plegado-1456.png` })
    await ventana(page).getByRole('button', { name: 'Desplegar la pantalla' }).click()
    await expect(ventana(page).locator('.kp-con-documento')).not.toHaveAttribute('data-plegada', 'si')
  } finally {
    await rest(s, 'PATCH', `conta_user_pref?account_id=eq.${NUCLEO.id}&user_id=eq.${s.user.id}`, { reparto_documento: null }, 'return=minimal')
  }
  expect(errores).toEqual([])
})

test('K12 · 5 · a 1366 × 768 cabe entera, cada pieza cabe, y con catorce apuntes la lista se desplaza dentro', async ({ page }) => {
  const errores = vigilar(page)
  const s = await entrarComo(page, NUCLEO.email)
  const e = await crearEmpresa(s, '5')
  await conAnalitica(s, e.id)
  await elegirEmpresa(page, NUCLEO.id, e.id)
  await abrirNuevo(page)
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.waitForTimeout(300)
  await noRueda(page, 'el asiento nuevo a 1366 × 768')
  await cadaPiezaCabe(page, 'el asiento nuevo a 1366 × 768')
  const v = ventana(page)
  await v.locator('#ag-concepto').fill('Catorce apuntes K12')
  for (let k = 0; k < 14; k++) {
    await v.locator('#ag-ed-subcuenta').fill(atajo(k % 2 ? e.banco : e.gasto)); await v.locator('#ag-ed-subcuenta').press('Enter')
    await v.locator(k % 2 ? '#ag-ed-haber' : '#ag-ed-debe').fill('10'); await v.locator(k % 2 ? '#ag-ed-haber' : '#ag-ed-debe').press('Enter')
  }
  await expect(v.getByRole('table', { name: 'Apuntes del asiento' }).locator('tr[data-fila]')).toHaveCount(14)
  expect(await v.locator('.agp-rejilla').evaluate((x) => x.scrollHeight > x.clientHeight), 'la lista se desplaza por dentro').toBe(true)
  await noRueda(page, 'catorce apuntes a 1366 × 768')
  await cadaPiezaCabe(page, 'catorce apuntes a 1366 × 768')
  await v.getByRole('button', { name: /^Otros datos/ }).click()
  await expect(v.getByRole('dialog', { name: 'Otros datos' })).toBeVisible()
  await cadaPiezaCabe(page, '«Otros datos» abierto a 1366 × 768')
  await page.screenshot({ path: `${DIR}/asiento-otros-datos-1366.png` })
  await page.keyboard.press('Escape')
  await expect(v.getByRole('dialog', { name: 'Otros datos' })).toHaveCount(0)
  await v.locator('#ag-ed-subcuenta').focus()
  await page.keyboard.press('F4')
  await expect(page.getByRole('dialog', { name: 'Localización de registros' })).toBeVisible()
  await cadaPiezaCabe(page, 'la lupa abierta a 1366 × 768')
  await page.screenshot({ path: `${DIR}/asiento-lupa-1366.png` })
  await page.keyboard.press('Escape')
  expect(errores).toEqual([])
})

test('K12 · 6 · regla 31: el mismo asiento con la pantalla del ordenador y con la del teléfono deja las mismas filas', async ({ page }) => {
  const errores = vigilar(page)
  const s = await entrarComo(page, NUCLEO.email)
  const e = await crearEmpresa(s, '6')
  await elegirEmpresa(page, NUCLEO.id, e.id)
  await abrirNuevo(page)
  await pagoConElTeclado(page, e)
  await intro(page)
  const hecho = ventana(page).getByRole('status').filter({ hasText: /^Guardado y validado/ })
  await expect(hecho).toBeVisible({ timeout: 60_000 })
  const nuevoId = (await hecho.getByRole('link', { name: 'Verlo' }).getAttribute('href'))!.split('/').pop()!

  // La otra pantalla que hay hoy: la del teléfono.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(NUEVO, { waitUntil: 'load' })
  await expect(page.getByPlaceholder('Ej.: Alquiler del local de octubre')).toBeVisible({ timeout: 40_000 })
  await expect(page.locator('.agp'), 'en el teléfono, su pantalla').toHaveCount(0)
  await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => { /* lo que siga abierto no cuenta */ })
  await page.waitForTimeout(500)
  await page.getByPlaceholder('Ej.: Alquiler del local de octubre').fill('Pago de la factura de prueba K12')
  const fecha = page.locator('input[type="date"]').first()
  if (await fecha.count()) await fecha.fill('2026-11-12')
  const hoy: [string, string, string][] = [[e.acreedor, '63,60', ''], [e.banco, '', '63,60']]
  for (let i = 0; i < hoy.length; i++) {
    const n = i + 1
    await page.getByLabel(`Cuenta del apunte ${n}`).fill(hoy[i][0])
    await page.getByLabel(`Concepto del apunte ${n}`).fill('Pago de la factura de prueba K12')
    if (hoy[i][1]) await page.getByLabel(`Debe del apunte ${n}`).fill(hoy[i][1])
    if (hoy[i][2]) await page.getByLabel(`Haber del apunte ${n}`).fill(hoy[i][2])
  }
  await page.getByRole('button', { name: 'Guardar y validar' }).first().click()
  await expect(page).toHaveURL(/\/conta\/libros\/diario\/[0-9a-f-]{36}/, { timeout: 60_000 })
  const deHoyId = page.url().split('/').pop()!.split('?')[0]
  const [a, b] = [await filas(s, nuevoId), await filas(s, deHoyId)]
  console.log(`[K12] regla 31 · la nueva ${nuevoId}: ${JSON.stringify(a)}`)
  console.log(`[K12] regla 31 · la de hoy ${deHoyId}: ${JSON.stringify(b)}`)
  expect(a, 'el mismo asiento con las dos pantallas deja las mismas filas').toEqual(b)
  expect(errores).toEqual([])
})
