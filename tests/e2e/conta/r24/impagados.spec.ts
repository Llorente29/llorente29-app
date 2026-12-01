/// <reference lib="dom" />
// tests/e2e/conta/r24/impagados.spec.ts
//
// R24 · paso 3 · «Impagados» (la lista del día, la confirmación, «Reclamar») y Ajustes › Cobros › «Impagados: avisos con
// enlace de pago», a 1366 y a 1920. La sesión, el marco y la cuenta de prueba son staging y el código de verdad. Lo que la
// pantalla LEE y ESCRIBE se simula (page.route): la base del recobro y la función del servidor que manda el aviso, que aquí
// NO llega a ningún proveedor: nunca sale un correo ni se genera un enlace de pago de verdad. Todo inventado (T11).
//   1. «Reclamar solo» apagado: la línea que lo dice, con su enlace a Ajustes, y «Enviar los 2 avisos» sin poder pulsarse.
//   2. Falta el TPV: la línea «Falta el TPV de … en Ajustes › Cobros» y no deja enviar.
//   2b. Falta el Gmail de la empresa (el de las facturas, #889): la línea que lo dice, con su enlace a Ajustes › Ejercicio, y
//      no deja enviar. Con él: «Los avisos salen desde …», la misma dirección de las facturas.
//   La deuda real: un devuelto ya pagado por transferencia sale en «Pagado» («Pagado por transferencia el …») y no cuenta
//   en «Te deben» ni en la lista de hoy.
//   3. Encendido, con TPV y con Gmail: «Hoy tocan 2 avisos», «Así le llega», sin correo («Ponerlo en la ficha»); «Enviar los 2 avisos»
//      pregunta cuántos, a quién y por cuánto; «Cancelar» no manda nada; «Sí, enviar» manda los dos (uno falla: su porqué).
//   4. «Reclamar» para uno: el panel de la maqueta (sin «Volver a pasar el cargo», «cada 3 días, 3 avisos», sin Bitrix24),
//      «Mandar» pregunta antes y manda con «a mano».
//   5. Ajustes: «Reclamar solo» apagado al nacer, encenderlo (administrador), días y avisos con su frase, el texto con su
//      vista previa; una marca que no existe no deja guardar.
import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo, type Sesion } from '../sesion'
import { rest } from '../api'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

type Fila = Record<string, unknown>
const DIR = 'docs/conta/capturas/r24'
const objeto = (r: Route, x: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(x) })

async function empresa(s: Sesion): Promise<string> {
  const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
  const id = (r.datos ?? [])[0]?.id
  if (!id) throw new Error(`La cuenta de prueba A no tiene empresas (HTTP ${r.status}).`)
  return id
}

const foto = async (page: Page, nombre: string) => {
  mkdirSync(DIR, { recursive: true })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: `${DIR}/${nombre}.png`, fullPage: true })
}

/** La empresa de la cuenta A, como gestoría (las pantallas de «Clientes y cuotas» solo salen en una gestoría). */
async function comoGestoria(page: Page, Q: string) {
  await page.route(/\/rest\/v1\/company\?/, async (r) => {
    if (r.request().method() !== 'GET') return r.continue()
    const resp = await r.fetch().catch(() => null)
    if (!resp) return
    let cuerpo: unknown = await resp.json().catch(() => null)
    const cambiar = (x: Fila) => {
      if (String(x.id) !== Q) return x
      const y: Fila = { ...x, sector: 'gestoria', is_hospitality: false }
      for (const k of ['legal_name', 'trade_name', 'name', 'nombre', 'commercial_name']) if (k in y) y[k] = 'Gestoría de Prueba Norte, S.L.'
      return y
    }
    cuerpo = Array.isArray(cuerpo) ? cuerpo.map((x) => cambiar(x as Fila)) : cuerpo && typeof cuerpo === 'object' ? cambiar(cuerpo as Fila) : cuerpo
    return r.fulfill({ response: resp, body: JSON.stringify(cuerpo) })
  })
}

/** La base del recobro y la función del servidor, simuladas. El estado vive aquí. */
async function simularRecobro(page: Page) {
  const e = {
    reclamarSolo: false, faltaTpv: null as string | null, faltaGmail: null as string | null, cada: 3, avisos: 3, asunto: null as string | null, cuerpo: null as string | null,
    pedidos: [] as Fila[], interruptor: [] as boolean[], guardados: [] as Fila[], enviados: new Map<string, string[]>(),
  }
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())
  const atras = (n: number) => new Date(Date.parse(`${hoy}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10)
  const recibos = () => [
    { id: 'rc-1', party_id: 'p101', cliente: 'Construcciones Ficticias, S.A.', mes: hoy.slice(0, 7), devuelto_cent: 4840, devuelto_el: hoy, motivo: 'Fondos insuficientes', correo: 'administracion@ejemplo.test', correo_vale: true },
    { id: 'rc-2', party_id: 'p102', cliente: 'Talleres de Prueba, S.L.', mes: hoy.slice(0, 7), devuelto_cent: 12100, devuelto_el: atras(3), motivo: 'Cuenta cerrada', correo: 'talleres@ejemplo.test', correo_vale: true, previos: [atras(3)] },
    { id: 'rc-3', party_id: 'p103', cliente: 'Cliente Nuevo de Prueba, S.L.', mes: hoy.slice(0, 7), devuelto_cent: 6050, devuelto_el: hoy, motivo: 'Fondos insuficientes', correo: null, correo_vale: false },
    { id: 'rc-4', party_id: 'p104', cliente: 'Reformas de Prueba, S.L.', mes: hoy.slice(0, 7), devuelto_cent: 9680, devuelto_el: atras(2), motivo: null, correo: 'reformas@ejemplo.test', correo_vale: true, parada: 'dice_que_ha_pagado' },
    { id: 'rc-5', party_id: 'p105', cliente: 'Tienda de Ejemplo', mes: hoy.slice(0, 7), devuelto_cent: 9680, devuelto_el: atras(6), motivo: null, correo: 'tienda@ejemplo.test', correo_vale: true, estado: 'pagado' },
    // Devuelto y después pagado por transferencia (casada en el recibo): no es deuda.
    { id: 'rc-6', party_id: 'p106', cliente: 'Asesores Inventados, S.L.', mes: hoy.slice(0, 7), devuelto_cent: 7260, devuelto_el: hoy, motivo: 'Fondos insuficientes', correo: 'asesores@ejemplo.test', correo_vale: true, otra: 7460 },
  ].map((r) => {
    const hechos = [...(r.previos ?? []), ...(e.enviados.get(r.id) ?? [])]
    return {
      id: r.id, party_id: r.party_id, cliente: r.cliente, mes: r.mes, estado: r.estado ?? (hechos.length ? 'reclamado' : 'devuelto'), devuelto_cent: r.devuelto_cent, otra_via_cent: Math.min(r.otra ?? 0, r.devuelto_cent), otra_via: r.otra ? 'transferencia' : null, otra_via_el: r.otra ? hoy : null, sin_cargo: false,
      devuelto_el: r.devuelto_el, motivo: r.motivo, correo: r.correo, correo_vale: r.correo_vale, parada: r.parada ?? null, parada_por: r.parada ? 'Admin Norte' : null, parada_at: null,
      avisos: hechos.map((el, i) => ({ n: i + 1, de: 3, estado: 'enviado', el, at: `${el}T09:00:00Z`, quien: 'Admin Norte', para: r.correo, motivo: null, a_mano: false })),
      enlace: r.estado === 'pagado' ? { estado: 'pagado', total_cent: 9880, banco_dice_at: null, pagado_at: null, pagado_ref: 'WEB000000000 2511' } : null,
    }
  })
  await page.route(/\/rest\/v1\/rpc\/conta_recobro_leer/, (r) => objeto(r, {
    hoy, empresa: 'Gestoría de Prueba Norte, S.L.', empresa_correo: 'gestoria@ejemplo.test', es_admin: true, falta_tpv: e.faltaTpv,
    falta_gmail: e.faltaGmail, gmail_desde: e.faltaGmail ? null : 'cobros@ejemplo.test',
    ajustes: { cada_dias: e.cada, avisos: e.avisos, reclamar_solo: e.reclamarSolo, reclamar_solo_at: null, reclamar_solo_por: null, asunto: e.asunto, cuerpo: e.cuerpo, cambiado_at: null, cambiado_por: null },
    recibos: recibos(),
  }))
  await page.route(/\/rest\/v1\/rpc\/conta_recobro_reclamar_solo/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    e.reclamarSolo = b.p_encendido === true; e.interruptor.push(e.reclamarSolo)
    return objeto(r, { reclamar_solo: e.reclamarSolo, frase: e.reclamarSolo ? 'Encendido: los avisos de cada día salen cuando una persona los confirma.' : 'Apagado: no sale ningún aviso, tampoco confirmándolo.' })
  })
  await page.route(/\/rest\/v1\/rpc\/conta_recobro_ajustes_guardar/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    e.guardados.push(b); e.cada = Number(b.p_cada_dias); e.avisos = Number(b.p_avisos); e.asunto = (b.p_asunto as string) || null; e.cuerpo = (b.p_cuerpo as string) || null
    return objeto(r, { frase: `Guardado: ${e.avisos} avisos, cada ${e.cada} días.` })
  })
  // La función del servidor, simulada: NO llega a Gmail ni genera enlace. A Talleres «Gmail lo rechaza».
  await page.route(/\/functions\/v1\/conta-recobro-avisar/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    e.pedidos.push(b)
    const x = recibos().find((y) => y.id === b.recibo)!
    if (!e.reclamarSolo) return objeto(r, { enviado: false, texto: '«Reclamar solo» está apagado: no sale ningún aviso, tampoco confirmándolo.' })
    if (x.id === 'rc-2') return objeto(r, { enviado: false, texto: `No se ha enviado el aviso a ${x.cliente} (${x.correo}): Gmail lo ha rechazado (prueba).` })
    e.enviados.set(x.id, [...(e.enviados.get(x.id) ?? []), hoy])
    return objeto(r, { enviado: true, texto: `Enviado el aviso 1 de 3 a ${x.cliente} (${x.correo}) desde cobros@ejemplo.test.` })
  })
  return e
}

for (const tam of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }] as const) {
  test(`R24c · «Impagados» a ${tam.width}: apagado, sin TPV, la lista de hoy con su confirmación y «Reclamar»`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Impagados, en el ordenador')
    test.setTimeout(180_000)
    await page.setViewportSize(tam)
    const errores: string[] = []
    page.on('pageerror', (x) => errores.push(x.message))
    const s = await entrarComo(page, CUENTA_A.email)
    const Q = await empresa(s)
    await comoGestoria(page, Q)
    const e = await simularRecobro(page)
    await page.goto(`/conta/ventas/clientes-y-cuotas/impagados?empresa=${Q}`, { timeout: 30_000 })
    const pantalla = page.locator('[data-prueba="impagados"]')
    await expect(pantalla.getByRole('heading', { level: 1, name: 'Impagados' })).toBeVisible({ timeout: 40_000 })

    // 1 · Apagado.
    await expect(pantalla.locator('[data-prueba="impagados-total"]')).toContainText('Te deben 326,70 €')
    await expect(pantalla.locator('[data-prueba="impagados-bloqueo"]')).toContainText('«Reclamar solo» está apagado')
    await expect(pantalla.locator('[data-prueba="impagados-bloqueo"]').getByRole('link', { name: 'Ir a Ajustes › Cobros' })).toBeVisible()
    await expect(pantalla.locator('[data-prueba="lista-de-hoy"] h2')).toHaveText('Hoy tocan 2 avisos. No sale ninguno hasta que lo confirméis.')
    await expect(pantalla.locator('[data-prueba="enviar-avisos"]')).toHaveText('Enviar los 2 avisos')
    await expect(pantalla.locator('[data-prueba="enviar-avisos"]')).toBeDisabled()
    await expect(pantalla.locator('[data-prueba="columna-por_avisar"]')).toContainText('Construcciones Ficticias, S.A.')
    await expect(pantalla.locator('[data-prueba="columna-enviado"]')).toContainText('Aviso 1 de 3 enviado · hoy toca aviso 2')
    await expect(pantalla.locator('[data-prueba="columna-dice_pagado"]')).toContainText('Reformas de Prueba, S.L.')
    await expect(pantalla.locator('[data-prueba="columna-pagado"]')).toContainText('Pagado con el enlace')
    // La deuda real: Asesores ya pagó por transferencia; no está en «Te deben» (326,70 €) ni en la lista de hoy.
    await expect(pantalla.locator('[data-prueba="recibo-rc-6"]')).toContainText('Pagado por transferencia el')
    await expect(pantalla.locator('[data-prueba="columna-pagado"]')).toContainText('Asesores Inventados, S.L.')
    await expect(pantalla).toContainText('1 ya está pagado por transferencia o tarjeta (72,60 €): no cuentan como deuda.')
    await expect(pantalla).not.toContainText('Bitrix24')
    await expect(pantalla).not.toContainText('Volver a pasar el cargo')
    await foto(page, `apagado-${tam.width}`)

    // 2 · Encendido, pero sin TPV.
    e.reclamarSolo = true; e.faltaTpv = 'Falta el TPV de Gestoría de Prueba Norte, S.L. en Ajustes › Cobros: sin él no hay enlace de pago y no se puede enviar ningún aviso.'
    await page.reload()
    await expect(pantalla.locator('[data-prueba="impagados-bloqueo"]')).toContainText('Falta el TPV de Gestoría de Prueba Norte, S.L. en Ajustes › Cobros', { timeout: 40_000 })
    await expect(pantalla.locator('[data-prueba="enviar-avisos"]')).toBeDisabled()
    await foto(page, `sin-tpv-${tam.width}`)

    // 2b · Con TPV, pero sin el Gmail de la empresa (el de las facturas).
    e.faltaTpv = null; e.faltaGmail = 'Los avisos salen desde el Gmail de la empresa, el mismo de las facturas, y aún no está conectado: se conecta en Ajustes › Ejercicio › «Envío de facturas a clientes». Hasta entonces no sale ningún aviso.'
    await page.reload()
    await expect(pantalla.locator('[data-prueba="impagados-bloqueo"]')).toContainText('Los avisos salen desde el Gmail de la empresa', { timeout: 40_000 })
    await expect(pantalla.locator('[data-prueba="impagados-bloqueo"]').getByRole('link', { name: 'Ir a Ajustes › Ejercicio' })).toBeVisible()
    await expect(pantalla.locator('[data-prueba="enviar-avisos"]')).toBeDisabled()
    await foto(page, `sin-gmail-${tam.width}`)

    // 3 · Con TPV y Gmail: la lista de hoy, «Así le llega», la confirmación y el envío.
    e.faltaGmail = null
    await page.reload()
    await expect(pantalla.locator('[data-prueba="impagados-bloqueo"]')).toHaveCount(0, { timeout: 40_000 })
    await expect(pantalla.locator('[data-prueba="impagados-desde"]')).toContainText('Los avisos salen desde cobros@ejemplo.test')
    const hoy = pantalla.locator('[data-prueba="lista-de-hoy"]')
    await expect(hoy.locator('[data-prueba="hoy-rc-1"]')).toContainText('Construcciones Ficticias, S.A. · aviso 1 de 3 · 50,40 €')
    await expect(hoy.locator('[data-prueba="hoy-rc-2"]')).toContainText('Talleres de Prueba, S.L. · aviso 2 de 3 · 123,00 €')
    await expect(hoy).toContainText('Cliente Nuevo de Prueba, S.L. · Falta el correo en su ficha')
    await expect(hoy.getByRole('link', { name: 'Ponerlo en la ficha' })).toHaveAttribute('href', /p103/)
    await hoy.locator('[data-prueba="hoy-rc-1"]').getByRole('button', { name: 'Así le llega' }).click()
    await expect(hoy.locator('[data-prueba="vista-previa"]')).toContainText('Buenos días, Construcciones Ficticias, S.A.:')
    await expect(hoy.locator('[data-prueba="vista-previa"]')).toContainText('El total es 50,40 €: incluye 2,00 € de gastos de devolución.')
    await foto(page, `lista-de-hoy-${tam.width}`)
    await hoy.locator('[data-prueba="enviar-avisos"]').click()
    const confirmar = hoy.locator('[data-prueba="confirmar-avisos"]')
    await expect(confirmar).toContainText('¿Enviar 2 avisos a 2 clientes? Les llegan enlaces de pago por 173,40 € en total.')
    await expect(confirmar).toContainText('Talleres de Prueba, S.L. · aviso 2 de 3 · 123,00 € · talleres@ejemplo.test')
    await foto(page, `confirmar-${tam.width}`)
    await confirmar.getByRole('button', { name: 'Cancelar' }).click()
    expect(e.pedidos).toHaveLength(0)
    await hoy.locator('[data-prueba="enviar-avisos"]').click()
    await confirmar.getByRole('button', { name: 'Sí, enviar' }).click()
    await expect(hoy.locator('[data-prueba="impagados-hecho"]')).toHaveText('Enviados 1 de 2 avisos. No salió 1: abajo, el porqué.', { timeout: 30_000 })
    await expect(hoy.locator('[data-prueba="impagados-fallos"]')).toContainText('Talleres de Prueba, S.L.: No se ha enviado el aviso a Talleres de Prueba, S.L. (talleres@ejemplo.test): Gmail lo ha rechazado (prueba).')
    expect(e.pedidos.map((x) => [x.recibo, x.a_mano])).toEqual([['rc-1', false], ['rc-2', false]])
    await expect(pantalla.locator('[data-prueba="columna-enviado"]')).toContainText('Construcciones Ficticias, S.A.', { timeout: 20_000 })
    await foto(page, `enviados-${tam.width}`)

    // 4 · «Reclamar» para uno: el panel de la maqueta, con su confirmación.
    await pantalla.locator('[data-prueba="recibo-rc-2"]').getByRole('button', { name: 'Reclamar' }).click()
    const panel = page.locator('[data-prueba="reclamar"]')
    await expect(panel).toContainText('Talleres de Prueba, S.L. · te debe 121,00 €')
    await expect(panel).toContainText('Enlace de pago con tarjeta')
    await expect(panel).toContainText('cada 3 días, 3 avisos')
    await expect(panel).toContainText('Correo · talleres@ejemplo.test · desde cobros@ejemplo.test')
    await expect(panel).not.toContainText('Volver a pasar el cargo')
    await expect(panel).not.toContainText('Bitrix24')
    await expect(panel).not.toContainText('WhatsApp')
    await expect(panel.locator('[data-prueba="reclamar-previa"]')).toContainText('Es el aviso 2 de 3.')
    await foto(page, `reclamar-${tam.width}`)
    await panel.locator('[data-prueba="reclamar-mandar"]').click()
    await expect(panel.locator('[data-prueba="reclamar-confirmar"]')).toContainText('¿Enviar el aviso a Talleres de Prueba, S.L.? Le llega un enlace de pago de 123,00 €.')
    await panel.getByRole('button', { name: 'No, todavía no' }).click()
    expect(e.pedidos).toHaveLength(2)
    await panel.locator('[data-prueba="reclamar-mandar"]').click()
    await panel.getByRole('button', { name: 'Sí, enviar' }).click()
    await expect(panel).toContainText('Gmail lo ha rechazado (prueba)', { timeout: 20_000 })
    expect(e.pedidos.at(-1)).toMatchObject({ recibo: 'rc-2', a_mano: true })
    await panel.getByRole('button', { name: 'Cancelar' }).click()
    expect(errores).toEqual([])
  })
}

test('R24c · Ajustes › Cobros a 1366: «Reclamar solo» apagado al nacer, encenderlo, días y avisos, y el texto con su vista previa', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Ajustes de la gestoría, en el ordenador')
  test.setTimeout(150_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  const errores: string[] = []
  page.on('pageerror', (x) => errores.push(x.message))
  const s = await entrarComo(page, CUENTA_A.email)
  const Q = await empresa(s)
  await comoGestoria(page, Q)
  const e = await simularRecobro(page)
  e.faltaTpv = 'Falta el TPV de Gestoría de Prueba Norte, S.L. en Ajustes › Cobros: sin él no hay enlace de pago y no se puede enviar ningún aviso.'
  await page.goto(`/conta/ajustes/cobros?empresa=${Q}`, { waitUntil: 'load' })
  const caja = page.locator('[data-prueba="ajustes-recobro"]')
  await expect(caja).toBeVisible({ timeout: 40_000 })
  await expect(caja.locator('[data-prueba="recobro-falta-tpv"]')).toContainText('Falta el TPV de Gestoría de Prueba Norte, S.L. en Ajustes › Cobros')
  await expect(caja.locator('[data-prueba="reclamar-solo"]')).toHaveText('Encender')
  await expect(caja).toContainText('apagado: no sale ningún aviso, tampoco confirmándolo')
  await expect(caja.locator('[data-prueba="recobro-frase"]')).toHaveText('3 avisos: los días 0, 3 y 6. El día 9, lo decide QBO.')
  await expect(caja.locator('[data-prueba="recobro-previa"]')).toContainText('Buenos días, Cliente de Ejemplo, S.L.:')
  await caja.scrollIntoViewIfNeeded()
  await foto(page, 'ajustes-apagado-1366')

  await caja.locator('[data-prueba="reclamar-solo"]').click()
  await expect(caja.locator('[data-prueba="recobro-aviso"]')).toHaveText('Encendido: los avisos de cada día salen cuando una persona los confirma.', { timeout: 20_000 })
  await expect(caja.locator('[data-prueba="reclamar-solo-estado"]')).toContainText('encendido: los avisos de cada día salen cuando una persona los confirma')
  await expect(caja.locator('[data-prueba="reclamar-solo"]')).toHaveText('Apagar')
  expect(e.interruptor).toEqual([true])

  await caja.locator('[data-prueba="recobro-cada"]').fill('16')
  await expect(caja.locator('[data-prueba="recobro-frase"]')).toHaveText('Entre aviso y aviso, de 1 a 15 días.')
  await caja.locator('[data-prueba="recobro-cada"]').fill('4')
  await caja.locator('[data-prueba="recobro-avisos"]').fill('2')
  await expect(caja.locator('[data-prueba="recobro-frase"]')).toHaveText('2 avisos: los días 0 y 4. El día 8, lo decide QBO.')
  await caja.locator('[data-prueba="recobro-cuerpo"]').fill('Hola {nombre}: {enlace}')
  await expect(caja).toContainText('«{nombre}», que no se puede rellenar')
  await expect(page.locator('[data-prueba="recobro-guardar"]')).toBeDisabled()
  await caja.locator('[data-prueba="recobro-cuerpo"]').fill('Hola, {cliente}. Puede pagar aquí: {enlace}. {empresa}')
  await expect(caja.locator('[data-prueba="recobro-previa"]')).toContainText('Hola, Cliente de Ejemplo, S.L.. Puede pagar aquí: [enlace de pago]. Gestoría de Prueba Norte, S.L.')
  await page.locator('[data-prueba="recobro-guardar"]').click()
  await expect(caja.locator('[data-prueba="recobro-aviso"]')).toHaveText('Guardado: 2 avisos, cada 4 días.', { timeout: 20_000 })
  expect(e.guardados.at(-1)).toMatchObject({ p_cada_dias: 4, p_avisos: 2, p_asunto: '', p_cuerpo: 'Hola, {cliente}. Puede pagar aquí: {enlace}. {empresa}' })
  await foto(page, 'ajustes-texto-1366')
  expect(e.pedidos).toHaveLength(0)
  expect(errores).toEqual([])
})
