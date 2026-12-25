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
//   R23s · POR EL GMAIL DE LA EMPRESA, con Google y Gmail SIMULADOS (la función conta-envio-gmail, también con page.route):
//   5. «Sale desde facturas@… (Gmail de …)» arriba; si Gmail pone un límite, se para y se dice.
//   6. Ajustes: sin el alta de Sumied en Google, el botón no va y lo dice; con ella, «Conectar con Google» (la vuelta,
//      simulada en la misma dirección), la dirección con su correo de prueba, «Ha llegado bien», «Conectado con Google ·
//      sale desde …», «hay que volver a conectar» y «Desconectar».
import { mkdirSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { CUENTA_A, entrarComo, type Sesion } from '../sesion'
import { rest } from '../api'
import { alPaso3, objeto, simularFacturarMes, type Fila } from './facturarMes'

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
    // R23s · El Gmail de la empresa: conectado y comprobado salvo que la prueba diga otra cosa.
    via: 'gmail' as 'gmail' | 'resend', alta: true, limite: false,
    gmail: { estado: 'conectada', desde: 'facturas@ejemplo.test', prueba_para: 'admin@ejemplo.test', prueba_at: '2026-12-01T08:00:00Z',
      comprobado_at: '2026-12-01T08:05:00Z', comprobado_por: 'Admin Norte', motivo: null, conectado_at: '2026-12-01T07:55:00Z', conectado_por: 'Admin Norte' } as Fila,
    gmailPedidos: [] as Fila[],
    nombres: [] as Fila[],
    // 25/12 · El envío automático: desconectado al nacer. `puede`: quien mira es el administrador de Sumied.
    solo: { conectado: false, at: null, por: null, puede: false, pendientes: 0, espera_dias: 5, emision_apagada: false } as Fila,
    solos: [] as Fila[],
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
      encendido_por: e.encendido ? 'Admin Norte' : null, empresa_correo: 'gestoria@ejemplo.test', via: e.via, gmail: e.gmail },
    facturas: facturas(),
  }))
  await page.route(/\/rest\/v1\/rpc\/conta_envio_solo_ver/, (r) => objeto(r, e.solo))
  await page.route(/\/rest\/v1\/rpc\/conta_envio_solo_poner/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    e.solos.push(b)
    e.solo = { ...e.solo, conectado: b.p_conectar === true, at: '2026-12-26T09:00:00Z', por: 'Admin Norte' }
    return objeto(r, { conectado: e.solo.conectado, frase: e.solo.conectado ? 'Conectado: desde ahora cada factura que haga Sumied sale sola a su cliente.' : 'Desconectado: las facturas se siguen haciendo, pero no sale ninguna sola a los clientes.' })
  })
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
    if (e.limite) {
      e.ultimo.set(f.invoice_id, { estado: 'fallo', para: f.correo, at: '2026-12-01T09:40:00Z', enviada_at: null, motivo: 'Gmail ha puesto un límite de envíos (prueba)', quien: 'Admin Norte' })
      return objeto(r, { enviado: false, limite: true, texto: `No se ha enviado la ${f.numero}: Gmail ha puesto un límite de envíos a esta cuenta por ahora. Las que faltan, se envían más tarde.` })
    }
    if (f.invoice_id === 'inv-102' && !b.reenvio) {
      e.ultimo.set(f.invoice_id, { estado: 'fallo', para: f.correo, at: '2026-12-01T09:30:00Z', enviada_at: null, motivo: 'el servicio de correo lo ha rechazado (prueba)', quien: 'Admin Norte' })
      return objeto(r, { enviado: false, texto: `No se ha enviado la ${f.numero} a ${f.correo}: el servicio de correo lo ha rechazado (prueba).` })
    }
    e.ultimo.set(f.invoice_id, { estado: 'enviada', para: f.correo, at: '2026-12-01T09:30:00Z', enviada_at: '2026-12-01T09:30:00Z', motivo: null, quien: 'Admin Norte' })
    return objeto(r, { enviado: true, texto: `Enviada la ${f.numero} a ${f.correo}.` })
  })
  // R23s · La función conta-envio-gmail, simulada: NO llega a Google. «Conectar» vuelve a la misma página con el código.
  await page.route(/\/functions\/v1\/conta-envio-gmail/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    e.gmailPedidos.push(b)
    if (b.accion === 'estado') return objeto(r, { ok: true, alta: e.alta, texto: '' })
    if (b.accion === 'conectar') {
      const u = new URL(String(b.origen) + '/conta/ajustes/ejercicio')
      u.searchParams.set('empresa', String(b.empresa)); u.searchParams.set('google_code', 'codigo-de-prueba'); u.searchParams.set('google_state', 'a'.repeat(64))
      return objeto(r, { ok: true, texto: 'Vas a Google.', url: u.toString() })
    }
    if (b.accion === 'vuelta') {
      e.gmail = { ...e.gmail, estado: 'conectada', motivo: null, comprobado_at: null, prueba_at: null }
      return objeto(r, { ok: true, texto: 'Conectado con Google. Ahora escribe desde qué dirección salen las facturas y manda el correo de prueba.' })
    }
    if (b.accion === 'desde') {
      e.gmail = { ...e.gmail, desde: String(b.desde).trim().toLowerCase(), prueba_para: 'admin@ejemplo.test', prueba_at: '2026-12-01T08:00:00Z', comprobado_at: null }
      return objeto(r, { ok: true, texto: 'Te he mandado un correo de prueba a admin@ejemplo.test. Ábrelo y mira qué pone en «De».' })
    }
    if (b.accion === 'desconectar') {
      e.gmail = { ...e.gmail, estado: 'sin_conectar', desde: null, comprobado_at: null, prueba_at: null }
      return objeto(r, { ok: true, texto: 'Desconectado: Sumied ya no puede enviar desde ese Gmail.' })
    }
    return objeto(r, { ok: false, texto: 'No sé hacer eso.' })
  })
  await page.route(/\/rest\/v1\/rpc\/conta_envio_gmail_comprobar/, (r) => {
    e.gmail = { ...e.gmail, comprobado_at: '2026-12-01T08:05:00Z', comprobado_por: 'Admin Norte' }
    return objeto(r, { bien: true, frase: `Comprobado: las facturas salen desde ${String(e.gmail.desde)}.` })
  })
  // A16 · El nombre que ve el cliente como remitente.
  await page.route(/\/rest\/v1\/rpc\/conta_envio_gmail_nombre/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    e.nombres.push(b)
    const n = String(b.p_nombre ?? '').replace(/\s+/g, ' ').trim() || null
    e.gmail = { ...e.gmail, nombre_remitente: n, nombre_remitente_at: '2026-12-03T09:00:00Z', nombre_remitente_por: 'Admin Norte' }
    return objeto(r, { nombre: n, frase: n ? `Guardado: las facturas salen con «${n}» como remitente.` : 'Guardado: las facturas salen con el nombre de la empresa como remitente.' })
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
    // F3 · «Enviar las facturas» está en «3 Revisar y emitir».
    await alPaso3(page)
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
    await expect(pantalla.locator('[data-prueba="envio-sale-desde"]')).toHaveText('Sale desde facturas@ejemplo.test (Gmail de Gestoría de Prueba Norte, S.L.)')
    await expect(pantalla.locator('[data-prueba="envio-remitente"]')).toContainText('Salen desde facturas@ejemplo.test; las respuestas van a facturas@ejemplo.test')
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
    await expect(confirmar).toHaveText(/Vas a enviar 3 facturas a 3 clientes desde facturas@ejemplo\.test\. ¿Enviar\?/)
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

    // 5 · R23s · Gmail pone un límite: se para y se dice; lo ya enviado no se repite.
    e.limite = true
    await pantalla.locator('[data-prueba="enviar-todas"]').click()
    await confirmar.getByRole('button', { name: 'Sí, enviar' }).click()
    await expect(pantalla.locator('[data-prueba="envio-fallos"]')).toContainText('Gmail ha puesto un límite de envíos por ahora: se ha parado.', { timeout: 30_000 })
    expect(e.pedidos.at(-1)).toMatchObject({ factura: 'inv-102', reenvio: false })
    await foto(page, `limite-gmail-${tam.width}`)
    expect(e.gmailPedidos).toHaveLength(0)
    expect(errores).toEqual([])
  })
}

for (const tam of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }] as const) {
  test(`R23s · Ajustes › Ejercicio a ${tam.width}: el Gmail de la empresa — sin alta, conectar, la dirección con su prueba, conectado, volver a conectar y desconectar`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Ajustes de la gestoría, en el ordenador')
    test.setTimeout(150_000)
    await page.setViewportSize(tam)
    const errores: string[] = []
    page.on('pageerror', (x) => errores.push(x.message))
    const s = await entrarComo(page, CUENTA_A.email)
    const Q = await empresa(s)
    await simularFacturarMes(page, Q)
    const e = await simularEnvio(page)
    e.encendido = true
    e.alta = false
    e.gmail = { estado: 'sin_conectar' }
    await page.goto(`/conta/ajustes/ejercicio?empresa=${Q}`, { waitUntil: 'load' })
    const caja = page.getByRole('region', { name: 'Envío de facturas a clientes', exact: true })
    const g = caja.locator('[data-prueba="gmail-tarjeta"]')
    await expect(g).toBeVisible({ timeout: 40_000 })

    // Sin el alta de Sumied en Google: el botón no va, y dice qué falta.
    await expect(g.locator('[data-prueba="gmail-estado"]')).toHaveText('Sin conectar')
    await expect(g.locator('[data-prueba="gmail-sin-alta"]')).toContainText('falta dar de alta Sumied en Google')
    await expect(g.locator('[data-prueba="gmail-conectar"]')).toBeDisabled()
    await expect(g).toContainText('un solo permiso: enviar correo')
    await expect(g).not.toContainText(/OAuth|token|scope/i)
    await g.scrollIntoViewIfNeeded()
    await foto(page, `ajustes-gmail-sin-alta-${tam.width}`)

    // Con el alta: «Conectar con Google» (la vuelta, simulada) y la dirección con su correo de prueba.
    e.alta = true
    await page.reload({ waitUntil: 'load' })
    await expect(g.locator('[data-prueba="gmail-conectar"]')).toBeEnabled({ timeout: 40_000 })
    await expect(g).toContainText('Google no ha verificado esta aplicación')
    await g.locator('[data-prueba="gmail-conectar"]').click()
    await expect(g).toContainText('Conectado con Google. Ahora escribe desde qué dirección salen las facturas', { timeout: 40_000 })
    await expect(page).not.toHaveURL(/google_code/)
    await expect(g.locator('[data-prueba="gmail-estado"]')).toHaveText('Conectado · falta la dirección')
    await g.locator('[data-prueba="gmail-desde"]').fill('Facturas@Ejemplo.test')
    await g.locator('[data-prueba="gmail-probar"]').click()
    await expect(g.locator('[data-prueba="gmail-comprobar"]')).toContainText('Te he mandado un correo de prueba a admin@ejemplo.test. Ábrelo: ¿en «De» pone facturas@ejemplo.test?', { timeout: 20_000 })
    await foto(page, `ajustes-gmail-prueba-${tam.width}`)
    await g.locator('[data-prueba="gmail-bien"]').click()
    await expect(g.locator('[data-prueba="gmail-conectado"]')).toHaveText('Conectado con Google · sale desde facturas@ejemplo.test', { timeout: 20_000 })
    await expect(g.locator('[data-prueba="gmail-estado"]')).toHaveText('Conectado')
    await expect(g).toContainText('Las respuestas de los clientes van a facturas@ejemplo.test')
    await foto(page, `ajustes-gmail-conectado-${tam.width}`)
    expect(e.gmailPedidos.map((x) => x.accion).filter((x) => x !== 'estado')).toEqual(['conectar', 'vuelta', 'desde'])

    // A16 · El nombre que ve el cliente como remitente: vacío (el de la empresa), uno con coma y acento, y guardado con su traza.
    const nombre = g.locator('[data-prueba="gmail-nombre"]')
    await expect(nombre).toContainText('Nombre que verá el cliente como remitente')
    await expect(nombre).toContainText('Si lo dejas vacío, sale el nombre de la empresa.')
    await expect(nombre.locator('[data-prueba="gmail-nombre-guardar"]')).toBeDisabled()
    await nombre.locator('[data-prueba="gmail-nombre-campo"]').fill('Asesoría de Prueba, S.L.')
    await expect(nombre.locator('[data-prueba="gmail-nombre-asi"]')).toHaveText('Así lo verá el cliente: Asesoría de Prueba, S.L. <facturas@ejemplo.test>')
    await nombre.locator('[data-prueba="gmail-nombre-guardar"]').click()
    await expect(nombre).toContainText('Guardado: las facturas salen con «Asesoría de Prueba, S.L.» como remitente.', { timeout: 20_000 })
    await expect(nombre).toContainText('Cambiado el', { timeout: 20_000 })
    await expect(nombre).toContainText('(Admin Norte)')
    expect(e.nombres).toHaveLength(1); expect(e.nombres[0]).toMatchObject({ p_nombre: 'Asesoría de Prueba, S.L.' })
    await foto(page, `ajustes-gmail-nombre-${tam.width}`)

    // Google retira el permiso: «hay que volver a conectar».
    e.gmail = { ...e.gmail, estado: 'reconectar', motivo: 'Google ya no deja' }
    await page.reload({ waitUntil: 'load' })
    await expect(g.locator('[data-prueba="gmail-estado"]')).toHaveText('Hay que volver a conectar', { timeout: 40_000 })
    await expect(g.locator('[data-prueba="gmail-reconectar"]')).toContainText('No se envía ninguna factura hasta que vuelvas a conectar.')
    await expect(g.locator('[data-prueba="gmail-conectar"]')).toHaveText('Volver a conectar')
    await foto(page, `ajustes-gmail-reconectar-${tam.width}`)

    // Desconectar, con su pregunta.
    e.gmail = { ...e.gmail, estado: 'conectada', motivo: null }
    await page.reload({ waitUntil: 'load' })
    await g.locator('[data-prueba="gmail-desconectar"]').click({ timeout: 40_000 })
    await g.getByRole('button', { name: 'Sí, desconectar' }).click()
    await expect(g).toContainText('Desconectado: Sumied ya no puede enviar desde ese Gmail.', { timeout: 20_000 })
    await expect(g.locator('[data-prueba="gmail-estado"]')).toHaveText('Sin conectar')
    expect(e.pedidos).toHaveLength(0)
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

test('25/12 · Ajustes › Ejercicio a 1366: «Envío automático» nace desconectado, solo lo cambia el administrador de Sumied y pregunta antes de conectar', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Ajustes de la gestoría, en el ordenador')
  test.setTimeout(150_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  const s = await entrarComo(page, CUENTA_A.email)
  const Q = await empresa(s)
  await simularFacturarMes(page, Q)
  const e = await simularEnvio(page)
  e.encendido = true
  await page.goto(`/conta/ajustes/ejercicio?empresa=${Q}`, { waitUntil: 'load' })
  const caja = page.locator('[data-prueba="envio-automatico"]')
  const estado = caja.locator('[data-prueba="envio-automatico-estado"]')
  await expect(estado).toContainText('Desconectado', { timeout: 40_000 })
  await expect(estado).toContainText('cuando han pasado 5 días hábiles completos desde el cargo')
  await expect(estado).toContainText('Solo lo cambia el administrador de Sumied.')
  await expect(caja.getByRole('button')).toHaveCount(0)

  e.solo = { ...e.solo, puede: true, pendientes: 2 }
  await page.reload({ waitUntil: 'load' })
  await expect(estado).toContainText('Ahora hay 2 facturas ya hechas sin enviar.', { timeout: 40_000 })
  await caja.getByRole('button', { name: 'Conectar el envío automático' }).click()
  const pregunta = caja.locator('[data-prueba="envio-automatico-pregunta"]')
  await expect(pregunta).toContainText('Hay 2 facturas ya hechas sin enviar: saldrán a sus clientes en la próxima pasada.')
  await caja.scrollIntoViewIfNeeded()
  await foto(page, 'envio-automatico-pregunta-1366')
  await pregunta.getByRole('button', { name: 'Cancelar' }).click()
  expect(e.solos).toEqual([])
  await caja.getByRole('button', { name: 'Conectar el envío automático' }).click()
  await pregunta.getByRole('button', { name: 'Sí, conectar' }).click()
  await expect(caja).toContainText('Conectado: desde ahora cada factura que haga Sumied sale sola a su cliente.', { timeout: 20_000 })
  await expect(estado).toContainText('Conectado desde el 26 de diciembre de 2026 (Admin Norte)')
  await foto(page, 'envio-automatico-conectado-1366')
  await caja.getByRole('button', { name: 'Desconectar el envío automático' }).click()
  await expect(estado).toContainText('Desconectado desde el 26 de diciembre de 2026', { timeout: 20_000 })
  expect(e.solos).toEqual([{ p_company: Q, p_conectar: true }, { p_company: Q, p_conectar: false }])
  expect(e.pedidos).toHaveLength(0)
})
