/// <reference lib="dom" />
// tests/e2e/conta/d5/inicio-obligaciones.spec.ts
//
// D5 · El Inicio de Obligaciones con el aspecto nuevo (el mismo marco que el de Contabilidad), con la cuenta A:
//   1. con el aspecto nuevo, elegir «Obligaciones» a la izquierda abre su Inicio: próximos vencimientos, lo que falta por
//      presentar y lo presentado este mes, cada línea con su botón;
//   2. las líneas salen del calendario de Impuestos tal cual (plazo, lo pasado de plazo, lo presentado este mes, el
//      certificado que caduca);
//   3. el botón de una línea lleva a su ventana (el 303, a su declaración);
//   4. sin el aspecto nuevo, «Obligaciones» abre, como siempre, la primera pantalla de su cinta (el calendario).
// La sesión, el marco y la cuenta son staging y el código de verdad. Impuestos se enciende en la lectura (sin escribir
// nada) y el calendario se contesta con uno inventado, con fechas contadas desde hoy (T11).

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { dia } from '../g04/siembra'

const DIR = 'docs/conta/capturas/d5'
test.describe.configure({ mode: 'serial' })
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cuerpo) })

const decl = (estado: string, presentada: string | null) => ({ id: `d-${estado}-${presentada}`, estado, estado_texto: estado, resultado: presentada ? 'to_pay' : null, importe: presentada ? 2310 : null,
  anterior: null, no_hace_falta: null, presentada, por: 'sumied', errores: 0, avisos: 0, aviso: null, cuadra: true })
const fila = (modelo: string, nombre: string, cadencia: string, periodo: string, presentacion: string, extra: Record<string, unknown> = {}) => ({ obligacion: `${modelo}${periodo}`, modelo, nombre, cadencia,
  ejercicio: Number(presentacion.slice(0, 4)), periodo, presentacion, domiciliacion: null, provisional: null, atrasado: false, domicilia: false, cuenta_final: null, se_calcula: modelo === '303', declaracion: null, ...extra })
function calendario() {
  return {
    hoy: dia(0), ventana: dia(20), desde: `${dia(0).slice(0, 4)}-01-01`, puede_gestionar: true,
    filas: [
      fila('115', 'Alquiler', 'quarterly', '3T', dia(-30), { atrasado: true }),
      fila('202', 'Pago fraccionado', 'instalments_202', '3P', dia(10), { declaracion: decl('filed', `${dia(0)}T09:00:00Z`) }),
      fila('111', 'Retenciones', 'quarterly', '4T', dia(20)),
      fila('303', 'IVA', 'quarterly', '4T', dia(30)),
    ],
    siguiente: [], presentados: { ano: Number(dia(0).slice(0, 4)), desde: `${dia(0).slice(0, 4)}-01-01`, vencidos: 2, presentados: 1, en_plazo: 1, contabilizados: 0 },
    modelos: [{ modelo: '303', nombre: 'IVA', por_que: '', origen: 'rule' }], no_presenta: [], se_pueden_anadir: [],
    certificado: { titular: 'EMPRESA DE PRUEBA SL', caduca: dia(5) }, pagos_sin_llegar: [],
  }
}

async function preparar(page: Page) {
  await entrarComo(page, CUENTA_A.email)
  // Impuestos encendido para esta prueba, solo en lo que lee el navegador (nada se escribe en el carril).
  await page.route(/\/rest\/v1\/feature_flags\?/, async (r) => {
    if (r.request().method() !== 'GET') return r.fallback()
    const resp = await r.fetch().catch(() => null)
    const filas = ((resp ? await resp.json().catch(() => []) : []) as Record<string, unknown>[]).filter((f) => f.feature_key !== 'conta_impuestos')
    return json(r, [...filas, { feature_key: 'conta_impuestos', enabled: true, expires_at: null }])
  })
  await page.route(/\/rest\/v1\/rpc\/conta_impuesto_calendario/, (r) => json(r, calendario()))
}
const obligaciones = (page: Page) => page.getByRole('navigation', { name: 'Módulos' }).getByRole('button', { name: 'Impuestos', exact: true })

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`D5 · Inicio de Obligaciones a ${ancho}: vencimientos, lo que falta y lo presentado, cada uno con su botón`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'El Inicio de los módulos, en el ordenador')
    test.setTimeout(150_000)
    await page.setViewportSize({ width: ancho, height: alto })
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))
    await preparar(page)

    await page.goto('/conta/inicio?aspecto=nuevo', { timeout: 30_000 })
    await expect(obligaciones(page)).toBeVisible({ timeout: 40_000 })
    await obligaciones(page).click()
    const inicio = page.locator('[data-prueba="inicio-piel"][data-modulo="obligaciones"]')
    await expect(inicio).toBeVisible({ timeout: 40_000 })
    await expect(inicio).toContainText('Inicio de Obligaciones')

    const venc = inicio.locator('section[aria-label="Próximos vencimientos"]')
    await expect(venc.getByRole('list', { name: 'Próximos vencimientos' }).getByRole('listitem')).toHaveCount(2)
    await expect(venc.locator('li').first()).toContainText('111')
    const falta = inicio.locator('section[aria-label="Falta por presentar"]')
    await expect(falta).toContainText('Se pasó el plazo')
    await expect(falta).toContainText('El certificado')
    const pres = inicio.locator('section[aria-label="Presentados del mes"]')
    await expect(pres.getByRole('list', { name: 'Presentados del mes' }).getByRole('listitem')).toHaveCount(1)
    await expect(pres).toContainText('202')
    mkdirSync(DIR, { recursive: true })
    await page.screenshot({ path: `${DIR}/inicio-obligaciones-${ancho}.png` })

    // El 303 lleva a su declaración.
    await venc.locator('li', { hasText: '303' }).getByRole('button').click()
    await expect(page).toHaveURL(/\/conta\/impuestos\/iva\//, { timeout: 30_000 })
    expect(errores, 'errores de la página').toEqual([])
  })
}

test('D5 · Sin el aspecto nuevo, «Obligaciones» abre el calendario, como siempre', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'El Inicio de los módulos, en el ordenador')
  test.setTimeout(120_000)
  await preparar(page)
  await page.goto('/conta/inicio?aspecto=hoy', { timeout: 30_000 })
  await expect(obligaciones(page)).toBeVisible({ timeout: 40_000 })
  await obligaciones(page).click()
  await expect(page).toHaveURL(/\/conta\/impuestos(\?|$)/, { timeout: 30_000 })
  await expect(page.locator('[data-prueba="inicio-piel"]')).toHaveCount(0)
})
