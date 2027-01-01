// tests/e2e/conta/menu/crm-contratado.spec.ts
//
// El CRM se contrata por cuenta (01/01/2027). La cuenta D es una empresa: sin él, sus pantallas lo dicen y no sale en el
// menú; con él y sin Contabilidad, el menú es solo el suyo y la entrada lleva a Hoy. Solo mira: la base no cambia
// (conCrmContratado responde por la lectura del interruptor). Capturas en el artefacto del run.
import { test, expect, type Page } from '@playwright/test'
import { conCrmContratado, CUENTA_D, entrarComo } from '../sesion'

const marco = (page: Page) => page.locator('[data-prueba="marco-menu"]')
const sinContratar = (page: Page) => page.locator('[data-prueba="sin-contratar"]')
const seSale = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

test('sin el CRM contratado, un enlace suyo lo dice, también con ?crm=encendido', async ({ page }, info) => {
  await entrarComo(page, CUENTA_D.email)
  // El enlace se guarda en el perfil: se responde aquí, para no cambiar el de la cuenta de prueba.
  await page.route(/\/auth\/v1\/user/, (r) => (r.request().method() === 'PUT' ? r.abort() : r.continue()))
  await page.goto('/conta/crm/tareas?crm=encendido')
  await expect(sinContratar(page)).toContainText('Esta cuenta no tiene contratado el CRM', { timeout: 40_000 })
  await expect(page.locator('[data-prueba="menu-nexo"]')).toHaveCount(0)
  expect(await seSale(page)).toBeLessThanOrEqual(1)
  await page.screenshot({ path: `docs/conta/capturas/menu/crm-sin-contratar-${info.project.name}.png` })
  await sinContratar(page).getByRole('link', { name: 'Ir al inicio' }).click()
  await expect(page).toHaveURL(/\/conta\/inicio/)
})

test('con solo el CRM, se entra por Hoy y la contabilidad no sale', async ({ page }, info) => {
  await entrarComo(page, CUENTA_D.email)
  await conCrmContratado(page, { solo: true })
  await page.goto('/conta/inicio')
  await expect(page).toHaveURL(/\/conta\/crm\/hoy/, { timeout: 40_000 })
  await expect(page.getByRole('heading', { name: /^Buen(o|a)s (días|tardes|noches)/, level: 1 })).toBeVisible({ timeout: 40_000 })
  await page.screenshot({ path: `docs/conta/capturas/menu/crm-solo-${info.project.name}.png` })
  await page.goto('/conta/libros/diario')
  await expect(marco(page)).toBeVisible({ timeout: 40_000 })
  await expect(sinContratar(page)).toContainText('Esta cuenta no tiene contratada la contabilidad', { timeout: 40_000 })
  await page.goto('/conta/ajustes/empresa')
  // Cuando el menú ya sabe lo contratado (sale Hoy y se va Contabilidad), los Ajustes siguen ahí.
  await expect(page.getByRole('heading', { name: 'Ajustes', level: 1 })).toBeVisible({ timeout: 40_000 })
  if (info.project.name === 'ordenador') {
    await expect(page.locator('[data-prueba="menu-hoy"]')).toBeVisible({ timeout: 40_000 })
    await expect(page.locator('[data-prueba="menu-contabilidad"]')).toHaveCount(0)
  }
  await expect(sinContratar(page)).toHaveCount(0)
})
