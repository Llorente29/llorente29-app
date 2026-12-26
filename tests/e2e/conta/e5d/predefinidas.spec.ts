/// <reference lib="dom" />
// tests/e2e/conta/e5d/predefinidas.spec.ts
//
// E5d · Definiciones › Parámetros › Facturas predefinidas (maqueta E5, estado 1; ERP10), en la cuenta del núcleo
// (semillas K02), a 1366 × 768 y a 1920 × 1080, abierta desde la cinta como la abre la persona:
//   · la lista con las dos de siempre (1 Facturas expedidas, 2 Facturas recibidas, las dos por defecto), con nueva y
//     borrar; la de recibidas, elegida, con su ficha debajo;
//   · «Así queda el asiento» a la derecha: el gasto del proveedor, la 472 y el proveedor, en la serie 2; al cambiar la
//     serie y marcar el 50 % deducible, cambia en el momento; Esc lo deshace;
//   · lo que las recibidas aún no usan (tipo de operación, fechas…), apagado; la por defecto no se borra;
//   · nueva: sin nombre no se guarda; con nombre, F2 manda a conta_predefinida_guardar lo escrito (la escritura se
//     contesta aquí: no se toca la base) y dice lo guardado.
// La página no rueda y no hay errores.

import { test, expect, type Page } from '@playwright/test'
import { entrarComo } from '../sesion'
import { abierta, GESTORIA, NUCLEO, zonaActiva } from '../k02/comun'
import { conNombre, elMarco, elegirEmpresa, empresaAbierta } from '../empresa'

// D6 · Estas pruebas son de las pantallas de ANTES del núcleo (la cinta fija y las fichas calcadas de ERP10): la persona
// ha elegido expresamente el aspecto anterior (de fábrica es el nuevo).
const ANTERIOR = { aspecto: 'hoy' } as const

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

async function entrar(page: Page) {
  await entrarComo(page, NUCLEO.email, ANTERIOR)
  await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
  await expect(elMarco(page)).toBeVisible({ timeout: 30_000 })
  await page.evaluate(() => window.sessionStorage.removeItem('folvy.conta.nucleo.pestanas'))
  // E7a · Como la persona: «Selección de empresa» (el desplegable de antes ya no está).
  await elegirEmpresa(page, GESTORIA)
  await expect(empresaAbierta(page)).toHaveAttribute('title', conNombre(GESTORIA), { timeout: 30_000 })
  await abierta(page, 'Inicio')
}

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`E5d · Facturas predefinidas a ${ancho} × ${alto}`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'El marco del núcleo es de ordenador')
    test.setTimeout(180_000)
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(`${page.url()}: ${e.message}`))
    // La escritura se contesta aquí (la base no se toca) y se guarda lo que se manda.
    const mandado: Record<string, unknown>[] = []
    await page.route('**/rest/v1/rpc/conta_predefinida_guardar*', (r) => {
      const cuerpo = r.request().postDataJSON() as Record<string, unknown>
      mandado.push(cuerpo)
      const d = cuerpo.p_datos as Record<string, unknown>
      return r.fulfill({ status: 200, contentType: 'application/json',
        body: JSON.stringify({ texto: `Creada la predefinida «${String(d.nombre)}» (serie ${String(d.serie)}, ${String(d.tipo)}).`, predefinida: null }) })
    })
    await page.setViewportSize({ width: ancho, height: alto })
    await entrar(page)

    await page.getByRole('tablist', { name: 'La cinta' }).getByRole('tab', { name: 'Definiciones' }).click()
    await page.locator('[data-boton="parametros"]').click()
    const v = zonaActiva(page).locator('[data-pantalla="parametros-empresa"]')
    await expect(v).toBeVisible({ timeout: 30_000 })
    const pestanas = v.getByRole('tablist', { name: 'Partes de los parámetros' }).getByRole('tab')
    await pestanas.nth(0).click()
    await expect(pestanas.nth(0)).toHaveAttribute('aria-selected', 'true')
    await expect(v.getByText('Leyendo las facturas predefinidas…')).toHaveCount(0, { timeout: 30_000 })

    // La lista: las dos de siempre, por defecto; la de recibidas elegida.
    const lista = v.getByRole('region', { name: 'Facturas predefinidas', exact: true })
    await expect(lista.locator('[data-predefinida="Facturas expedidas"] td').first()).toHaveText('1')
    await expect(lista.locator('[data-predefinida="Facturas recibidas"] td').first()).toHaveText('2')
    await expect(lista.locator('[data-predefinida="Facturas recibidas"]')).toHaveAttribute('aria-selected', 'true')
    await expect(lista.locator('[data-predefinida="Facturas recibidas"] td').nth(4)).toHaveText('la del proveedor')

    // «Así queda el asiento»: lo de hoy.
    const asiento = v.getByRole('complementary', { name: 'Así queda el asiento' })
    await expect(asiento.locator('tbody tr').first()).toHaveAttribute('data-cuenta', '6·······')
    await expect(asiento.locator('tbody tr')).toHaveCount(3)
    await expect(asiento.locator('caption').first()).toContainText('Serie 2')
    await expect(asiento).toContainText('Fecha contable: la de la factura. Fiscal: la de la factura.')

    // Lo que las recibidas aún no usan, apagado; la por defecto no se borra.
    await expect(v.getByRole('combobox', { name: 'Tipo de operación' })).toBeDisabled()
    await expect(v.getByRole('checkbox', { name: 'Contable · Introducción' })).toBeDisabled()
    await v.locator('[data-boton="borrar"]').click()
    await expect(v.getByRole('alert')).toContainText('es la por defecto de recibidas', { timeout: 10_000 })

    // Cambia al tocar: la serie 4 y el 50 % deducible. Esc lo deshace.
    const guardar = v.getByRole('button', { name: 'Guardar' })
    await v.getByRole('combobox', { name: 'Serie', exact: true }).selectOption('4')
    await expect(asiento.locator('caption').first()).toContainText('Serie 4')
    await v.locator('[data-campo="iva-deducible"]').check()
    await v.getByRole('textbox', { name: '% IVA deducible' }).fill('50')
    await expect(asiento).toContainText('(el 50 % deducible)')
    await expect(asiento.locator('tbody tr').first()).toContainText('110,50')
    await expect(guardar).toBeEnabled()
    await v.getByRole('textbox', { name: '% IVA deducible' }).press('Escape')
    await expect(asiento.locator('caption').first()).toContainText('Serie 2')
    await expect(guardar).toBeDisabled()

    // Nueva: sin nombre no se guarda; con nombre, F2 manda lo escrito y lo dice.
    await v.locator('[data-boton="nueva"]').click()
    await expect(v.getByRole('region', { name: 'Predefinida', exact: true })).toContainText('nueva: se crea al guardar (F2)')
    await expect(v.getByText('Falta el nombre de la predefinida.')).toBeVisible()
    await expect(guardar).toBeDisabled()
    await v.getByRole('textbox', { name: 'Nombre de la predefinida' }).fill('Alquileres')
    await v.getByRole('combobox', { name: 'Serie', exact: true }).selectOption('4')
    await expect(guardar).toBeEnabled()
    await v.getByRole('textbox', { name: 'Nombre de la predefinida' }).press('F2')
    await expect(v.getByRole('status')).toHaveText('Creada la predefinida «Alquileres» (serie 4, recibidas).', { timeout: 30_000 })
    expect(mandado).toHaveLength(1)
    expect(mandado[0].p_id).toBeNull()
    expect(mandado[0].p_datos).toMatchObject({ tipo: 'recibidas', nombre: 'Alquileres', serie: 4, por_defecto: false, subcuenta: null, iva_deducible: false })

    const m = await page.evaluate(() => ({ alto: document.documentElement.scrollHeight, ventana: window.innerHeight }))
    expect(m.alto).toBeLessThanOrEqual(m.ventana + 1)
    expect(errores).toEqual([])
  })
}
