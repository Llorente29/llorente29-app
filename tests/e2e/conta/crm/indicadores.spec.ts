// tests/e2e/conta/crm/indicadores.spec.ts
//
// IND0 · Dirección › Indicadores (/conta/crm/indicadores), contra staging, en ordenador y en móvil, como la
// administradora de la cuenta A. Se llega desde el menú del CRM (grupo «Dirección») y desde Ctrl+K. La respuesta de la
// base es la de la maqueta (indicadores-datos.ts, inventada): la pantalla pinta C1 con su puente, las seis tarjetas con
// su umbral escrito, los avisos y «Llegan después»; el coste a mano dice lo que ha guardado (regla 8). Otra respuesta, sin
// historia, dice «Sin serie todavía» y lo que falta (nunca un cero). Capturas a 1440 en claro y oscuro y en móvil, para
// ponerlas al lado de la maqueta (docs/conta/capturas/indicadores, artefacto del run).
import { test, expect, type Page } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { INDICADORES_MAQUETA } from './indicadores-datos'

const servir = (page: Page, cuerpo: unknown) =>
  page.route('**/rest/v1/rpc/conta_desp_indicadores*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cuerpo) }))

test('indicadores: menú, Ctrl+K, panel del primer año y coste a mano', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await servir(page, INDICADORES_MAQUETA)
  await entrarComo(page, CUENTA_A.email)

  // Desde el menú del CRM: grupo «Dirección» › Indicadores.
  await page.goto('/conta/crm/hoy')
  const lado = page.getByRole('navigation', { name: /^Menú del / })
  await expect(lado.getByText('Dirección', { exact: true })).toBeAttached({ timeout: 30_000 })
  await lado.getByRole('link', { name: 'Indicadores' }).click({ force: true })
  await expect(page).toHaveURL(/\/conta\/crm\/indicadores$/)
  await expect(page.getByRole('heading', { name: 'Indicadores del despacho', level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Noviembre 2026 · las siete cifras')).toContainText('y con noviembre de 2025')

  // C1 y su puente.
  const prota = page.getByRole('article', { name: 'Cuota recurrente mensual' })
  await expect(prota).toContainText('48.920')
  await expect(prota).toContainText('+875 € (+1,8 %)')
  await expect(prota).toContainText('Altas · 4')
  await expect(prota).toContainText('−680 €')
  await expect(prota).toContainText('En objetivo · ≥ +8 % al año')

  // Las seis tarjetas, cada una con su umbral escrito.
  for (const [n, v] of [['Pérdida de clientes', '8,1 %'], ['Ingresos no recurrentes', '63.400 €'], ['Margen', '24,5 %'], ['Cuotas sin revisar', '71 · 33,5 %'], ['Plazos con justificante', '28 de 29'], ['Devoluciones', '2,6 %']]) {
    const t = page.getByRole('article', { name: n })
    await expect(t).toContainText(v)
    await expect(t.locator('.ind-umbral')).not.toBeEmpty()
  }
  await expect(page.getByRole('article', { name: 'Devoluciones' })).toContainText('+1,2 pp vs octubre')

  // Avisos y lo que llega después (con cuándo).
  await expect(page.getByText('2.940 € de 5 clientes.')).toBeVisible()
  await expect(page.getByText('Trabajo que aporta poco a la estructura')).toBeVisible()
  await expect(page.getByText('Cierre del mes', { exact: true })).toBeVisible()

  // El marco del CRM desplaza por dentro: para la captura entera, una ventana tan alta como la pantalla.
  const tamano = page.viewportSize()!
  await page.setViewportSize({ width: tamano.width, height: info.project.name === 'ordenador' ? 1900 : 3400 })
  if (info.project.name === 'ordenador') {
    await page.screenshot({ path: 'docs/conta/capturas/indicadores/panel-claro-1440.png' })
    await page.getByRole('radio', { name: 'Oscuro' }).click()
    // El menú anima su fondo (transition de la piel, 0,12 s): la captura, cuando ha acabado.
    await page.mouse.move(720, 10)
    await page.waitForTimeout(400)
    await page.screenshot({ path: 'docs/conta/capturas/indicadores/panel-oscuro-1440.png' })
    await page.getByRole('radio', { name: 'Claro' }).click()
  } else {
    await page.screenshot({ path: 'docs/conta/capturas/indicadores/panel-movil.png' })
  }
  await page.setViewportSize(tamano)

  // El coste a mano: el botón dice lo que ha guardado (regla 8).
  await page.getByRole('textbox', { name: 'Coste de personal de 12 meses, en euros' }).fill('392300')
  await page.getByRole('textbox', { name: 'Coste de estructura de 12 meses, en euros' }).fill('87800')
  await page.getByRole('button', { name: 'Calcular el margen' }).click()
  await expect(page.locator('.ind-dicho')).toContainText('Coste guardado en este navegador: 480.100 € en 12 meses')

  // Ctrl+K lleva a Indicadores (solo en ordenador: el móvil no tiene teclado).
  if (info.project.name === 'ordenador') {
    await page.goto('/conta/crm/hoy')
    await page.getByRole('button', { name: /Buscar o hacer/ }).click()
    await page.keyboard.type('indicadores')
    await page.getByRole('option', { name: /Indicadores/ }).first().click()
    await expect(page).toHaveURL(/\/conta\/crm\/indicadores$/)
  }
  expect(errores).toEqual([])
})

test('indicadores: sin historia, «Sin serie todavía» y lo que falta', async ({ page }, info) => {
  test.skip(info.project.name !== 'ordenador', 'La pantalla vacía basta en un tamaño')
  test.setTimeout(90_000)
  const vacio = {
    ...INDICADORES_MAQUETA, meses_de_historia: 0, historia_desde: null,
    serie: INDICADORES_MAQUETA.serie.map((p) => ({ ...p, c1: null, c3: null, c5: null, k2: null })),
    c1: { ...INDICADORES_MAQUETA.c1, valor: null, clientes: 0, anterior: null, anio_anterior: null, crec_anual_pct: null, puente: null, estado: null },
    c3: { ...INDICADORES_MAQUETA.c3, valor: null, detalle: null, anterior: null, anio_anterior: null, falta: 'Hace falta la cuota de hace 12 meses (DiezREC del ejercicio anterior)' },
    c5: { ...INDICADORES_MAQUETA.c5, valor: null, pct_ingresos: null, anterior: null, anio_anterior: null, falta: 'Hacen falta 12 meses de DiezREC (hay 0)' },
    r0: { ...INDICADORES_MAQUETA.r0, ingresos: null, coste: null, margen: null, pct: null, estado: null, falta: 'Hacen falta 12 meses de DiezREC (hay 0)' },
    r2: { ...INDICADORES_MAQUETA.r2, valor: null, clientes: null, eur_mes: null, pct: null, falta: 'Hacen falta 24 meses de DiezREC (hay 0)' },
    k2: { ...INDICADORES_MAQUETA.k2, valor: null, detalle: null, anterior: null, anio_anterior: null, falta: 'Sin cobros de GoCardless en el mes' },
  }
  await servir(page, vacio)
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm/indicadores')
  await expect(page.getByRole('heading', { name: 'Indicadores del despacho', level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Hacen falta 24 meses de DiezREC (hay 0)')).toBeVisible()
  await expect(page.getByText('Sin serie todavía').first()).toBeVisible()
  await expect(page.getByText('Objetivo objetivo')).toHaveCount(0)
  await expect(page.getByRole('article', { name: 'Margen' })).toContainText('Objetivo 25 %')
  await expect(page.getByText('Aún no hay facturas de DiezREC en Sumied')).toBeVisible()
  await expect(page.locator('.ind-cifra-valor').filter({ hasText: /^0/ })).toHaveCount(0)
  await page.setViewportSize({ width: 1440, height: 1500 })
  await page.screenshot({ path: 'docs/conta/capturas/indicadores/panel-sin-historia-1440.png' })
})
