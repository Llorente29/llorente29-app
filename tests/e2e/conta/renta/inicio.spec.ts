// tests/e2e/conta/renta/inicio.spec.ts
//
// REN6 · El inicio de Renta (/conta/renta) y sus clientes (/conta/renta/clientes), contra staging, en ordenador y en móvil, como la administradora de la
// cuenta A: el plan dice qué toca; un cliente potencial se confirma (se le abre la renta), se deshace, se marca que no la hace y vuelve; y en su
// renta sale lo que toca y lo que Sumied ya sabe de él. Datos inventados (T11). Capturas en el artefacto.
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo, pedirSesion } from '../sesion'
import { irPorElMenu } from '../menuNuevo'
import { clienteInventado } from './mesa-datos'

test('inicio de Renta: el plan, confirmar un cliente potencial y lo que toca con él', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const nombre = `Ines Inventada ${info.project.name} ${Date.now()}`
  await clienteInventado(await pedirSesion(CUENTA_A.email), CUENTA_A.id, nombre)
  await entrarComo(page, CUENTA_A.email)
  const aviso = page.locator('.tar-tostada')

  // El plan de la campaña, y a los clientes.
  await page.goto('/conta/renta?ano=2025')
  const plan = page.getByRole('region', { name: 'El plan de la campaña' })
  await expect(plan.getByRole('listitem')).toHaveCount(6, { timeout: 30_000 })
  await expect(plan).toContainText('Sumied todavía no trae solo los datos fiscales.')
  await page.screenshot({ path: `docs/conta/capturas/renta/inicio-${info.project.name}.png`, fullPage: true })
  await irPorElMenu(page, 'clientes', 'rentaClientes')
  // El menú abre la campaña de este año: la de 2025, con su selector.
  await page.getByRole('combobox', { name: 'Ejercicio' }).selectOption('2025')
  await expect(page).toHaveURL(/ano=2025/)

  // Potencial, con su porqué; se confirma, se deshace y se vuelve a confirmar.
  const busca = page.getByRole('searchbox', { name: 'Buscar cliente de Renta' })
  await busca.fill(nombre)
  const confirmar = page.getByRole('button', { name: `Confirmar a ${nombre}` })
  await expect(confirmar).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('region', { name: 'Potenciales' })).toContainText('Socio o administrador de un cliente')
  await page.screenshot({ path: `docs/conta/capturas/renta/clientes-${info.project.name}.png` })
  await confirmar.click()
  await expect(aviso).toContainText(`${nombre}, confirmado. Se ha abierto su renta de 2025.`)
  await aviso.getByRole('button', { name: 'Deshacer' }).click()
  await expect(aviso).toContainText(`${nombre} vuelve a potencial.`)

  // No la hace, y al final sí.
  await page.getByRole('button', { name: `${nombre} no la hace` }).click()
  await expect(aviso).toContainText(`${nombre}: no se la hacéis este año.`)
  await page.getByRole('button', { name: /No la hacen$/ }).click()
  await page.getByRole('button', { name: `${nombre} sí la hace` }).click()
  await expect(aviso).toContainText(`${nombre} vuelve a la lista, en «Por pedir».`)
  await page.getByRole('button', { name: /Potenciales$/ }).click()
  await confirmar.click()
  await expect(aviso).toContainText(`${nombre}, confirmado.`)

  // En su renta: lo que toca y lo que ya se sabe.
  await page.getByRole('button', { name: /Confirmados$/ }).click()
  await page.getByRole('link', { name: `Abrir la renta de ${nombre}` }).click()
  const panel = page.getByRole('region', { name: `${nombre}, al lado` })
  await expect(panel.getByRole('region', { name: 'Lo que toca ahora' })).toContainText('Falta su fecha de nacimiento', { timeout: 30_000 })
  await expect(panel.getByRole('region', { name: 'Lo que ya sabe Sumied' })).toContainText(`Sociedad de ${nombre} SL`)
  await page.screenshot({ path: `docs/conta/capturas/renta/guia-panel-${info.project.name}.png` })
  expect(errores).toEqual([])
})
