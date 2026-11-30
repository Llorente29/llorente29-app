/// <reference lib="dom" />
// tests/e2e/conta/r23f/direccion-factura.spec.ts
//
// R23f · «Dirección de las facturas» en la ficha del cliente (pestaña Contacto), a 1366 y a 1920:
//   1. con la ciudad propuesta: calle, código postal y «Ciudad: Falta»; «Falta la ciudad. ¿Es Madrid?» con su porqué;
//      «Sí, es Madrid» llama a conta_cliente_ciudad_confirmar sin ciudad y dice lo que ha hecho;
//   2. «No, es otra»: se escribe la ciudad y «Guardar la ciudad» la manda escrita;
//   3. completa: «Sus facturas salen con esta dirección.», sin botones.
// Se entra con ?pestana=contacto (el enlace que pondrá «Emitir» para cada cliente sin dirección).
//
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad. Lo que la pantalla LEE se simula con la
// siembra inventada del G04 (../g04/siembra.ts) y la dirección, inventada (T11). Nada se escribe: las llamadas que
// guardarían se apuntan y se contestan con la frase de la base.

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo, type Sesion } from '../sesion'
import { rest } from '../api'
import { FRASES, pantallas, siembra } from '../g04/siembra'

const DIR = 'docs/conta/capturas/r23f'
const NOMBRES = ['Gestoría de Prueba Norte, S.L.', 'Gestoría de Prueba Sur, S.L.']
type Fila = Record<string, unknown>

async function empresas(s: Sesion): Promise<[string, string]> {
  const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
  const ids = (r.datos ?? []).map((x) => x.id)
  if (ids.length < 2) throw new Error(`La cuenta de prueba A tiene ${ids.length} empresas y esta prueba necesita dos (HTTP ${r.status}).`)
  return [ids[0], ids[1]]
}

const PROPUESTA: Fila = { estado: 'propuesta', calle: 'Calle Inventada 9', cp: '28051', ciudad: null, provincia: null, pais: 'ES',
  propuesta: { ciudad: 'Madrid', provincia: 'Madrid', porque: 'El código postal 28051 es de Madrid' }, confirmada: null }
const COMPLETA: Fila = { estado: 'completa', calle: 'Calle Inventada 9', cp: '28051', ciudad: 'Madrid', provincia: 'Madrid', pais: 'ES', propuesta: null, confirmada: null }

/** Lo que leen las pantallas, simulado; la dirección, la que se diga. Lo que guardaría queda apuntado con su cuerpo. */
async function simular(page: Page, Q: string, A: string, direccion: Fila) {
  const datos = siembra(Q, A)
  const llamadas: { f: string; cuerpo: Fila }[] = []
  const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '*/*' }, body: JSON.stringify(cuerpo) })
  // Las dos empresas de la cuenta de prueba, como gestorías (igual que la e2e del R25): si no, la ficha dice «no es del sector Gestoría».
  await page.route(/\/rest\/v1\/company\?/, async (r) => {
    if (r.request().method() !== 'GET') return r.continue()
    const resp = await r.fetch().catch(() => null)
    if (!resp) return
    let cuerpo: unknown = await resp.json().catch(() => null)
    const cambiar = (x: Fila) => {
      const i = [Q, A].indexOf(String(x.id))
      if (i < 0) return x
      const y: Fila = { ...x, sector: 'gestoria', is_hospitality: false }
      for (const k of ['legal_name', 'trade_name', 'name', 'nombre', 'commercial_name']) if (k in y) y[k] = NOMBRES[i]
      return y
    }
    cuerpo = Array.isArray(cuerpo) ? cuerpo.map((x) => cambiar(x as Fila)) : cuerpo && typeof cuerpo === 'object' ? cambiar(cuerpo as Fila) : cuerpo
    return r.fulfill({ response: resp, body: JSON.stringify(cuerpo) })
  })
  await page.route(/\/rest\/v1\/([a-z_]+)\?/, (r) => {
    const nombre = /\/rest\/v1\/([a-z_]+)\?/.exec(r.request().url())![1]
    if (r.request().method() !== 'GET' || !(nombre in datos)) return r.fallback()
    return json(r, datos[nombre])
  })
  const LECTURAS = pantallas(datos)
  await page.route(/\/rest\/v1\/rpc\/([a-z_]+)/, (r) => {
    const f = /\/rest\/v1\/rpc\/([a-z_]+)/.exec(r.request().url())![1]
    const cuerpo = (r.request().postDataJSON() ?? {}) as Fila
    if (f === 'conta_cliente_direccion') return json(r, direccion)
    if (f === 'conta_cliente_ciudad_confirmar') {
      llamadas.push({ f, cuerpo })
      return json(r, { frase: `Guardado: Transportes de Ejemplo, S.L. es de ${String(cuerpo.p_ciudad ?? 'Madrid')} (28051). Sus facturas ya salen con esta dirección.` })
    }
    if (f in LECTURAS) return json(r, LECTURAS[f](cuerpo))
    if (!(f in FRASES)) return r.fallback()
    llamadas.push({ f, cuerpo })
    return json(r, FRASES[f](cuerpo))
  })
  return llamadas
}

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`La dirección de las facturas en la ficha, a ${ancho}`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'La ficha del despacho, en el ordenador')
    test.setTimeout(150_000)
    await page.setViewportSize({ width: ancho, height: alto })
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))
    const s = await entrarComo(page, CUENTA_A.email)
    const [Q, A] = await empresas(s)
    mkdirSync(DIR, { recursive: true })

    // 1 · Con la ciudad propuesta: «Sí, es Madrid».
    let llamadas = await simular(page, Q, A, PROPUESTA)
    await page.goto(`/conta/ventas/clientes-y-cuotas/cliente/c8?empresa=${Q}&pestana=contacto`, { timeout: 30_000 })
    await expect(page.getByRole('heading', { level: 1, name: 'Transportes de Ejemplo, S.L.' })).toBeVisible({ timeout: 30_000 })
    const bloque = page.locator('[data-prueba="direccion-factura"]')
    await expect(bloque.getByRole('heading', { name: 'Dirección de las facturas' })).toBeVisible()
    await expect(bloque).toContainText('Calle Inventada 9')
    await expect(bloque).toContainText('28051')
    const estado = bloque.locator('[data-prueba="direccion-estado"]')
    await expect(estado).toContainText('Falta la ciudad. ¿Es Madrid?')
    await expect(estado).toContainText('El código postal 28051 es de Madrid. Sus facturas no salen hasta que lo confirmes.')
    await page.evaluate(() => document.fonts.ready)
    if (ancho === 1366) await page.screenshot({ path: `${DIR}/propuesta-${ancho}.png`, fullPage: true })
    await estado.getByRole('button', { name: 'Sí, es Madrid' }).click()
    await expect(bloque.getByRole('status')).toHaveText('Guardado: Transportes de Ejemplo, S.L. es de Madrid (28051). Sus facturas ya salen con esta dirección.')
    expect(llamadas.filter((x) => x.f === 'conta_cliente_ciudad_confirmar').map((x) => x.cuerpo.p_ciudad)).toEqual([null])

    // 2 · «No, es otra»: la ciudad escrita.
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    llamadas = await simular(page, Q, A, PROPUESTA)
    await page.reload()
    await expect(page.locator('[data-prueba="direccion-estado"]')).toContainText('Falta la ciudad. ¿Es Madrid?', { timeout: 30_000 })
    await page.getByRole('button', { name: 'No, es otra' }).click()
    await page.getByLabel('Ciudad').fill('Getafe')
    if (ancho === 1366) await page.screenshot({ path: `${DIR}/escribir-${ancho}.png`, fullPage: true })
    await page.getByRole('button', { name: 'Guardar la ciudad' }).click()
    await expect(page.locator('[data-prueba="direccion-factura"]').getByRole('status')).toContainText('es de Getafe (28051)')
    expect(llamadas.filter((x) => x.f === 'conta_cliente_ciudad_confirmar').map((x) => x.cuerpo.p_ciudad)).toEqual(['Getafe'])

    // 3 · Completa: sin botones.
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    llamadas = await simular(page, Q, A, COMPLETA)
    await page.reload()
    const completa = page.locator('[data-prueba="direccion-estado"]')
    await expect(completa).toContainText('Sus facturas salen con esta dirección.', { timeout: 30_000 })
    await expect(page.locator('[data-prueba="direccion-factura"]').getByRole('button')).toHaveCount(0)
    if (ancho === 1366) await page.screenshot({ path: `${DIR}/completa-${ancho}.png`, fullPage: true })

    expect(llamadas).toEqual([])
    expect(errores).toEqual([])
  })
}
