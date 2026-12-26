/// <reference lib="dom" />
// tests/e2e/conta/s01o/apuntadas-solas.spec.ts
//
// S01o · Lo que Sumied sabe al 100 % se apunta solo, en ordenador y móvil,
// contra staging-conta, cuenta A. Las facturas, su porqué y su motivo son
// INVENTADOS y se AÑADEN a la respuesta de la base (page.route): la pantalla es
// la de verdad y no se escribe nada.
//   · arriba: «Sumied ha apuntado solo N facturas esta semana · Ver»;
//   · «Apuntadas solas»: su porqué y «Deshacer», que dice lo que ha hecho (regla 8);
//   · «Por revisar»: por qué la miras tú, y «Ponerla» si falta la cuenta de la ficha;
//   · Ajustes › Apuntar solo lo seguro: el interruptor, con lo que hace.
//   · S01o·2: Ajustes › Tus impuestos, «¿Estás en el ROI?»; «Por revisar», la
//     pregunta del ROI y «Falta su local · Ponerlo» (la columna del ROI solo va en
//     ROLLBACK a staging desde la rama: su lectura es INVENTADA).
//   · S01o·3: la ficha › Contabilidad › «Local por defecto» trae «Común a todos
//     los locales» y lo dice debajo (la columna solo va en ROLLBACK a staging: su
//     lectura y su guardado son INVENTADOS).
// Las capturas van a docs/conta/capturas/s01o/.

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, HERMANOS_RUIZ, entrarComo } from '../sesion'

const DIR = 'docs/conta/capturas/s01o'
const lado = (page: Page) => ((page.viewportSize()?.width ?? 1440) < 768 ? 'movil' : 'ordenador')
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cuerpo) })

const SOLA = 'e2e01f0a-0000-4000-8000-000000000001'
const MIRAR = 'e2e01f0a-0000-4000-8000-000000000002'
const PROV = 'e2e01f0a-0000-4000-8000-0000000000bb'
const PORQUE = 'Factura de Plataforma Inventada de su liquidación del 1–15/10 de Local de prueba (mismo número); cuadra al céntimo.'
const MOTIVO = 'Falta la cuenta de gasto en la ficha de Plataforma Inventada.'
const DESHECHA = 'Devuelta a «Por revisar»: INV0000000001. Su asiento queda anulado con su contraasiento.'

const factura = (id: string, estado: string, numero: string, total: number) => ({
  id, tipo: 'factura', estado, proveedor: { id: PROV, nombre: 'Plataforma Inventada' }, numero, fecha: '2026-10-15', total, canal: 'correo', confianza: null,
  porque: null, entendido: null, recepcion: null, asiento: null, llego: '2026-10-16T08:00:00Z',
})

async function conDatosInventados(page: Page) {
  await page.route(/\/rest\/v1\/rpc\/conta_documentos_recibidos/, async (r) => {
    const real = await r.fetch()
    const d = await real.json() as { filas: unknown[] }
    await json(r, { ...d, filas: [factura(SOLA, 'apuntada', 'INV0000000001', 43.23), factura(MIRAR, 'para_mirar', 'INV0000000002', 27.96), ...d.filas] })
  })
  await page.route(/\/rest\/v1\/rpc\/conta_apuntadas_solas/, (r) => json(r, {
    semana: 1, filas: [{ id: SOLA, porque: PORQUE, regla: 'plataforma', asiento: null, at: '2026-11-01T18:07:00Z' }], motivos: { [MIRAR]: MOTIVO },
  }))
  await page.route(/\/rest\/v1\/rpc\/conta_apuntada_sola_deshacer/, (r) => json(r, { texto: DESHECHA }))
}

async function capturar(page: Page, nombre: string) {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(300)
  mkdirSync(DIR, { recursive: true })
  await page.screenshot({ path: `${DIR}/${nombre}-${lado(page)}.png`, fullPage: true })
}

test.describe('S01o · lo que Sumied sabe al 100 % se apunta solo', () => {
  test.describe.configure({ timeout: 180_000 })
  test.use({ actionTimeout: 20_000 })
  // Las rutas inventadas se quitan al acabar: una lectura que sigue en vuelo no tumba la prueba («route.fetch: Test ended»).
  test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }) })

  test('arriba, cuántas apuntó sola; «Apuntadas solas» con su porqué y «Deshacer»', async ({ page }) => {
    await entrarComo(page, CUENTA_A.email)
    await conDatosInventados(page)
    await page.goto('/conta/documentos')
    const arriba = page.locator('[data-prueba="apuntadas-solas-arriba"]')
    await expect(arriba).toContainText('Sumied ha apuntado solo 1 factura esta semana')
    await arriba.getByRole('button', { name: 'Ver' }).click()
    await expect(page).toHaveURL(/ver=solas/)
    await expect(page.getByText(PORQUE).first()).toBeVisible()
    await capturar(page, 'apuntadas-solas')
    await page.locator('[data-prueba="deshacer-sola"]').first().click()
    await expect(page.getByRole('status').filter({ hasText: DESHECHA })).toBeVisible()
  })

  test('«Por revisar» dice por qué la miras tú, y «Ponerla» lleva a la ficha', async ({ page }) => {
    await entrarComo(page, CUENTA_A.email)
    await conDatosInventados(page)
    await page.goto('/conta/documentos?ver=por-revisar')
    const motivo = page.locator('[data-prueba="motivo-revisar"]').filter({ hasText: MOTIVO }).first()
    await expect(motivo).toBeVisible()
    await expect(motivo.getByRole('link', { name: 'Ponerla' })).toHaveAttribute('href', new RegExp(PROV))
    await capturar(page, 'por-revisar-motivo')
  })

  // IVA1 (Julio, 26/12: «prácticos, rápidos, pero sin errores») · Las que esperan por lo mismo, juntas, y su arreglo de una vez.
  test('«Por revisar» por motivos: se eligen las del IVA y se contestan ahí mismo', async ({ page }) => {
    await entrarComo(page, CUENTA_A.email)
    await conDatosInventados(page)
    await page.route(/\/rest\/v1\/rpc\/conta_apuntadas_solas/, (r) => json(r, {
      semana: 0, filas: [], motivos: { [MIRAR]: 'Falta decir si su IVA se deduce: parece un regalo o un obsequio.' },
    }))
    let mandado: Record<string, unknown> | null = null
    await page.route(/\/rest\/v1\/rpc\/conta_iva_dudoso_responder/, async (r) => {
      mandado = r.request().postDataJSON() as Record<string, unknown>
      await json(r, { deduce: false, texto: 'Guardado: su IVA no se deduce y va entero al gasto.' })
    })
    await page.goto('/conta/documentos?ver=por-revisar')
    await page.locator('[data-prueba="por-motivo"]').getByRole('button', { name: /^¿Se deduce su IVA\? · 1$/ }).click()
    await expect(page).toHaveURL(/que=iva/)
    const panel = page.locator('[data-prueba="motivo-iva"]')
    await expect(panel).toContainText('Plataforma Inventada · INV0000000002')
    await capturar(page, 'por-motivo-iva')
    await panel.getByRole('button', { name: 'No se deduce' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Guardado: su IVA no se deduce' })).toBeVisible()
    expect(mandado).toMatchObject({ p_invoice: MIRAR, p_deduce: false })
  })

  test('Ajustes › Apuntar solo lo seguro: el interruptor y lo que hace', async ({ page }) => {
    await entrarComo(page, CUENTA_A.email)
    await page.goto('/conta/ajustes/apuntar-solo')
    await expect(page.locator('[data-prueba="apuntar-solo"]')).toBeVisible()
    await expect(page.getByText('Facturas recibidas › «Apuntadas solas»').first()).toBeVisible()
    await capturar(page, 'ajustes-apuntar-solo')
  })
})

// ── S01o·2 ─────────────────────────────────────────────────────────────────
const UE = 'e2e01f0b-0000-4000-8000-000000000001'
const LOCAL = 'e2e01f0b-0000-4000-8000-000000000002'
const PROV2 = 'e2e01f0b-0000-4000-8000-0000000000bb'
const MOTIVO_ROI = 'Es de un proveedor de la UE que cobra IVA español: falta saber si estás en el ROI (Ajustes › Tus impuestos).'
const MOTIVO_LOCAL = 'Falta su local en la ficha de Servicios Inventados, S.L..'

const facturaPr2 = (id: string, numero: string, total: number) => ({
  id, tipo: 'factura', estado: 'para_mirar', proveedor: { id: PROV2, nombre: 'Proveedor Inventado' }, numero, fecha: '2026-10-28', total, canal: 'correo', confianza: null,
  porque: null, entendido: null, recepcion: null, asiento: null, llego: '2026-10-28T08:00:00Z',
})

async function conRoiSinContestar(page: Page) {
  await page.route(/\/rest\/v1\/company_tax_profile\?.*select=en_roi/, (r) => json(r, [{ en_roi: null }]))
}

test.describe('S01o·2 · el ROI y los motivos de las demás facturas', () => {
  test.describe.configure({ timeout: 180_000 })
  test.use({ actionTimeout: 20_000 })
  test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }) })

  test('Ajustes › Tus impuestos pregunta si estás en el ROI, con Sí y No', async ({ page }) => {
    await entrarComo(page, CUENTA_A.email)
    await conRoiSinContestar(page)
    await page.goto('/conta/ajustes/impuestos')
    const p = page.locator('[data-prueba="pregunta-roi"]').first()
    await expect(p).toBeVisible()
    await expect(p.getByRole('button', { name: 'Sí' })).toBeVisible()
    await expect(p.getByRole('button', { name: 'No' })).toBeVisible()
    await capturar(page, 's01o2-ajustes-roi')
  })

  test('«Por revisar»: la de la UE trae la pregunta del ROI, y «Falta su local» lleva a la ficha', async ({ page }) => {
    await entrarComo(page, CUENTA_A.email)
    await conRoiSinContestar(page)
    await page.route(/\/rest\/v1\/rpc\/conta_documentos_recibidos/, async (r) => {
      const real = await r.fetch()
      const d = await real.json() as { filas: unknown[] }
      await json(r, { ...d, filas: [facturaPr2(UE, 'INV0000000003', 24.2), facturaPr2(LOCAL, 'INV0000000004', 12.1), ...d.filas] })
    })
    await page.route(/\/rest\/v1\/rpc\/conta_apuntadas_solas/, (r) => json(r, { semana: 0, filas: [], motivos: { [UE]: MOTIVO_ROI, [LOCAL]: MOTIVO_LOCAL } }))
    await page.goto('/conta/documentos?ver=por-revisar')
    await expect(page.locator('[data-prueba="pregunta-roi"]').first()).toBeVisible()
    const local = page.locator('[data-prueba="motivo-revisar"]').filter({ hasText: MOTIVO_LOCAL }).first()
    await expect(local).toBeVisible()
    await expect(local.getByRole('link', { name: 'Ponerlo' })).toHaveAttribute('href', new RegExp(PROV2))
    await capturar(page, 's01o2-por-revisar-roi-y-local')
  })
})

// ── S01o·3 ─────────────────────────────────────────────────────────────────
const COMUN_AYUDA = 'Su gasto es de la empresa entera: sus facturas se apuntan comunes a todos los locales.'

test.describe('S01o·3 · «Común a todos los locales» en la ficha del proveedor', () => {
  test.describe.configure({ timeout: 180_000 })
  test.use({ actionTimeout: 20_000 })
  test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }) })

  test('Contabilidad › «Local por defecto»: se elige «Común a todos los locales» y lo dice', async ({ page }) => {
    await entrarComo(page, CUENTA_A.email)
    let fila: Record<string, unknown> = {}
    let comun = false
    await page.route(new RegExp(`/rest/v1/supplier\\?.*id=eq\\.${HERMANOS_RUIZ}`), async (r) => {
      if (r.request().method() === 'PATCH') {
        // El guardado no llega a staging (allí la columna no existe fuera del ROLLBACK).
        comun = true
        return json(r, { ...fila, default_common: true, default_location_id: null })
      }
      if (r.request().method() !== 'GET') return r.continue()
      const real = await r.fetch()
      const d = await real.json() as Record<string, unknown> | Record<string, unknown>[]
      const una = (x: Record<string, unknown>) => ({ ...x, default_common: comun })
      if (Array.isArray(d)) { fila = d[0] ?? {}; return json(r, d.map(una)) }
      fila = d; return json(r, una(d))
    })
    await page.goto(`/kitchen/proveedores/${HERMANOS_RUIZ}/contabilidad`)
    const sel = page.locator('[data-prueba="local-por-defecto"]')
    await expect(sel.locator('option', { hasText: 'Común a todos los locales' })).toHaveCount(1)
    await sel.selectOption({ label: 'Común a todos los locales' })
    await expect(page.getByRole('status').getByText('Guardado: su gasto es común a todos los locales.')).toBeVisible()
    await expect(sel).toHaveValue('__comun')
    await expect(page.getByText(COMUN_AYUDA)).toBeVisible()
    await capturar(page, 's01o3-ficha-comun')
  })
})
