// tests/e2e/conta/crm/tareas.spec.ts
//
// CRM05 · Entrega 2 · «Mis tareas» (/conta/crm/tareas) contra staging, en ordenador y en móvil, como la cuenta A:
//   · crear una tarea escribiendo y pulsando Intro: la pantalla lo dice y sale en «Lo hago»;
//   · abrirla: el panel con su lista de verificación (añadir un punto, marcarlo: «1 de 1») y su chat (escribir un
//     mensaje con Ctrl+Intro: sale en el chat);
//   · el tablero la enseña en «Pendiente» y el calendario abre el mes;
//   · al acabar se cancela (no queda abierta en staging).
// Cada tarea lleva un título único (la hora en milisegundos y el tamaño): dos pasadas no se pisan.
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('crear una tarea, su lista y su chat; verla en tablero y calendario', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm/tareas')
  await expect(page.getByRole('heading', { name: 'Tareas', level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('tab', { name: /Lo hago/ })).toHaveAttribute('aria-selected', 'true')

  // El aviso de la pantalla (en staging hay otro «status»: la franja «no es producción»).
  const aviso = page.locator('.tar-tostada')
  const titulo = `Prueba e2e ${info.project.name} ${Date.now()}`
  const nueva = page.getByRole('textbox', { name: 'Nueva tarea' })
  await nueva.fill(titulo)
  await nueva.press('Enter')
  await expect(aviso).toContainText(`Tarea creada para ti: «${titulo}»`)
  const fila = page.locator('.tar-fila-cuerpo').filter({ hasText: titulo })
  await expect(fila).toBeVisible()

  // El panel: lista de verificación y chat.
  await fila.click()
  const panel = page.getByRole('dialog', { name: 'Tarea' })
  await expect(panel.getByRole('textbox', { name: 'Título de la tarea' })).toHaveValue(titulo)
  const punto = panel.getByPlaceholder('Añadir un punto y pulsar Intro')
  await punto.fill('Pedir el certificado')
  await punto.press('Enter')
  await expect(panel.getByText('Pedir el certificado')).toBeVisible()
  await panel.getByRole('button', { name: 'Marcar como hecho' }).click()
  await expect(panel.getByText('1 de 1')).toBeVisible()

  const chat = panel.getByRole('textbox', { name: 'Mensaje' })
  await chat.fill('Hola desde la prueba')
  await chat.press('Control+Enter')
  await expect(panel.locator('.cmt-msg').filter({ hasText: 'Hola desde la prueba' })).toBeVisible()
  await panel.getByRole('button', { name: 'Cerrar la tarea' }).click()
  await expect(panel).toHaveCount(0)

  // Tablero y calendario.
  await page.getByRole('button', { name: /Tablero/ }).click()
  await expect(page.getByRole('region', { name: 'Pendiente' }).getByText(titulo)).toBeVisible()
  await page.getByRole('button', { name: /Calendario/ }).click()
  await expect(page.getByRole('button', { name: 'Mes siguiente' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Sin fecha' })).toBeVisible()

  // Limpieza: se cancela.
  await page.getByRole('button', { name: /Lista/ }).click()
  await page.locator('.tar-fila-cuerpo').filter({ hasText: titulo }).click()
  await panel.getByRole('combobox', { name: 'Estado' }).selectOption('cancelada')
  await expect(aviso).toContainText('Estado: Cancelada')

  expect(errores).toEqual([])
})
