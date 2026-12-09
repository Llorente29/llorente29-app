/// <reference lib="dom" />
// tests/e2e/conta/e5b/asignacion.spec.ts
//
// E5e parte 2 · Definiciones › Parámetros › «Asignación de cuentas» (maqueta E5, estado 2; calco de ERP10), en la cuenta
// del núcleo (semillas K02), a 1366 × 768 y a 1920 × 1080, abierta desde la cinta como la abre la persona:
//   · la pestaña encendida, con las cajas de ERP10 en su orden;
//   · lo de hoy, tal cual (sembrado por la tanda): el 303 acreedor en su 4750, la serie 4, los suplidos en su 555; lo que
//     Sumied aún no usa (P y G), apagado con su porqué;
//   · escribir: una subcuenta mal escrita no se guarda y lo dice; Esc deshace; con la serie y los suplidos cambiados, F2
//     manda cada uno a su función (la escritura se contesta aquí: no se toca la base) y dice lo guardado;
//   · Subcuentas de IVA: «Nueva» abre la ficha de abajo; con el % y sus 472/477, F2 la manda.
// La página no rueda y no hay errores.

import { test, expect, type Page } from '@playwright/test'
import { entrarComo } from '../sesion'
import { abierta, GESTORIA, NUCLEO, zonaActiva } from '../k02/comun'
import { elegirEmpresa, empresaAbierta } from '../empresa'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

async function entrar(page: Page) {
  await entrarComo(page, NUCLEO.email)
  await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
  await expect(page.locator('.k-nucleo')).toBeVisible({ timeout: 30_000 })
  await page.evaluate(() => window.sessionStorage.removeItem('folvy.conta.nucleo.pestanas'))
  await elegirEmpresa(page, GESTORIA)
  await expect(empresaAbierta(page)).toContainText(GESTORIA, { timeout: 30_000 })
  await abierta(page, 'Inicio')
}

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`E5e · «Asignación de cuentas» a ${ancho} × ${alto}`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'El marco del núcleo es de ordenador')
    test.setTimeout(180_000)
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(`${page.url()}: ${e.message}`))
    // Las escrituras se contestan aquí (la base no se toca) y se guarda lo que se manda.
    const mandado: { f: string; cuerpo: Record<string, unknown> }[] = []
    for (const f of ['conta_asignacion_guardar', 'conta_asignacion_serie_guardar', 'conta_asignacion_iva_guardar', 'conta_asignacion_iva_borrar']) {
      await page.route(`**/rest/v1/rpc/${f}*`, (r) => {
        const cuerpo = r.request().postDataJSON() as Record<string, unknown>
        mandado.push({ f, cuerpo })
        const texto = f === 'conta_asignacion_serie_guardar' ? `Serie de los asientos automáticos: ${String(cuerpo.p_serie)}.`
          : f === 'conta_asignacion_iva_guardar' ? `IVA del ${String(cuerpo.p_pct)} %: soportado ${String(cuerpo.p_soportado)}, repercutido ${String(cuerpo.p_repercutido)}.`
          : `«${String(cuerpo.p_clave)}»: ${String(cuerpo.p_subcuenta)}.`
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ texto }) })
      })
    }
    await page.setViewportSize({ width: ancho, height: alto })
    await entrar(page)

    await page.getByRole('tablist', { name: 'La cinta' }).getByRole('tab', { name: 'Definiciones' }).click()
    await page.locator('[data-boton="parametros"]').click()
    const v = zonaActiva(page).locator('[data-pantalla="parametros-empresa"]')
    await expect(v).toBeVisible({ timeout: 30_000 })
    const pestanas = v.getByRole('tablist', { name: 'Partes de los parámetros' }).getByRole('tab')
    await expect(pestanas.nth(1)).not.toHaveAttribute('data-apagada', 'si')
    await pestanas.nth(1).click()
    await expect(pestanas.nth(1)).toHaveAttribute('aria-selected', 'true')
    await expect(v.getByText('Leyendo la asignación de cuentas…')).toHaveCount(0, { timeout: 30_000 })
    await expect(v.locator('[role="alert"]')).toHaveCount(0)

    // Las cajas de ERP10, en su orden.
    for (const t of ['Retención en facturas', 'Declaraciones periódicas', 'Asientos automáticos', 'Otras', 'Subcuentas de IVA']) {
      await expect(v.getByRole('region', { name: t, exact: true })).toBeVisible()
    }

    // Lo de hoy, tal cual: la 4750 del 303, la serie 4, la 555 de suplidos; P y G, apagada.
    const acreedor = v.getByLabel('303 · Resultado acreedor', { exact: true })
    await expect(acreedor).toHaveValue(/^4750/)
    const serie = v.getByRole('combobox', { name: 'Serie de los asientos automáticos' })
    await expect(serie).toHaveValue('4')
    const suplidos = v.getByLabel('Subcuenta de suplidos', { exact: true })
    await expect(suplidos).toHaveValue(/^555/)
    await expect(v.getByLabel('Pérdidas y ganancias', { exact: true })).toBeDisabled()
    await expect(v.locator('[data-casilla="auto_pyg"]')).toHaveAttribute('title', /Aún no está en Sumied/)

    // Mal escrita: no se guarda y lo dice; Esc deshace.
    const guardar = v.locator('[data-boton="guardar"]')
    const antes = await acreedor.inputValue()
    await acreedor.fill('4750A')
    await expect(guardar).toBeDisabled()
    await expect(v.getByText(/303 · Resultado acreedor: Una subcuenta son solo números/)).toBeVisible()
    await acreedor.press('Escape')
    await expect(acreedor).toHaveValue(antes)

    // La serie y los suplidos: F2 manda cada uno a su función.
    const otraSerie = await serie.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).find((x) => x !== '4') ?? null)
    if (otraSerie) await serie.selectOption(otraSerie)
    await suplidos.fill('55500100')
    await expect(v.locator('[data-origen="cambiada"]').first()).toBeVisible()
    await expect(guardar).toBeEnabled()
    await guardar.click()
    await expect(v.getByRole('status')).toContainText('Guardado.', { timeout: 30_000 })
    await expect(v.getByRole('status')).toContainText('«suplidos»: 55500100.')
    expect(mandado.find((m) => m.f === 'conta_asignacion_guardar')?.cuerpo).toMatchObject({ p_clave: 'suplidos', p_subcuenta: '55500100' })
    if (otraSerie) expect(mandado.find((m) => m.f === 'conta_asignacion_serie_guardar')?.cuerpo).toMatchObject({ p_serie: Number(otraSerie) })

    // Subcuentas de IVA: «Nueva» abre la ficha; con el % y sus 472/477, F2 la manda.
    const iva = v.getByRole('region', { name: 'Subcuentas de IVA' })
    await iva.locator('[data-boton="iva-nueva"]').click()
    const pct = iva.getByRole('combobox', { name: '% de IVA' })
    await expect(pct).toBeEnabled()
    const unPct = await pct.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter((x) => x !== ''))
    if (unPct.length) {
      // El primero que no tenga línea; si todos la tienen, lo dice y no se guarda.
      const conLinea = await iva.locator('tbody tr[data-pct]').evaluateAll((ts) => ts.map((t) => t.getAttribute('data-pct')))
      const libre = unPct.find((p) => !conLinea.includes(p))
      await pct.selectOption(libre ?? unPct[0])
      await iva.getByLabel('IVA soportado', { exact: true }).fill(`47200${(libre ?? unPct[0]).padStart(3, '0')}`)
      await iva.getByLabel('IVA repercutido', { exact: true }).fill(`47700${(libre ?? unPct[0]).padStart(3, '0')}`)
      if (libre) {
        await expect(guardar).toBeEnabled()
        await guardar.click()
        await expect(v.getByRole('status')).toContainText(`IVA del ${libre} %`, { timeout: 30_000 })
        expect(mandado.find((m) => m.f === 'conta_asignacion_iva_guardar')?.cuerpo).toMatchObject({ p_pct: Number(libre) })
      } else {
        await expect(v.getByText(/ya tiene su línea/)).toBeVisible()
      }
    }

    // La página no rueda (rueda el cuerpo de la ventana).
    const m = await page.evaluate(() => ({ alto: document.documentElement.scrollHeight, ventana: window.innerHeight }))
    expect(m.alto).toBeLessThanOrEqual(m.ventana + 1)
    expect(errores).toEqual([])
  })
}
