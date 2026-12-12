/// <reference lib="dom" />
// tests/e2e/conta/f3/lo-cobrado.spec.ts
//
// F3 · PR 1 · «Facturar el mes» en 3 pasos con «Facturar con Sumied» encendido, a 1366×768 y a 1456×816: el marco 1-2-3 con su
// cifra debajo, el paso 1 «Lo cobrado» (la fila de GoCardless y el total, que cuadran), «Leído hoy a las…», el panel de una
// cifra (su suma es la cifra) y el apartado con su «Deshacer». Cabe sin desplazar la página.
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad; lo que la pantalla lee se simula con los datos
// inventados de la e2e del R23 (tests/e2e/conta/r23i/facturarMes.ts): cinco cobros de noviembre mandados a las facturas
// (121,00 · 60,50 · 60,50 · 145,20 · 242,00). Aquí, además: el primero ya está en una factura emitida y el de 242,00 «no es de un
// cliente» (una corrección de su línea). Nada de datos reales (T11).
import { mkdirSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { CUENTA_A, entrarComo, type Sesion } from '../sesion'
import { rest } from '../api'
import { json, objeto, simularFacturarMes, type Fila } from '../r23i/facturarMes'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const DIR = 'docs/conta/capturas/f3'
const MES = '2026-11'

async function empresa(s: Sesion): Promise<string> {
  const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
  const id = (r.datos ?? [])[0]?.id
  if (!id) throw new Error(`La cuenta de prueba A no tiene empresas (HTTP ${r.status}).`)
  return id
}

async function simularPaso1(page: Page) {
  const deshechas: Fila[] = []
  let deshecha = false
  await page.route(/\/rest\/v1\/conta_gc_cobro_factura\?/, (r) => json(r, [{ gc_id: 'PM1' }]))
  // Leído esta madrugada: la hora sale en hora de Madrid.
  const leido = new Date(); leido.setUTCHours(3, 19, 0, 0)
  await page.route(/\/rest\/v1\/conta_cobro_gocardless\?/, (r) => json(r, [{ ultima_lectura_at: leido.toISOString() }]))
  await page.route(/\/rest\/v1\/conta_factura_correccion\?/, (r) => json(r, deshecha ? [] : [{ cliente: 104, serie: '1', clave: 'PM5', tipo: 'no_se_factura',
    datos: { motivo: 'no_es_cliente', frase: 'Traspaso entre cuentas propias' }, quien: 'Usuario Ejemplo', at: '2026-11-20T16:20:00Z', deshecho_at: null }]))
  await page.route(/\/rest\/v1\/rpc\/conta_factura_correccion_deshacer/, (r) => { deshechas.push((r.request().postDataJSON() ?? {}) as Fila); deshecha = true; return objeto(r, { frase: 'Deshecha: vuelve a contar como cobrado.' }) })
  return { deshechas }
}

for (const tam of [{ width: 1366, height: 768 }, { width: 1456, height: 816 }] as const) {
  test(`F3 · «Lo cobrado» a ${tam.width}: el marco de 3 pasos, la tabla que cuadra, el panel de una cifra y el apartado`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Facturar el mes, en el ordenador')
    test.setTimeout(150_000)
    await page.setViewportSize(tam)
    const errores: string[] = []
    page.on('pageerror', (x) => errores.push(x.message))
    const s = await entrarComo(page, CUENTA_A.email)
    const Q = await empresa(s)
    await simularFacturarMes(page, Q)
    const sim = await simularPaso1(page)
    await page.goto(`/conta/ventas/clientes-y-cuotas/facturar?empresa=${Q}&mes=${MES}`, { timeout: 30_000 })
    const f3 = page.locator('[data-prueba="f3"]')
    await expect(f3.getByRole('heading', { level: 1, name: 'Facturar noviembre' })).toBeVisible({ timeout: 40_000 })

    // El marco: 1-2-3 con su cifra. Sin «Preparar el mes» y sin los cinco pasos de antes.
    await expect(f3.locator('[data-prueba="f3-paso-1"]')).toContainText('Lo cobrado')
    await expect(f3.locator('[data-prueba="f3-paso-1"]')).toContainText('387,20 €')
    await expect(f3.locator('[data-prueba="f3-paso-2"]')).toContainText('Nada por decidir')
    await expect(f3.locator('[data-prueba="f3-paso-3"]')).toContainText('Revisar y emitir')
    await expect(page.getByRole('button', { name: 'Preparar el mes' })).toHaveCount(0)
    await expect(page.locator('[data-prueba="paso-visible"]')).toHaveCount(0)
    await expect(f3.locator('[data-prueba="leido"]')).toContainText('Leído hoy a las 04:19')

    // La tabla: GoCardless y el total, y cuadran. 121,00 facturado; 60,50 + 60,50 + 145,20 listos; 242,00 apartado.
    const gc = f3.locator('[data-prueba="fila-via"][data-via="GoCardless"]')
    await expect(gc.locator('[data-prueba="cifra-cobrado"]')).toContainText('387,20 €')
    await expect(gc.locator('[data-prueba="cifra-facturado"]')).toContainText('121,00 €')
    await expect(gc.locator('[data-prueba="cifra-listo"]')).toContainText('266,20 €')
    await expect(gc.locator('[data-prueba="cifra-falta"]')).toContainText('0,00 €')
    await expect(gc.locator('[data-prueba="cuadra"]')).toHaveText('✓ Cuadra')
    await expect(f3.locator('[data-prueba="fila-via"][data-via="Total"] [data-prueba="cuadra"]')).toBeVisible()
    await expect(f3.locator('[data-prueba="resumen-cobrado"]')).toHaveText('387,20 €')
    await expect(f3.locator('[data-prueba="aviso-cuadra"]')).toBeVisible()
    await expect(f3.locator('[data-prueba="decidir"]')).toHaveText('Ir a revisar y emitir')
    // Cabe sin desplazar la página.
    // Lo que mide: el fondo de la pantalla (el botón azul incluido) dentro de la ventana, sin desplazar. Si no, dice cuánto sobra.
    const medida = await page.evaluate(() => ({ fondo: Math.ceil(document.querySelector('[data-prueba="f3"]')!.getBoundingClientRect().bottom), alto: window.innerHeight,
      boton: Math.ceil(document.querySelector('[data-prueba="decidir"]')!.getBoundingClientRect().bottom), scroll: document.documentElement.scrollHeight }))
    expect(medida.boton, `El botón acaba en ${medida.boton} px y la ventana mide ${medida.alto} (pantalla hasta ${medida.fondo}, documento ${medida.scroll})`).toBeLessThanOrEqual(medida.alto)
    expect(medida.fondo, `La pantalla acaba en ${medida.fondo} px y la ventana mide ${medida.alto} (documento ${medida.scroll})`).toBeLessThanOrEqual(medida.alto + 1)
    mkdirSync(DIR, { recursive: true })
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: `${DIR}/lo_cobrado_${tam.width}.png` })

    // El panel de «Listo para emitir»: sus tres cobros, que suman la cifra.
    await gc.locator('[data-prueba="cifra-listo"]').click()
    const panel = page.locator('[data-prueba="panel-cifra"]')
    await expect(panel.getByRole('heading', { name: 'Listo para emitir' })).toBeVisible()
    await expect(panel.locator('[data-prueba="panel-cobro"]')).toHaveCount(3)
    await expect(panel.locator('[data-prueba="panel-total"]')).toHaveText('266,20 €')
    await expect(panel.locator('[data-prueba="panel-suma"]')).toHaveText('266,20 €')
    await page.screenshot({ path: `${DIR}/panel_cifra_${tam.width}.png` })
    await panel.locator('[data-prueba="cerrar-panel"]').click()
    await expect(panel).toHaveCount(0)

    // El apartado: 1 movimiento de 242,00 €, y «Deshacer» usa la corrección de siempre.
    await expect(f3.locator('[data-prueba="apartado"]')).toContainText('Apartado: 1 movimiento, 242,00 €, no es de un cliente')
    await f3.locator('[data-prueba="ver-apartado"]').click()
    const ap = page.locator('[data-prueba="panel-apartado"]')
    await expect(ap.locator('[data-prueba="apartado-fila"]')).toHaveCount(1)
    await page.screenshot({ path: `${DIR}/apartado_${tam.width}.png` })
    await ap.locator('[data-prueba="deshacer"]').click()
    await expect.poll(() => sim.deshechas.length).toBe(1)
    expect(sim.deshechas[0]).toMatchObject({ p_clave: 'PM5', p_cliente: 104, p_tipo: 'no_se_factura', p_serie: '1' })
    // Deshecho, vuelve a contar: 629,20 € cobrados y 242,00 € más en «Listo para emitir» (su línea ya está en las facturas).
    await expect(page.locator('[data-prueba="frase-deshacer"]').or(gc.locator('[data-prueba="cifra-cobrado"]'))).toContainText(/Deshecha|629,20 €/)
    if (await ap.isVisible()) await ap.locator('[data-prueba="cerrar-panel"]').click()
    await expect(gc.locator('[data-prueba="cifra-cobrado"]')).toContainText('629,20 €')

    // El paso 3: dentro del marco, lo de hoy (revisar, emitir y comprobar).
    await f3.locator('[data-prueba="f3-paso-3"]').click()
    await expect(f3.locator('[data-prueba="f3-cuerpo-3"] [data-prueba="paso-3"]')).toBeVisible()
    await expect(f3.locator('[data-prueba="f3-cuerpo-3"] [data-prueba="paso-1"]')).toHaveCount(0)
    expect(errores).toEqual([])
  })
}
