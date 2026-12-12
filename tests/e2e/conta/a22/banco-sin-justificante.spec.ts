/// <reference lib="dom" />
// tests/e2e/conta/a22/banco-sin-justificante.spec.ts
//
// A22 · «Banco sin justificante» (Bancos › Sin justificante), contra staging, con la sesión del administrador de la cuenta A.
//   1. Con lo que hay en staging (la lectura de verdad, conta_banco_justificantes_datos): la línea de arriba, la lista y la
//      tarea de Bitrix24 apagada con su ensayo. Si hay un movimiento sin justificante: «No lleva factura» con su motivo
//      (la base lo confirma con su frase), y «Deshacer» lo devuelve (la base lo confirma). Nada más se escribe.
//   2. Con los pagos de noviembre de una empresa real (tests/conta/a22/noviembre.ts, nombres inventados) en la lectura,
//      simulada: «Faltan 75 justificantes · 19.139,65 € · 2.382,44 € de IVA en riesgo», el cargo devuelto, primero lo que más IVA pone en
//      riesgo, «Pedir la factura» (Uber: su web; los demás, el borrador que no se envía solo) y las capturas a 1366 y 1920.
// Ninguna prueba llama a Bitrix24 ni enciende nada.

import { mkdirSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { MOVIMIENTOS, PROVEEDORES, RECIBIDAS } from '../../../conta/a22/noviembre'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const DIR = 'docs/conta/capturas/a22'
const RUTA = '/conta/bancos/sin-justificante'

async function abrir(page: Page) {
  await page.goto(RUTA, { waitUntil: 'load' })
  await expect(page.getByRole('heading', { name: 'Banco sin justificante', level: 1 })).toBeVisible({ timeout: 40_000 })
  await expect(page.locator('[data-prueba="a22-estado"] [role="status"]')).toHaveText(/^(Todo al día|Faltan \d+ justificantes?)/, { timeout: 40_000 })
}

test('A22 · 1366 × 768: con lo de staging, «No lleva factura» con su motivo y «Deshacer», confirmados por la base', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 1440) < 768, 'En el ordenador (encargo A22).')
  test.setTimeout(150_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  await entrarComo(page, CUENTA_A.email)
  const errores: string[] = []
  page.on('pageerror', (e) => { errores.push(e.message); console.log(`[error de la página] ${e.message}`) })
  await abrir(page)
  await expect(page.getByRole('table', { name: 'Movimientos del banco y su justificante' })).toBeVisible()
  const tarea = page.locator('[data-prueba="a22-tarea"]')
  await expect(tarea.locator('[data-prueba="a22-tarea-estado"]')).toContainText('Apagada: Sumied no escribe en Bitrix24.')
  await expect(tarea.locator('[data-prueba="a22-ensayo"]')).toContainText('Comentario del día:')
  await expect(tarea.getByRole('button', { name: /Encender la tarea/ })).toHaveCount(0)

  const pendiente = page.locator('[data-prueba="a22-fila"][data-estado="sin_justificante"]').first()
  if (await pendiente.count()) {
    console.log('[A22] «No lleva factura» y «Deshacer», contra la base de staging.')
    await pendiente.getByRole('button', { name: 'No lleva factura' }).click()
    const dialogo = page.locator('[data-prueba="a22-no-lleva"]')
    await expect(dialogo.getByRole('button', { name: 'Apuntar' })).toBeDisabled()
    await dialogo.getByLabel('Por qué').selectOption('Comisión o bonificación del banco')
    await page.screenshot({ path: `${DIR}/a22-no-lleva-1366.png` })
    await dialogo.getByRole('button', { name: 'Apuntar' }).click()
    await expect(page.locator('[data-prueba="a22-frase"]')).toHaveText(/^Apuntado: el movimiento del \d{2}\/\d{2}\/\d{4} no lleva factura \(Comisión o bonificación del banco\)\. No se ha creado ningún asiento\.$/, { timeout: 30_000 })
    const deshacer = page.getByRole('button', { name: 'Deshacer' }).first()
    await expect(deshacer).toBeVisible({ timeout: 30_000 })
    await deshacer.click()
    await expect(page.locator('[data-prueba="a22-frase"]')).toHaveText('Deshecho: el movimiento vuelve a buscar su justificante.', { timeout: 30_000 })
  } else {
    console.log('[A22] En staging no hay ningún movimiento sin justificante: «No lleva factura» no se prueba contra la base.')
    test.info().annotations.push({ type: 'aviso', description: 'En staging no hay ningún movimiento sin justificante: «No lleva factura» no se ha probado contra la base.' })
  }
  expect(errores, 'sin errores de la página').toEqual([])
})

/** La lectura, simulada con los pagos de noviembre (inventados); lo demás de la pantalla, de staging. */
async function simularNoviembre(page: Page) {
  const datos = {
    empresa: { id: 'empresa-prueba', nombre: 'Gestoría de Prueba Norte, S.L.', inicio: '2026-11-01', correo: 'facturas@ejemplo.test' },
    desde: '2026-11-01', hasta: '2026-12-04', hoy: '2026-12-04',
    movimientos: MOVIMIENTOS.map((m) => ({ ...m, banco_nombre: 'Banco de prueba' })), casados: [], apuntes: [], recibidas: RECIBIDAS, emitidas: [],
    documentos: [{ id: 'd1', tipo: 'factura', llego: '2026-11-28T09:00:00Z', fecha: '2026-11-27', importe: 61.2, nombre: 'PAPELERIA DE PRUEBA SL', estado: 'en_revision' }],
    proveedores: PROVEEDORES, recientes: [{ n: 'CAIXABANK EQUIPMENT FINANCE SA', m: '2026-12', t: 327.99 }],
    historial: ['2026-08-01', '2026-09-01', '2026-10-01', '2026-11-02'].map((f) => ({ f, i: -327.99, c: 'CAIXARENTING ARV.' }))
      .concat(['2026-08-05', '2026-09-05', '2026-10-06', '2026-11-06'].map((f) => ({ f, i: -76.28, c: 'TALL.DE INNOV.DES' })))
      .concat(['2026-08-03', '2026-09-03', '2026-10-03', '2026-11-03'].map((f) => ({ f, i: -355.82, c: 'LEGALITAS ASIST.' }))),
    decisiones: [], reglas: [],
    tarea: { responsable_id: null, responsable_nombre: 'Julio', encendido: false, encendido_por: null, encendido_at: null, bitrix_tarea_id: null, actualizar_bitrix: false, puede_encender: false, correo_facturas: 'facturas@ejemplo.test' },
    ultimo_parte: null, hoy_escrito: false,
  }
  await page.route(/\/rest\/v1\/rpc\/conta_banco_justificantes_datos/, (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(datos) }))
}

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`A22 · ${ancho} × ${alto}: los pagos de noviembre, lo que falta primero, «Pedir la factura» y la tarea en ensayo`, async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 1440) < 768, 'En el ordenador (encargo A22).')
    test.setTimeout(150_000)
    mkdirSync(DIR, { recursive: true })
    await page.setViewportSize({ width: ancho, height: alto })
    await entrarComo(page, CUENTA_A.email)
    const errores: string[] = []
    page.on('pageerror', (e) => { errores.push(e.message); console.log(`[error de la página] ${e.message}`) })
    await simularNoviembre(page)
    await abrir(page)
    await expect(page.locator('[data-prueba="a22-estado"] [role="status"]')).toHaveText('Faltan 75 justificantes · 19.139,65 € · 2.382,44 € de IVA en riesgo · 1 documento sin contabilizar')
    await expect(page.locator('[data-prueba="a22-estado"]')).toContainText('IVA del 4T 2026: se presenta hasta el 01/02/2027')
    const filas = page.locator('[data-prueba="a22-fila"]')
    await expect(filas).toHaveCount(101)
    // Primero lo que más IVA pone en riesgo.
    await expect(filas.first()).toContainText('fra 2026120 asesor')
    await expect(filas.first()).toContainText('464,12 €')
    await page.screenshot({ path: `${DIR}/a22-lista-${ancho}.png` })
    await page.screenshot({ path: `${DIR}/a22-pagina-${ancho}.png`, fullPage: true })

    // Los filtros: «Falta casar» enseña los dos (TeamViewer y Anthropic).
    await page.getByRole('button', { name: /^Falta casar · 2$/ }).click()
    await expect(filas).toHaveCount(2)
    await expect(filas.nth(0)).toContainText('Tiene factura, falta casarla')
    await page.getByRole('button', { name: /^Todos · 101$/ }).click()

    // «Pedir la factura»: Uber, su web; un proveedor sin web, el borrador (no se envía solo).
    await page.locator('[data-prueba="a22-fila"]', { hasText: 'UBER TRIP' }).first().getByRole('button', { name: 'Pedir la factura' }).click()
    const pedir = page.locator('[data-prueba="a22-pedir"]')
    await expect(pedir.getByRole('link', { name: 'Abrir Uber' })).toHaveAttribute('href', 'https://riders.uber.com/trips')
    await pedir.getByRole('button', { name: 'Cerrar' }).click()
    await page.locator('[data-prueba="a22-fila"]', { hasText: 'XAMACH' }).getByRole('button', { name: 'Pedir la factura' }).click()
    await expect(pedir).toContainText('No se envía solo:')
    await expect(pedir.getByRole('textbox', { name: 'Texto del correo' })).toHaveValue(/con el concepto «XAMACH» y no tenemos su factura\.\n¿Nos la podéis enviar a facturas@ejemplo\.test\?/)
    await page.screenshot({ path: `${DIR}/a22-pedir-${ancho}.png` })
    await pedir.getByRole('button', { name: 'Cerrar' }).click()

    // El cargo de la DEH y su devolución del mismo día: «Cargo devuelto», no pendientes.
    await expect(page.locator('[data-prueba="a22-fila"]', { hasText: 'DEH NOTIFICACION.' }).first()).toContainText('Cargo devuelto')
    await expect(page.locator('[data-prueba="a22-correo"]').getByLabel('Dirección de facturas')).toHaveValue('facturas@ejemplo.test')

    // Los fijos: el renting tiene su factura de diciembre; Legalitas, no (y es día 4: aún no toca avisar).
    const fijos = page.locator('[data-prueba="a22-fijos"]')
    await expect(fijos.getByRole('row', { name: /CAIXARENTING/ })).toContainText('Ha llegado')
    await expect(fijos.getByRole('row', { name: /LEGALITAS/ })).toContainText('Aún no toca')

    // La tarea: apagada, con lo que escribiría hoy.
    const tarea = page.locator('[data-prueba="a22-tarea"]')
    await expect(tarea).toContainText('Apagada: Sumied no escribe en Bitrix24.')
    await expect(tarea).toContainText('Comentario del día: Hoy: 75 nuevos, 0 resueltos, quedan 75 · 19.139,65 €')
    await tarea.scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${DIR}/a22-tarea-${ancho}.png` })
    expect(errores, 'sin errores de la página').toEqual([])
  })
}
