// tests/e2e/conta/crm/plantillas-whatsapp.spec.ts
//
// WAPL · Las plantillas de WhatsApp en Conversaciones › Ajustes del correo, contra staging como la cuenta A: se parte de una hecha, se guarda
// como borrador, sigue ahí al recargar y se borra. NADA va a Meta ni a ningún cliente. El título lleva la hora: dos pasadas no se pisan.
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('preparar una plantilla de WhatsApp: guardar el borrador, verlo al recargar y borrarlo', async ({ page }) => {
  test.setTimeout(120_000)
  const titulo = `Prueba inventada ${Date.now()}`
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm?ajustes=whatsapp')
  const lista = page.getByRole('region', { name: 'Plantillas de WhatsApp' })
  await lista.getByRole('button', { name: 'Te hemos llamado' }).click({ timeout: 30_000 })
  const editor = lista.getByRole('group', { name: 'Nueva plantilla' })
  await editor.getByLabel('Nombre, para encontrarla').fill(titulo)
  await expect(editor.getByRole('group', { name: 'Así lo verá el cliente' })).toContainText('Hola, Ana. Soy Luis')
  await editor.getByRole('button', { name: 'Guardar borrador' }).click()
  await expect(page.getByText(`«${titulo}» guardada como borrador.`)).toBeVisible()
  await page.reload()
  const fila = lista.getByRole('listitem').filter({ hasText: titulo })
  await expect(fila).toContainText('Borrador', { timeout: 30_000 })
  await fila.getByRole('button', { name: 'Borrar' }).click()
  await expect(page.getByText(`Borrador «${titulo}» borrado.`)).toBeVisible()
  await expect(fila).toHaveCount(0)
})
