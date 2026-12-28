/// <reference lib="dom" />
// tests/e2e/conta/e9b/cobrado_sin_factura.spec.ts
//
// CSF2 (24/12) · «Recibos y cobros» › «Cobrado sin factura»: lo cobrado que no está en ninguna factura, con su porqué. A 1366 y a 1920:
//   1. arriba, el aviso con cuántos y cuánto; «Verlos» y el botón de la barra abren la misma lista;
//   2. todas las filas, su suma es la cifra del aviso y la del diálogo; la factura que puede ser la suya, dicha;
//   3. «Prepararla» lleva a «Facturar el mes» de ese cobro;
//   4. sin nada pendiente no hay aviso y el diálogo lo dice; si no se puede mirar, la pantalla lo dice.
// Lo que se lee se simula (siembra.ts y aquí): staging no recibe nada. Todo inventado (T11).

import { mkdirSync } from 'node:fs'
import { test, expect, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { rest } from '../api'
import { simular } from './siembra'
import { encender } from '../d5/comun'
import { elMarco } from '../empresa'

const DIR = 'docs/conta/capturas/e9b'
const json = (r: Route, cuerpo: unknown, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(cuerpo) })
const fila = (clave: string, via: string, fecha: string, cent: number, nombre: string | null, concepto: string, motivo: string, puede_ser: string | null = null) =>
  ({ clave, via, fecha, cent, party_id: null, nombre, concepto, motivo, puede_ser })
const FILAS = [
  fila('PM-INV-1', 'GoCardless', '2026-11-05', 6050, 'Persona Inventada Uno', 'Cuota', 'Le falta la dirección en su ficha.'),
  fila('mov:1', 'Banco', '2026-12-02', 18150, 'Empresa Inventada Dos, S.L.', 'TRANSFER INMEDIATA', 'Aún no se ha preparado su factura.', '2099/1/12'),
  fila('tpvdia:2', 'Tarjeta', '2026-12-09', 2541, null, 'WEB000 INVENTADO', 'Pago con tarjeta: el banco no dice quién pagó.'),
]

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`«Cobrado sin factura» a ${ancho}: el aviso, la lista y dónde se prepara`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Recibos y cobros, en el ordenador')
    test.setTimeout(120_000)
    await page.setViewportSize({ width: ancho, height: alto })
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))
    const s = await entrarComo(page, CUENTA_A.email)
    const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
    const Q = r.datos?.[0]?.id
    if (!Q) throw new Error(`La cuenta de prueba A no tiene empresa (HTTP ${r.status}).`)
    await simular(page, Q)
    let filas = FILAS
    let falla = false
    await page.route(/\/rest\/v1\/rpc\/conta_cobrado_sin_factura/, (q) => (falla ? json(q, { message: 'La base no contesta' }, 400)
      : json(q, { aplica: true, desde: '2026-11-01', cobros: filas.length, cent: filas.reduce((t, f) => t + f.cent, 0), filas })))
    await encender(page, ['conta_nucleo'])

    await page.goto(`/conta/ventas/recibos-y-cobros?empresa=${Q}&aspecto=nuevo`, { timeout: 30_000 })
    await expect(elMarco(page)).toBeVisible({ timeout: 40_000 })
    const pantalla = page.locator('[data-pantalla="recibos-y-cobros"]')
    await expect(pantalla).toHaveAttribute('data-cargada', 'si', { timeout: 40_000 })

    // 1. El aviso y sus dos puertas.
    const aviso = pantalla.locator('[data-sin-factura-aviso]')
    await expect(aviso).toContainText('3 cobros sin factura: 267,41 €')
    await aviso.getByRole('button', { name: 'Verlos' }).click()
    const dlg = pantalla.getByRole('dialog', { name: 'Cobrado sin factura' })
    await expect(dlg).toBeVisible()
    await dlg.getByRole('button', { name: 'Cerrar' }).click()
    await expect(dlg).toHaveCount(0)
    await pantalla.getByRole('button', { name: 'Cobrado sin factura' }).click()

    // 2. La lista entera, y la misma cifra.
    await expect(dlg.locator('[data-sin-factura-total]')).toHaveText('3 cobros sin factura: 267,41 €')
    await expect(dlg).toContainText('Banco: 1 · 181,50 €; GoCardless: 1 · 60,50 €; Tarjeta: 1 · 25,41 €.')
    await expect(dlg.locator('tbody tr')).toHaveCount(3)
    await expect(dlg.locator('tr[data-cobro="mov:1"]')).toContainText('Mira antes la 2099/1/12: puede ser la suya.')
    await expect(dlg.locator('tr[data-cobro="tpvdia:2"]')).toContainText('WEB000 INVENTADO')
    const caja = await dlg.boundingBox()
    expect(caja!.x, 'el diálogo, dentro de la pantalla').toBeGreaterThanOrEqual(0)
    expect(caja!.y + caja!.height, 'el diálogo, dentro de la pantalla').toBeLessThanOrEqual(alto)
    mkdirSync(DIR, { recursive: true })
    await page.screenshot({ path: `${DIR}/16_cobrado_sin_factura-${ancho}.png` })

    // 3. Dónde se prepara: el mes de ese cobro.
    await expect(dlg.locator('tr[data-cobro="PM-INV-1"]').getByRole('link', { name: 'Prepararla' })).toHaveAttribute('href', new RegExp(`empresa=${Q}&mes=2026-11`))
    await dlg.getByRole('button', { name: 'Cerrar' }).click()

    // 4. Todo con su factura; y si no se puede mirar, se dice.
    filas = []
    await pantalla.getByRole('button', { name: 'Actualizar' }).click()
    await expect(aviso).toHaveCount(0)
    await pantalla.getByRole('button', { name: 'Cobrado sin factura' }).click()
    await expect(dlg.locator('[data-sin-factura-total]')).toHaveText('Todo tiene su factura')
    await dlg.getByRole('button', { name: 'Cerrar' }).click()
    falla = true
    await pantalla.getByRole('button', { name: 'Actualizar' }).click()
    await expect(aviso).toContainText('No se pudo mirar lo cobrado sin factura')
    expect(errores, 'errores de la página').toEqual([])
  })
}
