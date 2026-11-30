/// <reference lib="dom" />
// tests/e2e/conta/r23i/enviar.spec.ts
//
// R23i · «Enviar las facturas» (después de emitir) y «Envío de facturas a clientes» en Ajustes, a 1366 y a 1920. La sesión,
// el marco y la cuenta de prueba son staging y el código de verdad. Lo que la pantalla LEE y ESCRIBE se simula
// (page.route): la base, el almacén del PDF y la función del servidor que manda el correo, que aquí NO llega a ningún
// proveedor: nunca sale un correo de verdad de una prueba. Todo inventado (T11).
//   1. Apagado: el aviso con su enlace a Ajustes, el botón «Enviar N facturas» sin poder pulsarse, y la lista: el correo
//      de la ficha o «Falta el correo · Ponerlo en la ficha».
//   2. Encendido: «Ver el correo» (de, para, asunto, texto y el PDF guardado); «Enviar 3 facturas» pregunta en claro
//      («Vas a enviar 3 facturas a 3 clientes desde …. ¿Enviar?»); «Cancelar» no manda nada; «Sí, enviar» manda las tres
//      (una no sale: su porqué en pantalla) y la lista dice «Enviada el …» o «No se envió: …».
//   3. «Reenviar» una ya enviada: pide confirmación y manda con «reenvío».
//   4. Ajustes › Ejercicio: el interruptor apagado al nacer, encender y apagar con su frase; el texto con su vista previa, y
//      una marca que no existe no deja guardar.
import { mkdirSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { CUENTA_A, entrarComo, type Sesion } from '../sesion'
import { rest } from '../api'
import { objeto, simularFacturarMes, type Fila } from './facturarMes'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const DIR = 'docs/conta/capturas/r23i'
const MES = '2026-11'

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

/** La base del envío y la función del servidor, simuladas. El estado vive aquí. */
async function simularEnvio(page: Page) {
  const e = {
    encendido: false, asunto: null as string | null, cuerpo: null as string | null,
    pedidos: [] as Fila[], encendidos: [] as boolean[], textos: [] as Fila[],
    ultimo: new Map<string, Fila>(),
  }
  const facturas = () => [
    { invoice_id: 'inv-101', serie: '1', cliente_codigo: 101, prueba: false, numero: '2026/1/2750', numero_n: 2750, fecha: '2026-12-01', total: 121, party_id: 'p101',
      cliente: 'Construcciones Ficticias, S.A.', correo: 'administracion@ejemplo.test', correo_vale: true },
    { invoice_id: 'inv-102', serie: '1', cliente_codigo: 102, prueba: false, numero: '2026/1/2751', numero_n: 2751, fecha: '2026-12-01', total: 121, party_id: 'p102',
      cliente: 'Talleres de Prueba, S.L.', correo: 'talleres@ejemplo.test', correo_vale: true },
    { invoice_id: 'inv-103', serie: '1', cliente_codigo: 103, prueba: false, numero: '2026/1/2752', numero_n: 2752, fecha: '2026-12-01', total: 145.2, party_id: 'p103',
      cliente: 'Cliente Nuevo de Prueba, S.L.', correo: null, correo_vale: false },
    { invoice_id: 'inv-104', serie: '1', cliente_codigo: 104, prueba: false, numero: '2026/1/2753', numero_n: 2753, fecha: '2026-12-01', total: 242, party_id: 'p104',
      cliente: 'Reformas de Prueba, S.L.', correo: 'reformas@ejemplo.test', correo_vale: true },
  ].map((f) => {
    const u = e.ultimo.get(f.invoice_id) ?? null
    return { ...f, pdf_path: `cuenta/ventas/${f.invoice_id}/0000000000000000.pdf`, con_pdf: true, envios: u ? 1 : 0, ultimo: u,
      ya_enviada: !!u && ['enviada', 'entregada'].includes(String(u.estado)) }
  })
  await page.route(/\/rest\/v1\/rpc\/conta_envio_facturas_del_mes/, (r) => objeto(r, {
    ajuste: { encendido: e.encendido, asunto: e.asunto, cuerpo: e.cuerpo, remitente: null, responder_a: null, encendido_at: e.encendido ? '2026-12-01T08:00:00Z' : null,
      encendido_por: e.encendido ? 'Admin Norte' : null, empresa_correo: 'gestoria@ejemplo.test' },
    facturas: facturas(),
  }))
  await page.route(/\/rest\/v1\/rpc\/conta_envio_facturas_encender/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    e.encendido = b.p_encendido === true; e.encendidos.push(e.encendido)
    return objeto(r, { encendido: e.encendido, frase: e.encendido ? 'Encendido: desde ahora se pueden enviar las facturas emitidas a los clientes.' : 'Apagado: no se puede enviar ninguna factura a los clientes.' })
  })
  await page.route(/\/rest\/v1\/rpc\/conta_envio_facturas_texto_guardar/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    e.textos.push(b); e.asunto = (b.p_asunto as string) || null; e.cuerpo = (b.p_cuerpo as string) || null
    return objeto(r, { frase: 'Guardado el texto del correo de las facturas.' })
  })
  // La función del servidor, simulada: NO llega a ningún proveedor. La 2751 «la rechaza el servicio de correo».
  await page.route(/\/functions\/v1\/conta-factura-enviar/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    e.pedidos.push(b)
    const f = facturas().find((x) => x.invoice_id === b.factura)!
    if (!e.encendido) return objeto(r, { enviado: false, texto: 'El envío de facturas a clientes está apagado en esta empresa: no se ha enviado nada.' })
    if (f.invoice_id === 'inv-102' && !b.reenvio) {
      e.ultimo.set(f.invoice_id, { estado: 'fallo', para: f.correo, at: '2026-12-01T09:30:00Z', enviada_at: null, motivo: 'el servicio de correo lo ha rechazado (prueba)', quien: 'Admin Norte' })
      return objeto(r, { enviado: false, texto: `No se ha enviado la ${f.numero} a ${f.correo}: el servicio de correo lo ha rechazado (prueba).` })
    }
    e.ultimo.set(f.invoice_id, { estado: 'enviada', para: f.correo, at: '2026-12-01T09:30:00Z', enviada_at: '2026-12-01T09:30:00Z', motivo: null, quien: 'Admin Norte' })
    return objeto(r, { enviado: true, texto: `Enviada la ${f.numero} a ${f.correo}.` })
  })
  // El PDF guardado: una URL firmada y un PDF mínimo.
  await page.route(/\/storage\/v1\/object\/sign\/conta-documentos\//, (r) => objeto(r, { signedURL: '/storage/v1/object/sign/conta-documentos/x.pdf?token=prueba' }))
  await page.route(/\/storage\/v1\/object\/sign\/conta-documentos\/x\.pdf/, (r) => r.fulfill({ status: 200, contentType: 'application/pdf', body: '%PDF-1.4\n%%EOF\n' }))
  return e
}

for (const tam of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }] as const) {
  test(`R23i · «Enviar las facturas» a ${tam.width}: apagado, la vista previa, la confirmación, enviar tres (una falla) y reenviar`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Facturar el mes, en el ordenador')
    test.setTimeout(180_000)
    await page.setViewportSize(tam)
    const errores: string[] = []
    page.on('pageerror', (x) => errores.push(x.message))
    const s = await entrarComo(page, CUENTA_A.email)
    const Q = await empresa(s)
    await simularFacturarMes(page, Q)
    const e = await simularEnvio(page)
    await page.goto(`/conta/ventas/clientes-y-cuotas/facturar?empresa=${Q}&mes=${MES}`, { timeout: 30_000 })
    await page.locator('[data-prueba="abrir-envio"]').getByRole('button', { name: 'Enviar las facturas' }).click({ timeout: 40_000 })
    const pantalla = page.locator('[data-prueba="enviar-facturas"]')
    await expect(page.getByRole('heading', { level: 1, name: 'Enviar las facturas de noviembre' })).toBeVisible({ timeout: 30_000 })

    // 1 · Apagado: el aviso, el botón sin poder pulsarse, y la lista con el correo de cada ficha.
    await expect(pantalla.locator('[data-prueba="envio-apagado"]')).toContainText('El envío de facturas a clientes está apagado en esta empresa')
    await expect(pantalla.locator('[data-prueba="envio-apagado"]').getByRole('link', { name: /Ajustes › Ejercicio/ })).toBeVisible()
    await expect(pantalla.locator('[data-prueba="enviar-todas"]')).toHaveText('Enviar 3 facturas')
    await expect(pantalla.locator('[data-prueba="enviar-todas"]')).toBeDisabled()
    await expect(pantalla.locator('[data-prueba="envio-resumen"]')).toContainText('3por enviar')
    await expect(pantalla.locator('[data-prueba="envio-resumen"]')).toContainText('1sin correo en la ficha')
    await expect(pantalla.locator('[data-prueba="envio-remitente"]')).toContainText('Salen desde Gestoría de Prueba Norte, S.L. vía Sumied <facturas@sumied.com>; las respuestas van a gestoria@ejemplo.test')
    const sinCorreo = pantalla.locator('[data-prueba="envio-2026/1/2752"]')
    await expect(sinCorreo).toContainText('Falta el correo')
    await expect(sinCorreo.getByRole('link', { name: 'Ponerlo en la ficha' })).toHaveAttribute('href', /p103/)
    await expect(pantalla.locator('[data-prueba="envio-2026/1/2750"]')).toContainText('administracion@ejemplo.test')
    await expect(pantalla.locator('[data-prueba="envio-2026/1/2750"]')).toContainText('Sin enviar')
    await foto(page, `apagado-${tam.width}`)
    expect(e.pedidos).toHaveLength(0)

    // 2 · Encendido (como si se hubiera encendido en Ajustes): la vista previa, la confirmación y el envío.
    e.encendido = true
    await page.locator('[data-prueba="enviar-facturas"]').getByRole('button', { name: '‹ Volver a «Facturar el mes»' }).click()
    await page.locator('[data-prueba="abrir-envio"]').getByRole('button', { name: 'Enviar las facturas' }).click()
    await expect(pantalla.locator('[data-prueba="envio-apagado"]')).toHaveCount(0, { timeout: 30_000 })
    await pantalla.locator('[data-prueba="envio-2026/1/2750"]').getByRole('button', { name: 'Ver el correo' }).click()
    const previa = pantalla.locator('[data-prueba="vista-previa"]')
    await expect(previa).toContainText('Así le llega a Construcciones Ficticias, S.A.')
    await expect(previa.locator('[data-prueba="previa-asunto"]')).toHaveText('Factura 2026/1/2750 · noviembre de 2026')
    await expect(previa.locator('[data-prueba="previa-cuerpo"]')).toContainText('Buenos días, Construcciones Ficticias, S.A.:')
    await expect(previa).toContainText('Factura 2026-1-2750.pdf')
    await expect(previa.getByRole('link', { name: 'Abrir el PDF' })).toBeVisible({ timeout: 15_000 })
    await foto(page, `vista-previa-${tam.width}`)
    await previa.getByRole('button', { name: 'Cerrar' }).click()

    await pantalla.locator('[data-prueba="enviar-todas"]').click()
    const confirmar = pantalla.locator('[data-prueba="confirmar-envio"]')
    await expect(confirmar).toHaveText(/Vas a enviar 3 facturas a 3 clientes desde Gestoría de Prueba Norte, S\.L\. vía Sumied <facturas@sumied\.com>\. ¿Enviar\?/)
    await foto(page, `confirmar-${tam.width}`)
    await confirmar.getByRole('button', { name: 'Cancelar' }).click()
    expect(e.pedidos).toHaveLength(0)
    await pantalla.locator('[data-prueba="enviar-todas"]').click()
    await confirmar.getByRole('button', { name: 'Sí, enviar' }).click()
    await expect(pantalla.locator('[data-prueba="envio-hecho"]')).toHaveText('Enviadas 2 de 3 facturas. No se envió 1: abajo, el porqué.', { timeout: 30_000 })
    await expect(pantalla.locator('[data-prueba="envio-fallos"]')).toContainText('2026/1/2751 (Talleres de Prueba, S.L.): No se ha enviado la 2026/1/2751 a talleres@ejemplo.test: el servicio de correo lo ha rechazado (prueba).')
    expect(e.pedidos.map((x) => [x.factura, x.reenvio])).toEqual([['inv-101', false], ['inv-102', false], ['inv-104', false]])
    await expect(pantalla.locator('[data-prueba="envio-2026/1/2750"]')).toContainText('Enviada el 01/12/2026 a las 10:30 a administracion@ejemplo.test')
    await expect(pantalla.locator('[data-prueba="envio-2026/1/2751"]')).toContainText('No se envió: el servicio de correo lo ha rechazado (prueba)')
    await expect(pantalla.locator('[data-prueba="enviar-todas"]')).toHaveText('Enviar 1 factura')
    await foto(page, `enviadas-${tam.width}`)

    // 3 · Reenviar una ya enviada: pregunta y manda con «reenvío».
    await pantalla.locator('[data-prueba="envio-2026/1/2750"]').getByRole('button', { name: 'Reenviar' }).click()
    await expect(confirmar).toContainText('Vas a enviar 1 factura a 1 cliente desde')
    await confirmar.getByRole('button', { name: 'Sí, enviar' }).click()
    await expect(pantalla.locator('[data-prueba="envio-hecho"]')).toHaveText('Enviada la 2026/1/2750 a administracion@ejemplo.test.', { timeout: 30_000 })
    expect(e.pedidos.at(-1)).toMatchObject({ factura: 'inv-101', reenvio: true })
    expect(errores).toEqual([])
  })
}

test('R23i · Ajustes › Ejercicio a 1366: «Envío de facturas a clientes» apagado al nacer, encender, el texto con su vista previa y apagar', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Ajustes de la gestoría, en el ordenador')
  test.setTimeout(150_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  const errores: string[] = []
  page.on('pageerror', (x) => errores.push(x.message))
  const s = await entrarComo(page, CUENTA_A.email)
  const Q = await empresa(s)
  await simularFacturarMes(page, Q)
  const e = await simularEnvio(page)
  await page.goto(`/conta/ajustes/ejercicio?empresa=${Q}`, { waitUntil: 'load' })
  const caja = page.getByRole('region', { name: 'Envío de facturas a clientes', exact: true })
  await expect(caja).toBeVisible({ timeout: 40_000 })
  await expect(caja.locator('[data-prueba="envio-facturas-estado"]')).toContainText('Apagado: no se puede enviar ninguna factura a los clientes.')
  await expect(caja.locator('[data-prueba="envio-asunto"]')).toHaveValue('Factura {numero} · {mes}')
  await expect(caja.locator('[data-prueba="envio-previa-ajuste"]')).toContainText('Factura 2026/1/2750 · noviembre de 2026')
  await caja.scrollIntoViewIfNeeded()
  await foto(page, 'ajustes-apagado-1366')

  await caja.getByRole('button', { name: 'Encender el envío' }).click()
  await expect(caja).toContainText('Encendido: desde ahora se pueden enviar las facturas emitidas a los clientes.', { timeout: 20_000 })
  await expect(caja.locator('[data-prueba="envio-facturas-estado"]')).toContainText('Encendido')
  expect(e.encendidos).toEqual([true])

  // Una marca que no existe no deja guardar; con las buenas, se guarda y la vista previa lo enseña.
  await caja.locator('[data-prueba="envio-asunto"]').fill('Factura {numero} por {importe}')
  await expect(caja).toContainText('«{importe}» no se puede rellenar')
  await expect(caja.getByRole('button', { name: 'Guardar el texto' })).toBeDisabled()
  await caja.locator('[data-prueba="envio-asunto"]').fill('Su factura {numero} de {mes}')
  await expect(caja.locator('[data-prueba="envio-previa-ajuste"]')).toContainText('Su factura 2026/1/2750 de noviembre de 2026')
  await caja.getByRole('button', { name: 'Guardar el texto' }).click()
  await expect(caja).toContainText('Guardado el texto del correo de las facturas.', { timeout: 20_000 })
  expect(e.textos.at(-1)).toMatchObject({ p_asunto: 'Su factura {numero} de {mes}', p_cuerpo: '' })
  await foto(page, 'ajustes-encendido-1366')

  await caja.getByRole('button', { name: 'Apagar el envío' }).click()
  await expect(caja).toContainText('Apagado: no se puede enviar ninguna factura a los clientes.', { timeout: 20_000 })
  expect(e.encendidos).toEqual([true, false])
  expect(e.pedidos).toHaveLength(0)
  expect(errores).toEqual([])
})
