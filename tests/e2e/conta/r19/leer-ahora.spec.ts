/// <reference lib="dom" />
// tests/e2e/conta/r19/leer-ahora.spec.ts
//
// R19 · «Leer ahora» de GoCardless en «Clientes y cuotas», junto a «GoCardless cobrará en …» y la hora de la última
// lectura, a 1366 y a 1920: lee la empresa que se ve (una sola llamada, con su empresa), dice lo que ha leído
// (regla 8) y la pantalla se vuelve a leer sola.
//
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad. Lo que la pantalla LEE se simula con la
// siembra inventada del G04 (../g04/siembra.ts), y la lectura de GoCardless también (T11). Nada se escribe.

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo, type Sesion } from '../sesion'
import { rest } from '../api'
import { FRASES, pantallas, siembra } from '../g04/siembra'

const DIR = 'docs/conta/capturas/r19'
const NOMBRES = ['Gestoría de Prueba Norte, S.L.', 'Gestoría de Prueba Sur, S.L.']

async function empresas(s: Sesion): Promise<[string, string]> {
  const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
  const ids = (r.datos ?? []).map((x) => x.id)
  if (ids.length < 2) throw new Error(`La cuenta de prueba A tiene ${ids.length} empresas y esta prueba necesita dos (HTTP ${r.status}).`)
  return [ids[0], ids[1]]
}

/** Lo que leen las pantallas del G04, simulado. «Leer ahora» de GoCardless, también: queda apuntado con su empresa. */
async function simular(page: Page, Q: string, A: string) {
  const datos = siembra(Q, A)
  const llamadas: string[] = []
  const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '*/*' }, body: JSON.stringify(cuerpo) })
  await page.route(/\/rest\/v1\/company\?/, async (r) => {
    if (r.request().method() !== 'GET') return r.continue()
    const resp = await r.fetch().catch(() => null)
    if (!resp) return
    let cuerpo: unknown = await resp.json().catch(() => null)
    const cambiar = (x: Record<string, unknown>) => {
      const i = [Q, A].indexOf(String(x.id))
      if (i < 0) return x
      const y: Record<string, unknown> = { ...x, sector: 'gestoria', is_hospitality: false }
      for (const k of ['legal_name', 'trade_name', 'name', 'nombre', 'commercial_name']) if (k in y) y[k] = NOMBRES[i]
      return y
    }
    cuerpo = Array.isArray(cuerpo) ? cuerpo.map((x) => cambiar(x as Record<string, unknown>)) : cuerpo && typeof cuerpo === 'object' ? cambiar(cuerpo as Record<string, unknown>) : cuerpo
    return r.fulfill({ response: resp, body: JSON.stringify(cuerpo) })
  })
  await page.route(/\/rest\/v1\/([a-z_]+)\?/, (r) => {
    const nombre = /\/rest\/v1\/([a-z_]+)\?/.exec(r.request().url())![1]
    if (r.request().method() !== 'GET' || !(nombre in datos)) return r.fallback()
    return json(r, datos[nombre])
  })
  // «Leer ahora»: la función de lectura de GoCardless, simulada (en staging no hay GoCardless de verdad).
  await page.route(/\/functions\/v1\/conta-gocardless-leer/, (r) => {
    const b = (r.request().postDataJSON() ?? {}) as Record<string, unknown>
    llamadas.push(`leer ${String(b.accion)} ${String(b.empresa)}`)
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, frase: 'Leído GoCardless: 4 suscripciones activas y 12 cobros.' }) })
  })
  const LECTURAS = pantallas(datos)
  await page.route(/\/rest\/v1\/rpc\/([a-z_]+)/, (r) => {
    const f = /\/rest\/v1\/rpc\/([a-z_]+)/.exec(r.request().url())![1]
    if (f in LECTURAS) return json(r, LECTURAS[f]((r.request().postDataJSON() ?? {}) as Record<string, unknown>))
    if (!(f in FRASES)) return r.fallback()
    llamadas.push(f)
    return json(r, FRASES[f]((r.request().postDataJSON() ?? {}) as Record<string, unknown>))
  })
  return llamadas
}

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`«Leer ahora» de GoCardless a ${ancho}: lee la empresa que se ve, lo dice y se pone al día`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Clientes y cuotas, en el ordenador')
    test.setTimeout(120_000)
    await page.setViewportSize({ width: ancho, height: alto })
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))
    const s = await entrarComo(page, CUENTA_A.email)
    const [Q, A] = await empresas(s)
    const llamadas = await simular(page, Q, A)
    let lecturasDePantalla = 0
    page.on('request', (r) => { if (/\/rpc\/conta_pantalla_clientes/.test(r.url())) lecturasDePantalla++ })
    await page.goto('/conta/ventas/clientes-y-cuotas', { timeout: 30_000 })
    await expect(page.getByRole('heading', { level: 1, name: 'Clientes y cuotas' })).toBeVisible({ timeout: 30_000 })
    await page.getByRole('radiogroup', { name: 'Empresa' }).getByRole('radio', { name: NOMBRES[0] }).click()
    const banda = page.locator('[data-cifra="gocardless"]')
    await expect(banda).toContainText('según GoCardless')
    const boton = banda.locator('[data-prueba="leer-gc"]')
    await expect(boton).toHaveText('Leer ahora')
    const antes = lecturasDePantalla
    await boton.click()
    await expect(banda.locator('[data-prueba="leer-gc-frase"]')).toHaveText('Leído GoCardless: 4 suscripciones activas y 12 cobros.')
    await expect(boton).toHaveText('Leer ahora')
    expect(llamadas).toEqual([`leer leer ${Q}`])
    await expect.poll(() => lecturasDePantalla).toBeGreaterThan(antes)
    mkdirSync(DIR, { recursive: true })
    await page.evaluate(() => document.fonts.ready)
    if (ancho === 1366) await page.screenshot({ path: `${DIR}/leer-ahora-1366.png` })
    expect(errores).toEqual([])
  })
}
