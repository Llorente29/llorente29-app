// tests/e2e/conta/crm/embudos-documentos.spec.ts
//
// EMB9 · Las plantillas de documento (/conta/crm/embudos?plantillas=lista), contra staging, como la administradora de la cuenta A: se crea una
// desde la de serie, sale rellena en una ficha, se guarda en PDF en sus Documentos y se quita todo. Datos inventados (T11). No se manda nada.
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('un documento desde una plantilla: crearla, rellenarla en una ficha y guardar el PDF', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  const marca = Date.now(), nombre = `Persona Inventada ${marca}`, plantilla = `Plantilla inventada ${marca}`, aviso = page.locator('.tar-tostada')

  await page.goto('/conta/crm/embudos?embudo=clientes')
  const nuevo = page.getByRole('button', { name: 'Nuevo embudo' }), poner = page.getByRole('button', { name: 'Poner el tablero de Sumied' })
  await expect(nuevo.or(poner).first()).toBeVisible({ timeout: 30_000 })
  if (await poner.isVisible()) { await poner.click(); await expect(aviso).toContainText('Tablero puesto') }
  await page.getByRole('button', { name: 'Plantillas', exact: true }).click()
  await page.getByRole('button', { name: 'Partir de Hoja de encargo' }).click({ timeout: 30_000 })
  await page.getByRole('textbox', { name: 'Nombre de la plantilla' }).fill(plantilla)
  await expect(page.getByRole('region', { name: 'Cómo queda' }).getByText('CLIENTE', { exact: true })).toBeVisible()
  await page.screenshot({ path: `docs/conta/capturas/crm/embudos-plantilla-${info.project.name}.png` })
  await page.getByRole('button', { name: 'Crear plantilla' }).click()
  await expect(aviso).toContainText(`«${plantilla}» creada.`, { timeout: 30_000 })

  await page.goto('/conta/crm/embudos?embudo=clientes')
  await page.getByRole('button', { name: /^(Nuevo cliente|Añadir a (?!favoritas))/ }).first().click({ timeout: 30_000 })
  const alta = page.getByRole('dialog')
  await alta.getByRole('textbox', { name: 'Nombre' }).fill(nombre)
  await alta.getByRole('button', { name: /^Crear/ }).click()
  await expect(page.getByRole('heading', { name: nombre, level: 1 })).toBeVisible({ timeout: 30_000 })
  await page.getByRole('tab', { name: 'Documentos' }).click()
  await page.getByRole('button', { name: 'Hacer desde una plantilla' }).click()
  const hacer = page.getByRole('dialog', { name: `Documento para ${nombre}` })
  await hacer.getByRole('combobox', { name: 'Plantilla' }).selectOption({ label: plantilla }, { timeout: 30_000 })
  await expect(hacer.getByText(`${nombre} (el cliente) encarga a`)).toBeVisible()
  await expect(hacer.getByRole('status').first()).toContainText('Falta en la ficha: NIF')
  await expect(hacer.getByRole('columnheader', { name: `Por ${nombre}` })).toBeVisible()
  await hacer.getByRole('button', { name: 'Guardar el PDF' }).click()
  await expect(aviso).toContainText(`«${plantilla} - ${nombre}.pdf» está en los documentos`, { timeout: 30_000 })
  await expect(page.getByRole('button', { name: `Mandar a firmar ${plantilla} - ${nombre}.pdf` })).toBeVisible({ timeout: 30_000 })

  await page.getByRole('tab', { name: 'Datos' }).click()
  await page.getByRole('button', { name: 'Quitar del tablero' }).click()
  await page.getByRole('button', { name: 'Sí, quitarlo' }).click()
  await expect(aviso).toContainText(`${nombre} se ha quitado del tablero.`)
  await page.goto('/conta/crm/embudos?embudo=clientes&plantillas=lista')
  await page.getByRole('button', { name: `Editar ${plantilla}` }).click({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Quitar la plantilla' }).click()
  await page.getByRole('button', { name: 'Sí, quitarla' }).click()
  await expect(aviso).toContainText(`«${plantilla}» se ha quitado.`, { timeout: 30_000 })
  expect(errores).toEqual([])
})
