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
import { encender } from '../d5/comun'
import type { Locator, Page } from '@playwright/test'

const DIR = 'docs/conta/capturas/e9b'

/**
 * Lo que tiene que verse a 1366 (Julio, 10/12, mirando las capturas al lado de la maqueta): nada se sale por la derecha
 * (los interruptores de «Incluir», los avisos de arriba, «Qué pasa después»), lo recortado lleva su texto entero al pasar
 * el ratón, los datos del recibo se leen enteros sin bloque gris, y su total y su recargo se ven sin desplazarse.
 */
async function seVeEntero(pantalla: Locator, solo: boolean) {
  const m = await pantalla.evaluate((e9, conSolo) => {
    const caja = e9.getBoundingClientRect()
    const dentro = (el: Element) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.left >= caja.left - 1 && b.right <= caja.right + 1 }
    const dat = e9.querySelector('.dat')!
    const datB = dat.getBoundingClientRect()
    const dg = e9.querySelector('.dg')
    const filasPie = [...e9.querySelectorAll('.lin tfoot tr')].map((tr) => { const b = tr.getBoundingClientRect(); return b.top >= datB.top - 1 && b.bottom <= datB.bottom + 1 })
    const campos = [...e9.querySelectorAll<HTMLInputElement>('.dg input')].map((i) => ({ r: i.getAttribute('aria-label'), v: i.value, entero: i.scrollWidth <= i.clientWidth + 1 }))
    const recortados = [...e9.querySelectorAll('.apag > span, td.sig, td.mot')].map((el) => ({ dentro: dentro(el), conTitulo: !!el.getAttribute('title') || !(el.textContent ?? '').trim() }))
    return {
      ancho: Math.round(caja.width), alto: Math.round(caja.height),
      interruptores: [...e9.querySelectorAll('.incluir .sw')].map((el) => ({ t: el.textContent, dentro: dentro(el) })),
      recortados, conSolo,
      dat: { alto: dat.clientHeight, contenido: dat.scrollHeight, pieVisible: filasPie }, campos,
      dg: dg ? { fondo: getComputedStyle(dg).backgroundColor, relleno: getComputedStyle(dg).padding } : null,
      fechas: [...e9.querySelectorAll<HTMLInputElement>('input[aria-label^="Cargo"]')].map((i) => ({ tipo: i.type, valor: i.value })),
      lista: Math.round(e9.querySelector('.rej-wrap')!.getBoundingClientRect().height),
      filasLista: e9.querySelectorAll('.rl tbody tr').length,
      panel: Math.round(e9.querySelector('.panelR')!.getBoundingClientRect().height),
    }
  }, solo)
  console.log(`── E9b · medidas a ${m.ancho}×${m.alto}${solo ? ' (Solo devueltos)' : ''} ──\n${JSON.stringify(m)}`)
  expect(m.interruptores.every((x) => x.dentro), `los cuatro interruptores, dentro: ${JSON.stringify(m.interruptores)}`).toBe(true)
  expect(m.recortados.every((x) => x.dentro && x.conTitulo), `lo largo, dentro y con su texto entero: ${JSON.stringify(m.recortados)}`).toBe(true)
  expect(m.dat.contenido, 'los datos del recibo, sin desplazarse dentro de su caja').toBeLessThanOrEqual(m.dat.alto + 1)
  expect(m.dat.pieVisible, '«Total del recibo» y «Recargo por devolución», a la vista').toEqual([true, true])
  expect(m.campos.filter((c) => !c.entero), 'los campos del recibo, enteros').toEqual([])
  expect(m.dg?.fondo, 'sin bloque gris').toBe('rgba(0, 0, 0, 0)')
  expect(m.fechas, 'las fechas vacías, limpias').toEqual([{ tipo: 'text', valor: '' }, { tipo: 'text', valor: '' }])
}

/** El árbol de la pantalla (la del núcleo entera), para el informe: lo que se ve en la captura, en texto. */
async function arbol(page: Page, nombre: string) {
  console.log(`── E9b · árbol de ${nombre} ──\n${await page.locator('body').ariaSnapshot()}\n── fin del árbol de ${nombre} ──`)
}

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
    // El marco del núcleo con la piel nueva, como lo ve QBO (cinta, módulos A·D·L·C·F·O·S): solo en lo que lee el navegador.
    await encender(page, ['conta_nucleo'])

    // 1. La lista del mes.
    await page.goto(`/conta/ventas/recibos-y-cobros?empresa=${Q}&aspecto=nuevo`, { timeout: 30_000 })
    await expect(page.locator('.k-nucleo')).toBeVisible({ timeout: 40_000 })
    const pantalla = page.locator('[data-pantalla="recibos-y-cobros"]')
    await expect(pantalla).toHaveAttribute('data-cargada', 'si', { timeout: 40_000 })
    // Los accesos rápidos de la maqueta, arriba a la derecha: 1 y 2 funcionan; 3 y 4, apagados hasta sus pasos.
    const accesos = pantalla.getByRole('navigation', { name: 'Accesos rápidos' })
    await expect(accesos.getByRole('button', { name: /Recibos del mes/ })).toHaveAttribute('aria-pressed', 'true')
    for (const n of [/Reclamar/, /Cobrado por otra vía/]) await expect(accesos.getByRole('button', { name: n })).toHaveAttribute('aria-disabled', 'true')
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
    await lista.locator(`tr[data-recibo="${mes}/0003"]`).click()
    await seVeEntero(pantalla, false)
    mkdirSync(DIR, { recursive: true })
    await page.screenshot({ path: `${DIR}/1_recibos-${ancho}.png` })
    if (ancho === 1366) await arbol(page, '1_recibos-1366')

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
    await expect(accesos.getByRole('button', { name: /Solo devueltos/ })).toHaveAttribute('aria-pressed', 'true')
    await seVeEntero(pantalla, true)
    await page.screenshot({ path: `${DIR}/2_impagados-${ancho}.png` })
    if (ancho === 1366) await arbol(page, '2_impagados-1366')
    // El acceso 1 vuelve a la lista del mes; el 2, otra vez a «Solo devueltos».
    await accesos.getByRole('button', { name: /Recibos del mes/ }).click()
    await expect(pantalla.getByRole('table', { name: 'Recibos del mes' })).toBeVisible()
    await accesos.getByRole('button', { name: /Solo devueltos/ }).click()
    await expect(pantalla.getByRole('table', { name: 'Recibos devueltos' })).toBeVisible()

    expect(errores, 'errores de la página').toEqual([])
  })
}
