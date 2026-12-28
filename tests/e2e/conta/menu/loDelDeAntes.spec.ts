// tests/e2e/conta/menu/loDelDeAntes.spec.ts
//
// 28/12 (Julio, «retirar el menú de antes tras comparar los dos») · Lo que solo estaba en el menú de antes, en el nuevo:
//   · en el menú de la persona, el nivel de las palabras y la ayuda (las teclas y los colores);
//   · la portada de cada área, la primera de su tarjeta;
//   · Bienes de inversión, Intracomunitarias y Qué cuentas alimentan cada línea, con su sitio;
//   · en los listados, ver, imprimir, PDF, Excel y correo, sin repetir los que la pantalla ya tiene;
//   · y una factura que se deja en borrador, se sigue otro día y se borra.

import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { irPorElMenu } from '../menuNuevo'
import { encender } from '../d5/comun'

// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, info) => { test.skip(info.project.name === 'movil', 'La ficha de la factura y las portadas, en el ordenador') })

test('la persona elige el nivel de las palabras, y tiene la ayuda a mano', async ({ page }) => {
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/inicio/resumen')
  const persona = page.locator('[data-prueba="menu-persona"]')
  await persona.click({ timeout: 40_000 })
  const nivel = (n: string) => page.getByRole('menuitemradio', { name: n })
  const deAntes = await page.locator('[role="menuitemradio"][aria-checked="true"]').innerText()
  await nivel('Experto').click()
  await expect(page.locator('.m-aviso')).toContainText('experto')
  // Se guarda en la base: al volver a entrar, sigue.
  await page.reload()
  await persona.click({ timeout: 40_000 })
  await expect(nivel('Experto')).toHaveAttribute('aria-checked', 'true', { timeout: 20_000 })
  await nivel(deAntes).click()
  await persona.click()
  await page.locator('[data-prueba="menu-ayuda"]').click()
  const ayuda = page.locator('[data-prueba="menu-ayuda-abierta"]')
  await expect(ayuda).toContainText('Cambiar de empresa')
  await expect(ayuda).toContainText('Por revisar')
  await ayuda.getByRole('button', { name: 'Volver' }).click()
  await expect(page.locator('[data-prueba="menu-ayuda"]')).toBeVisible()
})

test('la primera vez que entra, lo que elige la persona no lo pisa lo de serie que se estaba guardando', async ({ page }) => {
  await entrarComo(page, CUENTA_A.email)
  // Como si no tuviera nada guardado, y con la base lenta al crear lo de serie.
  let primeraLectura = true
  let deSerie: () => void = () => {}
  const guardadoLoDeSerie = new Promise<void>((r) => { deSerie = r })
  await page.route(/\/rest\/v1\/conta_user_pref/, async (r) => {
    const q = r.request()
    if (q.method() === 'GET' && primeraLectura) { primeraLectura = false; await r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }); return }
    if (q.method() === 'POST' && (q.postData() ?? '').includes('favoritos')) {
      await new Promise((f) => setTimeout(f, 4000))
      await r.fulfill({ response: await r.fetch() })
      deSerie()
      return
    }
    await r.fallback()
  })
  await page.goto('/conta/inicio/resumen')
  const persona = page.locator('[data-prueba="menu-persona"]')
  const experto = page.getByRole('menuitemradio', { name: 'Experto' })
  await persona.click({ timeout: 40_000 })
  await experto.click()
  await expect(page.locator('.m-aviso')).toContainText('experto')
  await guardadoLoDeSerie
  await page.reload()
  await persona.click({ timeout: 40_000 })
  await expect(experto).toHaveAttribute('aria-checked', 'true', { timeout: 20_000 })
  await page.getByRole('menuitemradio', { name: 'Medio' }).click()
  await expect(page.locator('.m-aviso')).toContainText('medio')
})

const PORTADAS = [['contabilidad', 'resumenContabilidad'], ['facturas', 'resumenFacturas'], ['impuestos', 'resumenImpuestos'], ['personal', 'resumenLaboral'], ['despacho', 'resumenUsuarios']] as const
const LIBROS = [['bienesInversion', /Bienes de inversión/], ['intracomunitarias', /intracomunitarias/], ['mapeoCuentas', /Qué cuentas alimentan cada línea/]] as const

test('cada área tiene su portada, y los libros que faltaban, su sitio', async ({ page }) => {
  test.setTimeout(180_000)
  await entrarComo(page, CUENTA_A.email)
  // Impuestos y Laboral van por su interruptor de la cuenta.
  await encender(page, ['conta_impuestos', 'conta_laboral'])
  await page.goto('/conta/inicio/resumen')
  for (const [area, pantalla] of PORTADAS) {
    await irPorElMenu(page, area, pantalla)
    await expect(page.locator('[data-prueba="nucleo-en-cinta"] h2').first(), pantalla).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('No he podido leerlo'), pantalla).toHaveCount(0)
  }
  for (const [pantalla, titulo] of LIBROS) {
    await irPorElMenu(page, 'contabilidad', pantalla)
    await expect(page.getByRole('heading', { name: titulo }).first(), pantalla).toBeVisible({ timeout: 30_000 })
  }
})

test('los listados se sacan a papel, a PDF, a Excel y por correo, y ningún botón sale dos veces', async ({ page }) => {
  test.setTimeout(180_000)
  await entrarComo(page, CUENTA_A.email)
  const barra = page.getByRole('toolbar', { name: 'Salidas del listado' })
  const botones = () => barra.getByRole('button').evaluateAll((l) => l.map((b) => b.getAttribute('aria-label')))
  await page.goto('/conta/ventas/facturas')
  await expect(barra).toBeVisible({ timeout: 40_000 })
  expect(await botones()).toEqual(['Pantalla', 'Imprimir', 'PDF', 'XLS', 'Correo'])
  // Baja lo que se ve, con su nombre.
  await expect(page.getByRole('main').getByRole('table').first()).toBeVisible({ timeout: 30_000 })
  const bajada = page.waitForEvent('download')
  await barra.getByRole('button', { name: 'XLS' }).click()
  expect((await bajada).suggestedFilename()).toMatch(/\.xlsx$/)
  // El balance ya tiene su PDF y su Excel: arriba, solo lo que le falta.
  await page.goto('/conta/libros/balances/balance')
  await expect(page.getByRole('button', { name: 'Exportar PDF' })).toBeVisible({ timeout: 40_000 })
  await expect(barra).toBeVisible()
  expect(await botones()).toEqual(['Pantalla', 'Imprimir', 'Correo'])
})

test('una factura se deja en borrador, se sigue después y se borra', async ({ page }) => {
  test.setTimeout(180_000)
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/ventas/facturas/nueva')
  const f = page.locator('[data-prueba="e8-nueva"]')
  await expect(f.locator('[data-prueba="e8-chip"]')).toHaveText('Nueva', { timeout: 40_000 })
  const guardar = f.locator('[data-boton="guardar-borrador"]')
  await expect(guardar).toBeDisabled()
  await f.getByRole('textbox', { name: 'Concepto 1' }).fill('Trabajo a medias')
  const base = f.getByRole('textbox', { name: 'Base 1' })
  await base.fill('100')
  await base.blur()
  // Sin cliente todavía no se puede emitir, pero sí dejarla para luego.
  await expect(f.locator('[data-boton="emitir"]')).toBeDisabled()
  await guardar.click()
  await expect(page.locator('[data-prueba="aviso-ficha"]')).toContainText('Guardada en borrador', { timeout: 30_000 })
  await expect(page).toHaveURL(/\/ventas\/facturas\/[0-9a-f-]{36}$/)
  await page.reload()
  await expect(f.locator('[data-prueba="e8-chip"]')).toHaveText('Borrador', { timeout: 40_000 })
  await expect(f.getByRole('textbox', { name: 'Concepto 1' })).toHaveValue('Trabajo a medias')
  // Se sigue escribiendo y se vuelve a guardar: es la misma, no otra.
  const url = page.url()
  await f.getByRole('textbox', { name: 'Concepto 1' }).fill('Trabajo terminado')
  await guardar.click()
  await expect(page.locator('[data-prueba="aviso-ficha"]')).toContainText('Guardada en borrador', { timeout: 30_000 })
  expect(page.url()).toBe(url)
  await expect(f.getByRole('textbox', { name: 'Concepto 1' })).toHaveValue('Trabajo terminado')
  await expect(guardar).toBeDisabled()
  await f.locator('[data-boton="borrar-borrador"]').click()
  await page.locator('[data-boton="borrar-si"]').click()
  await expect(page).toHaveURL(/\/ventas\/facturas$/, { timeout: 30_000 })
})
