/// <reference lib="dom" />
// tests/e2e/conta/bq1/pestana-no-disponible.spec.ts
//
// BQ1 · Un usuario de Bitrix24 bloqueado (Julio, 30/11). La función (conta-bitrix-pestana) está simulada con lo que
// devuelve a un bloqueado ({ estado: 'no_disponible', frase: 'No disponible' }); la base la prueba su prueba de
// staging, en ROLLBACK. Datos inventados.
//   1. Abre la pestaña: la ve vacía con «No disponible». Sin logo, sin el nombre de Sumied, sin por qué, sin botones
//      ni enlaces, y sin pedir nada más que la lectura.
//   2. Mientras carga tampoco se ve el logo ni el nombre.

import { test, expect, type Page } from '@playwright/test'

const DIR = 'docs/conta/capturas/bq1'
const lado = (page: Page) => ((page.viewportSize()?.width ?? 1440) < 768 ? 'movil' : 'ordenador')
const ALMOHADILLA = '#a=tokendeprueba0000000000&p=crm.asesoriaqbo.es&t=empresa&id=99001'

async function simular(page: Page, esperar?: Promise<void>) {
  const pedidos: Record<string, unknown>[] = []
  await page.route(/\/functions\/v1\/conta-bitrix-pestana(\?|$)/, async (r) => {
    pedidos.push(r.request().postDataJSON())
    if (esperar) await esperar
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ estado: 'no_disponible', frase: 'No disponible' }) })
  })
  await page.route('https://api.bitrix24.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/javascript',
    body: 'window.BX24 = { init: (f) => f(), installFinish: () => {}, fitWindow: () => {} };' }))
  return pedidos
}

test('bloqueado: la pestaña vacía con «No disponible», sin logo, sin Sumied y sin nada que pulsar', async ({ page }) => {
  test.setTimeout(60_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const pedidos = await simular(page)
  await page.goto(`/bitrix-pestana.html${ALMOHADILLA}`)
  const pestana = page.locator('#pestana')
  await expect(pestana.locator('[data-estado="no_disponible"]')).toHaveText('No disponible', { timeout: 30_000 })
  expect((await pestana.innerText()).trim()).toBe('No disponible')
  await expect(pestana.locator('.logo, .cabeza, h1, a, button, img')).toHaveCount(0)
  expect(await page.title()).toBe('')
  await page.waitForTimeout(500)
  expect(pedidos.map((x) => x.paso)).toEqual(['leer'])
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: `${DIR}/pestana-no-disponible-${lado(page)}.png`, fullPage: true })
  expect(errores).toEqual([])
})

test('mientras carga, ni el logo ni el nombre de Sumied', async ({ page }) => {
  test.setTimeout(60_000)
  let soltar = () => {}
  const espera = new Promise<void>((r) => { soltar = r })
  await simular(page, espera)
  await page.goto(`/bitrix-pestana.html${ALMOHADILLA}`)
  const pestana = page.locator('#pestana')
  await expect(pestana.locator('.esqueleto').first()).toBeVisible({ timeout: 30_000 })
  expect(await pestana.innerText()).not.toMatch(/sumied/i)
  await expect(pestana.locator('.logo')).toHaveCount(0)
  soltar()
  await expect(pestana.locator('[data-estado="no_disponible"]')).toHaveText('No disponible', { timeout: 30_000 })
})
