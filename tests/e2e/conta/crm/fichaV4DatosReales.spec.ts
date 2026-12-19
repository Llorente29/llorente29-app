// tests/e2e/conta/crm/fichaV4DatosReales.spec.ts
//
// Ficha v4 con datos reales · contra staging, como la cuenta A, con los dos clientes INVENTADOS de
// supabase/seeds/conta/seed_ficha_v4_datos_reales_staging.sql:
//   A · «Importados Inventados, S.L.», recién importado: 12 cuotas repetidas (3 + 6 + 3), 9 «Creada en Bitrix24», sin contactos
//       en Bitrix24 y 7 trámites abiertos (3 parados);
//   B · «Talleres Ejemplo del Levante, S.L.», lleno como la maqueta: 185 €/mes, retención 7 %, domiciliación, dos contactos.
// Comprueba lo que arregla la rama (una sola cifra al mes, Contratado por servicio, trámites en «Necesita atención», Bitrix24
// plegado, contactos de GoCardless, datos fiscales) y saca, de cada cliente, la ficha real AL LADO de la maqueta v4.2
// (docs/conta/crm/ficha_v4_maqueta.html?d=c42): real-*.png, maqueta-*.png y comparar-*.png. La semilla NO tiene
// cobros ni facturas de Sumied (nunca escribe en ellos; solo hay facturas de DiezREC, por NIF), así que «Al mes» sale de las cuotas de GoCardless.
import { test, expect, type Page, type BrowserContext } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { CUENTA_A, entrarComo } from '../sesion'

const A_NOMBRE = 'Importados Inventados, S.L.'
const B_NOMBRE = 'Talleres Ejemplo del Levante, S.L.'
const CAPTURAS = 'docs/conta/capturas/crm/ficha-v4-datos-reales'
const MAQUETA = pathToFileURL(resolve('docs/conta/crm/ficha_v4_maqueta.html')).href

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
async function oscuro(page: Page) {
  await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'oscuro'))
  await page.waitForTimeout(500)   // las transiciones de color: la foto, ya en oscuro
}
/** La ficha real y la maqueta v4.2 a 1440 px, y las dos juntas en una sola imagen (la real a la izquierda). */
async function comparar(page: Page, context: BrowserContext, cliente: string, tema: 'claro' | 'oscuro') {
  await page.mouse.move(700, 450)
  await page.waitForTimeout(600)
  const real = await page.screenshot({ path: `${CAPTURAS}/real-${cliente}-${tema}.png` })
  const m = await context.newPage()
  await m.setViewportSize({ width: 1440, height: 900 })
  await m.goto(`${MAQUETA}?d=c42&tema=${tema}`)
  await m.waitForTimeout(600)
  const maq = await m.screenshot({ path: `${CAPTURAS}/maqueta-${cliente}-${tema}.png` })
  await m.close()
  const j = await context.newPage()
  await j.setViewportSize({ width: 2900, height: 920 })
  const img = (b: Buffer, t: string) => `<figure style="margin:0"><figcaption style="font:600 14px sans-serif;margin:4px 0">${t}</figcaption><img style="width:1440px;border:1px solid #888" src="data:image/png;base64,${b.toString('base64')}"></figure>`
  await j.setContent(`<body style="margin:8px;background:${tema === 'oscuro' ? '#111' : '#fff'};color:${tema === 'oscuro' ? '#eee' : '#111'};display:flex;gap:16px">${img(real, 'Real · staging, cliente inventado')}${img(maq, 'Maqueta v4.2')}</body>`)
  await j.screenshot({ path: `${CAPTURAS}/comparar-${cliente}-${tema}.png`, fullPage: true })
  await j.close()
}

test('ficha v4 con datos reales · recién importado: una cifra, Contratado por servicio, trámites y Bitrix24 plegado', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'ordenador', 'Es de ordenador: la ficha a 1440 px frente a la maqueta')
  test.setTimeout(240_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await page.setViewportSize({ width: 1440, height: 900 })
  await entrarComo(page, CUENTA_A.email)
  await abrirFicha(page, A_NOMBRE)

  // «Al mes» y el total de Contratado son UNA cifra: 3 × 45 + 6 × 24,20 + 3 × 9,90 = 309,90 € (sin nota de cargo: las cuotas)
  const alMes = page.getByLabel('Cifras del cliente').getByRole('button', { name: /^Al mes/ })
  await expect(alMes).toContainText('309,90')
  const contratado = page.getByLabel('Contratado', { exact: true })
  await expect(contratado).toContainText('309,90')
  // Una línea por servicio, no una por suscripción (12 → 3)
  for (const s of ['Servicios Contables - Fiscal', 'Gestión laboral', 'Vigilancia de notificaciones']) {
    await expect(contratado.getByText(s, { exact: false })).toHaveCount(1)
  }
  // «Necesita atención» lleva los trámites abiertos (7), aunque no haya plazos ni deuda
  const atencion = page.getByRole('heading', { name: 'Necesita atención' })
  await expect(atencion).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(/Trámite parado \d+ días/).first()).toBeVisible()   // los parados (más de 30 días) van «Por revisar»
  // La actividad: lo importado de Bitrix24, plegado en UNA línea con sus 9 elementos (regla 7: se despliega, no se esconde)
  const lineaTiempo = page.getByRole('list', { name: 'Línea de tiempo' })
  await expect(page.getByText(/Importado de Bitrix24 · \d+ elementos/)).toBeVisible({ timeout: 30_000 })
  await expect(lineaTiempo.getByText(/^Creada en Bitrix24/)).toHaveCount(0)
  await page.getByText(/Importado de Bitrix24 · \d+ elementos/).click()
  await expect(lineaTiempo.getByText(/Creada en Bitrix24/)).toHaveCount(9)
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
  test.skip(info.project.name !== 'ordenador', 'Es de ordenador: la ficha a 1440 px frente a la maqueta')
  test.setTimeout(240_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await page.setViewportSize({ width: 1440, height: 900 })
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
  await expect(page.getByText('Domiciliación').first()).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(/7 ?%/).first()).toBeVisible()
  await comparar(page, context, 'lleno', 'claro')
  await oscuro(page)
  await comparar(page, context, 'lleno', 'oscuro')
  expect(errores, `Errores de la página: ${errores.join(' · ')}`).toEqual([])
})
