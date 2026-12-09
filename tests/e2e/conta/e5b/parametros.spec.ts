/// <reference lib="dom" />
// tests/e2e/conta/e5b/parametros.spec.ts
//
// E5b · Definiciones › Parámetros: la ventana «Parámetros de empresa» de ERP10 (maqueta E5, estados 1 a 3), en la cuenta
// del núcleo (semillas K02), a 1366 × 768 y a 1920 × 1080, abierta desde la cinta como la abre la persona:
//   · el botón «Parámetros» abre «Parámetros de empresa» (antes abría Analítica), en Parametrización;
//   · las tres pestañas abajo, como ERP10; Facturas predefinidas y Asignación de cuentas, apagadas con su porqué;
//   · Parametrización: el criterio de caja y el SII se cambian; Esc deshace; guardar manda a company_tax_profile SOLO lo
//     cambiado (la escritura se contesta aquí: no se toca la base) y dice lo guardado; la franja «Siempre así en Sumied».
//   · E5c: «Aplicar prorrata I.V.A.» y, marcada, su %: sin % o con el 100 % no se guarda; con el 80 % manda las dos
//     columnas juntas (vat_prorata y vat_prorata_pct) y lo dice.
// La página no rueda y no hay errores.

import { test, expect, type Page } from '@playwright/test'
import { entrarComo } from '../sesion'
import { abierta, GESTORIA, NUCLEO, zonaActiva } from '../k02/comun'

// D6 · Estas pruebas son de las pantallas de ANTES del núcleo (la cinta fija y las fichas calcadas de ERP10): la persona
// ha elegido expresamente el aspecto anterior (de fábrica es el nuevo).
const ANTERIOR = { aspecto: 'hoy' } as const

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

async function entrar(page: Page) {
  await entrarComo(page, NUCLEO.email, ANTERIOR)
  await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
  await expect(page.locator('.k-nucleo')).toBeVisible({ timeout: 30_000 })
  await page.evaluate(() => window.sessionStorage.removeItem('folvy.conta.nucleo.pestanas'))
  await page.getByRole('button', { name: /Cambiar de empresa o de ejercicio/ }).click()
  await page.getByRole('group', { name: 'Empresa y ejercicio' }).getByRole('button', { name: new RegExp(`^${GESTORIA}`) }).click()
  await expect(page.getByRole('button', { name: new RegExp(`^${GESTORIA}`) })).toBeVisible({ timeout: 30_000 })
  await abierta(page, 'Inicio')
}

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`E5b · «Parámetros de empresa» desde la cinta a ${ancho} × ${alto}`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'El marco del núcleo es de ordenador')
    test.setTimeout(180_000)
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(`${page.url()}: ${e.message}`))
    // La escritura del perfil se contesta aquí (la base no se toca) y se guarda lo que se manda.
    const mandado: unknown[] = []
    await page.route('**/rest/v1/company_tax_profile*', (r) => {
      if (r.request().method() !== 'POST') return r.continue()
      mandado.push(r.request().postDataJSON())
      return r.fulfill({ status: 201, contentType: 'application/json', body: '[]' })
    })
    await page.setViewportSize({ width: ancho, height: alto })
    await entrar(page)

    // La cinta: Definiciones › Parámetros abre la ventana (antes, Analítica).
    await page.getByRole('tablist', { name: 'La cinta' }).getByRole('tab', { name: 'Definiciones' }).click()
    await page.locator('[data-boton="parametros"]').click()
    await expect(page).toHaveURL(/\/conta\/ajustes\/parametros/)
    const v = zonaActiva(page).locator('[data-pantalla="parametros-empresa"]')
    await expect(v).toBeVisible({ timeout: 30_000 })
    await expect(page.getByRole('tab', { name: /Parámetros de empresa/ })).toHaveAttribute('aria-selected', 'true')

    // Las tres pestañas abajo, en el orden de ERP10; abre en Parametrización.
    const pestanas = v.getByRole('tablist', { name: 'Partes de los parámetros' }).getByRole('tab')
    await expect(pestanas).toHaveText(['Facturas predefinidas', 'Asignación de cuentas', 'Parametrización'])
    await expect(pestanas.nth(2)).toHaveAttribute('aria-selected', 'true')
    await expect(v.getByText('Leyendo los parámetros de la empresa…')).toHaveCount(0, { timeout: 30_000 })
    await expect(v.getByRole('region', { name: 'Opciones de funcionamiento del programa' })).toBeVisible()
    await expect(v.getByRole('region', { name: 'Opciones activas' })).toBeVisible()
    await expect(v.getByRole('note', { name: 'Siempre así en Sumied' })).toContainText('Asientos siempre cuadrados')
    // Lo de ERP10 que Sumied no tiene: en su sitio y apagado.
    await expect(v.getByRole('switch', { name: 'Ventas a distancia. OSS' })).toBeDisabled()

    // Cambiar, Esc deshace.
    const guardar = v.getByRole('button', { name: 'Guardar' })
    await expect(guardar).toBeDisabled()
    const sii = v.getByRole('switch', { name: 'S.I.I. (Suministro Inmediato)' })
    const antesSii = await sii.getAttribute('aria-checked')
    await sii.click()
    await expect(sii).not.toHaveAttribute('aria-checked', antesSii!)
    await expect(guardar).toBeEnabled()
    await sii.press('Escape')
    await expect(sii).toHaveAttribute('aria-checked', antesSii!)
    await expect(guardar).toBeDisabled()

    // Guardar el criterio de caja: solo ese dato, y lo dice.
    const caja = v.getByRole('checkbox', { name: /Empresa acogida al criterio de caja/ })
    const antesCaja = await caja.isChecked()
    await caja.click()
    await guardar.click()
    await expect(v.getByRole('status')).toHaveText(antesCaja ? 'Guardado: la empresa ya no está en el criterio de caja.' : 'Guardado: la empresa está en el criterio de caja.', { timeout: 30_000 })
    expect(mandado).toHaveLength(1)
    const cuerpo = mandado[0] as Record<string, unknown>
    expect(cuerpo.vat_cash_basis).toBe(!antesCaja)
    expect(Object.keys(cuerpo).sort()).toEqual(['account_id', 'company_id', 'updated_by', 'vat_cash_basis'])

    // E5c · La prorrata, un solo dato: la casilla de ERP10 y, marcada, su % (lo añade Sumied). Se guarda en
    // company_tax_profile (vat_prorata y vat_prorata_pct, juntos), el mismo dato que leen las recibidas y el 303.
    const prorrata = v.getByRole('checkbox', { name: /Aplicar prorrata I\.V\.A\./ })
    const pct = v.getByRole('group', { name: '% de prorrata' })
    if (await prorrata.isChecked()) {
      // Ya tenía prorrata (staging): desmarcarla manda las dos columnas vacías.
      await prorrata.click()
      await expect(pct).toHaveCount(0)
      await guardar.click()
      await expect(v.getByRole('status')).toContainText('ya no aplica prorrata', { timeout: 30_000 })
      expect(mandado).toHaveLength(2)
      expect(mandado[1]).toMatchObject({ vat_prorata: false, vat_prorata_pct: null })
    } else {
      await expect(pct).toHaveCount(0)
      await prorrata.click()
      await expect(pct).toBeVisible()
      await expect(pct.getByText('lo añade Sumied')).toBeVisible()
      // Sin % no se guarda; con el 100 %, tampoco: lo dice al lado.
      await expect(guardar).toBeDisabled()
      const caja2 = pct.getByRole('textbox', { name: '% de prorrata' })
      await caja2.fill('100')
      await expect(pct.getByText('Con el 100 % no hay prorrata: desmarca «Aplicar prorrata I.V.A.».')).toBeVisible()
      await expect(guardar).toBeDisabled()
      await caja2.fill('80')
      await expect(guardar).toBeEnabled()
      await guardar.click()
      await expect(v.getByRole('status')).toContainText('aplica prorrata del 80 %', { timeout: 30_000 })
      expect(mandado).toHaveLength(2)
      const c2 = mandado[1] as Record<string, unknown>
      expect(c2).toMatchObject({ vat_prorata: true, vat_prorata_pct: 80 })
      expect(Object.keys(c2).sort()).toEqual(['account_id', 'company_id', 'updated_by', 'vat_prorata', 'vat_prorata_pct'])
    }

    // Las otras dos pestañas: su forma, apagadas.
    await pestanas.nth(0).click()
    await expect(v.getByRole('note').filter({ hasText: 'Aún no está en Sumied.' })).toBeVisible()
    await expect(v.getByRole('region', { name: 'Así queda el asiento' })).toBeVisible()
    await pestanas.nth(1).click()
    await expect(v.getByRole('region', { name: 'Subcuentas de IVA' })).toBeVisible()

    // La página no rueda (rueda el cuerpo de la ventana).
    const m = await page.evaluate(() => ({ alto: document.documentElement.scrollHeight, ventana: window.innerHeight }))
    expect(m.alto).toBeLessThanOrEqual(m.ventana + 1)
    expect(errores).toEqual([])
  })
}
