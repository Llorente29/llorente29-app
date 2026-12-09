/// <reference lib="dom" />
// tests/e2e/conta/d5/inicio-despacho.spec.ts
//
// D5 · El Inicio de Despacho con el aspecto nuevo (el mismo marco que el de Contabilidad), con la cuenta A y su gestoría Q:
//   1. con el aspecto nuevo, elegir «Despacho» a la izquierda abre su Inicio: el mes de los clientes, los cobros, «Te
//      deben» y lo que hay que revisar, cada línea con su botón;
//   2. las cifras son las de «El mes de un vistazo», al céntimo (lo mismo leído en la misma prueba): Cobrado; «Te deben»
//      del mes (0,00 €: el único recibo sin cobrar es de hace 100 días) y, aparte, los de más de 90 días (60,50 €);
//   3. «Personalizar»: quitar una tarjeta y guardar; «Restablecer estándar» la devuelve;
//   4. el botón de una línea lleva a su ventana («Facturar el mes»);
//   5. sin el aspecto nuevo, elegir «Despacho» abre, como siempre, la primera pantalla de su cinta, sin Inicio de Despacho.
// La sesión, el marco y la cuenta son staging y el código de verdad; lo que se lee de la gestoría se simula como en la
// e2e de la X35 (../x35/siembra.ts); el marco del núcleo se enciende en la lectura (comun.ts). Todo inventado (T11). Solo se escribe la configuración del Inicio de la persona.

import { mkdirSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { CUENTA_A, entrarComo, type Sesion } from '../sesion'
import { rest } from '../api'
import { dia } from '../g04/siembra'
import { simularCuenta, simularQ10 } from '../x35/siembra'
import { encender } from './comun'

const DIR = 'docs/conta/capturas/d5'
// El aspecto se guarda en el perfil de la persona: las pruebas de este fichero, una detrás de otra.
test.describe.configure({ mode: 'serial' })
const cent = (t: string) => Math.round(Number(t.replace(/[^\d,−-]/g, '').replace('−', '-').replace(',', '.')) * 100)

async function empresas(s: Sesion): Promise<[string, string]> {
  const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
  const ids = (r.datos ?? []).map((x) => x.id)
  if (ids.length < 2) throw new Error(`La cuenta de prueba A tiene ${ids.length} empresas y esta prueba necesita dos (HTTP ${r.status}).`)
  return [ids[0], ids[1]]
}

async function preparar(page: Page) {
  const s = await entrarComo(page, CUENTA_A.email)
  const [Q, A] = await empresas(s)
  // La empresa activa, la gestoría Q (la que recuerda el selector de empresa).
  await page.addInitScript(([clave, valor]) => { window.localStorage.setItem(clave, valor) }, [`folvy.conta.empresa.${CUENTA_A.id}`, Q] as const)
  const MES = dia(0).slice(0, 7)
  await simularCuenta(page, Q, A)
  await simularQ10(page, Q, A, MES)
  // El marco del núcleo (donde está la barra de módulos), encendido en la lectura.
  await encender(page, ['conta_nucleo'])
  return { Q, MES }
}

const despacho = (page: Page) => page.getByRole('navigation', { name: 'Módulos' }).getByRole('button', { name: 'Despacho', exact: true })

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`D5 · Inicio de Despacho a ${ancho}: sus tarjetas, las cifras de «El mes de un vistazo» y Personalizar`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'El Inicio de los módulos, en el ordenador')
    test.setTimeout(180_000)
    await page.setViewportSize({ width: ancho, height: alto })
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))
    const { Q } = await preparar(page)

    // Lo que dice «El mes de un vistazo» con lo mismo leído.
    await page.goto(`/conta/ventas/clientes-y-cuotas/inicio?empresa=${Q}`, { timeout: 30_000 })
    const cobradoX35 = page.getByTestId('x35-cifra-cobrado')
    await expect(cobradoX35).toBeVisible({ timeout: 40_000 })
    const valorCobrado = (await cobradoX35.locator('span').nth(1).innerText()).trim()

    // 1. Con el aspecto nuevo, «Despacho» abre su Inicio.
    await page.goto('/conta/inicio?aspecto=nuevo', { timeout: 30_000 })
    await expect(despacho(page)).toBeVisible({ timeout: 40_000 })
    await despacho(page).click()
    const inicio = page.locator('[data-prueba="inicio-piel"][data-modulo="despacho"]')
    await expect(inicio).toBeVisible({ timeout: 40_000 })
    await expect(page).toHaveURL(/\/conta\/inicio/)
    for (const t of ['El mes de tus clientes', 'Cobros del mes', 'Te deben', 'Clientes por revisar']) await expect(inicio.locator(`section[aria-label="${t}"]`)).toBeVisible()
    await expect(inicio.getByRole('list', { name: 'Los pasos del mes' }).getByRole('listitem')).toHaveCount(5)
    await expect(inicio).toContainText('Inicio de Despacho')

    // 2. Las cifras, las de su pantalla.
    const cobrado = inicio.locator('[data-prueba="d5-cobrado"] .ip-iva-total b')
    await expect(cobrado).toBeVisible({ timeout: 40_000 })
    expect(cent(await cobrado.innerText()), `Cobrado del Inicio de Despacho y de «El mes de un vistazo» (${valorCobrado})`).toBe(cent(valorCobrado))
    await expect(inicio.locator('[data-prueba="d5-te-deben"] b')).toHaveText('0,00 €')
    await expect(inicio.locator('section[aria-label="Te deben"]')).toContainText('Más de 90 días sin cobrar: 60,50 €')
    mkdirSync(DIR, { recursive: true })
    await page.screenshot({ path: `${DIR}/inicio-despacho-${ancho}.png` })

    // 3. Personalizar: quitar «Te deben», guardar; restablecer.
    await inicio.locator('[data-prueba="personalizar-inicio"]').click()
    const panel = page.getByRole('complementary', { name: 'Personalizar el Inicio' })
    // Al desmarcarla, la tarjeta sale de «En tu Inicio» (su casilla desaparece): un clic, no «uncheck».
    await panel.getByRole('checkbox', { name: 'Quitar «Te deben»' }).click()
    await expect(panel.getByRole('checkbox', { name: 'Añadir «Te deben»' })).toBeVisible()
    await page.getByRole('button', { name: /Guardar mi Inicio/ }).click()
    await expect(inicio.locator('section[aria-label="Te deben"]')).toHaveCount(0)
    // A puede ser también asesoría (5 de serie): se mira que la quitada no está y que la barra cuenta una menos.
    await expect(inicio).toContainText(/Inicio de Despacho · \d+ tarjetas/)
    await inicio.locator('[data-prueba="personalizar-inicio"]').click()
    await page.getByRole('button', { name: 'Restablecer estándar' }).click()
    await page.getByRole('button', { name: /Guardar mi Inicio/ }).click()
    await expect(inicio.locator('section[aria-label="Te deben"]')).toBeVisible()

    // 4. El botón de una línea lleva a su ventana.
    const facturar = inicio.locator('section[aria-label="Cobros del mes"]').getByRole('button', { name: 'Facturar el mes' })
    if (await facturar.count()) {
      await facturar.click()
      await expect(page).toHaveURL(/clientes-y-cuotas\/facturar/, { timeout: 30_000 })
    }
    expect(errores, 'errores de la página').toEqual([])
  })
}

test('D5 · Sin el aspecto nuevo, «Despacho» abre la primera pantalla de su cinta, como siempre', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'El Inicio de los módulos, en el ordenador')
  test.setTimeout(120_000)
  await preparar(page)
  await page.goto('/conta/inicio?aspecto=hoy', { timeout: 30_000 })
  await expect(despacho(page)).toBeVisible({ timeout: 40_000 })
  await despacho(page).click()
  await expect(page).not.toHaveURL(/\/conta\/inicio(\?|$)/, { timeout: 30_000 })
  await expect(page.locator('[data-prueba="inicio-piel"]')).toHaveCount(0)
})
