/// <reference lib="dom" />
// tests/e2e/conta/e9b/recibos.spec.ts
//
// E9b · paso 1 · Facturación › «Recibos y cobros» (maqueta E9, estados 1 y 2), a 1366 y a 1920:
//   1. la lista del mes: las cinco cifras, la lectura de GoCardless con su hora, los recibos con su número, el pagador sin
//      ficha y el anulado (no se esconde ninguna fila);
//   2. el recibo elegido: «Es un recibo, no una factura», sus líneas y su recargo, y su cobro y seguimiento;
//   3. «Devuelto: te deben» pone «Solo devueltos»: las columnas de impagados, dónde va cada uno y el aviso de «Reclamar solo
//      está apagado» y del TPV;
//   4. las operaciones: «Reclamar ahora» (paso 4); las de sin envío (paso 2) y «Cobrado por otra vía» (paso 3),
//      solo sobre lo que se debe con ficha (no sobre el anulado ni el sin ficha);
//   5. paso 2: «Dice que ha pagado» (diálogo con «Al guardar, Sumied», arriba la frase de la base, el recibo pasa a «Dice
//      que ha pagado»), «Seguir con los avisos», «Pausar los avisos» que la base rechaza (el fallo, dentro del diálogo),
//      «Incobrable o baja» y, a los 5 días de «dice que ha pagado» sin dinero, el aviso a la gestoría arriba.
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad. Lo que se lee y lo que se escribe se simula
// (siembra.ts): staging no recibe nada. Todo inventado (T11).

import { mkdirSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { elMarco } from '../empresa'
import { rest } from '../api'
import { alMesPasadoSiAcabaDeEmpezar, DESPACHO, simular } from './siembra'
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
    await alMesPasadoSiAcabaDeEmpezar(page)
    const sim = await simular(page, Q)
    // El marco del núcleo con la piel nueva, como lo ve QBO (cinta, módulos A·D·L·C·F·O·S): solo en lo que lee el navegador.
    await encender(page, ['conta_nucleo'])

    // 1. La lista del mes.
    await page.goto(`/conta/ventas/recibos-y-cobros?empresa=${Q}`, { timeout: 30_000 })
    await expect(elMarco(page)).toBeVisible({ timeout: 40_000 })
    const pantalla = page.locator('[data-pantalla="recibos-y-cobros"]')
    await expect(pantalla).toHaveAttribute('data-cargada', 'si', { timeout: 40_000 })
    await expect(pantalla.getByRole('heading', { name: 'Recibos y cobros', exact: true })).toBeVisible()
    // La siembra lee a las 02:00 UTC: 03:00 en invierno, 04:00 en verano.
    await expect(pantalla.locator('[data-leido]')).toContainText(/GoCardless leído hoy a las 0[34]:00 · banco Banco de Prueba hasta el/)
    // E9e · Y la hora del cruce del banco (K14), al lado y del mismo estilo.
    await expect(pantalla.locator('[data-leido]')).toContainText(/banco Banco de Prueba hasta el \d\d\/\d\d · Banco cruzado hoy a las 0[34]:19/)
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
    // Sobre un anulado no se ofrece ninguna operación (A19c: no es deuda).
    for (const op of ['Reclamar ahora', 'Dice que ha pagado', 'Pausar los avisos', 'Incobrable o baja']) {
      await expect(panel7.getByRole('button', { name: op })).toHaveAttribute('aria-disabled', 'true')
      await expect(panel7.getByRole('button', { name: op })).toHaveAttribute('title', 'Está anulado: no es deuda')
    }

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

    // 4. Las operaciones: «Reclamar ahora» (paso 4, su prueba en reclamar.spec.ts), las sin envío y «Cobrado por otra vía»
    //    (paso 3, su prueba en otra_via.spec.ts), encendidas sobre lo que se debe.
    for (const op of ['Reclamar ahora', 'Cobrado por otra vía', 'Dice que ha pagado', 'Pausar los avisos', 'Incobrable o baja']) await expect(panel.getByRole('button', { name: op })).toHaveAttribute('aria-disabled', 'false')

    // 3. «Devuelto: te deben» → «Solo devueltos».
    await cifra('Devuelto: te deben').click()
    await expect(pantalla.getByRole('heading', { name: 'Recibos y cobros · Impagados' })).toBeVisible()
    await expect(pantalla.getByRole('switch', { name: 'Solo devueltos' })).toHaveAttribute('aria-checked', 'true')
    await expect(pantalla.getByRole('status')).toContainText('Envío a clientes apagado')
    await expect(pantalla.getByRole('status')).toContainText('Falta el TPV de Redsys')
    const dev = pantalla.getByRole('table', { name: 'Recibos devueltos' })
    await expect(dev.locator('thead')).toContainText('Por qué se devolvió')
    await expect(dev.locator('tbody tr')).toHaveCount(4)
    await expect(dev.locator(`tr[data-recibo="${mes}/0003"]`)).toContainText('El banco lo ha devuelto')
    await expect(dev.locator(`tr[data-recibo="${mes}/0003"]`)).toContainText('Aviso 2 de 3')
    await expect(dev.locator(`tr[data-recibo="${mes}/0004"]`)).toContainText('Dice que ha pagado')
    await expect(dev.locator(`tr[data-recibo="${mes}/0005"]`)).toContainText(`Lo decide ${DESPACHO}`)
    await expect(dev.locator(`tr[data-recibo="${mes}/0008"]`)).toContainText('No se reclama hasta atar el pagador a su cliente')
    await dev.locator(`tr[data-recibo="${mes}/0003"]`).click()
    await seVeEntero(pantalla, true)
    await page.screenshot({ path: `${DIR}/2_impagados-${ancho}.png` })
    if (ancho === 1366) await arbol(page, '2_impagados-1366')

    // 5. Paso 2 · Las operaciones sin envío, sobre el 3 (Aviso 2 de 3).
    const fila3 = dev.locator(`tr[data-recibo="${mes}/0003"]`)
    const dialogo = (nombre: string) => pantalla.getByRole('dialog', { name: nombre })
    // 5a. «Dice que ha pagado»: el diálogo dice lo que hará y que no se manda nada al cliente; al guardar, arriba la frase.
    await panel.getByRole('button', { name: 'Dice que ha pagado' }).click()
    const dice = dialogo('Dice que ha pagado')
    await expect(dice.getByRole('heading', { name: 'Dice que ha pagado · Cambios de Ejemplo, S.L.' })).toBeVisible()
    await expect(dice).toContainText('Debe 282,30 €')
    await expect(dice).toContainText('Al guardar, Sumied')
    await expect(dice).toContainText(`Para los avisos del recibo ${mes}/0003: no sale ninguno mientras se espera el dinero.`)
    await expect(dice).toContainText('el dinero no ha aparecido, te avisa aquí')
    await expect(dice).toContainText('No se manda nada al cliente.')
    await page.screenshot({ path: `${DIR}/3_dice_que_ha_pagado-${ancho}.png` })
    if (ancho === 1366) await arbol(page, '3_dice_que_ha_pagado-1366')
    await dice.getByRole('button', { name: 'Guardar: dice que ha pagado' }).click()
    await expect(dice).toBeHidden()
    const hecho = pantalla.locator('[data-hecho]')
    await expect(hecho).toContainText(`${mes}/0003 · Cambios de Ejemplo, S.L.: Parado: el cliente dice que ha pagado. Se espera a ver el dinero en el banco. Si el`)
    await expect(fila3).toContainText('Dice que ha pagado')
    await expect(fila3).toContainText('Sumied busca el dinero en el banco')
    await expect(panel.getByRole('button', { name: 'Dice que ha pagado' })).toHaveAttribute('aria-disabled', 'true')
    expect(sim.escritos.at(-1)).toEqual({ f: 'conta_recobro_parar', args: { p_recibo: '00000000-0000-4000-8000-0000000e9b03', p_parada: 'dice_que_ha_pagado', p_quien_nombre: null } })
    await page.screenshot({ path: `${DIR}/4_dice_hecho-${ancho}.png` })

    // 5b. «Seguir con los avisos»: quita la parada y vuelve el calendario.
    await panel.getByRole('button', { name: 'Seguir con los avisos' }).click()
    await dialogo('Seguir con los avisos').getByRole('button', { name: 'Seguir con los avisos' }).click()
    await expect(hecho).toContainText(`${mes}/0003 · Cambios de Ejemplo, S.L.: El recobro sigue: vuelven a tocar los avisos.`)
    await expect(fila3).toContainText('Aviso 2 de 3')
    expect(sim.escritos.at(-1)?.args.p_parada).toBeNull()

    // 5c. «Pausar los avisos» que la base no deja: el fallo, dentro del diálogo, con la frase de la base y sin el nombre
    //     de la función; nada cambia.
    await panel.getByRole('button', { name: 'Pausar los avisos' }).click()
    const pausa = dialogo('Pausar los avisos')
    await pausa.getByRole('button', { name: 'Pausar los avisos' }).click()
    await expect(pausa.getByRole('alert')).toHaveText('No se ha guardado: Solo un administrador o un encargado para o sigue un recobro.')
    await page.screenshot({ path: `${DIR}/5_pausar_fallo-${ancho}.png` })
    await pausa.getByRole('button', { name: 'Cancelar' }).click()
    await expect(pausa).toBeHidden()
    await expect(fila3).toContainText('Aviso 2 de 3')

    // 5d. «Incobrable o baja» sobre el 5: sigue debiendo, ya no se le avisa y no ofrece más operaciones.
    await dev.locator(`tr[data-recibo="${mes}/0005"]`).click()
    await panel.getByRole('button', { name: 'Incobrable o baja' }).click()
    const inc = dialogo('Incobrable o baja')
    await expect(inc).toContainText('Lo que debe (24,20 €) sigue en «Devuelto: te deben»: no se ha pagado.')
    await inc.getByRole('button', { name: 'Dar por incobrable' }).click()
    await expect(hecho).toContainText(`${mes}/0005 · Reclamante de Prueba, S.L.: Dado por incobrable: no salen más avisos.`)
    await expect(dev.locator(`tr[data-recibo="${mes}/0005"]`)).toContainText('Incobrable')
    await expect(panel.getByRole('button', { name: 'Incobrable o baja' })).toHaveAttribute('aria-disabled', 'true')
    await expect(cifra('Devuelto: te deben')).toContainText('532,40 €')
    expect(sim.escritos.at(-1)).toEqual({ f: 'conta_recobro_incobrable', args: { p_recibo: '00000000-0000-4000-8000-0000000e9b05', p_quien_nombre: null } })

    // 5e. El sin ficha: nada que parar hasta atarlo a su cliente.
    await dev.locator(`tr[data-recibo="${mes}/0008"]`).click()
    await expect(panel.getByRole('button', { name: 'Dice que ha pagado' })).toHaveAttribute('title', 'Antes hay que atar el pagador a su cliente')

    // 5f. A los 5 días de «dice que ha pagado» sin dinero (el 4, parado hace 6), el aviso a la gestoría: en la misma línea
    //     que «Reclamar solo» y el TPV, primero, sin pasar a dos líneas (Julio, 10/12).
    sim.paradaDel4Hace(6)
    await pantalla.getByRole('button', { name: 'Actualizar' }).click()
    const a5 = pantalla.locator('[data-sin-dinero]')
    await expect(a5).toContainText('Un cliente dice que ha pagado y a los 5 días el dinero no ha aparecido:')
    await expect(a5).toHaveAttribute('title', new RegExp(`${mes}/0004 Persona Inventada Dos \\(desde el`))
    await a5.getByRole('button', { name: 'Verlos' }).click()
    await expect(dev.locator(`tr[data-recibo="${mes}/0004"]`)).toHaveAttribute('aria-selected', 'true')
    await expect(dev.locator(`tr[data-recibo="${mes}/0004"]`)).toContainText('a los 5 días el dinero no ha aparecido en el banco')

    // 5g. Con la verde a la vez (otra operación, sobre el 3): flota encima, no empuja la lista, y la lista enseña al menos
    //     3 filas; los avisos, en una sola línea y el rojo primero. Después, la verde se va sola a los 6 s.
    const antesTop = await pantalla.locator('.rej-wrap').evaluate((e) => Math.round(e.getBoundingClientRect().top - e.closest('.e9')!.getBoundingClientRect().top))
    // «Hoy toca» (FP2e) sale si el calendario prepara algo hoy; si «Dice que ha pagado» se lleva lo último que tocaba, se va
    // y la lista sube su alto (y el de la fila «Sale hoy» de los filtros). Eso no lo hace la verde: se descuenta.
    const hoyTocaAlto = () => pantalla.locator('[data-hoy-toca], .filtros').evaluateAll((es) => es.reduce((t, e) => { const c = getComputedStyle(e); return t + e.getBoundingClientRect().height + parseFloat(c.marginTop) + parseFloat(c.marginBottom) }, 0))
    const hoyTocaAntes = await hoyTocaAlto()
    await fila3.click()
    await panel.getByRole('button', { name: 'Dice que ha pagado' }).click()
    await dialogo('Dice que ha pagado').getByRole('button', { name: 'Guardar: dice que ha pagado' }).click()
    await expect(hecho).toBeVisible()
    await expect(pantalla.locator('[data-sin-dinero]')).toBeVisible()
    const m = await pantalla.evaluate((e9) => {
      const rej = e9.querySelector('.rej-wrap')!.getBoundingClientRect()
      const head = e9.querySelector('.rl thead')!.getBoundingClientRect()
      const trs = [...e9.querySelectorAll('.rl tbody tr')].map((tr) => tr.getBoundingClientRect())
      // A la vista: la fila empieza dentro de la lista y se lee su primera línea (recibo, cliente, debe, dónde va).
      const filas = trs.filter((b) => b.top >= head.bottom - 1 && b.top + 24 <= rej.bottom + 1).length
      const enteras = trs.filter((b) => b.top >= head.bottom - 1 && b.bottom <= rej.bottom + 1).length
      const apag = e9.querySelector('.apag')!
      const hijos = [...apag.children].map((c) => { const r = c.getBoundingClientRect(); return { c: c.className, top: Math.round(r.top), alto: Math.round(r.height), medio: Math.round(r.top + r.height / 2) } })
      const tb = e9.querySelector('.tb')!.getBoundingClientRect()
      const h = e9.querySelector('[data-hecho]')!
      return { filas, enteras, rejTop: Math.round(rej.top - e9.getBoundingClientRect().top), hijos, altoAvisos: Math.round(apag.getBoundingClientRect().height), posicion: getComputedStyle(h).position,
        hechoTop: Math.round(h.getBoundingClientRect().top), tbBottom: Math.round(tb.bottom), hechoAncho: Math.round(h.getBoundingClientRect().width), ancho: Math.round(e9.getBoundingClientRect().width) }
    })
    console.log(`── E9b · paso 2 · con la verde y los dos avisos a ${ancho} ──\n${JSON.stringify({ ...m, antesTop })}`)
    expect(m.posicion, 'la verde flota (no va en el flujo)').toBe('absolute')
    const seFueHoyToca = Math.round(hoyTocaAntes - await hoyTocaAlto())
    expect(m.rejTop, 'la verde no empuja la lista').toBe(antesTop - seFueHoyToca)
    expect(m.hechoTop, 'la verde, justo debajo de la barra de herramientas, sin taparla').toBeGreaterThanOrEqual(m.tbBottom - 1)
    expect(m.hechoAncho, 'la verde, ancha como la ventana').toBeGreaterThanOrEqual(m.ancho - 2)
    expect(m.hijos.map((x) => x.c), 'el rojo primero, luego «Reclamar solo» y el TPV').toEqual(['a5', 'rs', 'tpv'])
    // El rojo es más alto (lleva «Verlos»): en la misma línea quiere decir el mismo centro, no el mismo borde de arriba.
    expect(new Set(m.hijos.map((x) => x.medio)).size, `los avisos, en una sola línea: ${JSON.stringify(m.hijos)}`).toBe(1)
    expect(m.altoAvisos, 'los avisos, en una sola línea').toBeLessThanOrEqual(32)
    expect(m.filas, 'la lista enseña al menos 3 filas (su primera línea entera)').toBeGreaterThanOrEqual(3)
    // Lo recortado dice su texto entero al pasar el ratón.
    for (const c of ['.a5', '.rs', '.tpv']) await expect(pantalla.locator(`.apag ${c}`)).toHaveAttribute('title', /.{20,}/)
    // El icono de «Seguir con los avisos», del mismo tamaño que los demás de Operaciones.
    const iconos = await panel.locator('.ops .op svg').evaluateAll((v) => v.map((s) => Math.round(s.getBoundingClientRect().width)))
    expect(new Set(iconos), `los iconos de Operaciones, todos iguales: ${JSON.stringify(iconos)}`).toEqual(new Set([14]))
    await page.screenshot({ path: `${DIR}/6_sin_dinero_5_dias-${ancho}.png` })
    if (ancho === 1366) await arbol(page, '6_sin_dinero_5_dias-1366')
    await expect(hecho).toBeHidden({ timeout: 9_000 })
    await page.screenshot({ path: `${DIR}/7_sin_la_verde-${ancho}.png` })

    expect(errores, 'errores de la página').toEqual([])
  })
}
