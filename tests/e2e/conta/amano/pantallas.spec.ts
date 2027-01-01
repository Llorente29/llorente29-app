/// <reference lib="dom" />
// tests/e2e/conta/amano/pantallas.spec.ts
//
// Las pantallas de asientos a mano (Julio, 1/01/2027): el «Periodo» se elige, la fecha de operación se queda escrita,
// la lupa del cliente abre la lista y el documento no sale estrecho ni corta la ficha. Nada se guarda ni se emite.

import { test, expect, type Locator, type Page } from '@playwright/test'
import { entrarComo } from '../sesion'
import { abierta, cargada, GESTORIA, NUCLEO } from '../k02/comun'
import { elegirEmpresa, elMarco } from '../empresa'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const DIR = 'docs/conta/capturas/amano'
const zona = (page: Page) => page.locator('.k-zona[data-activa="si"]')

/** Elige un ejercicio que no sea el que está puesto y comprueba que la fecha va a él. */
async function otroPeriodo(periodo: Locator, fecha: () => Promise<string>) {
  await expect(periodo).toBeVisible({ timeout: 30_000 })
  // Los ejercicios llegan de la base después de pintar la casilla: se espera a que haya otro que elegir.
  let otro: { id: string; anio: string } | null = null
  await expect.poll(async () => {
    otro = await periodo.evaluate((s) => { const v = (s as HTMLSelectElement).value; return [...(s as HTMLSelectElement).options].filter((o) => o.value && o.value !== v && !o.disabled).map((o) => ({ id: o.value, anio: o.text }))[0] ?? null })
    return otro?.anio ?? null
  }, { message: 'la empresa de prueba tiene otro ejercicio abierto', timeout: 20_000 }).not.toBeNull()
  // Como una persona: el clic en la casilla suelta antes la de la fecha, que a veces tiene el cursor.
  await periodo.click()
  await periodo.selectOption(otro!.id)
  await expect(periodo).toHaveValue(otro!.id)
  await expect.poll(fecha).toContain(otro!.anio)
}

const noSeSale = async (l: Locator, donde: string) => expect(await l.evaluate((el) => el.scrollWidth - el.clientWidth), `${donde}: se sale por la derecha`).toBeLessThanOrEqual(1)

test('a mano: año, fecha de operación, lupa de clientes y el documento, a varios anchos', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'El marco del núcleo es de ordenador')
  test.setTimeout(240_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(`${page.url()}: ${e.message}`))
  await page.setViewportSize({ width: 1920, height: 950 })
  await entrarComo(page, NUCLEO.email)
  await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
  await expect(elMarco(page)).toBeVisible({ timeout: 30_000 })
  await page.evaluate(() => window.sessionStorage.removeItem('folvy.conta.nucleo.pestanas'))
  await elegirEmpresa(page, new RegExp(`^${GESTORIA}`))
  await abierta(page, 'Inicio')

  // ── Hacer una factura. ──
  await page.goto('/conta/ventas/facturas/nueva', { timeout: 30_000 })
  const ficha = zona(page).locator('[data-prueba="e8-nueva"]')
  await expect(ficha).toBeVisible({ timeout: 30_000 })
  await otroPeriodo(ficha.locator('#e8-periodo'), () => ficha.locator('#e8-fecha').inputValue())
  const dia = await ficha.locator('#e8-fecha').inputValue()
  await ficha.locator('#e8-fecha-op').fill(dia)
  await expect(ficha.locator('#e8-fecha-op'), 'la fecha de operación se queda escrita').toHaveValue(dia)
  await ficha.getByRole('button', { name: 'Buscar', exact: true }).click()
  const lupa = page.locator('[data-pieza="lupa"]')
  await expect(lupa).toBeVisible()
  await expect(lupa.locator('tbody tr[data-i="0"] td').nth(1)).toBeVisible({ timeout: 30_000 })
  const nombre = await lupa.locator('tbody tr[data-i="0"] td').nth(1).innerText()
  await lupa.locator('tbody tr[data-i="0"]').click()
  await expect(ficha.locator('[data-prueba="e8-nombre"]')).toHaveValue(/.+/, { timeout: 15_000 })
  console.log(`[a mano] elegido en la lupa: ${nombre}`)
  for (const [ancho, alto, minimoDoc] of [[1920, 950, 480], [1456, 816, 300], [1366, 700, 240]] as const) {
    await page.setViewportSize({ width: ancho, height: alto })
    await cargada(page, `factura nueva a ${ancho}`)
    const doc = await ficha.locator('.e8-der-panel').boundingBox()
    expect(doc!.width, `el documento a ${ancho}`).toBeGreaterThanOrEqual(minimoDoc)
    await noSeSale(ficha.locator('.e8-izq'), `la ficha a ${ancho}`)
    await page.screenshot({ path: `${DIR}/factura-nueva-${ancho}.png` })
  }
  await page.setViewportSize({ width: 1456, height: 816 })

  // ── Asiento, recibida a mano y emitida a mano: el año se elige. ──
  await page.goto('/conta/libros/diario/nuevo', { timeout: 30_000 })
  await otroPeriodo(zona(page).locator('#ag-periodo'), () => zona(page).locator('#ag-fecha').inputValue())
  await page.screenshot({ path: `${DIR}/asiento-1456.png` })
  await page.goto('/conta/documentos/nueva', { timeout: 30_000 })
  await otroPeriodo(zona(page).locator('#kr-ejercicio'), () => zona(page).locator('#kf-fecha').inputValue())
  await page.screenshot({ path: `${DIR}/recibida-a-mano-1456.png` })
  await page.goto('/conta/ventas/facturas/a-mano', { timeout: 30_000 })
  await otroPeriodo(zona(page).locator('#ke-ejercicio'), () => zona(page).locator('#kf-fecha').inputValue())
  await page.screenshot({ path: `${DIR}/emitida-a-mano-1456.png` })

  expect(errores, 'errores de la página').toEqual([])
})
