// tests/e2e/conta/crm/indicadores.spec.ts
//
// IND0 · Dirección › Indicadores (/conta/crm/indicadores), contra staging, en ordenador y en móvil, como la
// administradora de la cuenta A. Se llega desde el menú del CRM (grupo «Dirección») y desde Ctrl+K. La base aún no tiene
// la función en staging (llega con la tanda), así que la e2e sirve lo que la función DE VERDAD devuelve sobre un despacho
// inventado: tests/e2e/conta/crm/indicadores-datos/*.json, generados en la base local con
// scripts/conta/despacho/indicadores/generar_mock_e2e.sh. «panel» sin coste y «panel-coste» cuando la pantalla manda el
// coste escrito (así el margen sale de lo que se escribe); «sin-historia», la cuenta A tal cual. La pantalla pinta C1 con su
// puente, las seis tarjetas con su umbral escrito, los avisos y «Llegan después»; el coste a mano dice lo que ha guardado
// (regla 8). INDCR: la cuota, de los conceptos fijos de cada ficha, con noviembre emitido desde Sumied. Capturas a 1440 en claro y oscuro y en móvil, para ponerlas al lado de la maqueta (artefacto del run).
import { test, expect, type Page } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const DATOS = 'tests/e2e/conta/crm/indicadores-datos'
const leer = (n: string) => readFileSync(join(DATOS, `${n}.json`), 'utf8')
/** Sirve la respuesta de la función: con coste escrito, la que lo trae; sin él, la que dice que falta. */
const servir = (page: Page, sinCoste: string, conCoste = sinCoste) =>
  page.route('**/rest/v1/rpc/conta_desp_indicadores*', (r) => {
    const cuerpo = (r.request().postDataJSON() ?? {}) as { p_coste_personal?: number | null }
    return r.fulfill({ status: 200, contentType: 'application/json', body: leer(cuerpo.p_coste_personal != null ? conCoste : sinCoste) })
  })

test('indicadores: menú, Ctrl+K, panel del primer año y coste a mano', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await servir(page, 'panel', 'panel-coste')
  await entrarComo(page, CUENTA_A.email)

  // Desde el menú del CRM: grupo «Dirección» › Indicadores.
  await page.goto('/conta/crm/hoy')
  const lado = page.getByRole('navigation', { name: /^Menú del? / })
  await expect(lado.getByText('Dirección', { exact: true })).toBeAttached({ timeout: 30_000 })
  // El menú va plegado y se abre al acercar el ratón: el clic del ratón caía en la entrada de al lado (en rojo en main la noche del 25/12).
  await lado.getByRole('link', { name: 'Indicadores' }).dispatchEvent('click')
  await expect(page).toHaveURL(/\/conta\/crm\/indicadores$/)
  await expect(page.getByRole('heading', { name: 'Indicadores del despacho', level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Noviembre 2026 · las siete cifras')).toContainText('y con noviembre de 2025')

  // C1 y su puente.
  const prota = page.getByRole('article', { name: 'Cuota recurrente mensual' })
  await expect(prota).toContainText('48.615')
  await expect(prota).toContainText('+946 € (+2,0 %)')
  await expect(prota).toContainText('Altas · 3')
  await expect(prota).toContainText('−787 €')
  await expect(prota).toContainText('Vigilar · ≥ +8 % al año')
  await expect(page.getByText('Ahora · 6 de 7')).toBeVisible()
  // INDCR · La cuota sale de las cuotas de Sumied (GoCardless) y suma lo emitido desde Sumied: la pega, en una línea, con
  // los clientes sin ficha del mes; y el aviso «En pruebas» sigue, diciendo qué falta (el contraste de noviembre con QBO).
  await expect(prota).toContainText('La cuota sale de las cuotas de Sumied (las de GoCardless), sin IVA y con su fecha de alta: la de meses pasados usa las cuotas de hoy.')
  await expect(prota).toContainText('5 clientes facturados este mes no tienen cuota en Sumied (1.680 €): cuentan como no recurrentes.')
  // Y C5 dice cuánto de lo no recurrente es de clientes sin ficha (ficha sin leer o vacía): no lo infla en silencio.
  await expect(page.getByRole('article', { name: 'Ingresos no recurrentes' })).toContainText('18.500 € de 5 clientes sin cuota en Sumied')
  await expect(prota).toContainText('y lo emitido desde Sumied · cuotas de Sumied (GoCardless)')
  await expect(page.locator('.ind-pruebas')).toContainText('Falta comprobar con QBO que noviembre cuadra con lo emitido')

  // Las seis tarjetas, cada una con su umbral escrito.
  for (const [n, v] of [['Pérdida de clientes', '10,8 %'], ['Ingresos no recurrentes', '105.965 €'], ['Margen', 'Falta el coste de 12 meses'], ['Cuotas sin revisar', '54 · 28,4 %'], ['Plazos con justificante', '28 de 29'], ['Devoluciones', '2,6 %']]) {
    const t = page.getByRole('article', { name: n })
    await expect(t).toContainText(v)
    await expect(t.locator('.ind-umbral')).not.toBeEmpty()
  }
  await expect(page.getByRole('article', { name: 'Devoluciones' })).toContainText('+0,4 pp vs octubre')
  await expect(page.getByRole('article', { name: 'Plazos con justificante' })).toContainText('Fuera · objetivo 29 de 29')
  await expect(page.getByRole('article', { name: 'Plazos con justificante' })).toContainText('1 vencido sin presentar')

  // Avisos y lo que llega después (con cuándo).
  await expect(page.getByText('2.940 € de 5 clientes a 30/11.')).toBeVisible()
  await expect(page.getByText('Se guarda solo en este dispositivo')).toBeVisible()
  await expect(page.getByText('Trabajo que aporta poco a la estructura')).toBeVisible()
  await expect(page.getByText('Cierre del mes', { exact: true })).toBeVisible()

  // El marco del CRM desplaza por dentro: para la captura entera, una ventana tan alta como la pantalla.
  const tamano = page.viewportSize()!
  await page.setViewportSize({ width: tamano.width, height: info.project.name === 'ordenador' ? 1900 : 3400 })
  if (info.project.name === 'ordenador') {
    await page.screenshot({ path: 'docs/conta/capturas/indicadores/panel-cuota-claro-1440.png' })
    // «Claro / Oscuro» solo se ve con el menú desplegado: se despliega al poner el ratón encima.
    await lado.hover()
    await page.getByRole('radio', { name: 'Oscuro' }).click()
    // El menú anima su fondo (transition de la piel, 0,12 s): la captura, cuando ha acabado.
    await page.mouse.move(720, 10)
    await page.waitForTimeout(400)
    await page.screenshot({ path: 'docs/conta/capturas/indicadores/panel-cuota-oscuro-1440.png' })
    await lado.hover()
    await page.getByRole('radio', { name: 'Claro' }).click()
  } else {
    await page.screenshot({ path: 'docs/conta/capturas/indicadores/panel-cuota-movil.png' })
  }
  await page.setViewportSize(tamano)

  // El coste a mano: el botón dice lo que ha guardado (regla 8).
  await page.getByRole('textbox', { name: 'Coste de personal de 12 meses, en euros' }).fill('392300')
  await page.getByRole('textbox', { name: 'Coste de estructura de 12 meses, en euros' }).fill('87800')
  await page.getByRole('button', { name: 'Calcular el margen' }).click()
  await expect(page.locator('.ind-dicho')).toContainText('Coste guardado en este dispositivo: 480.100 € en 12 meses')
  // El margen sale de lo escrito: la base recibe el coste y lo devuelve calculado.
  await expect(page.getByRole('article', { name: 'Margen' })).toContainText('29,7 %')
  await expect(page.getByRole('article', { name: 'Margen' })).toContainText('Coste 480.100 €')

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
  await servir(page, 'sin-historia')
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm/indicadores')
  await expect(page.getByRole('heading', { name: 'Indicadores del despacho', level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Hacen falta 24 meses de DiezREC (hay 0)')).toBeVisible()
  await expect(page.getByText('aún no hay facturas de DiezREC en Sumied: cada cifra dice qué le falta')).toBeVisible()
  await expect(page.getByText('Ahora · 0 de 7')).toBeVisible()
  // Sin facturación de 12 meses no hay cifra de días de cobro (su umbral escrito sí sale, y debe salir).
  await expect(page.getByText(/equivale a .* días de facturación/)).toHaveCount(0)
  await expect(page.getByText('Sin serie todavía: hacen falta 12 meses de facturación de DiezREC.')).toBeVisible()
  await expect(page.getByText(/% de la cuota \(/)).toHaveCount(0)
  await expect(page.getByText('Sin serie todavía').first()).toBeVisible()
  await expect(page.getByText('Objetivo objetivo')).toHaveCount(0)
  await expect(page.getByRole('article', { name: 'Margen' })).toContainText('Objetivo 25 %')
  // Lo dice el subtítulo; el bloque vacío de antes lo repetía y se ha quitado.
  await expect(page.getByText('Aún no hay facturas de DiezREC en Sumied', { exact: true })).toHaveCount(0)
  await expect(page.locator('.ind-cifra-valor').filter({ hasText: /^0/ })).toHaveCount(0)
  await page.setViewportSize({ width: 1440, height: 1500 })
  await page.screenshot({ path: 'docs/conta/capturas/indicadores/panel-sin-historia-1440.png' })
})
