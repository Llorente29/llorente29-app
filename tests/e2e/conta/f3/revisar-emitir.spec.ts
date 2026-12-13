/// <reference lib="dom" />
// tests/e2e/conta/f3/revisar-emitir.spec.ts
//
// F3b-2 · «Facturar el mes» de DICIEMBRE (sin «Añadir»), a 1366×768 y a 1920×1080:
//   · paso 2, a los dos anchos: el texto de cada caso se lleva el ancho libre y cabe en 3 líneas («ver más» si es largo), y a quién
//     se pregunta es el despacho de la cuenta; un cobro cuya ficha no tiene dirección sale con su motivo (el que guardó la base al apuntar el mes) y «Completar la
//     ficha», que abre la ficha del cliente en sus datos y vuelve a este paso; un cobro del banco cuyo concepto dice SUPLIDO sale
//     propuesto como «Es un suplido recibido» y, al confirmarlo, se apunta con conta_banco_suplido_recibido (a la 555);
//   · paso 3: lo que se va a emitir YA (las cuatro facturas de lo cobrado, sin pasos intermedios), con su número y su fecha; sin el
//     visto bueno de la gestoría no se emite y lo dice; con él, «Emitir 4 facturas» se puede pulsar; ningún «Añadir» ni «Mandar»;
//   · después de emitir: el aviso verde con lo emitido y el botón principal «Enviar 3 facturas a los clientes», con cuántas tienen
//     correo y cuántas no; antes de enviar dice a quién y desde dónde, y al enviar dice cuántas salieron.
// Lo que la pantalla lee se simula con los datos inventados de la e2e del R23 (tests/e2e/conta/r23i/facturarMes.ts), en diciembre,
// y aquí lo del F3b (apuntar el mes, por qué no entra cada cobro, la emisión y el envío). Nada de datos reales (T11).
import { mkdirSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { CUENTA_A, entrarComo, type Sesion } from '../sesion'
import { rest } from '../api'
import { json, objeto, simularFacturarMes, type Fila } from '../r23i/facturarMes'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const DIR = 'docs/conta/capturas/f3'
const MES = '2026-12'
const A3 = 'mov:00000000-0000-4000-8000-0000000000b3'
const A4 = 'mov:00000000-0000-4000-8000-0000000000b4'

async function empresa(s: Sesion): Promise<string> {
  const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
  const id = (r.datos ?? [])[0]?.id
  if (!id) throw new Error(`La cuenta de prueba A no tiene empresas (HTTP ${r.status}).`)
  return id
}

/** Lo del F3b: diciembre apuntado, por qué no entra cada cobro, emitir y enviar. `emitido`: las cuatro facturas ya emitidas. */
async function simularDiciembre(page: Page, emitido: boolean) {
  const e = { vistoBueno: null as Fila | null, suplidos: [] as Fila[], vb: [] as Fila[], enviadas: [] as string[], apuntes: 0 }
  // Dos cobros del banco sin decidir: el de la 103 (su ficha no tiene dirección) y uno cuyo concepto dice SUPLIDO.
  const cobro = (clave: string, importe: number, codigo: number | null, texto: string, estado: string) => ({ clave, tipo: 'banco', movementId: clave.slice(4), fecha: `${MES}-09`, importe, via: 'transferencia',
    estado, texto, codigo, recibos: [], decision: null })
  await page.route(/\/functions\/v1\/conta-cegid-mandar/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    if (b.accion === 'banco_leer') return objeto(r, { ok: true, cobros: emitido ? [] : [cobro(A3, 145.2, 103, 'TRANSF. CLIENTE NUEVO DE PRUEBA', 'casado'), cobro(A4, 500, null, 'SUPLIDO TASAS REGISTRO 0001', 'pendiente')], facturados: {}, frase: 'Leído.' })
    return objeto(r, { ok: false, error: 'La prueba no simula esto.' })
  })
  await page.route(/\/functions\/v1\/conta-f3-apuntar/, (r) => { e.apuntes++; return objeto(r, { ok: true, frase: '5 cobros entran en lo que se emite (0 líneas nuevas ahora); 1 no entra.', lineas_nuevas: 0 }) })
  await page.route(/\/rest\/v1\/conta_cobro_emision\?/, (r) => json(r, [
    ...['PM1', 'PM2', 'PM3', 'PM4', 'PM5'].map((k) => ({ clave: k, entra: true, motivo: null, party_id: null })),
    { clave: A3, entra: false, motivo: 'Le falta la dirección en la ficha.', party_id: '00000000-0000-4000-8000-0000000f3b03' }]))
  await page.route(/\/rest\/v1\/conta_banco_cobro\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/conta_banco_decision\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/conta_crm_bitrix_crudo\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/rpc\/conta_qbo_cuentas_555/, (r) => objeto(r, { siguiente: '55500002', cuentas: [] }))
  await page.route(/\/rest\/v1\/rpc\/conta_banco_suplido_recibido$/, (r) => { e.suplidos.push((r.request().postDataJSON() ?? {}) as Fila)
    return objeto(r, { cuenta: '55500002', frase: 'Apuntado: es un suplido recibido de 500,00 €. No se factura: va a la 55500002 (Suplidos Sociedad Ejemplo), con su asiento propuesto banco → 55500002.' }) })
  // Lo ya facturado: nada, o los cinco cobros (las cuatro facturas emitidas).
  await page.route(/\/rest\/v1\/conta_gc_cobro_factura\?/, (r) => json(r, emitido ? ['PM1', 'PM2', 'PM3', 'PM4', 'PM5'].map((gc_id) => ({ gc_id })) : []))
  // La emisión: la numeración (en simularFacturarMes), el mes, Contasimple, el avance, la relación, la comprobación y las fechas.
  const emitidas = [[101, 'Construcciones Ficticias, S.A.', 121], [102, 'Talleres de Prueba, S.L.', 121], [103, 'Cliente Nuevo de Prueba, S.L.', 145.2], [104, 'Reformas de Prueba, S.L.', 242]] as const
  await page.route(/\/rest\/v1\/conta_factura_sumied_mes\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/rpc\/conta_factura_sumied_puede_volver/, (r) => objeto(r, { puede: false, porque: 'Desde diciembre no se manda nada a Cegid.' }))
  await page.route(/\/rest\/v1\/conta_factura_sumied_emitida\?/, (r) => json(r, emitido ? emitidas.map(([c, , t], i) => ({ cliente: c, serie: '1', invoice_id: `inv-${c}`, prueba: false,
    customer_invoice: { number_text: `2026/1/${2754 + i}`, issue_date: '2026-12-04', total: t, pdf_path: 'x.pdf' } })) : []))
  await page.route(/\/rest\/v1\/rpc\/conta_qbo_contasimple_del_mes/, (r) => objeto(r, { facturas: [], fuera: [], n: 0, cent: 0, mes_servicio: null }))
  await page.route(/\/rest\/v1\/rpc\/conta_qbo_simplificadas_del_mes/, (r) => objeto(r, { mes: MES, serie_lista: true, ejercicio: 2026, siguiente: 1, simplificadas: [] }))
  await page.route(/\/rest\/v1\/rpc\/conta_qbo_emision_avance/, (r) => objeto(r, emitido ? { estado: 'hecho', n: 4, hechas: 4, series: [{ serie: '1', n: 4, hechas: 4, primera: '2026/1/2754', ultima: '2026/1/2757' }], texto: 'Emitidas las 4 facturas de 2026-12.' } : { estado: 'nada' }))
  await page.route(/\/rest\/v1\/rpc\/conta_qbo_relacion_del_mes/, (r) => objeto(r, { mes: MES, facturas: [], total_facturas: 0, total_cobros: 0, cobrado_cent: 0, diferencia_cent: 0, cuadra: true, cobros: [], fuera: [] }))
  await page.route(/\/rest\/v1\/rpc\/conta_qbo_comprobar/, (r) => objeto(r, { ok: true, fallos: [], lote: null, frase: 'Comprobadas: se pueden emitir.' }))
  await page.route(/\/rest\/v1\/rpc\/conta_qbo_fechas_del_lote/, (r) => objeto(r, { series: [{ serie: '1', n: 4, desde: '2026-12-04', hasta: '2026-12-04', arrastradas: 0, ultima: '2026-12-02' }] }))
  await page.route(/\/rest\/v1\/rpc\/conta_qbo_cuentas_suplido/, (r) => objeto(r, { siguiente: '52100001', clientes: [] }))
  // El visto bueno de la gestoría: se da con conta_factura_visto_bueno_dar y se lee después.
  await page.route(/\/rest\/v1\/conta_factura_visto_bueno\?/, (r) => json(r, e.vistoBueno ? [e.vistoBueno] : []))
  await page.route(/\/rest\/v1\/rpc\/conta_factura_visto_bueno_dar/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    e.vb.push(b)
    e.vistoBueno = { serie: '1', total: Number(b.p_total), facturas: Number(b.p_facturas), quien: 'Usuario Ejemplo', at: new Date().toISOString() }
    return objeto(r, { frase: `Visto bueno apuntado: ${b.p_facturas} facturas, ${String(b.p_total).replace('.', ',')} €.` })
  })
  // El envío: tres con correo y una sin correo en su ficha; por el servicio de correo de Sumied.
  await page.route(/\/rest\/v1\/rpc\/conta_envio_facturas_del_mes/, (r) => objeto(r, { ajuste: { encendido: true, via: 'resend', remitente: 'facturas@despacho-ejemplo.invalid', empresa_correo: 'gestoria@ejemplo.test' },
    facturas: emitidas.map(([c, nombre, t], i) => ({ invoice_id: `inv-${c}`, serie: '1', cliente_codigo: c, prueba: false, numero: `2026/1/${2754 + i}`, fecha: '2026-12-04', total: t, party_id: `p${c}`, cliente: nombre,
      correo: c === 104 ? null : `cliente${c}@ejemplo.invalid`, correo_vale: c !== 104, pdf_path: 'x.pdf', con_pdf: true, envios: e.enviadas.includes(`inv-${c}`) ? 1 : 0, ya_enviada: e.enviadas.includes(`inv-${c}`), ultimo: null })) }))
  await page.route(/\/functions\/v1\/conta-factura-enviar/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    e.enviadas.push(String(b.factura))
    return objeto(r, { enviado: true, texto: 'Enviada.' })
  })
  return e
}

async function entrar(page: Page, tam: { width: number; height: number }, emitido: boolean, paso = '') {
  await page.setViewportSize(tam)
  const s = await entrarComo(page, CUENTA_A.email)
  const Q = await empresa(s)
  await simularFacturarMes(page, Q, MES)
  const sim = await simularDiciembre(page, emitido)
  await page.goto(`/conta/ventas/clientes-y-cuotas/facturar?empresa=${Q}&mes=${MES}${paso}`, { timeout: 30_000 })
  const f3 = page.locator('[data-prueba="f3"]')
  await expect(f3.getByRole('heading', { level: 1, name: 'Facturar diciembre' })).toBeVisible({ timeout: 40_000 })
  return { f3, sim, Q }
}

for (const tam of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }] as const) {
  test(`F3b-2 · diciembre a ${tam.width}: «Completar la ficha» y el suplido en el paso 2; el paso 3 sin «Añadir», con su visto bueno`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Facturar el mes, en el ordenador')
    test.setTimeout(150_000)
    const errores: string[] = []
    page.on('pageerror', (x) => errores.push(x.message))
    const { f3, sim, Q } = await entrar(page, tam, false)
    mkdirSync(DIR, { recursive: true })
    await page.evaluate(() => document.fonts.ready)
    // Diciembre se apunta solo al abrir (sin «Añadir»).
    await expect.poll(() => sim.apuntes).toBeGreaterThan(0)
    await expect(f3.locator('[data-prueba="lo-cobrado"]')).toBeVisible()
    await page.screenshot({ path: `${DIR}/f3b2_paso1_${tam.width}.png` })

    // Paso 2 · la 103: su motivo y «Completar la ficha»; el SUPLIDO, propuesto como suplido recibido.
    await f3.locator('[data-prueba="f3-paso-2"]').click()
    const p2 = f3.locator('[data-prueba="falta-decidir"]')
    const ficha = p2.locator(`[data-prueba="grupo-dato"] [data-prueba="caso"][data-clave="${A3}"]`)
    // Su motivo: como línea propia si hay propuesta, o como el texto del caso si no la hay (nunca dos veces).
    await expect(ficha).toContainText('Le falta la dirección en la ficha.')
    expect((await ficha.textContent())!.split('Le falta la dirección en la ficha.').length).toBe(2)
    await expect(ficha.locator('[data-prueba="que-hacer"]')).toContainText('calle, código postal y población')
    await expect(ficha.locator('[data-prueba="completar"]')).toHaveText('Completar la ficha')
    const sup = p2.locator(`[data-prueba="caso"][data-clave="${A4}"]`)
    await expect(sup.locator('[data-prueba="marca-suplido"]')).toHaveText('Puede ser un suplido recibido: confírmalo')
    await expect(p2).not.toContainText(/Añadir|Mandar|incidencia/)
    // El texto de cada caso se lleva el ancho libre (nunca una columna de 80 px) y cabe en 3 líneas; lo largo, con «ver más».
    for (const t of await p2.locator('[data-prueba="caso"] .f3d-texto').all()) expect((await t.boundingBox())!.width).toBeGreaterThan(380)
    for (const t of await p2.locator('[data-prueba="texto-caso"]').all()) expect((await t.boundingBox())!.height).toBeLessThanOrEqual(66)
    await sup.locator('[data-prueba="ver-mas"]').click()
    // A quién se pregunta: el despacho de la cuenta, no un nombre escrito a mano.
    await expect(sup.locator('[data-prueba="texto-caso"]')).toContainText('se pregunta a Gestoría de Prueba Norte, S.L.')
    await expect(p2).not.toContainText('QBO')
    await sup.locator('[data-prueba="ver-menos"]').click()
    await page.screenshot({ path: `${DIR}/f3b2_paso2_completar_ficha_${tam.width}.png` })

    // «Es un suplido recibido»: pregunta a nombre de quién y a qué 555, y lo apunta (conta_banco_suplido_recibido).
    await sup.locator('[data-prueba="es-suplido"]').click()
    const modal = page.locator('[data-prueba="confirmar-suplido"]')
    await modal.locator('[data-prueba="suplido-titular"]').fill('Sociedad Ejemplo en Constitución')
    await page.screenshot({ path: `${DIR}/f3b2_paso2_suplido_${tam.width}.png` })
    await modal.locator('[data-prueba="si-suplido"]').click()
    await expect.poll(() => sim.suplidos.length).toBe(1)
    expect(sim.suplidos[0]).toMatchObject({ p_clave: A4, p_titular: 'Sociedad Ejemplo en Constitución' })
    await expect(p2.locator('[data-prueba="decidido-hoy"] [data-prueba="deshacer-decision"]')).toHaveCount(1)

    // «Completar la ficha»: la ficha del cliente, en sus datos, con la vuelta a este paso.
    await ficha.locator('[data-prueba="completar"]').click()
    await expect(page).toHaveURL(/\/clientes-y-cuotas\/cliente\/00000000-0000-4000-8000-0000000f3b03\?.*pestana=contacto.*volver=/)
    expect(decodeURIComponent(page.url())).toContain(`facturar?empresa=${Q}&mes=${MES}&paso=2`)

    // Paso 3 · lo que se emite ya: cuatro facturas, con su número; sin el visto bueno no se emite.
    await page.goto(`/conta/ventas/clientes-y-cuotas/facturar?empresa=${Q}&mes=${MES}&paso=3`, { timeout: 30_000 })
    const p3 = page.locator('[data-prueba="revisar-emitir"]')
    await expect(p3.locator('[data-prueba="fila-factura"]')).toHaveCount(4, { timeout: 40_000 })
    await expect(p3.locator('[data-prueba="titulo-paso3"]')).toHaveText('Facturas que se van a emitir')
    await expect(p3.locator('[data-prueba="resumen3-facturas"]')).toHaveText('4 facturas')
    await expect(p3.locator('[data-prueba="resumen3-total"]')).toHaveText('629,20 €')
    await expect(p3.locator('[data-prueba="rango-1"]')).toHaveText('2026/1/2754 – 2026/1/2757')
    await expect(p3.locator('[data-prueba="por-que-no-emitir"]')).toHaveText('Falta el visto bueno de la gestoría.')
    await expect(p3.locator('[data-prueba="emitir"]')).toBeDisabled()
    await expect(p3).not.toContainText(/Añadir|Mandar|Cegid|incidencia/)
    await page.screenshot({ path: `${DIR}/f3b2_paso3_${tam.width}.png` })

    // El visto bueno de la gestoría: de esta lista (4 facturas, 629,20 €); con él, «Emitir 4 facturas».
    await p3.locator('[data-prueba="visto-bueno"]').click()
    await expect.poll(() => sim.vb.length).toBe(1)
    expect(sim.vb[0]).toMatchObject({ p_serie: '1', p_total: '629.20', p_facturas: 4 })
    await expect(p3.locator('[data-prueba="visto-bueno"]')).toHaveAttribute('data-si', 'si')
    await expect(p3.locator('[data-prueba="emitir"]')).toBeEnabled()
    await expect(p3.locator('[data-prueba="emitir"]')).toHaveText('Emitir 4 facturas')
    await page.screenshot({ path: `${DIR}/f3b2_paso3_visto_bueno_${tam.width}.png` })
    expect(errores).toEqual([])
  })

  test(`F3b-2 · diciembre a ${tam.width}, ya emitido: «Enviar 3 facturas a los clientes», con correo y sin correo, y antes dice qué hará`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Facturar el mes, en el ordenador')
    test.setTimeout(120_000)
    const errores: string[] = []
    page.on('pageerror', (x) => errores.push(x.message))
    const { sim } = await entrar(page, tam, true, '&paso=3')
    const p3 = page.locator('[data-prueba="revisar-emitir"]')
    await expect(p3.locator('[data-prueba="emitidas"]')).toContainText('Emitidas: 4 facturas (2026/1/2754 a la 2026/1/2757)', { timeout: 40_000 })
    await expect(p3.locator('[data-prueba="nada-que-emitir"]')).toContainText('Todo lo cobrado ya tiene su factura')
    const enviar = p3.locator('[data-prueba="enviar-clientes"]')
    await expect(enviar).toHaveText('✉ Enviar 3 facturas a los clientes')
    await expect(p3.locator('[data-prueba="correos"]')).toContainText('3 con correo · 1 sin correo')
    await expect(p3.locator('[data-prueba="envio-desde"]')).toContainText('facturas@despacho-ejemplo.invalid')
    mkdirSync(DIR, { recursive: true })
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: `${DIR}/f3b2_paso3_tras_emitir_${tam.width}.png` })

    // Antes de enviar, dice a cuántos y desde dónde; sin el «Sí», no sale nada.
    await enviar.click()
    const conf = page.locator('[data-prueba="confirmar-envio"]')
    await expect(conf.locator('[data-prueba="frase-envio"]')).toContainText('Vas a enviar 3 facturas a 3 clientes desde')
    await expect(conf.locator('[data-prueba="frase-envio"]')).toContainText('1 factura se queda sin enviar porque su ficha no tiene correo.')
    await page.screenshot({ path: `${DIR}/f3b2_paso3_confirmar_envio_${tam.width}.png` })
    expect(sim.enviadas).toEqual([])
    await conf.locator('[data-prueba="si-enviar"]').click()
    await expect(p3.locator('[data-prueba="envio-hecho"]')).toContainText('Enviadas 3 de 3 facturas', { timeout: 20_000 })
    expect(sim.enviadas.sort()).toEqual(['inv-101', 'inv-102', 'inv-103'])
    expect(errores).toEqual([])
  })
}
