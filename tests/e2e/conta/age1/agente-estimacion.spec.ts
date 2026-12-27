/// <reference lib="dom" />
// tests/e2e/conta/age1/agente-estimacion.spec.ts
//
// AGE1 (Julio, 13/12) · El agente de conciliación, apagado en estimación. Con la empresa en «Directa simplificada»:
//   · las pantallas del agente (Conciliar, Bancos, Reglas del banco, «Hecho por Sumied») no se abren: llevan a «Revisar el
//     banco», que es el conciliador de un autónomo;
//   · «Cuentas y extractos» sí se abre (no es del agente);
//   · y en todo el recorrido nadie casa, propone ni apunta una pasada (bank_casar, bank_proponer, bank_agente_registrar,
//     conta_abono_gocardless_casar): aunque una pantalla del agente llegue a montarse mientras se lee el régimen, el motor
//     lo mira primero (conciliarPendientes) y no actúa.
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad. El régimen se SIMULA en lo que lee el
// navegador (company_tax_profile, como el AUT1 y el BAN1): staging no recibe nada. Todo inventado (T11).
// Las capturas van a docs/conta/capturas/age1 (artefacto «capturas» del run), a 1366 y a 1920, en el marco de Sumied.

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { rest } from '../api'
import { encender } from '../d5/comun'
import { elMenuDeEstimacion } from '../menuNuevo'
import { zonaActiva } from '../k02/comun'

const DIR = 'docs/conta/capturas/age1'
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '*/*' }, body: JSON.stringify(cuerpo) })
const ESCRIBEN = ['bank_casar', 'bank_proponer', 'bank_agente_registrar', 'bank_agente_fallo', 'conta_abono_gocardless_casar', 'conta_abono_pasarela_casar', 'bank_tarjeta_del_movimiento']

async function simular(page: Page, Q: string): Promise<string[]> {
  const escritas: string[] = []
  await page.route(/\/rest\/v1\/company_tax_profile\?/, async (r) => {
    if (r.request().method() !== 'GET') return r.fallback()
    const resp = await r.fetch().catch(() => null)
    const d = resp ? await resp.json().catch(() => null) : null
    const poner = (x: Record<string, unknown> | null) => ({ ...(x ?? { company_id: Q, account_id: CUENTA_A.id, chart_kind: 'pymes', account_digits: 8, tax_forms: [] }), tax_regime: 'directa_simplificada' })
    return json(r, Array.isArray(d) ? (d.length ? d.map(poner) : [poner(null)]) : poner(d))
  })
  // Lo que escribiría el agente: se apunta y NO llega a staging.
  await page.route(/\/rest\/v1\/rpc\/(bank_casar|bank_proponer|bank_agente_registrar|bank_agente_fallo|conta_abono_gocardless_casar|conta_abono_pasarela_casar|bank_tarjeta_del_movimiento)(\?|$)/, (r) => {
    escritas.push(new URL(r.request().url()).pathname.split('/').pop() ?? '?')
    return json(r, null)
  })
  return escritas
}

/** La ventana activa del marco . */
const zona = zonaActiva

test('AGE1 · Con estimación, las pantallas del agente de conciliación llevan a «Revisar el banco» y nadie casa ni propone', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Contabilidad de estimación, en el ordenador')
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email, { aspecto: 'nuevo' })
  const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
  const Q = r.datos?.[0]?.id
  if (!Q) throw new Error(`La cuenta de prueba A no tiene empresa (HTTP ${r.status}).`)
  await encender(page, ['conta_nucleo'])
  const escritas = await simular(page, Q)
  mkdirSync(DIR, { recursive: true })

  // Conciliar, Bancos a secas, Reglas y «Hecho por Sumied»: el banco de un autónomo va directo a «Revisar el banco».
  for (const ruta of ['bancos/conciliar', 'bancos', 'bancos/reglas', 'bancos/hecho']) {
    await page.goto(`/conta/${ruta}?empresa=${Q}`, { timeout: 30_000 })
    await expect(page, `${ruta} lleva a «Revisar el banco»`).toHaveURL(/\/conta\/estimacion\/revisar-el-banco/, { timeout: 40_000 })
    await expect(page.getByText('Nada entra en el libro ni en el 130 sin que alguien lo apruebe.')).toBeVisible({ timeout: 40_000 })
  }
  await elMenuDeEstimacion(page)
  await page.screenshot({ path: `${DIR}/1_conciliar-con-estimacion-1366.png` })

  // 4 · «Cuentas y extractos» no es del agente: se abre como siempre.
  await page.goto(`/conta/bancos/cuentas?empresa=${Q}`, { timeout: 30_000 })
  await expect(zona(page).getByRole('heading', { name: 'Cuentas y extractos' }).first()).toBeVisible({ timeout: 40_000 })
  await expect(zona(page).locator('[data-prueba="solo-plan-general-banco"]')).toHaveCount(0)

  // 5 · En todo el recorrido, ni casar, ni proponer, ni apuntar la pasada.
  expect(escritas, `nadie escribe lo del agente (${ESCRIBEN.join(', ')})`).toEqual([])
  expect(errores, 'sin errores de la página').toEqual([])
})
