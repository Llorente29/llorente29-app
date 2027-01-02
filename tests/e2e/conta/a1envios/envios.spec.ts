/// <reference lib="dom" />
// tests/e2e/conta/a1envios/envios.spec.ts
//
// A1 · Laboral › Seguros sociales › «Control de envíos», por su menú. La sesión, el marco y la pantalla son staging y el código de verdad; la base de los
// envíos se imita y la función pasa por su código con el doble (recorrido.ts). Ningún organismo recibe nada.

import { test, type Page } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { encender } from '../d5/comun'
import { abrirEnvios, baseDeMentira, loQueNoSeSabe, loQueTarda } from './recorrido'

async function abrir(page: Page, movil: boolean) {
  await entrarComo(page, CUENTA_A.email)
  await encender(page, ['conta_laboral'])
  await baseDeMentira(page)
  await page.goto('/conta/inicio/resumen', { timeout: 30_000 })
  await abrirEnvios(page, movil)
}

test('A1 · lo que no se sabe no se repite sin comprobarlo; al repetirlo, se acepta', async ({ page }, info) => {
  test.setTimeout(150_000)
  await abrir(page, info.project.name === 'movil')
  await loQueNoSeSabe(page)
})

test('A1 · lo que tarda se pregunta, y se puede anular con su motivo', async ({ page }, info) => {
  test.setTimeout(150_000)
  await abrir(page, info.project.name === 'movil')
  await loQueTarda(page)
})
