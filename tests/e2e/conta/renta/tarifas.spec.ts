// tests/e2e/conta/renta/tarifas.spec.ts
//
// REN15 · Las tarifas de Renta y el precio de una, contra staging, como la administradora de la cuenta A: la tabla se guarda y dice lo que está mal; una renta
// inventada sale con el suyo, se marca como segunda de la familia y se le pone uno a mano. Datos inventados (T11). No cobra ni avisa a nadie.
import { expect, test } from '@playwright/test'
import { clienteInventado } from './mesa-datos'
import { anonKey, CUENTA_A, entrarComo, pedirSesion, STAGING_URL } from '../sesion'

test('tarifas de Renta: la tabla y el precio de una renta', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = [], nombre = `Ana Inventada Tarifas ${info.project.name} ${Date.now()}`
  page.on('pageerror', (e) => errores.push(e.message))
  const sesion = await pedirSesion(CUENTA_A.email), cliente = await clienteInventado(sesion, CUENTA_A.id, nombre)
  const r = await fetch(`${STAGING_URL}/rest/v1/rpc/conta_renta_abrir`, { method: 'POST', headers: { apikey: anonKey(), Authorization: `Bearer ${sesion.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_cuenta: CUENTA_A.id, p_ejercicio: 2026, p_clientes: [cliente] }) })
  const { abiertas } = await r.json() as { abiertas: string[] }

  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/renta/tarifas?ano=2026')
  const uno = page.getByLabel('Particular, renta sencilla, después'), guardar = page.getByRole('button', { name: 'Guardar las tarifas' })
  await expect(uno).toBeVisible({ timeout: 45_000 })
  const antes = await uno.inputValue()
  await uno.fill('x'); await guardar.click()
  await expect(page.getByRole('alert')).toContainText('Particular, renta sencilla')
  // Un precio nuevo y, después, el que había: la tabla de staging se queda como estaba.
  await uno.fill('66'); await guardar.click()
  await expect(page.locator('.tar-tostada')).toContainText('Guardadas las tarifas de la Renta 2026')
  await expect(page.getByText(/^Precios con IVA\. Cambiados el/)).toBeVisible()
  await expect(uno).toHaveValue('66')
  await uno.fill(antes); await guardar.click()
  await expect(guardar).toBeDisabled()
  await expect(uno).toHaveValue(antes)

  await page.goto(`/conta/renta/declaraciones?ano=2026&ficha=${abiertas[0]}`)
  const zona = page.getByRole('region', { name: 'Precio', exact: true }), cambiar = zona.getByRole('button', { name: 'Cambiar el precio' })
  await expect(cambiar).toBeVisible({ timeout: 45_000 })
  await cambiar.click()
  await zona.getByLabel('Es la segunda renta de su familia').check()
  await zona.getByRole('button', { name: 'Guardar el precio' }).click()
  await expect(zona.getByText('Descuento de familia')).toBeVisible()
  await cambiar.click()
  await zona.getByLabel('Poner el precio a mano').check()
  await zona.getByLabel('Precio con IVA, en euros').fill('80,50')
  await zona.getByLabel('Por qué (opcional)').fill('Acordado de prueba')
  await zona.getByRole('button', { name: 'Guardar el precio' }).click()
  await expect(zona.getByText('80,50 €')).toBeVisible()
  await expect(zona.getByText('Puesto a mano: Acordado de prueba')).toBeVisible()
  expect(errores).toEqual([])
})
