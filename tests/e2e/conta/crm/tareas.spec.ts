// tests/e2e/conta/crm/tareas.spec.ts
//
// CRM05 + TAR2 · «Tareas» (/conta/crm/tareas) contra staging, en ordenador y en móvil, como la cuenta A:
//   · crear una tarea escribiendo y pulsando Intro: la pantalla lo dice y sale en «Lo hago yo»;
//   · abrir su ficha: dos pasos (añadir con Intro), «Marcar paso 1 hecho» → aviso «Paso 1 hecho.» con Deshacer, y Deshacer lo reabre;
//   · la conversación al lado: escribir un mensaje con Ctrl+Intro sale en el chat;
//   · quitarle el responsable, verla en «Sin responsable» y pulsar «Cogerla»: «Ahora la llevas tú.»;
//   · volver a la lista (misma vista), el tablero la enseña en «Pendiente» y el calendario abre el mes;
//   · al acabar se cancela (no queda abierta en staging).
// Cada tarea lleva un título único (la hora en milisegundos y el tamaño): dos pasadas no se pisan.
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('crear una tarea, su ficha con pasos y su chat; cogerla; verla en tablero y calendario', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm/tareas')
  await expect(page.getByRole('heading', { name: 'Tareas', level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('tab', { name: /Lo hago yo/ })).toHaveAttribute('aria-selected', 'true')

  // El aviso de la pantalla (en staging hay otro «status»: la franja «no es producción»).
  const aviso = page.locator('.tar-tostada')
  const titulo = `Prueba e2e ${info.project.name} ${Date.now()}`
  const nueva = page.getByRole('textbox', { name: 'Nueva tarea' })
  await nueva.fill(titulo)
  await nueva.press('Enter')
  await expect(aviso).toContainText(`Tarea creada para ti: «${titulo}»`)
  const fila = page.locator('.tl-titulo').filter({ hasText: titulo })
  await expect(fila).toBeVisible()
  await page.screenshot({ path: `docs/conta/capturas/crm/tar2-lista-${info.project.name}.png`, fullPage: true })

  // La ficha: dos pasos, marcar el 1, ver el aviso y deshacer.
  await fila.click()
  const ficha = page.getByRole('region', { name: 'Tarea', exact: true })
  await expect(ficha.getByRole('textbox', { name: 'Título de la tarea' })).toHaveValue(titulo)
  const punto = ficha.getByPlaceholder('Añadir un punto y pulsar Intro')
  await punto.fill('Pedir el certificado')
  await punto.press('Enter')
  await expect(ficha.getByText('Pedir el certificado').first()).toBeVisible()
  await punto.fill('Revisar el certificado')
  await punto.press('Enter')
  await expect(ficha.getByText('Revisar el certificado').first()).toBeVisible()
  await expect(ficha.getByText('Ahora toca · paso 1 de 2')).toBeVisible()
  await page.screenshot({ path: `docs/conta/capturas/crm/tar2-ficha-${info.project.name}.png`, fullPage: true })
  await ficha.getByRole('button', { name: 'Marcar paso 1 hecho' }).click()
  await expect(aviso).toContainText('Paso 1 hecho.')
  await expect(ficha.getByText('Ahora toca · paso 2 de 2')).toBeVisible()
  await aviso.getByRole('button', { name: 'Deshacer' }).click()
  await expect(aviso).toContainText('Paso 1 abierto otra vez.')
  await expect(ficha.getByText('Ahora toca · paso 1 de 2')).toBeVisible()

  // La conversación, al lado.
  const chat = ficha.getByRole('textbox', { name: 'Mensaje' })
  await chat.fill('Hola desde la prueba')
  await chat.press('Control+Enter')
  await expect(ficha.locator('.cmt-msg').filter({ hasText: 'Hola desde la prueba' })).toBeVisible()
  await ficha.getByRole('tab', { name: 'Todo lo que pasó' }).click()
  await expect(ficha.locator('.cmt-msg')).toHaveCount(0)
  await ficha.getByRole('tab', { name: 'Conversación' }).click()

  // Sin responsable → «Cogerla».
  await ficha.getByRole('combobox', { name: 'Responsable' }).selectOption('')
  await expect(aviso).toContainText('Sin responsable.')
  await ficha.getByRole('button', { name: 'Cerrar la tarea y volver a la lista' }).click()
  await expect(ficha).toHaveCount(0)
  await page.getByRole('tab', { name: /Sin responsable/ }).click()
  const sinDueno = page.locator('.tl-fila').filter({ hasText: titulo })
  await expect(sinDueno).toBeVisible()
  await sinDueno.getByRole('button', { name: /Cogerla/ }).click()
  await expect(aviso).toContainText('Ahora la llevas tú.')
  await page.getByRole('tab', { name: /Lo hago yo/ }).click()
  await expect(page.locator('.tl-titulo').filter({ hasText: titulo })).toBeVisible()

  // Tablero y calendario.
  await page.getByRole('button', { name: /Tablero/ }).click()
  await expect(page.getByRole('region', { name: 'Pendiente' }).getByText(titulo)).toBeVisible()
  await page.getByRole('button', { name: /Calendario/ }).click()
  await expect(page.getByRole('button', { name: 'Mes siguiente' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Sin fecha' })).toBeVisible()

  // Limpieza: se cancela.
  await page.getByRole('button', { name: /Lista/ }).click()
  await page.locator('.tl-titulo').filter({ hasText: titulo }).click()
  await ficha.getByRole('button', { name: 'Estado', exact: true }).click()
  await ficha.getByRole('menuitem', { name: 'Cancelada' }).click()
  await expect(aviso).toContainText('Estado: Cancelada')

  expect(errores).toEqual([])
})
