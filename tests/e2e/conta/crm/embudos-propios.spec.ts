// tests/e2e/conta/crm/embudos-propios.spec.ts
//
// EMB3 · Los embudos propios (/conta/crm/embudos), contra staging, como la administradora de la cuenta A: se crea un embudo con
// un dato obligatorio y una automatización, se añade a alguien, al pasarlo sin ese dato lo pide y lo guarda, la automatización
// ha dejado su tarea, al perderlo pregunta el motivo, y se quita el embudo. Datos inventados (T11). No se manda nada a nadie.
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('embudos propios: crear uno, lo que pide cada paso, perder con motivo y quitarlo', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  const embudo = `Prueba ${info.project.name} ${Date.now()}`, nombre = `Persona Inventada ${Date.now()}`
  const aviso = page.locator('.tar-tostada')

  await page.goto('/conta/crm/embudos?embudo=clientes')
  const crear = page.getByRole('button', { name: 'Nuevo embudo' }), poner = page.getByRole('button', { name: 'Poner el tablero de Sumied' })
  await expect(crear.or(poner).first()).toBeVisible({ timeout: 30_000 })
  if (await poner.isVisible()) { await poner.click(); await expect(aviso).toContainText('Tablero puesto') }

  await crear.click()
  await page.getByRole('textbox', { name: 'Nombre del embudo' }).fill(embudo)
  await page.getByRole('button', { name: 'Automatización', exact: true }).click()
  await page.getByRole('textbox', { name: 'Qué hay que hacer' }).fill('Llamar a {nombre}')
  await page.getByRole('combobox', { name: 'NIF', exact: true }).selectOption('obligatorio')
  await page.screenshot({ path: `docs/conta/capturas/crm/embudos-propios-crear-${info.project.name}.png` })
  await page.getByRole('button', { name: 'Crear embudo' }).click()
  await expect(aviso).toContainText(`«${embudo}» creado, con 4 pasos.`)
  await expect(page.getByRole('tab', { name: embudo })).toHaveAttribute('aria-selected', 'true')

  await page.getByRole('button', { name: `Añadir a ${embudo}` }).click()
  const alta = page.getByRole('dialog', { name: `Añadir a ${embudo}` })
  await alta.getByRole('textbox', { name: 'Nombre' }).fill(nombre)
  await alta.getByRole('button', { name: 'Crear', exact: true }).click()
  await expect(page.getByRole('heading', { name: nombre, level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('hace falta para pasar a «En marcha»')).toBeVisible()

  const pasos = page.getByRole('group', { name: 'Paso', exact: true })
  await pasos.getByRole('button', { name: 'En marcha' }).click()
  const pide = page.getByRole('dialog', { name: 'Para pasar a «En marcha»' })
  await pide.getByRole('textbox', { name: 'NIF' }).fill('INVENTADO')
  await pide.getByRole('button', { name: 'Guardar y pasar' }).click()
  await expect(aviso).toContainText(`${nombre} está ahora en «En marcha».`)
  // La tarea la pone el motor, que pasa cada minuto.
  await expect(async () => { await page.reload(); await expect(page.locator('.cln-hacer', { hasText: `Llamar a ${nombre}` })).toBeVisible({ timeout: 8_000 }) }).toPass({ timeout: 80_000 })

  await page.getByRole('button', { name: 'Marcar como «Perdido»' }).click()
  const motivo = page.getByRole('dialog', { name: `¿Por qué se pierde ${nombre}?` })
  await motivo.getByRole('radio').first().check()
  await motivo.getByRole('button', { name: 'Pasar a «Perdido»' }).click()
  await expect(aviso).toContainText(`${nombre} está ahora en «Perdido».`)

  await page.getByRole('button', { name: 'Volver al embudo' }).click()
  await page.getByRole('button', { name: 'Pasos y automatizaciones' }).click()
  await page.getByRole('button', { name: 'Quitar el embudo' }).click()
  await page.getByRole('button', { name: 'Sí, quitarlo' }).click()
  await expect(aviso).toContainText(`«${embudo}» se ha quitado.`)
  await expect(page.getByRole('tab', { name: embudo })).toHaveCount(0)
  expect(errores).toEqual([])
})
