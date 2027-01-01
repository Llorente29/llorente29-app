// tests/e2e/conta/crm/tareas.spec.ts
//
// CRM05 + TAR2 · «Tareas» (/conta/crm/tareas) contra staging, en ordenador y en móvil, como la cuenta A:
//   · crear una tarea con «Nueva tarea»: la pantalla lo dice y sale en «Mías», en «Sin fecha»;
//   · elegir columnas y bajar la lista en Excel;
//   · cambiarle la fecha desde su fila («Mañana»), que pasa a ese grupo, y «Deshacer» la devuelve;
//   · abrirla al lado sin perder la lista; añadir un paso y marcarlo;
//   · abrirla entera: otro paso, «Marcar paso 2 hecho» → aviso con Deshacer, y Deshacer lo reabre;
//   · la conversación: escribir un mensaje con Ctrl+Intro sale en el chat;
//   · quitarle el responsable, verla en «Sin responsable» y pulsar «Cogerla»: «Ahora la llevas tú.»;
//   · los tableros la enseñan en «Sin fecha» y en «Pendiente», y el calendario abre el mes;
//   · en ordenador, elegirla con su casilla y cambiar su estado desde la barra;
//   · al acabar se cancela (no queda abierta en staging).
// Cada tarea lleva un título único (la hora en milisegundos y el tamaño): dos pasadas no se pisan.
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { abrirEntera, crearTarea, verTodas } from './tareas-comun'

test('crear una tarea, su ficha con pasos y su chat; cogerla; verla en tablero y calendario', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm/tareas')
  await expect(page.getByRole('heading', { name: 'Tareas', level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('tab', { name: /Mías/ })).toHaveAttribute('aria-selected', 'true')

  // El aviso de la pantalla (en staging hay otro «status»: la franja «no es producción»).
  const aviso = page.locator('.tar-tostada')
  const titulo = `Prueba e2e ${info.project.name} ${Date.now()}`
  await crearTarea(page, titulo)
  const fila = page.locator('.tl-titulo').filter({ hasText: titulo })
  await expect(fila).toBeVisible()
  await page.screenshot({ path: `docs/conta/capturas/crm/tar3-lista-${info.project.name}.png`, fullPage: true })

  // CRML1 · Las columnas se eligen (y se dejan como venían) y la lista baja en Excel.
  await page.getByRole('button', { name: 'Columnas', exact: true }).click()
  const columnas = page.getByRole('dialog', { name: 'Columnas de la lista' })
  await columnas.getByRole('checkbox', { name: 'Prioridad' }).check()
  await columnas.getByRole('button', { name: 'Dejarlas como venían' }).click()
  await expect(columnas.getByRole('checkbox', { name: 'Prioridad' })).not.toBeChecked()
  await page.keyboard.press('Escape')
  await expect(columnas).toBeHidden()
  const bajada = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Excel', exact: true }).click()
  expect((await bajada).suggestedFilename()).toMatch(/^Tareas .*\.xlsx$/)
  await expect(aviso).toContainText('en tus descargas')

  // La fecha, desde la fila; y deshacer.
  const suFila = page.locator('.tl-fila').filter({ hasText: titulo })
  await suFila.getByRole('button', { name: /^Fecha de / }).click()
  await page.getByRole('menuitem', { name: /^Mañana/ }).click()
  await expect(aviso).toContainText(`«${titulo}»: vence mañana.`)
  await expect(suFila.getByRole('button', { name: /^Fecha de / })).toContainText('Mañana')
  await aviso.getByRole('button', { name: 'Deshacer' }).click()
  await expect(aviso).toContainText(`«${titulo}» vuelve a como estaba.`)
  await expect(suFila.getByRole('button', { name: /^Fecha de / })).toContainText('Sin fecha')

  // Al lado: un paso, y se marca.
  await fila.click()
  const lado = page.getByRole('region', { name: 'Tarea al lado' })
  const paso = lado.getByPlaceholder('Añadir un paso y pulsar Intro')
  await paso.fill('Pedir el certificado')
  await paso.press('Enter')
  await lado.getByRole('button', { name: 'Pedir el certificado' }).click()
  await expect(aviso).toContainText('Paso 1 hecho.')
  await page.screenshot({ path: `docs/conta/capturas/crm/tar3-al-lado-${info.project.name}.png` })
  await lado.getByRole('button', { name: 'Cerrar el panel' }).click()
  await expect(lado).toHaveCount(0)

  // La ficha entera: otro paso, marcarlo, ver el aviso y deshacer.
  const ficha = await abrirEntera(page, titulo)
  const punto = ficha.getByPlaceholder('Añadir un punto y pulsar Intro')
  await punto.fill('Revisar el certificado')
  await punto.press('Enter')
  await expect(ficha.getByText('Revisar el certificado').first()).toBeVisible()
  await expect(ficha.getByText('Ahora toca · paso 2 de 2')).toBeVisible()
  await page.screenshot({ path: `docs/conta/capturas/crm/tar3-ficha-${info.project.name}.png`, fullPage: true })
  await ficha.getByRole('button', { name: 'Marcar paso 2 hecho' }).click()
  await expect(aviso).toContainText('Paso 2 hecho.')
  await aviso.getByRole('button', { name: 'Deshacer' }).click()
  await expect(aviso).toContainText('Paso 2 abierto otra vez.')
  await expect(ficha.getByText('Ahora toca · paso 2 de 2')).toBeVisible()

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
  await verTodas(page)
  const sinDueno = page.locator('.tl-fila').filter({ hasText: titulo })
  await expect(sinDueno).toBeVisible()
  await sinDueno.getByRole('button', { name: /Cogerla/ }).click()
  await expect(aviso).toContainText('Ahora la llevas tú.')
  await page.getByRole('tab', { name: /Mías/ }).click()
  await verTodas(page)
  await expect(page.locator('.tl-titulo').filter({ hasText: titulo })).toBeVisible()

  // Tableros y calendario.
  await page.getByRole('button', { name: 'Plazos', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Sin fecha' }).getByText(titulo)).toBeVisible()
  await page.getByRole('button', { name: 'Estados', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Pendiente' }).getByText(titulo)).toBeVisible()
  await page.getByRole('button', { name: 'Calendario', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Mes siguiente' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Sin fecha' })).toBeVisible()

  await page.getByRole('button', { name: 'Lista', exact: true }).click()
  // Elegir varias: solo en ordenador (en el móvil no hay casillas).
  if (info.project.name === 'ordenador') {
    await suFila.getByRole('checkbox').check()
    const barra = page.getByRole('toolbar')
    await expect(barra).toContainText('1 elegida')
    await barra.getByRole('button', { name: 'Estado' }).click()
    await page.getByRole('menuitem', { name: 'En curso' }).click()
    await expect(aviso).toContainText(`«${titulo}»: en curso.`)
  }

  // Limpieza: se cancela.
  await abrirEntera(page, titulo)
  await ficha.getByRole('button', { name: 'Estado', exact: true }).click()
  await ficha.getByRole('menuitem', { name: 'Cancelada' }).click()
  await expect(aviso).toContainText('Estado: Cancelada')

  expect(errores).toEqual([])
})
