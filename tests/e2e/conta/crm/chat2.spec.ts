// tests/e2e/conta/crm/chat2.spec.ts
//
// CRM21 · Chat interno, fase 2 (/conta/crm/chat) contra staging, en ordenador y en móvil, como la cuenta A. En un
// grupo nuevo (nombre único): un mensaje, una respuesta EN HILO (sale «1 respuesta» debajo y no en el chat), una
// ENCUESTA con voto (lo dice en pantalla y cuenta el voto), GUARDAR el mensaje con recordatorio (sale en «Guardados»)
// y PROGRAMAR un mensaje para mañana que luego se envía ya (sale con la marca «Programado»). Al final, se archiva el
// grupo para no llenar la lista de staging. El reloj de cada minuto y los avisos del hilo son de la 1606, que en
// staging solo va en ROLLBACK hasta fusionar: los cubre supabase/staging/sql/20261214_crm21_chat2_prueba.sql.
// Los botones de cada mensaje salen al pasar por encima (o al tocarlo, en el móvil); aquí se pulsan sin depender de
// eso. Deja las capturas en el artefacto del run (docs/conta/capturas/crm, sin commitear).
import { test, expect, type Locator, type Page } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

const accion = async (msg: Locator, nombre: string) => {
  await msg.focus()
  await msg.getByRole('button', { name: nombre, exact: true }).dispatchEvent('click')
}
const aviso = (page: Page) => page.locator('.cht-aviso')

test('chat fase 2: hilo, encuesta, guardar con recordatorio y programar', async ({ page }, info) => {
  test.setTimeout(180_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm/chat')
  await expect(page.getByRole('heading', { name: 'Chat', level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Cargando los chats…')).toBeHidden({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: /^Guardados/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Programados/ })).toBeVisible()

  // Un grupo nuevo con la primera persona de la lista.
  const marca = `${info.project.name} ${Date.now().toString(36)}`
  const nombre = `Fase 2 e2e ${marca}`
  await page.getByRole('button', { name: 'Nuevo', exact: true }).click()
  const dialogo = page.getByRole('dialog')
  await dialogo.getByRole('tab', { name: 'Grupo' }).click()
  await dialogo.getByLabel('Nombre del grupo').fill(nombre)
  await dialogo.locator('.cht-dialogo-lista .cht-fila-boton').first().click()
  await dialogo.getByRole('button', { name: 'Crear el grupo' }).click()
  await expect(page.getByRole('heading', { name: nombre, level: 2 })).toBeVisible()
  const espacio = page.getByRole('complementary', { name: `Espacio de ${nombre}` })
  if (await espacio.isVisible()) await espacio.getByRole('button', { name: /^Cerrar/ }).first().click().catch(() => undefined)

  // Un mensaje.
  const caja = page.getByRole('textbox', { name: `Mensaje para ${nombre}` })
  const texto = `¿Quién cierra el IVA? ${marca}`
  await caja.fill(texto)
  await caja.press('Enter')
  const msg = page.locator('.cht-msgs article.cht-m', { hasText: texto })
  await expect(msg).toBeVisible({ timeout: 20_000 })

  // 1 · Responder en hilo: el panel del hilo; la respuesta sale allí y debajo del mensaje como «1 respuesta».
  await accion(msg, 'Responder en hilo')
  const hilo = page.getByRole('complementary', { name: 'Hilo de respuestas' })
  await expect(hilo.getByText(texto)).toBeVisible()
  const respuesta = `Yo me encargo ${marca}`
  await hilo.getByRole('textbox', { name: 'Responder en el hilo' }).fill(respuesta)
  await hilo.getByRole('button', { name: 'Responder', exact: true }).click()
  await expect(hilo.locator('article.cht-m', { hasText: respuesta })).toBeVisible({ timeout: 20_000 })
  await expect(msg.getByRole('button', { name: /1 respuesta/ })).toBeVisible({ timeout: 20_000 })
  await expect(page.locator('.cht-msgs article.cht-m', { hasText: respuesta })).toHaveCount(0)
  await page.screenshot({ path: `docs/conta/capturas/crm/chat2-hilo-${info.project.name}.png` })
  await hilo.getByRole('button', { name: 'Cerrar el hilo' }).click()

  // 2 · Encuesta: se publica, se vota (lo dice en pantalla) y cuenta el voto.
  await page.getByRole('button', { name: 'Encuesta', exact: true }).click()
  const nueva = page.getByRole('dialog', { name: 'Nueva encuesta' })
  await nueva.getByLabel('Pregunta').fill(`¿Qué día cerramos? ${marca}`)
  await nueva.getByLabel('Opción 1').fill('Lunes')
  await nueva.getByLabel('Opción 2').fill('Martes')
  await nueva.getByRole('button', { name: 'Publicar' }).click()
  await expect(aviso(page)).toContainText('Encuesta publicada')
  const enc = page.locator('.cht-enc', { hasText: `¿Qué día cerramos? ${marca}` })
  await expect(enc).toBeVisible({ timeout: 20_000 })
  await enc.getByRole('button', { name: /Martes/ }).click()
  await expect(aviso(page)).toContainText('Votado: Martes.')
  await expect(enc.getByText('1 voto', { exact: true })).toBeVisible({ timeout: 20_000 })
  await expect(enc.getByRole('button', { name: /Martes/ })).toHaveAttribute('aria-pressed', 'true')
  await page.screenshot({ path: `docs/conta/capturas/crm/chat2-encuesta-${info.project.name}.png` })

  // 3 · Guardar con recordatorio: lo dice en pantalla y sale en «Guardados».
  await accion(msg, 'Guardar')
  await msg.getByRole('dialog', { name: 'Guardar para luego' }).getByRole('button', { name: /^Mañana a las 9:00/ }).click()
  await expect(aviso(page)).toContainText('Guardado. Te lo recuerdo mañana a las 09:00.')
  await expect(msg.getByText(/Guardado · te lo recuerdo mañana/)).toBeVisible()

  // 4 · Programar: sale arriba de la caja, y «Enviar ya» lo pone en el chat con su marca.
  const prog = `Recordad el cierre ${marca}`
  await caja.fill(prog)
  await page.getByRole('button', { name: 'Programar', exact: true }).click()
  await page.getByRole('dialog', { name: 'Programar el envío' }).getByRole('button', { name: /^Mañana a las 9:00/ }).click()
  await expect(aviso(page)).toContainText('Programado: saldrá mañana a las 09:00.')
  await expect(page.locator('.cht-msgs article.cht-m', { hasText: prog })).toHaveCount(0)
  await page.getByRole('button', { name: /Tienes 1 mensaje programado aquí/ }).click()
  await expect(page.locator('.cht-prog-fila', { hasText: prog })).toBeVisible()
  await page.screenshot({ path: `docs/conta/capturas/crm/chat2-programado-${info.project.name}.png` })
  await page.locator('.cht-prog-fila', { hasText: prog }).getByRole('button', { name: 'Enviar ya' }).click()
  await expect(aviso(page)).toContainText('Enviado ahora.')
  const salido = page.locator('.cht-msgs article.cht-m', { hasText: prog })
  await expect(salido).toBeVisible({ timeout: 20_000 })
  await expect(salido.getByText('Programado')).toBeVisible()

  // 5 · «Guardados»: el mensaje, con su recordatorio, y se marca hecho.
  if (await page.getByRole('button', { name: 'Volver a la lista' }).isVisible()) await page.getByRole('button', { name: 'Volver a la lista' }).click()
  await page.getByRole('button', { name: /^Guardados/ }).click()
  await expect(page.getByRole('heading', { name: 'Guardados', level: 2 })).toBeVisible()
  const fila = page.locator('.cht-li', { hasText: texto })
  await expect(fila).toBeVisible({ timeout: 20_000 })
  await expect(fila.getByText(/Te lo recuerdo mañana a las 09:00/)).toBeVisible()
  await page.screenshot({ path: `docs/conta/capturas/crm/chat2-guardados-${info.project.name}.png` })
  await fila.getByRole('button', { name: 'Hecho', exact: true }).click()
  await expect(aviso(page)).toContainText('Marcado como hecho.')

  // Se deja el grupo archivado (sigue a la vista en «Archivados», regla 7).
  await fila.getByRole('button', { name: 'Abrir el chat' }).click()
  await expect(page.getByRole('heading', { name: nombre, level: 2 })).toBeVisible()
  if (!(await espacio.isVisible())) await page.getByRole('button', { name: 'Espacio' }).click()
  await espacio.getByRole('button', { name: 'Archivar el grupo' }).click()
  await expect(aviso(page)).toContainText('Archivó el grupo.')

  expect(errores).toEqual([])
})
