/// <reference lib="dom" />
// tests/e2e/conta/d5/comun.ts
//
// D5 · Lo común de las e2e del Inicio de cada módulo: los interruptores que hacen falta (el marco del núcleo, `conta_nucleo`,
// y el del módulo si lo lleva), encendidos SOLO en lo que lee el navegador (la puerta de productos y el contexto de la
// empresa leen `feature_flags`): nada se escribe en el carril.

import type { Page } from '@playwright/test'

export async function encender(page: Page, claves: readonly string[]) {
  await page.route(/\/rest\/v1\/feature_flags\?/, async (r) => {
    if (r.request().method() !== 'GET') return r.fallback()
    const resp = await r.fetch().catch(() => null)
    const filas = ((resp ? await resp.json().catch(() => []) : []) as Record<string, unknown>[]).filter((f) => !claves.includes(String(f.feature_key)))
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([...filas, ...claves.map((k) => ({ feature_key: k, enabled: true, expires_at: null }))]) })
  })
}
