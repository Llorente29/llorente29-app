/// <reference lib="dom" />
// tests/e2e/conta/r25/donde-se-cambia.spec.ts
//
// R25 · Hasta enero, la ficha de Sumied dice dónde se cambia cada cosa (Julio, 29/11), a 1366 y a 1920:
//   1. con «Mandar cobros a GoCardless» (Q09) apagado: en el sitio de «Cambiar tarifa» y de «+ Añadir», la línea
//      «Hasta enero, la cuota y los servicios se cambian en GoCardless. Sumied lo verá mañana» con «Abrir en
//      GoCardless» (la ficha del cliente allí); sin «Cambiar de nivel»; «Alta o baja de trabajador» sigue, con «El
//      importe que se cobra se cambia en GoCardless» debajo; en Contacto, «Se cambian en Bitrix24» con «Ver en
//      Bitrix24». En «Tarifa y paquetes», «Cambiar precios» deja su sitio a la misma línea.
//   2. con el interruptor encendido: todo como antes, sin ninguna de esas líneas.
//
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad. Lo que la pantalla LEE se simula con la
// siembra inventada del G04 (../g04/siembra.ts), con nombres inventados (T11). Nada se escribe: ninguna llamada que guarde.

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo, type Sesion } from '../sesion'
import { rest } from '../api'
import { FRASES, pantallas, siembra } from '../g04/siembra'

const DIR = 'docs/conta/capturas/r25'
const NOMBRES = ['Gestoría de Prueba Norte, S.L.', 'Gestoría de Prueba Sur, S.L.']
const FRASE_GC = 'Hasta enero, la cuota y los servicios se cambian en GoCardless. Sumied lo verá mañana.'

async function empresas(s: Sesion): Promise<[string, string]> {
  const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
  const ids = (r.datos ?? []).map((x) => x.id)
  if (ids.length < 2) throw new Error(`La cuenta de prueba A tiene ${ids.length} empresas y esta prueba necesita dos (HTTP ${r.status}).`)
  return [ids[0], ids[1]]
}

/** Lo que leen las pantallas del G04, simulado; con el interruptor del Q09 encendido o no. Lo que guardaría queda apuntado. */
async function simular(page: Page, Q: string, A: string, mandaCobros: boolean) {
  const datos = siembra(Q, A)
  if (mandaCobros) datos.conta_gestoria_ajustes = [Q, A].map((e) => ({ company_id: e, mitad_de_mes: 'mes_entero', cambios_de_tarifa: true, mandar_cobros_gocardless: true }))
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
  for (const encendido of [false, true]) {
    test(`La ficha y la tarifa a ${ancho}, con «Mandar cobros a GoCardless» ${encendido ? 'encendido' : 'apagado'}`, async ({ page }, info) => {
      test.skip(info.project.name === 'movil', 'La ficha del despacho, en el ordenador')
      test.setTimeout(150_000)
      await page.setViewportSize({ width: ancho, height: alto })
      const errores: string[] = []
      page.on('pageerror', (e) => errores.push(e.message))
      const s = await entrarComo(page, CUENTA_A.email)
      const [Q, A] = await empresas(s)
      const llamadas = await simular(page, Q, A, encendido)
      mkdirSync(DIR, { recursive: true })
      const sufijo = `${encendido ? 'encendido' : 'apagado'}-${ancho}`

      await page.goto(`/conta/ventas/clientes-y-cuotas/cliente/c8?empresa=${Q}`, { timeout: 30_000 })
      await expect(page.getByRole('heading', { level: 1, name: 'Transportes de Ejemplo, S.L.' })).toBeVisible({ timeout: 30_000 })
      const cabecera = page.locator('.g4-cabecera')
      const lado = page.locator('.g4-ficha-lado')
      // «Alta o baja de trabajador» sigue siempre: el nombre sale en la factura.
      await expect(cabecera.getByRole('button', { name: 'Alta o baja de trabajador' })).toBeVisible()
      if (!encendido) {
        await expect(cabecera.getByRole('link', { name: 'Cambiar tarifa' })).toHaveCount(0)
        await expect(cabecera.locator('[data-prueba="donde-se-cambia"]')).toHaveText(new RegExp(`^${FRASE_GC.replace(/[.]/g, '\\.')}`))
        await expect(cabecera.getByRole('link', { name: /^Abrir en GoCardless/ })).toHaveAttribute('href', /gocardless\.com\/customers\/CU8$/)
        await expect(cabecera.locator('[data-prueba="importe-en-gocardless"]')).toHaveText('El importe que se cobra se cambia en GoCardless.')
        await expect(lado.getByRole('button', { name: '+ Añadir' })).toHaveCount(0)
        await expect(lado.locator('[data-prueba="donde-se-cambia"]')).toContainText(FRASE_GC)
        await expect(page.getByRole('button', { name: 'Cambiar de nivel' })).toHaveCount(0)
      } else {
        await expect(cabecera.getByRole('link', { name: 'Cambiar tarifa' })).toBeVisible()
        await expect(lado.getByRole('button', { name: '+ Añadir' })).toBeVisible()
        await expect(page.locator('[data-prueba="donde-se-cambia"], [data-prueba="importe-en-gocardless"]')).toHaveCount(0)
      }
      await page.evaluate(() => document.fonts.ready)
      if (ancho === 1366) await page.screenshot({ path: `${DIR}/ficha-${sufijo}.png`, fullPage: true })

      // Alta o baja de trabajador: se abre igual con el interruptor apagado.
      await cabecera.getByRole('button', { name: 'Alta o baja de trabajador' }).click()
      await expect(page.getByText('Alta de un trabajador')).toBeVisible()
      await page.locator('.g4-formulario').getByRole('button', { name: 'Cerrar' }).click()

      // Contacto: se ve; se cambia en Bitrix24.
      await page.getByRole('tab', { name: 'Contacto' }).click()
      const contacto = page.locator('section[aria-labelledby="g4-contacto"]')
      if (!encendido) {
        await expect(contacto.locator('[data-prueba="donde-se-cambia"]')).toContainText('Se cambian en Bitrix24.')
        await expect(contacto.getByRole('link', { name: /^Ver en Bitrix24/ })).toHaveAttribute('href', /bitrix24\.es\/crm\/company\/details\/8\/$/)
      } else await expect(contacto.locator('[data-prueba="donde-se-cambia"]')).toHaveCount(0)
      if (ancho === 1366) await page.screenshot({ path: `${DIR}/ficha-contacto-${sufijo}.png`, fullPage: true })

      // «Tarifa y paquetes»: «Cambiar precios» a los clientes, o dónde se cambia.
      await page.goto('/conta/ventas/clientes-y-cuotas/tarifas', { timeout: 30_000 })
      await expect(page.getByRole('heading', { level: 1, name: 'Tarifa y paquetes' })).toBeVisible({ timeout: 30_000 })
      await page.getByRole('button', { name: 'Más opciones ▾' }).click()
      const menu = page.getByRole('menu')
      if (!encendido) {
        await expect(menu.getByRole('menuitem', { name: /^Cambiar precios/ })).toHaveCount(0)
        await expect(menu.locator('[data-prueba="donde-se-cambia"]')).toContainText(FRASE_GC)
        await expect(menu.getByRole('link', { name: /^Abrir en GoCardless/ })).toHaveAttribute('href', /gocardless\.com\/subscriptions$/)
      } else await expect(menu.getByRole('menuitem', { name: /^Cambiar precios/ })).toBeVisible()
      if (ancho === 1366) await page.screenshot({ path: `${DIR}/tarifa-${sufijo}.png`, fullPage: true })

      expect(llamadas).toEqual([])
      expect(errores).toEqual([])
    })
  }
}
