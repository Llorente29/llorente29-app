/// <reference lib="dom" />
// tests/e2e/conta/f3/falta-decidir.spec.ts
//
// F3c-1 · «Facturar el mes», paso 2 «Lo que falta decidir», a 1366×768 y a 1456×816: los cobros por decidir del paso 1 son los
// del paso 2 (mismo número, en cobros); cada caso con su propuesta «cliente · servicio» y su porqué; «Cambiar ▾» con sus
// cuatro opciones; «Aceptar» escribe con conta_banco_decidir (lo de siempre) y lo aceptado baja a «Decidido hoy»; el paso 1 y
// el indicador cambian a la vez; «Deshacer» usa conta_banco_decision_deshacer y el cobro vuelve.
// Lo que la pantalla lee se simula con los datos inventados de la e2e del R23 (tests/e2e/conta/r23i/facturarMes.ts) y, aquí,
// dos cobros del banco de noviembre: 121,00 € de la 101 (el motor la casó y en octubre se le facturó 121,00 € con el 00001) y
// 312,00 € sin nombre de quien paga. Nada de datos reales (T11).
import { mkdirSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { CUENTA_A, entrarComo, type Sesion } from '../sesion'
import { rest } from '../api'
import { json, objeto, simularFacturarMes, type Fila } from '../r23i/facturarMes'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const DIR = 'docs/conta/capturas/f3'
const MES = '2026-11'
const A1 = 'mov:00000000-0000-4000-8000-0000000000a1'
const A2 = 'mov:00000000-0000-4000-8000-0000000000a2'

async function empresa(s: Sesion): Promise<string> {
  const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
  const id = (r.datos ?? [])[0]?.id
  if (!id) throw new Error(`La cuenta de prueba A no tiene empresas (HTTP ${r.status}).`)
  return id
}

async function simularPaso2(page: Page) {
  const decididas: Fila[] = []
  const deshechas: Fila[] = []
  let decidido = false
  const cobro = (clave: string, importe: number, codigo: number | null, texto: string, estado: string) => ({ clave, tipo: 'banco', movementId: clave.slice(4), fecha: `${MES}-10`, importe, via: 'transferencia',
    estado, texto, codigo, recibos: [], decision: null as Fila | null })
  const leer = () => {
    const a = cobro(A1, 121, 101, 'TRANSF. CONSTRUCCIONES FICTICIAS', 'casado')
    if (decidido) a.decision = { decision: 'facturar', concepto: '00001', cliente: 101, texto: null, quien: 'Usuario Ejemplo', at: '2026-12-12T10:00:00Z' }
    return [a, cobro(A2, 312, null, 'TRANSF. 0001 SIN CONCEPTO', 'pendiente')]
  }
  // Lo leído de Cegid: la de octubre de la 101 con su línea del 00001 (lo que paga otros meses).
  await page.route(/\/rest\/v1\/conta_cegid_factura\?/, (r) => json(r, /offset=1000|range=1000/.test(r.request().url()) || (r.request().headers()['range'] ?? '').startsWith('1000') ? []
    : [{ ejercicio: 2026, serie: '1', codigo: 2700, cliente: 101, nif: null, fecha_cegid: 20261005, total: 121, retencion: 0, porcentaje_retencion: null, lineas: [{ codigoConcepto: '00001' }] }]))
  await page.route(/\/functions\/v1\/conta-cegid-mandar/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Fila
    if (b.accion === 'banco_leer') return objeto(r, { ok: true, cobros: leer(), facturados: {}, frase: 'Leído.' })
    return objeto(r, { ok: false, error: 'La prueba no simula esto.' })
  })
  await page.route(/\/rest\/v1\/conta_banco_cobro\?/, (r) => json(r, [{ movement_id: A1.slice(4), fecha: `${MES}-10`, porque: 'El que paga: «CONSTRUCCIONES FICTICIAS»', ordenante: 'CONSTRUCCIONES FICTICIAS' },
    { movement_id: A2.slice(4), fecha: `${MES}-10`, porque: 'El concepto no dice quién paga', ordenante: null }]))
  await page.route(/\/rest\/v1\/conta_banco_decision\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/conta_crm_bitrix_crudo\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/rpc\/conta_banco_decidir/, (r) => { decididas.push((r.request().postDataJSON() ?? {}) as Fila); decidido = true
    return objeto(r, { decision: 'facturar', frase: 'Apuntado: se factura al cliente 101 de Cegid con el concepto 00001.' }) })
  await page.route(/\/rest\/v1\/rpc\/conta_banco_decision_deshacer/, (r) => { deshechas.push((r.request().postDataJSON() ?? {}) as Fila); decidido = false
    return objeto(r, { frase: 'Deshecho: vuelve a «Lo que falta decidir».' }) })
  return { decididas, deshechas }
}

for (const tam of [{ width: 1366, height: 768 }, { width: 1456, height: 816 }] as const) {
  test(`F3c-1 · «Lo que falta decidir» a ${tam.width}: propuesta y porqué, Aceptar, Decidido hoy y Deshacer, contado en cobros`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Facturar el mes, en el ordenador')
    test.setTimeout(150_000)
    await page.setViewportSize(tam)
    const errores: string[] = []
    page.on('pageerror', (x) => errores.push(x.message))
    const s = await entrarComo(page, CUENTA_A.email)
    const Q = await empresa(s)
    await simularFacturarMes(page, Q)
    const sim = await simularPaso2(page)
    await page.goto(`/conta/ventas/clientes-y-cuotas/facturar?empresa=${Q}&mes=${MES}`, { timeout: 30_000 })
    const f3 = page.locator('[data-prueba="f3"]')
    await expect(f3.getByRole('heading', { level: 1, name: 'Facturar noviembre' })).toBeVisible({ timeout: 40_000 })

    // Un único dato: 2 por decidir en el indicador, en el paso 1 y en el paso 2.
    await expect(f3.locator('[data-prueba="f3-paso-2"]')).toContainText('2 por decidir')
    await expect(f3.locator('[data-prueba="resumen-falta"]')).toHaveText('2 · 433,00 €')
    await f3.locator('[data-prueba="decidir"]').click()
    const p2 = f3.locator('[data-prueba="falta-decidir"]')
    await expect(p2.locator('[data-prueba="resumen2-cobros"]')).toContainText('2 cobros de')
    await expect(p2.locator('[data-prueba="resumen2-falta"]')).toHaveText('433,00 €')

    // Listo: la 101 · Gestoría mensual, con su porqué (el motor y lo que paga otros meses).
    const listo = p2.locator('[data-prueba="grupo-listo"]')
    await expect(listo.locator('[data-prueba="grupo-cobros"]')).toHaveText('1 cobro')
    const caso = listo.locator(`[data-prueba="caso"][data-clave="${A1}"]`)
    await expect(caso.locator('[data-prueba="propuesta"]')).toContainText('Construcciones Ficticias, S.A.')
    await expect(caso.locator('[data-prueba="porque"]')).toHaveText('el nombre de quien paga coincide con su ficha · es lo que paga otros meses')
    // Sin nombre de quien paga: en su grupo, sin propuesta.
    await expect(p2.locator(`[data-prueba="grupo-sin"] [data-prueba="caso"][data-clave="${A2}"]`)).toBeVisible()

    // «Cambiar ▾»: sus cuatro opciones.
    await caso.locator('[data-prueba="cambiar"]').click()
    const menu = caso.locator('[data-prueba="menu-cambiar"]')
    for (const x of ['otro-cliente', 'otro-servicio', 'no-es-cliente', 'dejar']) await expect(menu.locator(`[data-prueba="${x}"]`)).toBeVisible()
    mkdirSync(DIR, { recursive: true })
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: `${DIR}/falta_decidir_menu_${tam.width}.png` })
    await caso.locator('[data-prueba="cambiar"]').click()
    await expect(menu).toHaveCount(0)
    await page.screenshot({ path: `${DIR}/falta_decidir_${tam.width}.png` })

    // Aceptar escribe donde siempre (conta_banco_decidir) y baja a «Decidido hoy»; el paso 1 y el indicador, a la vez.
    await caso.locator('[data-prueba="aceptar"]').click()
    await expect.poll(() => sim.decididas.length).toBe(1)
    expect(sim.decididas[0]).toMatchObject({ p_clave: A1, p_decision: 'facturar', p_concepto: '00001', p_cliente: 101 })
    const hecho = p2.locator('[data-prueba="decidido-hoy"]')
    await expect(hecho.locator('[data-prueba="decidido"]')).toHaveCount(1)
    await expect(f3.locator('[data-prueba="f3-paso-2"]')).toContainText('1 por decidir')
    await expect(p2.locator('[data-prueba="resumen2-falta"]')).toHaveText('312,00 €')
    await expect(p2.locator('[data-prueba="resumen2-hecho"]')).toHaveText('1')
    await page.screenshot({ path: `${DIR}/decidido_hoy_${tam.width}.png` })

    // Deshacer: conta_banco_decision_deshacer, y vuelve a faltar.
    await hecho.locator('[data-prueba="deshacer-decision"]').click()
    await expect.poll(() => sim.deshechas.length).toBe(1)
    expect(sim.deshechas[0]).toMatchObject({ p_clave: A1 })
    await expect(f3.locator('[data-prueba="f3-paso-2"]')).toContainText('2 por decidir')
    await expect(p2.locator('[data-prueba="resumen2-falta"]')).toHaveText('433,00 €')
    await expect(p2.locator('[data-prueba="decidido-hoy"]')).toHaveCount(0)

    // «Seguir a revisar y emitir» lleva al paso 3 de siempre.
    await p2.locator('[data-prueba="seguir"]').click()
    await expect(f3.locator('[data-prueba="f3-cuerpo-3"] [data-prueba="paso-3"]')).toBeVisible()
    expect(errores).toEqual([])
  })
}
