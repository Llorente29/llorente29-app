// tests/e2e/conta/crm/chat.spec.ts
//
// CRM20 · El chat interno (/conta/crm/chat) contra staging, en ordenador y en móvil, como la cuenta A: sale la lista
// (o su vacío), se crea un grupo con una persona y nombre único, se abre con su espacio (Personas), se archiva —lo dice
// en pantalla— y se deshace; y un mensaje directo se abre con su caja de escribir. Los mensajes no se envían aquí: el
// objeto «chat» en los comentarios llega con la 1416, que en staging solo va en ROLLBACK hasta fusionar (su prueba SQL,
// supabase/staging/sql/20261214_crm20_chat_prueba.sql, cubre escribir, avisos y quién lee qué).
// Deja la captura en el artefacto del run (docs/conta/capturas/crm, sin commitear).
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('chat: grupo nuevo con su espacio, archivar y deshacer; directo', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm/chat')
  await expect(page.getByRole('heading', { name: 'Chat', level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Cargando los chats…')).toBeHidden({ timeout: 30_000 })
  await expect(page.locator('.cht-error')).toHaveCount(0)

  // Un grupo nuevo, con nombre único y la primera persona de la lista.
  const nombre = `Grupo e2e ${info.project.name} ${Date.now().toString(36)}`
  await page.getByRole('button', { name: 'Nuevo', exact: true }).click()
  const dialogo = page.getByRole('dialog')
  await dialogo.getByRole('tab', { name: 'Grupo' }).click()
  await dialogo.getByLabel('Nombre del grupo').fill(nombre)
  await dialogo.locator('.cht-dialogo-lista .cht-fila-boton').first().click()
  await dialogo.getByRole('button', { name: 'Crear el grupo' }).click()
  await expect(page.locator('.cht-aviso')).toContainText(`Grupo «${nombre}» creado con 2 personas.`)
  await expect(page.getByRole('heading', { name: nombre, level: 2 })).toBeVisible()
  // Desde la 1416 el grupo nace con su línea de sistema («… creó el grupo…»): el hilo ya no está vacío, así que «Aquí empieza» no sale.
  await expect(page.locator('.cht-sis')).toContainText(`creó el grupo «${nombre}»`)

  // Su espacio: las dos personas. En el móvil el espacio va encima; se abre con «Espacio».
  const espacio = page.getByRole('complementary', { name: `Espacio de ${nombre}` })
  if (!(await espacio.isVisible())) await page.getByRole('button', { name: 'Espacio' }).click()
  await expect(espacio.getByRole('tab', { name: 'Personas · 2' })).toBeVisible()
  await page.screenshot({ path: `docs/conta/capturas/crm/chat-grupo-${info.project.name}.png` })

  // Archivar lo dice y se deshace.
  await espacio.getByRole('button', { name: 'Archivar el grupo' }).click()
  await expect(page.locator('.cht-aviso')).toContainText('Archivó el grupo.')
  await page.locator('.cht-aviso').getByRole('button', { name: 'Deshacer' }).click()
  await expect(page.locator('.cht-aviso')).toContainText('Deshecho.')
  await expect(espacio.getByRole('button', { name: 'Archivar el grupo' })).toBeVisible()
  // Se deja archivado (para no llenar la lista de staging), y sigue a la vista en «Archivados» (regla 7).
  await espacio.getByRole('button', { name: 'Archivar el grupo' }).click()
  await expect(page.locator('.cht-aviso')).toContainText('Archivó el grupo.')

  // Un mensaje directo: se abre con su caja de escribir.
  if (await page.getByRole('button', { name: 'Volver a la lista' }).isVisible()) await page.getByRole('button', { name: 'Volver a la lista' }).click()
  await expect(page.locator('.cht-sec-tit', { hasText: 'Archivados' })).toBeVisible()
  await page.getByRole('button', { name: 'Nuevo', exact: true }).click()
  await page.getByRole('dialog').locator('.cht-dialogo-lista .cht-fila-boton').first().click()
  await expect(page.getByRole('textbox', { name: /^Mensaje para / })).toBeVisible()
  await expect(page.getByText('Solo lo leéis vosotros dos.').or(page.locator('.cht-m').first())).toBeVisible()
  await page.screenshot({ path: `docs/conta/capturas/crm/chat-directo-${info.project.name}.png` })

  expect(errores).toEqual([])
})
