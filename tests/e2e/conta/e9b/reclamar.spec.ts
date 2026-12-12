/// <reference lib="dom" />
// tests/e2e/conta/e9b/reclamar.spec.ts
//
// E9b · paso 4 · «Reclamar ahora» (maqueta E9, estado 3), a 1366 y a 1920, con el envío de avisos APAGADO (de serie):
//   1. sobre el 3 (devuelto, Aviso 2 de 3, correo en su ficha): el diálogo con los datos de transferencia (el IBAN de la
//      empresa y el concepto «REC <recibo>»), el enlace de tarjeta en gris (falta el TPV), por dónde (correo marcado;
//      WhatsApp en gris: su ficha no tiene móvil), «Cuenta como el aviso 3 de 3» y la vista previa del correo;
//   2. «Enviar el aviso»: dice en el diálogo que NO ha salido y por qué («Reclamar solo» apagado), y no llama a nada que
//      escriba ni a ninguna función del servidor: ningún mensaje sale a nadie;
//   3. F8 lo abre; Escape lo cierra; sobre el 4 («dice que ha pagado») está apagado con su porqué.
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad. Lo que se lee se simula (siembra.ts): todo
// inventado (T11), IBAN del banco 9999.

import { mkdirSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { rest } from '../api'
import { DESPACHO, simular } from './siembra'
import { encender } from '../d5/comun'

const DIR = 'docs/conta/capturas/e9b'

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`«Reclamar ahora» a ${ancho}: la vista previa y Enviar con el envío apagado no manda nada`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Recibos y cobros, en el ordenador')
    test.setTimeout(120_000)
    await page.setViewportSize({ width: ancho, height: alto })
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))
    const s = await entrarComo(page, CUENTA_A.email)
    const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
    const Q = r.datos?.[0]?.id
    if (!Q) throw new Error(`La cuenta de prueba A no tiene empresa (HTTP ${r.status}).`)
    const sim = await simular(page, Q)
    await encender(page, ['conta_nucleo'])

    await page.goto(`/conta/ventas/recibos-y-cobros?empresa=${Q}&aspecto=nuevo`, { timeout: 30_000 })
    await expect(page.locator('.k-nucleo')).toBeVisible({ timeout: 40_000 })
    const pantalla = page.locator('[data-pantalla="recibos-y-cobros"]')
    await expect(pantalla).toHaveAttribute('data-cargada', 'si', { timeout: 40_000 })
    await pantalla.locator('.cif').filter({ hasText: 'Devuelto: te deben' }).click()
    const dev = pantalla.getByRole('table', { name: 'Recibos devueltos' })
    const mes = sim.mes
    const panel = pantalla.getByLabel('El recibo elegido')
    const dlg = pantalla.getByRole('dialog', { name: 'Reclamar ahora' })

    // Desde aquí, todo lo que tenga que ver con avisar o con cobrar: ni una escritura del recobro, ni una función del
    // servidor que mande correo, WhatsApp, avisos o enlaces de pago.
    const pedidos: string[] = []
    const DE_AVISAR = /recobro|aviso|reclam|enviar|correo|whatsapp|gmail|redsys|cobro/i
    page.on('request', (q) => {
      const u = q.url()
      if (/\/functions\/v1\//.test(u) && DE_AVISAR.test(u)) pedidos.push(`${q.method()} ${u}`)
      else if (/\/rest\/v1\//.test(u) && q.method() !== 'GET' && q.method() !== 'HEAD' && DE_AVISAR.test(u) && !/\/rpc\/(conta_recibos_cobros|conta_impagados)\b/.test(u)) pedidos.push(`${q.method()} ${u}`)
    })

    // 3a. El 4 «dice que ha pagado»: apagado, con su porqué.
    await dev.locator(`tr[data-recibo="${mes}/0004"]`).click()
    await expect(panel.getByRole('button', { name: 'Reclamar ahora' })).toHaveAttribute('aria-disabled', 'true')
    await expect(panel.getByRole('button', { name: 'Reclamar ahora' })).toHaveAttribute('title', 'Dice que ha pagado: se espera a ver el dinero en el banco')

    // 1. El 3: el diálogo de la maqueta.
    await dev.locator(`tr[data-recibo="${mes}/0003"]`).click()
    await panel.getByRole('button', { name: 'Reclamar ahora' }).click()
    await expect(dlg.getByRole('heading', { name: 'Reclamar ahora a Cambios de Ejemplo, S.L.' })).toBeVisible()
    await expect(dlg.locator('.nchip')).toHaveText('282,30 € · recibo de diciembre + recargo'.replace('diciembre', new Intl.DateTimeFormat('es-ES', { month: 'long', timeZone: 'Europe/Madrid' }).format(new Date(`${mes}-15T12:00:00Z`))))
    await expect(dlg.getByRole('radio', { name: 'Datos de transferencia' })).toHaveAttribute('aria-checked', 'true')
    await expect(dlg.getByRole('radio', { name: 'Datos de transferencia' })).toContainText('IBAN de Gestoría de Prueba Norte y el concepto para reconocer el pago')
    await expect(dlg.getByRole('radio', { name: 'Enlace de pago con tarjeta' })).toHaveAttribute('aria-disabled', 'true')
    await expect(dlg.getByRole('radio', { name: 'Enlace de pago con tarjeta' })).toContainText('Falta el TPV de Redsys de Gestoría de Prueba Norte')
    await expect(dlg.getByRole('checkbox', { name: 'Correo · el de su ficha' })).toHaveAttribute('aria-checked', 'true')
    await expect(dlg.getByRole('checkbox', { name: 'WhatsApp · su ficha no tiene móvil' })).toHaveAttribute('aria-disabled', 'true')
    await expect(dlg).toContainText(`Cuenta como el aviso 3 de 3. Después, si no paga, pasa a «Lo decide ${DESPACHO}».`)
    const vista = dlg.getByLabel('Vista previa del mensaje')
    await expect(vista).toContainText('Vista previa del correo')
    await expect(vista).toContainText('Asunto: Recibo de')
    await expect(vista).toContainText('nos ha llegado devuelto por el banco el')
    await expect(vista).toContainText('Puedes pagarlo por transferencia, con 4,00 € de gastos de devolución:')
    await expect(vista).toContainText('ES•• •••• •••• •••• •••• 0000 · GESTORÍA DE PRUEBA NORTE')
    await expect(vista).toContainText(`Importe: 282,30 € · Concepto: REC ${mes}/0003`)
    await expect(vista).toContainText('En cuanto lo veamos en el banco te mandamos la factura.')
    await expect(dlg).toContainText('Reclamar solo está apagado: este aviso no sale; Sumied te enseña lo que saldría')
    await expect(dlg).not.toContainText('Bitrix24')
    const caja = await dlg.boundingBox()
    expect(caja!.y, 'el diálogo, dentro de la pantalla').toBeGreaterThanOrEqual(0)
    expect(caja!.y + caja!.height, 'el diálogo, dentro de la pantalla').toBeLessThanOrEqual(alto)
    mkdirSync(DIR, { recursive: true })
    await page.screenshot({ path: `${DIR}/11_reclamar-${ancho}.png` })
    if (ancho === 1366) console.log(`── E9b · árbol de 11_reclamar-1366 ──\n${await dlg.ariaSnapshot()}\n── fin ──`)

    // 2. «Enviar el aviso»: no ha salido, y por qué. Nada llamado.
    await dlg.getByRole('button', { name: 'Enviar el aviso' }).click()
    const noSalido = dlg.getByRole('alert')
    await expect(noSalido).toHaveText(`No ha salido. «Reclamar solo» está apagado: no sale ningún aviso, tampoco confirmándolo. Lo enciende Julio en Ajustes › Cobros. No le ha llegado nada a Cambios de Ejemplo, S.L. por correo y el recibo ${mes}/0003 sigue igual.`)
    await expect(dlg.getByRole('button', { name: 'Cerrar' })).toBeVisible()
    await page.screenshot({ path: `${DIR}/12_reclamar_no_ha_salido-${ancho}.png` })
    // Sin vía, no se puede pulsar.
    await dlg.getByRole('checkbox', { name: 'Correo · el de su ficha' }).click()
    await expect(dlg.getByRole('button', { name: 'Enviar el aviso' })).toBeDisabled()
    await expect(dlg.getByRole('alert')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(dlg).toHaveCount(0)

    // 3b. F8 lo abre.
    await dev.locator(`tr[data-recibo="${mes}/0003"]`).click()
    await page.keyboard.press('F8')
    await expect(dlg).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dlg).toHaveCount(0)
    await expect(dev.locator(`tr[data-recibo="${mes}/0003"]`)).toContainText('Aviso 2 de 3')

    expect(pedidos, 'Reclamar no escribe nada ni llama a ninguna función del servidor').toEqual([])
    expect(sim.escritos, 'ninguna de las funciones que escriben').toEqual([])
    expect(errores, 'sin errores de la página').toEqual([])
  })
}
