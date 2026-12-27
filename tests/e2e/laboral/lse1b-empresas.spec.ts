// tests/e2e/laboral/lse1b-empresas.spec.ts
//
// LSE1b · Laboral trabaja con la empresa abierta, con «Cuenta de Prueba Emitir»
// (dos empresas inventadas): con la A abierta se ve a su gente y no a la de la
// B; al cambiar a la B, al revés; y quien no tiene empresa sale en el aviso, se
// le pone y pasa a su lista. LSE1c: cada empresa tiene su centro y solo ve el
// suyo, y «Estaba mal puesta» devuelve a una persona a la otra. Lo que crea
// (dos centros y tres personas) lo borra.

import { test, expect, type Page } from '@playwright/test'
import { STAGING_URL, anonKey, correoDePrueba, enCarril, entrarComo, pedirSesion } from '../conta/sesion'
import { rest } from '../conta/api'
import { elegirEmpresa } from '../conta/empresa'

const CUENTA = enCarril('e1e10000-0000-4000-8000-000000000a00')
const CORREO = correoDePrueba('emitir@prueba.folvy.test')
const PLATAFORMA = correoDePrueba('c06.plataforma@c06-prueba.test')
const A = 'Sociedad de Prueba Emitir, S.L.'
const B = 'Autonoma de Prueba Emitir'

test.beforeAll(async () => {
  const plataforma = await pedirSesion(PLATAFORMA)
  const r = await fetch(`${STAGING_URL}/rest/v1/feature_flags?on_conflict=account_id,feature_key`, {
    method: 'POST',
    headers: {
      apikey: anonKey(), Authorization: `Bearer ${plataforma.access_token}`, 'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify({ account_id: CUENTA, feature_key: 'conta_laboral', enabled: true, source: 'manual_grant', grant_reason: 'e2e LSE1b' }),
  })
  expect([200, 201, 204], `encender conta_laboral: HTTP ${r.status} ${await r.text()}`).toContain(r.status)
})

async function captura(page: Page, nombre: string) {
  const fichero = `${test.info().project.name}-${nombre}.png`
  const png = await page.screenshot({ path: test.info().outputPath(fichero), fullPage: true })
  await test.info().attach(fichero, { body: png, contentType: 'image/png' })
}

async function abrirEquipoDe(page: Page, empresa: string) {
  await elegirEmpresa(page, new RegExp(`^${empresa.replace(/[.,]/g, '\\$&')}`))
  await page.goto('/conta/laboral', { timeout: 30_000 })
}

test('cada empresa ve a su gente, y quien no tiene empresa se le pone', async ({ page }) => {
  test.setTimeout(3 * 60_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(`${page.url()}: ${e.message}`))
  const run = `${test.info().project.name === 'movil' ? 'Movil' : 'Mesa'}${Math.floor(Math.random() * 1e6)}`
  const deA = `Persona Alfa${run}`
  const deB = `Persona Beta${run}`
  const suelta = `Persona Gamma${run}`

  await page.addInitScript(() => { window.sessionStorage.setItem('producto.marca', 'sumied') })
  const s = await entrarComo(page, CORREO)
  const empresas = await rest<{ id: string; legal_name: string }[]>(s, 'GET', `company?select=id,legal_name&account_id=eq.${CUENTA}`)
  const id = (nombre: string) => {
    const e = empresas.datos.find((x) => x.legal_name === nombre)
    if (!e) throw new Error(`Falta la empresa «${nombre}» de la semilla EMI1: ${JSON.stringify(empresas.datos)}`)
    return e.id
  }
  const centros: Record<string, string> = {}
  for (const [letra, company_id] of [['A', id(A)], ['B', id(B)]] as const) {
    const centro = await rest<{ id: string }[]>(s, 'POST', 'locations', { account_id: CUENTA, company_id, name: `Oficina ${letra} ${run}` })
    expect(centro.status, JSON.stringify(centro.datos)).toBe(201)
    centros[company_id] = centro.datos[0].id
  }

  // Quien no tiene empresa no puede estar en el centro de una: esta cuenta no tiene marca, así que admite uno sin
  // empresa. Sin ningún centro, la persona no saldría en la lista (una cuenta sin marca lee a la gente por centros).
  const comun = await rest<{ id: string }[]>(s, 'POST', 'locations', { account_id: CUENTA, name: `Local comun ${run}` })
  expect(comun.status, JSON.stringify(comun.datos)).toBe(201)

  try {
    for (const [name, company_id] of [[deA, id(A)], [deB, id(B)], [suelta, null]] as const) {
      const r = await rest(s, 'POST', 'employees', { account_id: CUENTA, company_id, location_id: company_id ? centros[company_id] : comun.datos[0].id, name, active: true }, 'return=minimal')
      expect(r.status, `${name}: ${JSON.stringify(r.datos)}`).toBe(201)
    }

    await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
    await abrirEquipoDe(page, A)
    await expect(page.getByText(deA).first()).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText(deB)).toHaveCount(0)
    await expect(page.getByText(suelta)).toHaveCount(0)
    await captura(page, '01-empresa-A')

    await abrirEquipoDe(page, B)
    await expect(page.getByText(deB).first()).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText(deA)).toHaveCount(0)
    await captura(page, '02-empresa-B')

    const aviso = page.locator('[data-prueba="laboral-sin-empresa"]')
    await expect(aviso).toContainText('sin empresa')
    await aviso.getByRole('button', { name: 'Ponerles empresa' }).click()
    await aviso.getByRole('combobox', { name: `Empresa de ${suelta}` }).selectOption(id(B))
    await aviso.locator('[data-prueba="sin-empresa-fila"]').filter({ hasText: suelta }).getByRole('button', { name: 'Guardar' }).click()
    await expect(page.locator('[data-prueba="sin-empresa-hecho"]')).toContainText(`${suelta} ya está en`, { timeout: 20_000 })
    await expect(page.getByText(suelta).last()).toBeVisible()
    await captura(page, '03-ya-en-B')

    // LSE1c · Con B abierta, en Centros solo está el de B.
    await page.goto('/conta/laboral/centros', { timeout: 30_000 })
    await expect(page.getByText(`Oficina B ${run}`)).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText(`Oficina A ${run}`)).toHaveCount(0)
    await captura(page, '04-centros-de-B')

    // LSE1c · «Estaba mal puesta»: Beta era de A.
    await page.goto('/conta/laboral', { timeout: 30_000 })
    await page.getByText(deB).first().click()
    await page.locator('[data-prueba="empresa-corregir"]').click()
    await page.locator('[data-prueba="empresa-corregir-destino"]').selectOption(id(A))
    await page.locator('[data-prueba="empresa-corregir-motivo"]').fill('Alta en la empresa equivocada')
    await page.locator('[data-prueba="empresa-corregir-si"]').click()
    await expect(page.locator('[data-prueba="ficha-hecho"]')).toContainText(`Corregido: ${deB} está ahora en`, { timeout: 20_000 })
    await captura(page, '05-corregida')
    expect(errores).toEqual([])
  } finally {
    await rest(s, 'DELETE', `employees?account_id=eq.${CUENTA}&name=like.*${run}`, undefined, 'return=minimal')
    await rest(s, 'DELETE', `locations?account_id=eq.${CUENTA}&name=like.*${run}`, undefined, 'return=minimal')
  }
})
