/// <reference lib="dom" />
// tests/e2e/conta/d5/inicio-facturacion.spec.ts
//
// D5 · El Inicio de Facturación con el aspecto nuevo (el mismo marco que el de Contabilidad), con la cuenta A:
//   1. con el aspecto nuevo, elegir «Facturación» abre su Inicio: emitido del mes, cobrado y por cobrar, pendiente de facturar;
//   2. «Cobrado en <mes>» es el de Ventas › Cobros, al céntimo (lo mismo leído en la misma prueba);
//   3. el botón de una línea lleva a su ventana (Cobrar → Cobros, por cobrar);
//   4. sin el aspecto nuevo, «Facturación» abre, como siempre, la primera pantalla de su cinta.
// La sesión, el marco y la cuenta son staging y el código de verdad. Lo que lee Cobros se contesta con datos inventados
// (como la e2e del PC01); las facturas emitidas son las de staging. Nada se escribe (T11).

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { dia } from '../g04/siembra'
import { encender } from './comun'

const DIR = 'docs/conta/capturas/d5'
test.describe.configure({ mode: 'serial' })
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cuerpo) })
const fila = (id: string, cliente: string, total: number, pendiente: number, estado: string, vence: string) => ({ id, cliente_id: `c-${id}`, cliente, numero: id, fecha: dia(-40), vence,
  total, cobrado: total - pendiente, pendiente, estado, dias_vencida: vence < dia(0) ? 10 : null, forma: 'transfer', local_id: null, local: null, mandato: null, mandato_firmado: null, iban4: null, remesa: null, devuelto: null })

async function preparar(page: Page) {
  await entrarComo(page, CUENTA_A.email)
  await encender(page, ['conta_nucleo'])
  await page.route(/\/rest\/v1\/rpc\/conta_cobros_lista(\?|$)/, (r) => json(r, {
    filas: [fila('F-1', 'Cliente Prueba Uno', 1210, 1210, 'vencida', dia(-10)), fila('F-2', 'Cliente Prueba Dos', 605, 605, 'por_cobrar', dia(20))],
    cobrado_mes: 31240.55, cobradas_mes: 218, remesas: 0, sin_mandato: [],
  }))
}
const facturacion = (page: Page) => page.getByRole('navigation', { name: 'Módulos' }).getByRole('button', { name: 'Facturación', exact: true })

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`D5 · Inicio de Facturación a ${ancho}: emitido, cobrado y por cobrar, y pendiente de facturar`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'El Inicio de los módulos, en el ordenador')
    test.setTimeout(150_000)
    await page.setViewportSize({ width: ancho, height: alto })
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))
    await preparar(page)

    await page.goto('/conta/inicio?aspecto=nuevo', { timeout: 30_000 })
    await expect(facturacion(page)).toBeVisible({ timeout: 40_000 })
    await facturacion(page).click()
    const inicio = page.locator('[data-prueba="inicio-piel"][data-modulo="facturacion"]')
    await expect(inicio).toBeVisible({ timeout: 40_000 })
    await expect(inicio).toContainText('Inicio de Facturación')
    await expect(inicio.locator('[data-prueba="d5-emitido"] b')).toHaveText(/€$/, { timeout: 40_000 })
    const cobros = inicio.locator('section[aria-label="Cobrado y por cobrar"]')
    await expect(cobros).toContainText('31.240,55 €')
    await expect(cobros).toContainText('Vencido: 1.210,00 €')
    await expect(inicio.locator('section[aria-label="Pendiente de facturar"]')).toBeVisible()
    mkdirSync(DIR, { recursive: true })
    await page.screenshot({ path: `${DIR}/inicio-facturacion-${ancho}.png` })

    // Cobrar → Ventas › Cobros, por cobrar; y su «Cobrado en <mes>» es el mismo.
    await cobros.locator('li[data-linea="porCobrar"]').getByRole('button', { name: 'Cobrar' }).click()
    await expect(page).toHaveURL(/\/conta\/ventas\/cobros\?pestana=por_cobrar/, { timeout: 30_000 })
    await expect(page.getByText('31.240,55 €').first()).toBeVisible({ timeout: 40_000 })
    expect(errores, 'errores de la página').toEqual([])
  })
}

test('D5 · Sin el aspecto nuevo, «Facturación» abre la primera pantalla de su cinta, como siempre', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'El Inicio de los módulos, en el ordenador')
  test.setTimeout(120_000)
  await preparar(page)
  await page.goto('/conta/inicio?aspecto=hoy', { timeout: 30_000 })
  await expect(facturacion(page)).toBeVisible({ timeout: 40_000 })
  await facturacion(page).click()
  await expect(page).not.toHaveURL(/\/conta\/inicio(\?|$)/, { timeout: 30_000 })
  await expect(page.locator('[data-prueba="inicio-piel"]')).toHaveCount(0)
})
