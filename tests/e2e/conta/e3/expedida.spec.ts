/// <reference lib="dom" />
// tests/e2e/conta/e3/expedida.spec.ts
//
// E3 · La ventana «Introducción de facturas expedidas» calcada de ERP10 (maqueta 18e3, aprobada por Julio el 05/12), en
// la gestoría de la cuenta del núcleo (semillas K02 y K05), a 1366 × 768 y a 1920 × 1080:
//   · la ventana y sus bloques, en el orden de ERP10: Datos factura (tres filas), I.V.A. · Retención · Total factura,
//     Contrapartida/s (Subcuenta ingresos), Cobro factura, Observaciones y Visualización del asiento;
//   · la serie 1, «FACTURAS EXPEDIDAS», y la fecha arriba;
//   · escrita una (cliente Uno, base 100 al 21 %): la visualización con la factura (430 al debe; 70 y 477 al haber) y su
//     cobro (el banco de su ficha al debe; la 430 al haber), y el total 121,00;
//   · el ⊕ de «Tipo de operación» abre «Otros datos» (F1 · 01 · S1);
//   · «Visualización del asiento» se ve entera en la pantalla, sin rodar, y no se corta nada.
// Solo abre y escribe en la ficha: no guarda (no escribe nada en la base).

import { test, expect, type Page } from '@playwright/test'
import fs from 'node:fs'
import { entrarComo } from '../sesion'
import { abierta, cargada, GESTORIA, NUCLEO } from '../k02/comun'
import { loQueSeCorta } from '../k05/nadaCortado'
import { conNombre, elMarco, elegirEmpresa, empresaAbierta } from '../empresa'

// D6 · Estas pruebas son de las pantallas de ANTES del núcleo (la cinta fija y las fichas calcadas de ERP10): la persona
// ha elegido expresamente el aspecto anterior (de fábrica es el nuevo).
const ANTERIOR = { aspecto: 'hoy' } as const

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const DIR = 'docs/conta/capturas/e3'
const FICHA = '[data-prueba="ficha-emitida-nucleo"]'
const ficha = (page: Page) => page.locator(`.k-zona[data-activa="si"] ${FICHA}`)
const CLIENTE = 'Cliente de Prueba Emitida Uno, S.L.'
const SUBCUENTA = '43000081'

async function entrar(page: Page) {
  await entrarComo(page, NUCLEO.email, ANTERIOR)
  await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
  await expect(elMarco(page)).toBeVisible({ timeout: 30_000 })
  await page.evaluate(() => window.sessionStorage.removeItem('folvy.conta.nucleo.pestanas'))
  await elegirEmpresa(page, new RegExp(`^${GESTORIA}`))
  await expect(empresaAbierta(page)).toHaveAttribute('title', conNombre(GESTORIA), { timeout: 30_000 })
  await abierta(page, 'Inicio')
}

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`la expedida calcada de la 18e3 a ${ancho} × ${alto}`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'El marco del núcleo es de ordenador')
    test.setTimeout(180_000)
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(`${page.url()}: ${e.message}`))
    await page.setViewportSize({ width: ancho, height: alto })
    await entrar(page)
    await page.goto('/conta/ventas/facturas/a-mano', { timeout: 30_000 })
    await expect(ficha(page)).toBeVisible({ timeout: 30_000 })
    await expect(ficha(page)).not.toHaveAttribute('aria-busy', 'true', { timeout: 30_000 })

    // La ventana y sus bloques, en el orden de ERP10.
    await expect(ficha(page).getByRole('heading', { name: /^Introducción de facturas expedidas/ })).toBeVisible()
    const bloques = await ficha(page).locator('.kr-hd > span:first-child, .kr-hd3 > span:first-child').allTextContents()
    expect(bloques.map((x) => x.trim())).toEqual(['Datos factura', 'I.V.A.', 'Retención', 'Total factura', 'Contrapartida/s', 'Cobro factura', 'Observaciones', 'Visualización del asiento'])
    for (const r of ['Tipo de introducción', 'Periodo contable', 'Serie', 'Documento', 'Fecha introducción', 'Fecha factura', 'Cliente', 'Saldo a la fecha', 'N.I.F.', 'Nombre',
      'Nº Factura', 'Concepto asiento', 'Tipo de operación', 'Subcuenta ingresos', 'Concepto de ingresos', 'Subcuenta cobro', 'Docum.']) {
      await expect(ficha(page).locator('label.kr-rot', { hasText: new RegExp(`^${r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }).first(), `el rótulo «${r}»`).toBeVisible()
    }
    await expect(ficha(page).locator('#ke-tipo')).toHaveValue('Factura expedida')
    await expect(ficha(page).locator('#ke-serie')).toHaveValue('1')
    await expect(ficha(page).getByRole('textbox', { name: 'Nombre de la serie', exact: true })).toHaveValue('FACTURAS EXPEDIDAS')
    // Sin «Prorrata I.V.A.»: es de las recibidas.
    await expect(ficha(page).locator('#kr-prorrata')).toHaveCount(0)

    // Una escrita (sin guardar): el cliente Uno, base 100 al 21 %.
    await expect(ficha(page).locator('#kf-cliente')).toBeFocused({ timeout: 15_000 })
    await page.keyboard.type('Emitida Uno')
    await expect(page.getByRole('option', { name: new RegExp(`^${SUBCUENTA} · `) })).toBeVisible({ timeout: 15_000 })
    await page.keyboard.press('Enter')
    await expect(ficha(page).locator('#kf-nombre')).toHaveValue(CLIENTE)
    await ficha(page).locator('#kf-numero').fill('E3-CALCO-1')
    await ficha(page).locator('#kf-fecha').fill('01/10/2026')
    await ficha(page).locator('#kf-fecha').press('Tab')
    await ficha(page).getByRole('textbox', { name: 'Base 1' }).fill('100')
    await ficha(page).getByRole('textbox', { name: 'Base 1' }).press('Tab')
    await expect(ficha(page).locator('[data-prueba="total"]')).toHaveText('121,00')
    await expect(ficha(page).locator('#kf-venta-0')).toHaveValue('70000000', { timeout: 15_000 })
    await expect(ficha(page).locator('#kf-concepto')).toHaveValue(`E3-CALCO-1-${CLIENTE}`)
    await expect(ficha(page).locator('#ke-cobro-concepto')).toHaveValue(`Cobro E3-CALCO-1-${CLIENTE}`)

    // La visualización: la factura y su cobro.
    const visual = ficha(page).locator('.kr-visual-marco')
    await expect(visual.locator('.kr-visual-cols').first().getByLabel('Debe')).toContainText(`(${SUBCUENTA})`)
    await expect(visual.locator('.kr-visual-cols').first().getByLabel('Haber')).toContainText('(70000000)')
    await expect(visual.locator('.kr-visual-cols').first().getByLabel('Haber')).toContainText('(47700021)')
    const cobro = visual.locator('[data-asiento-cobro="por-hacer"]')
    await expect(cobro).toBeVisible()
    await expect(cobro.getByLabel('Haber')).toContainText(`(${SUBCUENTA})`)

    // «Otros datos», con el ⊕ de «Tipo de operación».
    await ficha(page).getByRole('button', { name: 'Otros datos' }).click()
    const otros = ficha(page).getByRole('dialog', { name: 'Otros datos' })
    await expect(otros.locator('#ke-tipo-factura')).toHaveValue('F1 · Factura')
    await expect(otros.locator('#ke-clave')).toHaveValue('01 · Operación de régimen general')
    await expect(otros.locator('#ke-desglose')).toHaveValue('S1 · No exenta, sin inversión del sujeto pasivo')
    await cargada(page, 'la expedida con «Otros datos»')
    fs.mkdirSync(DIR, { recursive: true })
    await page.screenshot({ path: `${DIR}/expedida-otros-datos-${ancho}.png` })
    await otros.getByRole('button', { name: 'Cerrar Otros datos' }).click()

    // «Visualización del asiento», entera en la pantalla; y no se corta nada.
    const caja = await visual.boundingBox()
    expect(caja, 'la visualización del asiento').not.toBeNull()
    expect(caja!.y + 40, 'la cabecera de la visualización, dentro de la pantalla').toBeLessThanOrEqual(alto)
    expect(await loQueSeCorta(page, FICHA), `lo que se corta a ${ancho}`).toEqual([])
    await cargada(page, 'la expedida escrita')
    await page.screenshot({ path: `${DIR}/expedida-${ancho}.png` })
    const maqueta = `maquetas/18e3/maqueta_18e3_expedida_${ancho}.png`
    if (fs.existsSync(maqueta)) fs.copyFileSync(maqueta, `${DIR}/maqueta-${ancho}.png`)

    // Se deja sin guardar.
    await ficha(page).locator('#kf-numero').press('Escape')
    await page.getByRole('dialog').getByRole('button', { name: 'Cerrar sin guardar' }).click()
    expect(errores, 'errores de la página').toEqual([])
  })
}
