/// <reference lib="dom" />
// tests/e2e/conta/e9b/recibos.spec.ts
//
// E9b · paso 1 · Facturación › «Recibos y cobros» (maqueta E9, estados 1 y 2), a 1366 y a 1920:
//   1. la lista del mes: las cinco cifras, la lectura de GoCardless con su hora, los recibos con su número, el pagador sin
//      ficha y el anulado (no se esconde ninguna fila);
//   2. el recibo elegido: «Es un recibo, no una factura», sus líneas y su recargo, y su cobro y seguimiento;
//   3. «Devuelto: te deben» pone «Solo devueltos»: las columnas de impagados, dónde va cada uno y el aviso de «Reclamar solo
//      está apagado» y del TPV;
//   4. las operaciones salen en su sitio, apagadas (llegan en los pasos 2 a 4).
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad. Lo que se lee se simula (siembra.ts). Todo
// inventado (T11). Nada se escribe.

import { mkdirSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { rest } from '../api'
import { simular } from './siembra'

const DIR = 'docs/conta/capturas/e9b'

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`«Recibos y cobros» a ${ancho}: la lista, el recibo elegido y «Solo devueltos»`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Recibos y cobros, en el ordenador')
    test.setTimeout(150_000)
    await page.setViewportSize({ width: ancho, height: alto })
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))
    const s = await entrarComo(page, CUENTA_A.email)
    const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
    const Q = r.datos?.[0]?.id
    if (!Q) throw new Error(`La cuenta de prueba A no tiene empresa (HTTP ${r.status}).`)
    await simular(page, Q)

    // 1. La lista del mes.
    await page.goto(`/conta/ventas/recibos-y-cobros?empresa=${Q}`, { timeout: 30_000 })
    const pantalla = page.locator('[data-pantalla="recibos-y-cobros"]')
    await expect(pantalla).toHaveAttribute('data-cargada', 'si', { timeout: 40_000 })
    await expect(pantalla.getByRole('heading', { name: 'Recibos y cobros', exact: true })).toBeVisible()
    // La siembra lee a las 02:00 UTC: 03:00 en invierno, 04:00 en verano.
    await expect(pantalla.locator('[data-leido]')).toContainText(/GoCardless leído hoy a las 0[34]:00 · banco Banco de Prueba hasta el/)
    const cifra = (t: string) => pantalla.locator('.cif').filter({ hasText: t })
    await expect(cifra('Se tenía que cobrar')).toContainText('855,47 €')
    await expect(cifra('Se tenía que cobrar')).toContainText('7 recibos · 7 clientes')
    await expect(cifra('Cobrado y facturado')).toContainText('278,30 €')
    await expect(cifra('Cobrado y facturado')).toContainText('2 recibos · 1 con su factura')
    await expect(cifra('En curso')).toContainText('44,77 €')
    await expect(cifra('Devuelto: te deben')).toContainText('532,40 €')
    await expect(cifra('Devuelto: te deben')).toContainText('4 recibos · sin pagar por ninguna vía')
    await expect(cifra('Recuperado este mes')).toContainText('0,00 €')
    const lista = pantalla.getByRole('table', { name: 'Recibos del mes' })
    await expect(lista.locator('tbody tr')).toHaveCount(8)
    const mes = (await pantalla.locator('tbody tr').first().getAttribute('data-recibo'))!.slice(0, 7)
    await expect(lista.locator(`tr[data-recibo="${mes}/0001"]`)).toContainText('2026/1/9001')
    await expect(lista.locator(`tr[data-recibo="${mes}/0003"]`)).toContainText('Al cobrarse')
    await expect(lista.locator(`tr[data-recibo="${mes}/0007"]`)).toContainText('Anulado')
    await expect(lista.locator(`tr[data-recibo="${mes}/0008"]`)).toContainText('Sin ficha · atar a su cliente')

    // A19c: el recibo con solo cuotas anuladas, «Anulado» con su motivo y sus líneas «Anulada», sin cifras.
    await lista.locator(`tr[data-recibo="${mes}/0007"]`).click()
    const panel7 = pantalla.getByLabel('El recibo elegido')
    await expect(panel7.getByRole('table', { name: 'Lo que se cobra' })).toContainText('Anulada')
    await expect(panel7).toContainText('anuladas en GoCardless (canceladas antes de cobrarse): no es deuda')
    await expect(panel7.getByRole('table', { name: 'Lo que se cobra' }).locator('tfoot')).toContainText('0,00')

    // 2. El recibo elegido.
    await lista.locator(`tr[data-recibo="${mes}/0003"]`).click()
    const panel = pantalla.getByLabel('El recibo elegido')
    await expect(panel).toContainText('Es un recibo, no una factura: la factura se emite sola cuando entra el cobro')
    await expect(panel.getByRole('table', { name: 'Lo que se cobra' })).toContainText('CONTASIMPLE SOFTWARE')
    await expect(panel.getByRole('table', { name: 'Lo que se cobra' })).toContainText('278,30')
    await expect(panel).toContainText('Recargo por devolución (se cobra al pagar)')
    await expect(panel).toContainText('282,30 €')
    await expect(panel).toContainText('Aviso 2 de 3')
    await expect(panel.getByRole('list', { name: 'Lo que le ha pasado al recibo' })).toContainText('Aviso 2 enviado')
    await page.keyboard.press('ArrowDown')
    await expect(lista.locator(`tr[data-recibo="${mes}/0004"]`)).toHaveAttribute('aria-selected', 'true')
    mkdirSync(DIR, { recursive: true })
    await page.screenshot({ path: `${DIR}/1_recibos-${ancho}.png` })

    // 4. Las operaciones, en su sitio y apagadas.
    for (const op of ['Cobrado por otra vía', 'Reclamar ahora', 'Dice que ha pagado', 'Pausar los avisos', 'Incobrable o baja']) {
      await expect(panel.getByRole('button', { name: op })).toHaveAttribute('aria-disabled', 'true')
    }

    // 3. «Devuelto: te deben» → «Solo devueltos».
    await cifra('Devuelto: te deben').click()
    await expect(pantalla.getByRole('heading', { name: 'Recibos y cobros · Impagados' })).toBeVisible()
    await expect(pantalla.getByRole('switch', { name: 'Solo devueltos' })).toHaveAttribute('aria-checked', 'true')
    await expect(pantalla.getByRole('status')).toContainText('Reclamar solo está apagado')
    await expect(pantalla.getByRole('status')).toContainText('Falta el TPV de Redsys')
    const dev = pantalla.getByRole('table', { name: 'Recibos devueltos' })
    await expect(dev.locator('thead')).toContainText('Por qué se devolvió')
    await expect(dev.locator('tbody tr')).toHaveCount(4)
    await expect(dev.locator(`tr[data-recibo="${mes}/0003"]`)).toContainText('El banco lo ha devuelto')
    await expect(dev.locator(`tr[data-recibo="${mes}/0003"]`)).toContainText('Aviso 2 de 3')
    await expect(dev.locator(`tr[data-recibo="${mes}/0004"]`)).toContainText('Dice que ha pagado')
    await expect(dev.locator(`tr[data-recibo="${mes}/0005"]`)).toContainText('Lo decide QBO')
    await expect(dev.locator(`tr[data-recibo="${mes}/0008"]`)).toContainText('No se reclama hasta atar el pagador a su cliente')
    await dev.locator(`tr[data-recibo="${mes}/0003"]`).click()
    await page.screenshot({ path: `${DIR}/2_impagados-${ancho}.png` })

    expect(errores, 'errores de la página').toEqual([])
  })
}
