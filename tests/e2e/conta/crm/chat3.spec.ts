// tests/e2e/conta/crm/chat3.spec.ts
//
// CRM22 · Chat interno, fase 3 (/conta/crm/chat) contra staging, en ordenador y en móvil, como la cuenta A. En un
// grupo nuevo (nombre único): «Resumir» abre el panel del resumen con IA (con el resumen o, si staging no tiene la
// función o la clave de la IA, con el error en pantalla: nunca en silencio, regla 8); «Nota de voz» abre la grabadora
// (sin micrófono en la máquina de pruebas, lo dice) y se descarta; «Avisos» explica cómo están los avisos en este
// dispositivo; «Lo pendiente» se abre con su explicación o con el último repaso. La IA, el push y la base de todo esto
// los cubren supabase/staging/sql/20261214_crm22_chat3_prueba.sql y tests/unit/modules/conta/crm/chat3.test.ts.
// Al final, se archiva el grupo. Deja las capturas en el artefacto del run (docs/conta/capturas/crm, sin commitear).
import { test, expect, type Page } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

const aviso = (page: Page) => page.locator('.cht-aviso')

test('chat fase 3: resumir, nota de voz, avisos en el móvil y lo pendiente', async ({ page }, info) => {
  test.setTimeout(180_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm/chat')
  await expect(page.getByRole('heading', { name: 'Chat', level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Cargando los chats…')).toBeHidden({ timeout: 30_000 })

  // «Avisos»: el menú dice cómo están en este dispositivo.
  await page.getByRole('button', { name: /Avisos/ }).first().click()
  const menu = page.getByRole('dialog', { name: 'Avisos en el móvil' })
  await expect(menu).toBeVisible()
  await expect(menu.locator('p.cht-gris')).not.toHaveText('Mirando…', { timeout: 10_000 })
  await menu.getByRole('button', { name: 'Cerrar' }).click()

  // Un grupo nuevo con la primera persona de la lista y un mensaje.
  const marca = `${info.project.name} ${Date.now().toString(36)}`
  const nombre = `Fase 3 e2e ${marca}`
  await page.getByRole('button', { name: 'Nuevo', exact: true }).click()
  const dialogo = page.getByRole('dialog')
  await dialogo.getByRole('tab', { name: 'Grupo' }).click()
  await dialogo.getByLabel('Nombre del grupo').fill(nombre)
  await dialogo.locator('.cht-dialogo-lista .cht-fila-boton').first().click()
  await dialogo.getByRole('button', { name: 'Crear el grupo' }).click()
  await expect(page.getByRole('heading', { name: nombre, level: 2 })).toBeVisible()
  const espacio = page.getByRole('complementary', { name: `Espacio de ${nombre}` })
  if (await espacio.isVisible()) await espacio.getByRole('button', { name: /^Cerrar/ }).first().click().catch(() => undefined)
  const caja = page.getByRole('textbox', { name: `Mensaje para ${nombre}` })
  const texto = `¿Quién presenta el 303 el viernes? ${marca}`
  await caja.fill(texto)
  await caja.press('Enter')
  await expect(page.locator('.cht-msgs article.cht-m', { hasText: texto })).toBeVisible({ timeout: 20_000 })

  // «Nota de voz»: la grabadora sale (o dice por qué no puede grabar) y se descarta.
  await page.getByRole('button', { name: 'Nota de voz', exact: true }).click()
  const voz = page.getByRole('group', { name: 'Nota de voz' })
  await expect(voz).toBeVisible()
  await expect(voz.getByText(/Grabando|Pidiendo el micrófono|micrófono|no puede grabar/)).toBeVisible({ timeout: 15_000 })
  await voz.getByRole('button', { name: 'Descartar la nota' }).click()
  await expect(voz).toHaveCount(0)

  // «Resumir»: el panel sale y acaba con el resumen o con el error a la vista.
  await page.getByRole('button', { name: 'Resumir', exact: true }).click()
  const panel = page.getByRole('complementary', { name: 'Resumen con IA' })
  await expect(panel).toBeVisible()
  await expect(panel.getByText('Leyendo los mensajes y resumiendo…')).toBeHidden({ timeout: 60_000 })
  await expect(panel.locator('.cht-ia-res, .cht-error').first()).toBeVisible({ timeout: 60_000 })
  await page.screenshot({ path: `docs/conta/capturas/crm/chat3-resumen-${info.project.name}.png` })
  await panel.getByRole('button', { name: 'Cerrar el resumen' }).click()

  // «Lo pendiente»: su explicación o el último repaso.
  if (await page.getByRole('button', { name: 'Volver a la lista' }).isVisible()) await page.getByRole('button', { name: 'Volver a la lista' }).click()
  await page.getByRole('button', { name: /^Lo pendiente/ }).click()
  await expect(page.getByRole('heading', { name: 'Lo pendiente', level: 2 })).toBeVisible()
  await expect(page.getByText(/Repasa tus chats con IA|Hecho .* con/).first()).toBeVisible({ timeout: 20_000 })
  await page.screenshot({ path: `docs/conta/capturas/crm/chat3-pendiente-${info.project.name}.png` })

  // Se deja el grupo archivado (sigue a la vista en «Archivados», regla 7).
  if (await page.getByRole('button', { name: 'Volver a la lista' }).isVisible()) await page.getByRole('button', { name: 'Volver a la lista' }).click()
  await page.locator('.cht-item', { hasText: nombre }).first().click()
  await expect(page.getByRole('heading', { name: nombre, level: 2 })).toBeVisible()
  if (!(await espacio.isVisible())) await page.getByRole('button', { name: 'Espacio' }).click()
  await espacio.getByRole('button', { name: 'Archivar el grupo' }).click()
  await expect(aviso(page)).toContainText('Archivó el grupo.')

  expect(errores).toEqual([])
})
