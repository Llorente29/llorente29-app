// tests/e2e/conta/e1/ventanas.spec.ts
//
// E1 · Las ventanas de la zona de trabajo, como ERP10 (maqueta 18e1, aprobada por Julio el 05/12), a 1366 × 768 y a
// 1920 × 1080, en la gestoría de la cuenta del núcleo:
//   · «Recibidas» (C › Asientos) abre «Introducción de facturas recibidas» con una NUEVA (no la lista);
//   · «Asientos» y Listados › «Sumas y saldos» abren las suyas: tres ventanas apiladas, la última delante (la activa);
//   · la de delante se arrastra por su título y cambia de tamaño por la esquina; se minimiza (sale en la lista de arriba,
//     y desde ella vuelve), se maximiza (llena la zona) y se cierra: la de debajo queda como estaba;
//   · Utilidades lleva los grupos de ERP10 (lo que Sumied aún no tiene, apagado); F, sin recibidas ni emitidas;
//   · las capturas: el escritorio vacío (19s: el fondo, el dibujo y el logo) y las tres ventanas encima (Julio, 05/12).
// No escribe nada en la base: la recibida nueva se deja sin guardar.

import { test, expect, type Page, type Locator } from '@playwright/test'
import fs from 'node:fs'
import { entrarComo } from '../sesion'
import { abierta, NUCLEO, GESTORIA } from '../k02/comun'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })
const DIR = 'docs/conta/capturas/e1'

const ventana = (page: Page, nombre: RegExp): Locator => page.locator('.k-ventana:not([hidden])').filter({ has: page.locator('.k-ventana-nombre, .kp-ventana-titulo h1', { hasText: nombre }) })
const delante = (page: Page): Locator => page.locator('.k-ventana[data-activa="si"]')
const caja = async (l: Locator) => { const b = (await l.boundingBox())!; return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } }

async function boton(page: Page, pestana: string, id: string) {
  await page.getByRole('tablist', { name: 'La cinta' }).getByRole('tab', { name: pestana, exact: true }).click()
  await page.locator(`[data-boton="${id}"]`).click()
}

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`las ventanas como ERP10 a ${ancho} × ${alto}: abrir, apilar, mover, cambiar el tamaño, minimizar, maximizar y cerrar`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Las ventanas son del marco de ordenador; en el móvil, el de hoy')
    test.setTimeout(240_000)
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))
    await page.setViewportSize({ width: ancho, height: alto })
    await entrarComo(page, NUCLEO.email)
    await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
    await expect(page.locator('.k-nucleo')).toBeVisible({ timeout: 30_000 })
    await page.evaluate(() => { window.sessionStorage.removeItem('folvy.conta.nucleo.pestanas'); window.sessionStorage.removeItem('folvy.conta.nucleo.ventanas') })
    await page.getByRole('button', { name: /Cambiar de empresa o de ejercicio/ }).click()
    await page.getByRole('group', { name: 'Empresa y ejercicio' }).getByRole('button', { name: new RegExp(`^${GESTORIA}`) }).click()
    await expect(page.getByRole('button', { name: new RegExp(`^${GESTORIA}`) })).toBeVisible({ timeout: 30_000 })
    await abierta(page, 'Inicio')

    // ── 0 · El escritorio sin ventanas (Inicio minimizada), como la maqueta 19s: el azul de Sumied, el dibujo a dos tintas y
    // el logo grande; una sola franja arriba (con el despacho, sin la banda «Estás gestionando») y la cinta con sus iconos macizos. ──
    await page.locator('.k-ventana[data-activa="si"]').getByRole('button', { name: /^Minimizar / }).click()
    await expect(page.locator('.k-ventana:not([hidden])')).toHaveCount(0)
    await expect(page.locator('.k-fondo .k-fondo-dibujo')).toBeVisible()
    await expect(page.locator('.k-arriba [data-prueba="despacho"]')).toContainText(/^(Despacho|Cuenta): \S/)
    await expect(page.getByText(/^Estás gestionando:/)).toHaveCount(0)
    // Los botones de Asientos, con su icono macizo; lo que aún no está, apagado y con su aviso.
    await page.getByRole('tablist', { name: 'La cinta' }).getByRole('tab', { name: 'Asientos', exact: true }).click()
    await expect(page.locator('[data-boton="recibidas"] .k-macizo')).toBeVisible()
    const asientoIs = page.locator('[data-boton="erp10.asientoIs"]')
    await expect(asientoIs).toBeDisabled()
    await expect(asientoIs).toHaveAttribute('data-aviso', 'Aún no está en Sumied')
    await asientoIs.hover()
    await page.waitForTimeout(600)
    fs.mkdirSync(DIR, { recursive: true })
    await page.screenshot({ path: `${DIR}/escritorio-${ancho}.png` })
    await page.locator('.k-arriba').getByRole('tablist', { name: 'Lo que tienes abierto' }).getByRole('tab').first().click()
    await expect(page.locator('.k-ventana:not([hidden])')).toHaveCount(1)

    // ── 1 · Tres ventanas: Sumas y saldos, Asiento general y, delante, la recibida NUEVA. ──
    await boton(page, 'Listados', 'sumas')
    await abierta(page, 'Sumas y saldos')
    await boton(page, 'Asientos', 'asientos')
    await abierta(page, 'Asiento general')
    await boton(page, 'Asientos', 'recibidas')
    await abierta(page, 'la recibida nueva')
    await expect(page).toHaveURL(/\/conta\/documentos\/nueva/)
    await expect(delante(page).locator('.kp-ventana-titulo h1')).toHaveText(/^Introducción de facturas recibidas/)
    await expect(delante(page).locator('#kf-proveedor')).toHaveValue('')
    // La lista de las abiertas, en la franja de arriba; delante, la activa (la más alta).
    const lista = page.locator('.k-arriba').getByRole('tablist', { name: 'Lo que tienes abierto' })
    await expect(lista.getByRole('tab')).toHaveCount(4)
    const z = await page.locator('.k-ventana:not([hidden])').evaluateAll((vs) => vs.map((v) => [v.getAttribute('data-activa'), Number((v as HTMLElement).style.zIndex)] as const))
    expect(z.length, 'las ventanas que se ven').toBe(4)
    const maxZ = Math.max(...z.map(([, n]) => n))
    expect(z.find(([a]) => a === 'si')?.[1], 'la activa, delante').toBe(maxZ)
    // Las de detrás se ven, pero no se tocan (hasta que se pulsan).
    await expect(page.locator('.k-ventana[data-activa="no"]:not([hidden]) > .k-zona[inert]')).toHaveCount(3)
    await page.waitForTimeout(600)
    fs.mkdirSync(DIR, { recursive: true })
    await page.screenshot({ path: `${DIR}/ventanas-${ancho}.png` })

    // ── 2 · Cambiarle el tamaño por la esquina (primero: recién abierta, la esquina está en la pantalla) y moverla por el título. ──
    const rec = delante(page)
    const antes = await caja(rec)
    const asa = await caja(rec.locator('.k-ventana-asa'))
    const encima = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? `${e.tagName}.${e.className}` : 'fuera de la pantalla' }, [asa.x + 7, asa.y + 7])
    expect(encima, 'lo que hay en la esquina de la ventana').toContain('k-ventana-asa')
    await page.mouse.move(asa.x + 7, asa.y + 7)
    await page.mouse.down()
    await page.mouse.move(asa.x - 93, asa.y - 53, { steps: 6 })
    await page.mouse.up()
    const chica = await caja(rec)
    expect([antes.w - chica.w, antes.h - chica.h], 'cien menos de ancho y sesenta menos de alto').toEqual([100, 60])
    const titulo = await caja(rec.locator('.kp-ventana-titulo'))
    await page.mouse.move(titulo.x + 200, titulo.y + 12)
    await page.mouse.down()
    await page.mouse.move(titulo.x + 260, titulo.y + 52, { steps: 6 })
    await page.mouse.up()
    const menor = await caja(rec)
    expect([menor.x - chica.x, menor.y - chica.y, menor.w, menor.h], 'movida 60 a la derecha y 40 abajo, del mismo tamaño').toEqual([60, 40, chica.w, chica.h])
    await page.waitForTimeout(300)
    await page.screenshot({ path: `${DIR}/ventanas-movida-${ancho}.png` })

    // ── 3 · Minimizar: se va, queda en la lista y viene al frente la de debajo (Asiento general). ──
    await rec.getByRole('button', { name: /^Minimizar / }).click()
    await expect(ventana(page, /^Introducción de facturas recibidas/)).toHaveCount(0)
    await expect(delante(page)).toContainText('Asiento general')
    await expect(lista.locator('[data-minimizada="si"]')).toHaveCount(1)
    // Desde la lista, vuelve donde estaba.
    await lista.getByRole('tab', { name: /recibida/i }).click()
    await expect(delante(page).locator('.kp-ventana-titulo h1')).toHaveText(/^Introducción de facturas recibidas/)
    expect(await caja(delante(page)), 'vuelve donde estaba').toEqual(menor)

    // ── 4 · Maximizar: llena la zona de trabajo; y restaurar. ──
    const zona = await caja(page.locator('.k-panel'))
    await delante(page).getByRole('button', { name: /^Maximizar / }).click()
    expect(await caja(delante(page)), 'maximizada, la zona entera').toEqual(zona)
    await delante(page).getByRole('button', { name: /^Restaurar / }).click()
    expect(await caja(delante(page))).toEqual(menor)

    // ── 5 · Cerrarla: la de debajo, como estaba. ──
    const asiento = ventana(page, /^Asiento general/)
    const asientoAntes = await caja(asiento)
    await delante(page).getByRole('button', { name: /^Cerrar la ventana / }).click()
    await expect(lista.getByRole('tab')).toHaveCount(3)
    await expect(delante(page)).toContainText('Asiento general')
    expect(await caja(asiento), 'la de debajo, donde estaba').toEqual(asientoAntes)

    // ── 6 · Utilidades, con los grupos de ERP10; F, sin recibidas ni emitidas. ──
    await page.getByRole('tablist', { name: 'La cinta' }).getByRole('tab', { name: 'Utilidades', exact: true }).click()
    const util = page.locator('#k-cinta-botones')
    for (const g of ['Gráficas', 'Conciliación', 'Procesos entre contabilidades', 'Generales']) await expect(util.getByRole('group', { name: g })).toBeVisible()
    await expect(util.locator('[data-boton="conciliacion"]')).toBeEnabled()
    for (const id of ['graficas', 'punteo', 'traspasos', 'consolidacion', 'renumerar', 'errores', 'duplicadas', 'cambioSubcuentas', 'bloquear']) {
      await expect(util.locator(`[data-boton="erp10.${id}"]`)).toBeDisabled()
    }
    await page.waitForTimeout(300)
    await page.screenshot({ path: `${DIR}/utilidades-${ancho}.png` })
    await page.getByRole('navigation', { name: 'Módulos' }).getByRole('button', { name: 'Facturación', exact: true }).click()
    await expect(page.locator('#k-cinta-botones .k-boton').first()).toBeVisible()
    await expect(page.locator('#k-cinta-botones [data-boton="recibidas"], #k-cinta-botones [data-boton="emitidas"]')).toHaveCount(0)

    expect(errores, 'errores de la página').toEqual([])
  })
}
