/// <reference lib="dom" />
// tests/e2e/conta/c3/cobro-real.spec.ts
//
// C3 · El cobro REAL de una empresa, con sus frenos, en «Revisar el cobro» de
// enero, a 1366:
//   1. con el cobro real encendido ya no sale «En paralelo» y sí «Enviar el cobro»;
//   2. «Comprobar los cargos en GoCardless» enseña cada nota con lo que pasará:
//      se crea el cargo, ya está en GoCardless (se une) o parada con su porqué;
//   3. «Enviar el cobro» comprueba antes y el aviso dice «Sí, crear 1 cargo por
//      53,00 €»; al pulsarlo, lo que se manda al servidor lleva esa confirmación
//      (cuántos y por cuánto), y la frase de lo hecho sale en pantalla (regla 8).
//
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad.
// Lo que la pantalla lee (el cobro del mes) y lo que contesta conta-cobro se
// simulan con datos inventados (T11): en staging no hay GoCardless real y aquí
// no se crea ningún cargo. Nada se escribe.

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo, type Sesion } from '../sesion'
import { rest } from '../api'

const DIR = 'docs/conta/capturas/c3'
const MES = '2027-01'
const NOMBRE = 'Autónoma de Prueba Sur'

async function empresa(s: Sesion): Promise<string> {
  const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
  const id = r.datos?.[0]?.id
  if (!id) throw new Error(`La cuenta de prueba A no tiene empresas (HTTP ${r.status}).`)
  return id
}

const nota = (id: string, partyId: string, cliente: string, totalCent: number, numero: string) => ({
  id, cliente_id: partyId, cliente, clave: `recibo:e:${partyId}:${MES}`, lineas: [{ asignacionId: `a-${id}`, servicioId: null, texto: 'Gestoría mensual', importeCent: totalCent, cuenta: '1 × cuota', trabajadores: null }],
  total_cent: totalCent, cobrar_cent: totalCent, anterior_cent: totalCent, cambios: [], pide_clic: null, parado: [], decision: 'aprobado', estado: 'preparado',
  cargo_el: null, confirmado_el: null, factura: null, factura_id: null, numero, emitida_at: '2026-12-29T09:00:00Z', anulada_motivo: null,
})

const COMPROBADO = {
  ok: true, entorno: 'real', cobro_real: true, falta: null,
  resumen: { salen: 1, seUnen: 1, parados: 1, cargosCent: 5300, frase: '1 cargo nuevo por 53,00 €; 1 nota se une a un cargo que ya estaba en GoCardless; 1 parada, con su porqué.' },
  notas: [
    { id: 'n1', numero: 'NC-2027-00001', cliente: 'Cliente Uno de Prueba', importe_cent: 5300, cargo_el: '2027-01-04', veredicto: 'sale', porque: null },
    { id: 'n2', numero: 'NC-2027-00002', cliente: 'Cliente Dos de Prueba', importe_cent: 5300, cargo_el: '2027-01-04', veredicto: 'se_une', porque: 'Ya está en GoCardless (PM0000PRUEBA): se une a la nota, no se crea otro.' },
    { id: 'n3', numero: 'NC-2027-00003', cliente: 'Cliente Tres de Prueba', importe_cent: 2120, cargo_el: '2027-01-11', veredicto: 'parado',
      porque: 'La suscripción SB0000PRUEBA sigue activa en GoCardless y cobraría 21,20 € el 11/01: hay que pausarla antes. No se crea el cargo para no cobrar dos veces.' },
  ],
  frase: 'Comprobado: 1 cargo nuevo por 53,00 €; 1 nota se une a un cargo que ya estaba en GoCardless; 1 parada, con su porqué.',
}

async function simular(page: Page, E: string, enviados: Record<string, unknown>[]) {
  const json = (r: Route, cuerpo: unknown, status = 200) => r.fulfill({ status, contentType: 'application/json', headers: { 'content-range': '*/*', 'access-control-allow-origin': '*' }, body: JSON.stringify(cuerpo) })
  await page.route(/\/rest\/v1\/company\?/, async (r) => {
    if (r.request().method() !== 'GET') return r.continue()
    const resp = await r.fetch().catch(() => null)
    if (!resp) return
    const cuerpo: unknown = await resp.json().catch(() => null)
    const cambiar = (x: Record<string, unknown>) => (String(x.id) !== E ? x : { ...x, sector: 'gestoria', is_hospitality: false, legal_name: NOMBRE, trade_name: NOMBRE })
    return r.fulfill({ response: resp, body: JSON.stringify(Array.isArray(cuerpo) ? cuerpo.map((x) => cambiar(x as Record<string, unknown>)) : cuerpo) })
  })
  await page.route(/\/rest\/v1\/rpc\/conta_pantalla_cobro/, (r) => json(r, {
    mes: { mes: MES, sin_recibo: [], iguales_aprobados: true, aviso_el: null, cargo_el: '2027-01-04', preparado_at: '2026-12-28T10:00:00Z', preparado_por_name: 'Persona de Prueba', enviado_at: null, enviado_por_name: null },
    ajustes: { dia_aviso: 2, dia_cargo: 4 }, conexion: { entorno: 'real', cobro_real: true, clave_cobro: true },
    recibos: [nota('n1', 'p1', 'Cliente Uno de Prueba', 5300, 'NC-2027-00001'), nota('n2', 'p2', 'Cliente Dos de Prueba', 5300, 'NC-2027-00002'), nota('n3', 'p3', 'Cliente Tres de Prueba', 2120, 'NC-2027-00003')],
  }))
  await page.route(/\/functions\/v1\/conta-cobro$/, async (r) => {
    if (r.request().method() === 'OPTIONS') return json(r, 'ok')
    const cuerpo = (r.request().postDataJSON() ?? {}) as Record<string, unknown>
    if (cuerpo.accion === 'comprobar') return json(r, COMPROBADO)
    if (cuerpo.accion === 'enviar') {
      enviados.push(cuerpo)
      return json(r, { ok: true, enviados: 1, unidos: 1, euros_cent: 10600, fallos: 1, frase: 'Creados 1 cargo en GoCardless y 1 nota unida a un cargo que ya estaba, por 106,00 €. 1 no se ha podido enviar: está dicho en su nota. No hay factura hasta que cada cobro se confirme.' })
    }
    return json(r, { error: 'No simulado.' }, 400)
  })
}

test('C3 · «Revisar el cobro» con el cobro real encendido: comprobar los frenos y crear los cargos con su confirmación', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'La revisión del cobro, en el ordenador')
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 1366, height: 900 })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email)
  const E = await empresa(s)
  const enviados: Record<string, unknown>[] = []
  await simular(page, E, enviados)
  await page.goto(`/conta/ventas/clientes-y-cuotas/cobro?empresa=${E}&mes=${MES}`, { timeout: 30_000 })

  // La frase de lo hecho es la de la pantalla del cobro (el banner de staging también es un «status»).
  const pantalla = page.locator('[data-pantalla="cobro-g05"]')
  // 1. Con el cobro real encendido: no «En paralelo», sí «Enviar el cobro».
  await expect(page.getByRole('heading', { name: 'Notas de cargo' })).toBeVisible({ timeout: 30_000 })
  await expect(page.locator('[data-prueba="en-paralelo"]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Enviar el cobro' })).toBeVisible()

  // 2. Comprobar: cada nota con lo que pasará.
  await page.getByRole('button', { name: 'Comprobar los cargos en GoCardless' }).click()
  await expect(pantalla.locator('.g5-frase[role="status"]')).toHaveText(COMPROBADO.frase)
  const tabla = page.getByRole('table', { name: 'Cada nota frente a GoCardless' })
  await expect(tabla.locator('tbody tr')).toHaveCount(3)
  await expect(tabla.locator('tr[data-veredicto="sale"] .g5-etiqueta')).toHaveText('Se crea el cargo')
  await expect(tabla.locator('tr[data-veredicto="se_une"] .g5-etiqueta')).toHaveText('Ya está en GoCardless')
  await expect(tabla.locator('tr[data-veredicto="parado"]')).toContainText('sigue activa en GoCardless')
  await expect(tabla.locator('tr[data-veredicto="parado"]')).toContainText('11/01')
  mkdirSync(DIR, { recursive: true })
  await tabla.scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${DIR}/comprobar-cargos-1366.png` })

  // 3. Enviar: comprueba antes y confirma cuántos y por cuánto.
  await page.getByRole('button', { name: 'Enviar el cobro' }).click()
  const aviso = page.getByRole('dialog')
  await expect(aviso.locator('[data-prueba="comprobado"]')).toContainText('1 cargo nuevo por 53,00 €')
  const si = aviso.getByRole('button', { name: 'Sí, crear 1 cargo por 53,00 €' })
  await expect(si).toBeVisible()
  await page.screenshot({ path: `${DIR}/confirmar-cargos-1366.png` })
  await si.click()
  await expect(pantalla.locator('.g5-frase[role="status"]')).toContainText('Creados 1 cargo en GoCardless y 1 nota unida')
  expect(enviados).toHaveLength(1)
  expect(enviados[0]).toMatchObject({ accion: 'enviar', mes: MES, confirmar: { salen: 1, cargos_cent: 5300 } })

  expect(errores).toEqual([])
})
