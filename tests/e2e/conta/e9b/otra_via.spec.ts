/// <reference lib="dom" />
// tests/e2e/conta/e9b/otra_via.spec.ts
//
// E9b · paso 3 · «Cobrado por otra vía» (maqueta E9, estado 4, con lo que decidió Julio el 10/12 a las 15:10), a 1366 y
// a 1920:
//   1. sobre el 4 (devuelto, 72,60 €): Sumied propone el movimiento del banco que casa (74,60 €: la cuota y 2,00 € de
//      gastos de devolución), dice lo que hará al guardar —sin emitir, sin Bitrix24— y que no se manda nada al cliente;
//   2. «No es este: elegir otro movimiento»: la lista de los movimientos sin casar, con buscador; se elige y se vuelve;
//   3. «Guardar» (F2): el movimiento es de este cliente (conta_banco_cobro_decidir), el cruce K14 se hace en ese momento
//      con el motor de verdad y los recibos los rehace la base sola al confirmarlo (E9f); arriba, la frase
//      con lo que dejó la base; el recibo queda bien del todo (Julio, 10/12, 16:47): pagado, con lo cobrado (74,60 €),
//      su importe (72,60 €), el recargo pagado (2,00 €), las cifras de arriba y el cobro en el seguimiento;
//   4. el 3, sin propuestas (F7): se abre eligiendo; el sin ficha no se puede.
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad. Lo que se lee y lo que se escribe se simula
// (siembra.ts): staging no recibe nada. Todo inventado (T11).

import { mkdirSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { elMarco } from '../empresa'
import { rest } from '../api'
import { alMesPasadoSiAcabaDeEmpezar, MOV_4, MOV_OTRO, simular } from './siembra'
import { encender } from '../d5/comun'

const DIR = 'docs/conta/capturas/e9b'

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`«Cobrado por otra vía» a ${ancho}: la propuesta del banco, elegir otro y guardar`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Recibos y cobros, en el ordenador')
    test.setTimeout(120_000)
    await page.setViewportSize({ width: ancho, height: alto })
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))
    const s = await entrarComo(page, CUENTA_A.email)
    const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
    const Q = r.datos?.[0]?.id
    if (!Q) throw new Error(`La cuenta de prueba A no tiene empresa (HTTP ${r.status}).`)
    await alMesPasadoSiAcabaDeEmpezar(page)
    const sim = await simular(page, Q)
    await encender(page, ['conta_nucleo'])

    await page.goto(`/conta/ventas/recibos-y-cobros?empresa=${Q}`, { timeout: 30_000 })
    await expect(elMarco(page)).toBeVisible({ timeout: 40_000 })
    const pantalla = page.locator('[data-pantalla="recibos-y-cobros"]')
    await expect(pantalla).toHaveAttribute('data-cargada', 'si', { timeout: 40_000 })
    const cifra = (t: string) => pantalla.locator('.cif').filter({ hasText: t })
    await cifra('Devuelto: te deben').click()
    const dev = pantalla.getByRole('table', { name: 'Recibos devueltos' })
    const mes = sim.mes
    const panel = pantalla.getByLabel('El recibo elegido')
    const otra = pantalla.getByRole('dialog', { name: 'Cobrado por otra vía' })

    // 1. El 4: la propuesta del banco.
    await dev.locator(`tr[data-recibo="${mes}/0004"]`).click()
    await panel.getByRole('button', { name: 'Cobrado por otra vía' }).click()
    await expect(otra.getByRole('heading', { name: 'Cobrado por otra vía · Persona Inventada Dos' })).toBeVisible()
    await expect(otra).toContainText('Debe 74,60 €')
    await expect(otra.getByRole('heading', { name: 'Sumied lo ha encontrado en el banco' })).toBeVisible()
    const propuesta = otra.locator(`[data-mov="${MOV_4}"]`)
    await expect(propuesta).toContainText(/\d\d\/\d\d\/\d{4} · 74,60 €/)
    // El concepto y el banco llegan con la segunda lectura (bank_movement): se espera a verlos.
    await expect(propuesta).toContainText(`Banco de Prueba · TRANSFERENCIA, PERSONA INVENTADA DOS, REC ${mes}/0004`)
    await expect(propuesta).toContainText('Trae justo lo que debe')
    await expect(propuesta).toContainText('Gastos de devolución: 2,00 €')
    await expect(otra).toContainText('No es este: elegir otro movimiento')
    await expect(otra).not.toContainText('Bizum, tarjeta o efectivo')
    const hara = otra.locator('ul.hara li')
    await expect(hara).toHaveCount(3)
    await expect(hara.nth(0)).toHaveText(new RegExp(`^Da el recibo ${mes}/0004 por cobrado el \\d\\d/\\d\\d por transferencia\\.$`))
    await expect(hara.nth(1)).toHaveText(/^Apunta el cobro para facturar: la factura sale en el siguiente «Emitir lo nuevo» de «Facturar el mes», con fecha \d\d\/\d\d\/\d{4} por 74,60 €: el recibo \(72,60 €\) y los gastos de devolución \(2,00 €\)\.$/)
    await expect(hara.nth(2)).toHaveText('Para los avisos: ya no se le reclama.')
    await expect(otra).not.toContainText('Bitrix24')
    await expect(otra).toContainText('No se manda nada al cliente.')
    await expect(otra.getByRole('button', { name: 'Guardar F2' })).toBeEnabled()
    // El diálogo cabe entero en la pantalla.
    const caja = await otra.boundingBox()
    expect(caja!.y, 'el diálogo, dentro de la pantalla').toBeGreaterThanOrEqual(0)
    expect(caja!.y + caja!.height, 'el diálogo, dentro de la pantalla').toBeLessThanOrEqual(alto)
    mkdirSync(DIR, { recursive: true })
    await page.screenshot({ path: `${DIR}/8_cobrado_otra_via-${ancho}.png` })
    if (ancho === 1366) console.log(`── E9b · árbol de 8_cobrado_otra_via-1366 ──\n${await page.locator('body').ariaSnapshot()}\n── fin ──`)

    // 2. Elegir otro: la lista de los sin casar, con buscador.
    await otra.getByRole('button', { name: 'No es este: elegir otro movimiento' }).click()
    const lista = otra.getByRole('listbox', { name: 'Movimientos del banco sin casar' })
    await expect(lista.getByRole('option')).toHaveCount(2)
    await expect(otra.getByRole('button', { name: 'Guardar F2' })).toBeDisabled()
    await page.screenshot({ path: `${DIR}/9_elegir_otro-${ancho}.png` })
    await otra.getByLabel('Buscar un movimiento').fill('120')
    await expect(lista.getByRole('option')).toHaveCount(1)
    await lista.getByRole('option').click()
    await expect(otra.getByRole('heading', { name: 'El movimiento del banco que has elegido' })).toBeVisible()
    await expect(otra.locator(`[data-mov="${MOV_OTRO}"]`)).toContainText('120,00 €')
    await expect(hara.nth(1)).toContainText('el recibo (72,60 €), los gastos de devolución (2,00 €) y 45,40 € más como cobro del mes')
    // Y vuelve al de Sumied.
    await otra.getByRole('button', { name: 'No es este: elegir otro movimiento' }).click()
    await otra.getByLabel('Buscar un movimiento').fill('74,60')
    await lista.getByRole('option').click()
    await expect(otra.locator(`[data-mov="${MOV_4}"]`)).toBeVisible()

    // 3. Guardar con F2: decide, cruza en ese momento y dice lo que dejó la base.
    await page.keyboard.press('F2')
    await expect(otra).toBeHidden()
    const hecho = pantalla.locator('[data-hecho]')
    await expect(hecho).toContainText(new RegExp(`${mes}/0004 · Persona Inventada Dos: cobrado el \\d\\d/\\d\\d por transferencia, 74,60 € \\(recibo 72,60 € \\+ 2,00 € de gastos de devolución\\)\\. La factura sale en el siguiente «Emitir lo nuevo»\\. Los avisos se paran\\.`))
    expect(sim.escritos.find((e) => e.f === 'conta_banco_cobro_decidir')?.args).toEqual({ p_movement: MOV_4, p_party: '00000000-0000-4000-8000-0000000e9c04', p_ninguno: false, p_quien_nombre: null })
    const guardado = sim.escritos.find((e) => e.f === 'conta_banco_cobros_guardar')?.args.p_filas as { movement_id: string; estado: string; recargo: number; cobro: number; recibos: { gc_id: string }[] }[]
    expect(guardado.find((x) => x.movement_id === MOV_4), 'el motor K14, con la decisión: la cuota y 2,00 € de recargo')
      .toMatchObject({ estado: 'casado', recargo: 2, cobro: 0, recibos: [{ gc_id: 'PM-E9B-4', importe: 72.6 }] })
    // E9f · Los recibos los rehace la base sola al confirmar el cruce (sus disparadores): la pantalla ya no los pide.
    const orden = sim.escritos.map((e) => e.f)
    expect(orden.indexOf('rehace la base'), 'la base rehace al guardar el cruce').toBeGreaterThan(orden.indexOf('conta_banco_cobros_guardar'))
    expect(orden, 'la pantalla no llama a rehacer: lo hace la base').not.toContain('conta_recibos_control_rehacer')
    // Ya no está en «Solo devueltos» y deja de contar en «te deben» (532,40 − 72,60).
    await expect(dev.locator(`tr[data-recibo="${mes}/0004"]`)).toHaveCount(0)
    await expect(cifra('Devuelto: te deben')).toContainText('459,80 €')
    await expect(cifra('Devuelto: te deben')).toContainText('3 recibos')
    // En la lista del mes, pagado.
    await cifra('Se tenía que cobrar').click()
    const delMes = pantalla.getByRole('table', { name: 'Recibos del mes' })
    await delMes.locator(`tr[data-recibo="${mes}/0004"]`).click()
    await expect(delMes.locator(`tr[data-recibo="${mes}/0004"]`)).toContainText(/Pagado \d\d\/\d\d/)
    await expect(delMes.locator(`tr[data-recibo="${mes}/0004"]`)).toContainText('Por facturar')
    await expect(panel.getByRole('button', { name: 'Cobrado por otra vía' })).toHaveAttribute('aria-disabled', 'true')
    // Y todo cuadra con «pagado» (o está pagado o no lo está): importe 72,60, cobrado 74,60 (la cuota y su recargo), nada
    // que deber; el recargo, pagado; lo cobrado arriba (278,30 + 74,60, un recibo más); el cobro, en el seguimiento.
    const celdas = delMes.locator(`tr[data-recibo="${mes}/0004"] td`)
    await expect(celdas.nth(4)).toHaveText('72,60')
    await expect(celdas.nth(5)).toHaveText('74,60')
    await expect(celdas.nth(6)).toHaveText('0,00')
    const loQueSeCobra = panel.getByRole('table', { name: 'Lo que se cobra' })
    await expect(loQueSeCobra.locator('tbody tr')).toHaveCount(1)
    await expect(loQueSeCobra.locator('tbody tr').first()).toContainText('GESTORIA MENSUAL72,60Pagado')
    await expect(loQueSeCobra.locator('tfoot tr').nth(0)).toHaveText('Total del recibo72,60')
    await expect(loQueSeCobra.locator('tfoot tr').nth(1)).toHaveText('Recargo por devolución2,00Pagado')
    await expect(cifra('Cobrado y facturado')).toContainText('352,90 €')
    await expect(cifra('Cobrado y facturado')).toContainText('3 recibos')
    await expect(cifra('Se tenía que cobrar')).toContainText('855,47 €')
    const seg = pantalla.getByRole('list', { name: 'Lo que le ha pasado al recibo' })
    await expect(seg.locator('li').filter({ hasText: 'Cobrado por transferencia' })).toContainText('74,60 € · paga lo devuelto y 2,00 € de gastos de devolución')
    await expect(seg.locator('li').filter({ hasText: /^\d\d\/\d\dPagado/ })).toHaveCount(0)
    await page.screenshot({ path: `${DIR}/10_cobrado_hecho-${ancho}.png` })

    // 4. El 3, sin propuestas, con F7: se abre eligiendo. El sin ficha, no.
    await delMes.locator(`tr[data-recibo="${mes}/0003"]`).click()
    await page.keyboard.press('F7')
    await expect(otra.getByRole('heading', { name: 'Sumied no ha encontrado en el banco un movimiento que case: elige el movimiento' })).toBeVisible()
    await expect(otra.getByRole('listbox', { name: 'Movimientos del banco sin casar' }).getByRole('option')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(otra).toBeHidden()
    await delMes.locator(`tr[data-recibo="${mes}/0008"]`).click()
    await expect(panel.getByRole('button', { name: 'Cobrado por otra vía' })).toHaveAttribute('title', 'Antes hay que atar el pagador a su cliente')

    expect(errores, 'errores de la página').toEqual([])
  })
}
