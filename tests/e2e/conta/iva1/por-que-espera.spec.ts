// tests/e2e/conta/iva1/por-que-espera.spec.ts
//
// IVA1 (Julio, 26/12) · Por qué espera una factura, dentro de ella y con el botón que lo arregla, con el diseño nuevo y con
// el de antes. La factura es la del calco (K13-CALCO, por revisar, en la cuenta del núcleo); lo que contesta la base sobre
// la espera es INVENTADO (page.route): no se escribe nada.

import { mkdirSync } from 'node:fs'
import { expect, test, type Page, type Route } from '@playwright/test'
import { entrarComo, enCarril } from '../sesion'
import { abierta, NUCLEO } from '../k02/comun'
import { elegirEmpresa, empresaAbierta } from '../empresa'

const DIR = 'docs/conta/capturas/iva1'
const EMPRESA = 'Gestoría de Ejemplo Núcleo, S.L.'
const FACTURA = enCarril('c0f14000-0000-4000-8000-0000000000f5')
const ficha = (page: Page) => page.locator('.k-zona[data-activa="si"] [data-prueba="ficha-recibida-nucleo"]')
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cuerpo) })

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

for (const aspecto of ['nuevo', 'hoy'] as const) {
  test(`la factura pregunta por su IVA y no se contabiliza sin contestar (${aspecto === 'nuevo' ? 'diseño nuevo' : 'el de antes'})`, async ({ page }) => {
    test.setTimeout(180_000)
    await page.setViewportSize({ width: 1366, height: 768 })
    let contestada = false
    let mandado: unknown = null
    let validar = 0
    await page.route(/\/rest\/v1\/rpc\/journal_entry_(proponer|validar)/, async (r) => { validar += 1; await r.abort() })
    await page.route(/\/rest\/v1\/rpc\/conta_factura_espera/, (r) => json(r, contestada
      ? { espera: true, solas: true, segura: true, motivo: null, iva: null, no_deducible: true }
      : { espera: true, solas: true, segura: false, motivo: 'Falta la cuenta de gasto en la ficha de Proveedor Inventado.', no_deducible: false,
        iva: { clase: 'regalo', texto: 'Parece un regalo o un obsequio: su IVA, en general, no se deduce.' } }))
    await page.route(/\/rest\/v1\/rpc\/conta_iva_dudoso_responder/, async (r) => {
      mandado = r.request().postDataJSON(); contestada = true
      await json(r, { deduce: false, texto: 'Guardado: su IVA no se deduce y va entero al gasto.' })
    })
    await entrarComo(page, NUCLEO.email, { aspecto })
    await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
    await expect(page.locator('.k-nucleo')).toBeVisible({ timeout: 30_000 })
    await page.evaluate(() => window.sessionStorage.removeItem('folvy.conta.nucleo.pestanas'))
    await elegirEmpresa(page, new RegExp(`^${EMPRESA}`))
    await expect(empresaAbierta(page)).toContainText(EMPRESA, { timeout: 30_000 })
    await abierta(page, 'Inicio')
    await page.goto(`/conta/documentos/recibidas/${FACTURA}?ver=por-revisar`, { timeout: 30_000 })

    const iva = ficha(page).locator('[data-prueba="espera-iva"]')
    const motivo = ficha(page).locator('[data-prueba="espera-motivo"]')
    await expect(iva).toContainText('Parece un regalo', { timeout: 30_000 })
    await expect(motivo).toContainText('Falta la cuenta de gasto en la ficha de')
    await expect(motivo.getByRole('button', { name: /^Guardar la \d+ en su ficha$/ })).toBeVisible({ timeout: 30_000 })
    await page.evaluate(() => document.fonts.ready)
    mkdirSync(DIR, { recursive: true })
    await page.screenshot({ path: `${DIR}/por-que-espera-${aspecto}.png` })

    await iva.getByRole('button', { name: 'No se deduce' }).click()
    await expect(iva).toHaveCount(0, { timeout: 30_000 })
    await expect(motivo).toContainText('Está todo.')
    await expect(ficha(page).getByText('Guardado: su IVA no se deduce y va entero al gasto.').first()).toBeVisible()
    expect(mandado).toMatchObject({ p_invoice: FACTURA, p_deduce: false })
    expect(validar, 'contestar no contabiliza').toBe(0)
    await page.screenshot({ path: `${DIR}/contestada-${aspecto}.png` })
  })
}
