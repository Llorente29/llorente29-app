// tests/e2e/conta/crm/colaBandeja.spec.ts
//
// BCH · «Cola de la bandeja» en Tareas (/conta/crm/tareas), contra staging, en ordenador y en móvil, como la cuenta A:
//   · es una pestaña más, con su cifra, al lado de «Sin asignar»;
//   · se abre directa desde la dirección (?vista=cola_bandeja), que es adonde lleva el buscador del CRM;
//   · enseña sus tareas o, si no hay, lo dice (regla 7: nunca una pantalla muda);
//   · el botón «Repartir la cola» dice lo que ha hecho (regla 8). En staging, desde una rama, la base no tiene la tanda
//     (va en ROLLBACK) y lo que se espera es su error, en pantalla.
// No crea nada: repartir solo asigna lo que ya tiene a quien llevarlo.
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('la cola de la bandeja: pestaña con su cifra, abierta desde la dirección', async ({ page }) => {
  test.setTimeout(90_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)

  await page.goto('/conta/crm/tareas?vista=cola_bandeja')
  await expect(page.getByRole('heading', { name: 'Tareas', level: 1 })).toBeVisible({ timeout: 30_000 })
  const pestana = page.getByRole('tab', { name: /Cola de la bandeja/ })
  await expect(pestana).toHaveAttribute('aria-selected', 'true')
  // Sus tareas o el aviso de que está vacía: algo se ve.
  await expect(page.locator('.tar-fila-cuerpo').first().or(page.getByText('La cola de la bandeja está vacía'))).toBeVisible({ timeout: 30_000 })

  // El botón «Repartir la cola» confirma con contenido (regla 8): cuántas ha repartido o por qué ninguna.
  await page.getByRole('button', { name: 'Repartir la cola' }).click()
  await expect(page.locator('.tar-tostada')).toContainText(/Repartidas? \d+ tareas?;|Ninguna repartida|está vacía|aún no está en esta base/)

  // Desde otra pestaña también se llega.
  await page.getByRole('tab', { name: /Lo hago/ }).click()
  await expect(pestana).toHaveAttribute('aria-selected', 'false')
  await pestana.click()
  await expect(pestana).toHaveAttribute('aria-selected', 'true')

  expect(errores).toEqual([])
})
