/// <reference lib="dom" />
// tests/e2e/conta/s01/de-la-empresa.spec.ts
//
// 27/12 · Lo que probaba s01/esqueleto y no es del menú de antes: el sector de la empresa (con lo que sale y deja de salir) y su logo.
// Lo demás ya lo miran e5b/parametros, e5d/predefinidas y e6an/analitica. Cada prueba deja la empresa como estaba.

import { test, expect, type Page } from '@playwright/test'
import { CUENTA_D, entrarComo } from '../sesion'
import { cerrarElMenu, pantallasDe } from '../menuNuevo'

const DIR = 'docs/conta/capturas/s01'
const lado = (page: Page) => ((page.viewportSize()?.width ?? 1440) < 768 ? 'movil' : 'ordenador')

function vigilar(page: Page, errores: string[]) {
  page.on('pageerror', (e) => { errores.push(e.message); console.log(`[error de la página] ${e.message}`) })
}
async function capturar(page: Page, nombre: string) {
  await expect(page.locator('.cx-hueso')).toHaveCount(0, { timeout: 30_000 })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: `${DIR}/${nombre}-${lado(page)}.png` })
}
const sectorEs = (page: Page) => page.getByTestId('sector-empresa')
/** G03 · La captura de Ajustes con la tarjeta del sector a la vista (en el móvil queda debajo de «Quién eres»). */
async function capturarSector(page: Page, nombre: string) {
  await page.getByTestId('sector-empresa').scrollIntoViewIfNeeded()
  await capturar(page, nombre)
}
/** G03 · Cambia el sector con su aviso de antes y el de después (reglas 7 y 8). */
async function ponerSector(page: Page, a: 'General' | 'Hostelería' | 'Gestoría o asesoría', antes: RegExp, despues: RegExp, captura?: string) {
  await page.getByRole('group', { name: '¿De qué sector es tu negocio?' }).getByRole('button', { name: new RegExp(`^${a}`) }).click()
  const pregunta = page.getByRole('region', { name: '¿Cambiar el sector?' })
  await expect(pregunta).toContainText(antes)
  await expect(pregunta).toContainText('No se borra nada.')
  if (captura) await capturar(page, captura)
  await pregunta.getByRole('button', { name: `Cambiar a ${a}` }).click()
  await expect(page.getByText(despues)).toBeVisible()
  await expect(sectorEs(page)).toHaveText(a)
}

test('G03 · Ajustes › Tu empresa: el sector se cambia con su aviso antes y después, y el menú y las puertas lo siguen', async ({ page }) => {
  test.setTimeout(240_000)
  const errores: string[] = []
  await entrarComo(page, CUENTA_D.email)
  vigilar(page, errores)
  // D es General (sin hostelería): Clientes y cuotas no sale, ni entrando por su dirección.
  await page.goto('/conta/ventas/clientes-y-cuotas')
  await expect(page.getByText('Esto sale en las empresas del sector Gestoría. Puedes cambiar el sector en Ajustes › Tu empresa.')).toBeVisible({ timeout: 30_000 })
  await capturar(page, 'g03-puerta-sin-gestoria')
  await page.goto('/conta/ventas/clientes-y-cuotas/tarifas')
  await expect(page.getByText('Esto sale en las empresas del sector Gestoría. Puedes cambiar el sector en Ajustes › Tu empresa.')).toBeVisible({ timeout: 30_000 })
  // La entrada «Empresa» directamente: en el móvil, /conta/ajustes es la lista de entradas.
  await page.goto('/conta/ajustes/empresa')
  await expect(sectorEs(page)).toHaveText('General', { timeout: 30_000 })
  await capturarSector(page, 'g03-ajustes-general')
  try {
    // A Hostelería: dice qué saldrá, y después qué ha salido.
    await ponerSector(page, 'Hostelería', /^Pasar a Hostelería\. Saldrá: Cierres del día, Repartidores, Plataformas, Socios de marca/,
      /^Hecho: tu negocio es ahora del sector Hostelería\. Ya salen: Cierres del día, Repartidores/, 'g03-aviso-a-hosteleria')
    await capturarSector(page, 'g03-ajustes-hosteleria')
    // El menú lo lee otra vez: Repartidores sale en Facturas sin recargar.
    await expect.poll(async () => { const p = await pantallasDe(page, 'facturas'); await cerrarElMenu(page); return p }).toContain('Repartidores')

    // A Gestoría: sale Clientes y cuotas y deja de salir lo de hostelería.
    await page.goto('/conta/ajustes/empresa')
    await expect(sectorEs(page)).toHaveText('Hostelería', { timeout: 30_000 })
    await ponerSector(page, 'Gestoría o asesoría', /^Pasar a Gestoría o asesoría\. Saldrá: Clientes y cuotas, Tarifa y paquetes, CRM y GoCardless en Ajustes › Cobros\. Dejará de salir: Cierres del día/,
      /^Hecho: tu negocio es ahora del sector Gestoría o asesoría\. Ya salen: Clientes y cuotas/, 'g03-aviso-a-gestoria')
    await capturarSector(page, 'g03-ajustes-gestoria')
    // «Clientes y cuotas» sale en Despacho (el despacho lleva clientes).
    await expect.poll(async () => { const p = await pantallasDe(page, 'despacho'); await cerrarElMenu(page); return p }).toContain('Clientes y cuotas')
    // Y su dirección ya abre la pantalla (sin el aviso).
    await page.goto('/conta/ventas/clientes-y-cuotas')
    await expect(page.locator('.cx-hueso')).toHaveCount(0, { timeout: 30_000 })
    await expect(page.getByText('Esto sale en las empresas del sector Gestoría.', { exact: false })).toHaveCount(0)
  } finally {
    // Pase lo que pase, D vuelve a General (las demás pruebas lo cuentan).
    await page.goto('/conta/ajustes/empresa')
    await expect(sectorEs(page)).not.toHaveText('', { timeout: 30_000 })
    if ((await sectorEs(page).textContent()) !== 'General') {
      await ponerSector(page, 'General', /^Pasar a General\. Dejará de salir:/, /^Hecho: tu negocio es ahora del sector General\./)
    }
  }
  const facturas = await pantallasDe(page, 'facturas')
  expect(facturas).toContain('Facturas recibidas')
  expect(facturas).not.toContain('Repartidores')
  expect(errores).toEqual([])
})

const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')

test('Ajustes › Empresa: el logo de la empresa sale al lado de su nombre; lo que no vale, se dice antes de subir', async ({ page }) => {
  const errores: string[] = []
  await entrarComo(page, CUENTA_D.email)
  vigilar(page, errores)
  await page.goto('/conta/ajustes/empresa')
  const tarjeta = page.getByRole('region', { name: 'El logo de la empresa' })
  await expect(tarjeta.getByTestId('logo-empresa-sin')).toBeVisible({ timeout: 30_000 })
  const elegir = page.getByLabel('Elegir el logo de la empresa')
  // Un texto no es un logo: se dice, y no se sube nada (regla 8).
  await elegir.setInputFiles({ name: 'notas.txt', mimeType: 'text/plain', buffer: Buffer.from('hola') })
  await expect(tarjeta.getByText('El logo tiene que ser PNG, JPG o WebP. No se ha subido nada.')).toBeVisible()
  try {
    await elegir.setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PNG_1X1 })
    await expect(tarjeta.getByText('Logo puesto: «logo.png». Ya sale en la cabecera, al lado del nombre de la empresa.')).toBeVisible({ timeout: 30_000 })
    await expect(tarjeta.getByTestId('logo-empresa')).toBeVisible()
    if (lado(page) === 'ordenador') await expect(page.locator('[data-prueba="cambiar-empresa"] img')).toBeVisible()
  } finally {
    if (await tarjeta.getByRole('button', { name: 'Quitar el logo' }).count()) {
      await tarjeta.getByRole('button', { name: 'Quitar el logo' }).click()
      await expect(tarjeta.getByText(/^Logo quitado\./)).toBeVisible()
    }
  }
  await expect(tarjeta.getByTestId('logo-empresa-sin')).toBeVisible()
  if (lado(page) === 'ordenador') await expect(page.locator('[data-prueba="cambiar-empresa"] img')).toHaveCount(0)
  expect(errores).toEqual([])
})
