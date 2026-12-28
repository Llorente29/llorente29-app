/// <reference lib="dom" />
// tests/e2e/conta/k02/comun.ts
//
// Lo común de las e2e del marco del núcleo (K02 y K03): la cuenta de prueba,
// la zona de la pestaña que se ve, «la página no rueda» y «la pantalla está
// cargada» antes de una captura.
//
// K03 (respuesta K02 · 2, arreglo 1): la espera de antes no esperaba. Miraba si
// había una tabla, y mientras carga, la lista de Recibidas no pinta tabla: pinta
// un hueco con aria-busy y sus pestañas con «—» (data-prueba
// pestana-sin-numero). Ahora se espera a que la pantalla haya empezado a pedir
// lo suyo, a que no quede nada en vuelo y a que no quede NINGUNA de esas
// marcas de «cargando», dos veces seguidas con medio segundo entre medias
// (una pantalla que pinta por partes no engaña con un hueco entre dos
// lecturas).

import { expect, type Locator, type Page } from '@playwright/test'
import { correoDePrueba, enCarril } from '../sesion'

export const NUCLEO = { id: enCarril('c0e20000-0000-4000-8000-0000000000e0'), email: correoDePrueba('nucleo@prueba.folvy.test') }
export const EMPRESA = 'Empresa de Ejemplo Núcleo, S.L.'
export const GESTORIA = 'Gestoría de Ejemplo Núcleo, S.L.'

/** La zona donde está la pantalla: la pestaña de trabajo que se ve (las demás siguen montadas, escondidas) o, en el menú nuevo, su hueco. */
export const zonaActiva = (page: Page): Locator => page.locator('.k-zona[data-activa="si"], .m-marco .c360-cuerpo:not(:has(.k-zona))')

/** Lo que dice «todavía cargando»: el hueco de una lista, el esqueleto y la pestaña de una lista sin contar. */
const CARGANDO = '[aria-busy="true"], .cx-hueso, [data-prueba="pestana-sin-numero"], .s-lista-cargando'

/** La página no rueda: el documento mide lo que la ventana (como mucho 1 px de redondeo). */
export async function noRueda(page: Page, donde: string) {
  const m = await page.evaluate(() => ({ alto: document.documentElement.scrollHeight, ventana: window.innerHeight, y: window.scrollY }))
  expect(m.alto, `${donde}: el documento mide ${m.alto} y la ventana ${m.ventana}`).toBeLessThanOrEqual(m.ventana + 1)
  expect(m.y, `${donde}: la página se ha movido`).toBe(0)
}

/** La pantalla de la pestaña que se ve, abierta, sin el esqueleto de carga, y el marco sin rodar. */
export async function abierta(page: Page, donde: string) {
  await expect(zonaActiva(page)).toBeVisible({ timeout: 30_000 })
  await expect(zonaActiva(page).locator('.cx-hueso')).toHaveCount(0, { timeout: 30_000 })
  await noRueda(page, donde)
}

/** La pantalla CARGADA, para una captura (arreglo 1). */
export async function cargada(page: Page, donde: string) {
  await abierta(page, donde)
  const zona = zonaActiva(page)
  // Que empiece a pedir lo suyo (una pantalla recién montada aún no ha pintado su «cargando»).
  await page.waitForTimeout(400)
  await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => { /* lo que siga abierto (un canal en vivo) no cuenta */ })
  for (let vez = 0; vez < 2; vez++) {
    await expect(zona.locator(CARGANDO), `${donde}: sigue cargando`).toHaveCount(0, { timeout: 30_000 })
    await page.waitForTimeout(500)
  }
  await expect(zona.locator(CARGANDO), `${donde}: sigue cargando`).toHaveCount(0, { timeout: 30_000 })
}

/** Pulsa un botón de la pestaña de la cinta que se ve; si no cabe y está en «Más ▾» (Listados a 1366), desde ahí. */
export async function botonDeLaCinta(page: Page, id: string) {
  const fila = page.locator(`#k-cinta-botones [data-boton="${id}"]`)
  if (await fila.isVisible()) { await fila.click(); return }
  await page.locator('#k-cinta-botones').getByRole('button', { name: 'Más', exact: true }).click()
  await page.getByRole('group', { name: 'Más botones' }).locator(`[data-boton="${id}"]`).click()
}

/**
 * Una pestaña de trabajo que puede no caber en la fila: desde el E1 (#989) la fila va arriba y lo que no cabe pasa a «N más»,
 * donde se elige o se cierra. `que`: «ir» (la pestaña) o «cerrar» (su aspa).
 */
export async function enPestanaDeTrabajo(page: Page, nombre: RegExp, que: 'ir' | 'cerrar') {
  const enFila = page.locator('[data-pestana-trabajo]:not([data-en-menu="si"])')
  const aqui = que === 'ir' ? enFila.getByRole('tab', { name: nombre }) : enFila.getByRole('button', { name: new RegExp(`^Cerrar ${nombre.source.replace(/^\^/, '')}`) })
  if (await aqui.count()) { await aqui.first().click(); return }
  await page.locator('.k-trabajo-mas-pestanas').click()
  const menu = page.getByRole('group', { name: 'Las demás pestañas' })
  if (que === 'ir') await menu.locator('.k-menu-item', { hasText: nombre }).first().click()
  else await menu.getByRole('button', { name: new RegExp(`^Cerrar ${nombre.source.replace(/^\^/, '')}`) }).first().click()
}
