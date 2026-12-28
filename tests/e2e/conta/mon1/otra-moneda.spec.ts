/// <reference lib="dom" />
// tests/e2e/conta/mon1/otra-moneda.spec.ts
//
// MON1 · Una factura en otra moneda, en su ficha de «Por revisar», contra staging-conta (cuenta A), en ordenador
// (1440) y móvil (390). Prepara por la API una factura inventada de 20,00 de «Mayorista Prueba Alfa» y la borra al
// acabar. Que su papel está en dólares se AÑADE a las dos lecturas que lo dicen (conta_factura_para_revisar y
// conta_factura_espera), y guardar los euros se simula: las columnas solo van en ROLLBACK a staging desde la rama.
// La cuenta de verdad (bases, cuotas, retención, repetidas, autónomos) la hace la prueba de staging.
//   · la franja lo dice y lo pregunta: «Está en dólares. La factura pone 20,00 USD»;
//   · sin escribir nada no deja guardar (que no se contabiliza sin ellos lo prueban la de staging y las unitarias);
//   · «Guardar los euros» manda 18,59 y dice lo que ha guardado (regla 8);
//   · en el móvil no se sale de la pantalla.
// Las capturas van a docs/conta/capturas/mon1/.

import { mkdirSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { CUENTA_A, entrarComo, enCarril, type Sesion } from '../sesion'
import { rest } from '../api'

const DIR = 'docs/conta/capturas/mon1'
const EMPRESA_A = enCarril('3b34403a-a7d6-4a48-a8d7-737e8cababdc')
const LOCAL_A = enCarril('c01a0000-0000-4000-8000-0000000000a2')
const PROVEEDOR = enCarril('d0100000-0000-4000-8000-000000000001')
const MOTIVO = 'Está en dólares (USD), no en euros: la factura pone 20,00 USD; pon lo que se cargó en el banco o en la tarjeta.'
const DICHO = 'Guardado: 18,59 €, lo que se cargó por 20,00 USD. Ya se puede contabilizar.'

const lado = (page: Page) => ((page.viewportSize()?.width ?? 1440) < 768 ? 'movil' : 'ordenador')
const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())

async function preparar(s: Sesion): Promise<string> {
  const f = await rest<{ id: string }[]>(s, 'POST', 'supplier_invoice', {
    account_id: CUENTA_A.id, company_id: EMPRESA_A, supplier_id: PROVEEDOR, location_id: LOCAL_A, invoice_date: hoy(), status: 'en_revision', source: 'manual',
    created_by_name: 'Prueba e2e MON1', doc_kind: 'invoice', invoice_number: `MON${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`.toUpperCase(),
    tax_base_total: 20, tax_total: 0, grand_total: 20,
  })
  expect(f.status, `la factura de prueba: ${JSON.stringify(f.datos).slice(0, 300)}`).toBe(201)
  return f.datos[0].id
}

test('MON1 · una factura en dólares pregunta lo que se cargó en euros, y sin eso no se contabiliza', async ({ page }) => {
  test.setTimeout(150_000)
  const s = await entrarComo(page, CUENTA_A.email)
  const errores: string[] = []
  page.on('pageerror', (e) => { errores.push(e.message) })
  let id: string | null = null
  let mandado: unknown = null
  try {
    id = await preparar(s)
    await page.route(/\/rest\/v1\/rpc\/conta_factura_para_revisar/, async (r) => {
      const real = await r.fetch()
      const cuerpo = await real.json() as { id?: string; moneda?: unknown }
      if (cuerpo?.id === id) cuerpo.moneda = { codigo: 'USD', total: 20, euros_en: mandado ? '2026-12-28T20:00:00Z' : null, euros_por: null }
      await r.fulfill({ response: real, json: cuerpo })
    })
    await page.route(/\/rest\/v1\/rpc\/conta_factura_espera/, (r) => r.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify(mandado ? { espera: false } : { espera: true, solas: true, segura: false, motivo: MOTIVO, iva: null, moneda: { codigo: 'USD', total: 20 } }) }))
    await page.route(/\/rest\/v1\/rpc\/conta_recibida_en_euros/, async (r) => {
      mandado = r.request().postDataJSON()
      await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ texto: DICHO }) })
    })

    await page.goto(`/conta/documentos/recibidas/${id}?ver=por-revisar`)
    const ficha = page.locator('[data-prueba="ficha-recibida"]')
    await expect(ficha).toBeVisible({ timeout: 30_000 })
    await expect(ficha.getByText('Está en dólares.').first()).toBeVisible({ timeout: 30_000 })
    await expect(ficha.getByText('La factura pone 20,00 USD. ¿Cuánto se cargó en el banco o en la tarjeta?').first()).toBeVisible()
    const guardar = ficha.getByRole('button', { name: 'Guardar los euros' })
    await expect(guardar).toBeDisabled()

    await page.evaluate(() => document.fonts.ready)
    mkdirSync(DIR, { recursive: true })
    await page.screenshot({ path: `${DIR}/pregunta-${lado(page)}.png`, fullPage: true })
    const ancho = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(ancho, 'la página no se sale de la pantalla').toBeLessThanOrEqual((page.viewportSize()?.width ?? 1440) + 1)

    await ficha.getByLabel('Lo que se cargó en euros').fill('18,59')
    await expect(guardar).toBeEnabled()
    await guardar.click()
    await expect(page.getByText(DICHO).first()).toBeVisible({ timeout: 30_000 })
    expect(mandado).toMatchObject({ p_invoice: id, p_total: 18.59 })
    await expect(ficha.getByText('Está en dólares.')).toHaveCount(0)
    expect(errores, 'errores de la página').toEqual([])
  } finally {
    if (id) {
      const d = await rest(s, 'DELETE', `supplier_invoice?account_id=eq.${CUENTA_A.id}&id=eq.${id}`)
      if (d.status >= 300) console.log(`[limpieza] la factura ${id}: HTTP ${d.status} ${JSON.stringify(d.datos).slice(0, 200)}`)
    }
  }
})
