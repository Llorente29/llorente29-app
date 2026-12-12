/// <reference lib="dom" />
// tests/e2e/conta/d6/aspecto-de-serie.spec.ts
//
// D6 (Julio, 09/12) · El aspecto nuevo, ENCENDIDO de serie para todos, y las pantallas de antes a un clic:
//   1. una persona que nunca ha elegido nada entra con el aspecto nuevo (la piel puesta en <html>);
//   2. en el menú de su nombre, «Volver al aspecto anterior», con su frase de qué cambia; al pulsarlo, el de antes;
//   3. lo elegido se guarda en SU perfil: al volver a cargar, sigue con el anterior (se respeta lo que eligió);
//   4. «Usar el aspecto nuevo» lo vuelve a poner, y también queda guardado.
// La sesión, el marco y el perfil son staging y el código de verdad; el marco del núcleo se enciende en la lectura
// (../d5/comun.ts). Solo se escribe `sumied_aspecto` en el perfil de la persona de prueba, y se deja vacío al acabar.

import { mkdirSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { CUENTA_A, STAGING_URL, anonKey, entrarComo, pedirSesion, type Sesion } from '../sesion'
import { encender } from '../d5/comun'

const DIR = 'docs/conta/capturas/d6'
// El aspecto va en el perfil de la persona: las pruebas de este fichero, una detrás de otra.
test.describe.configure({ mode: 'serial' })

/** Lo que dice el perfil de la persona (user_metadata) o lo deja como se pida (null = sin elegir nada). */
async function perfil(s: Sesion, valor?: string | null): Promise<unknown> {
  const r = await fetch(`${STAGING_URL}/auth/v1/user`, {
    method: valor === undefined ? 'GET' : 'PUT',
    headers: { apikey: anonKey(), Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json' },
    body: valor === undefined ? undefined : JSON.stringify({ data: { sumied_aspecto: valor } }),
  })
  if (!r.ok) throw new Error(`El perfil de la persona de prueba no responde: HTTP ${r.status}`)
  const u = await r.json() as { user_metadata?: Record<string, unknown> }
  return u.user_metadata?.sumied_aspecto ?? null
}

const piel = (page: Page) => page.evaluate(() => document.documentElement.getAttribute('data-piel'))
const menu = async (page: Page) => {
  await page.locator('.k-persona').click()
  const linea = page.locator('[data-prueba="aspecto-cambiar"]')
  await expect(linea).toBeVisible()
  return linea
}

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`D6 · A ${ancho}: de serie el aspecto nuevo; «Volver al aspecto anterior» y «Usar el aspecto nuevo», guardados en el perfil`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'El aspecto nuevo es del marco del ordenador; en el móvil sigue lo de hoy')
    test.setTimeout(150_000)
    mkdirSync(DIR, { recursive: true })
    await page.setViewportSize({ width: ancho, height: alto })
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))

    // Una persona que nunca ha elegido nada.
    await perfil(await pedirSesion(CUENTA_A.email), null)
    const s = await entrarComo(page, CUENTA_A.email)
    await encender(page, ['conta_nucleo'])
    try {
      // 1. De serie, el nuevo.
      await page.goto('/conta/inicio', { timeout: 30_000 })
      await expect.poll(() => piel(page), { timeout: 40_000 }).toBe('nueva')
      await page.waitForLoadState('networkidle').catch(() => {})
      await page.screenshot({ path: `${DIR}/despues-${ancho}.png` })

      // 2. En el menú del nombre, la vuelta al de antes, con lo que cambia.
      let linea = await menu(page)
      await expect(linea).toContainText('Volver al aspecto anterior')
      await expect(linea).toContainText('Las pantallas de antes, como estaban.')
      await page.locator('.k-menu-persona').screenshot({ path: `${DIR}/menu-nuevo-${ancho}.png` })
      await linea.click()
      await expect.poll(() => piel(page)).toBeNull()
      await expect.poll(() => perfil(s)).toBe('hoy')

      // 3. Lo elegido se respeta al volver a entrar.
      await page.reload()
      await expect(page.locator('.k-persona')).toBeVisible({ timeout: 40_000 })
      await page.waitForLoadState('networkidle').catch(() => {})
      expect(await piel(page)).toBeNull()
      await page.screenshot({ path: `${DIR}/antes-${ancho}.png` })
      linea = await menu(page)
      await expect(linea).toContainText('Usar el aspecto nuevo')
      await expect(linea).toContainText('Pantallas más limpias')
      await page.locator('.k-menu-persona').screenshot({ path: `${DIR}/menu-anterior-${ancho}.png` })

      // 4. Y de vuelta al nuevo.
      await linea.click()
      await expect.poll(() => piel(page)).toBe('nueva')
      await expect.poll(() => perfil(s)).toBe('nuevo')
      expect(errores).toEqual([])
    } finally {
      // Como estaba: sin elegir nada.
      await perfil(s, null).catch(() => {})
    }
  })
}
