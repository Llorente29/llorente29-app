// tests/e2e/conta/crm/plantillas.spec.ts
//
// T1 · «CRM › Ajustes › Plantillas» (/conta/crm/plantillas), pestaña Tareas, contra staging, en ordenador y en móvil, como la
// administradora de la cuenta A. Crea, edita y archiva una plantilla de conta_crm_tarea_plantilla (sin base nueva) y comprueba
// que cada paso dice en pantalla lo que ha hecho (regla 8); que se llega desde el menú del CRM y desde Tareas › Nueva tarea ›
// «Gestionar plantillas»; que la plantilla nueva sale en «Desde una plantilla» y, archivada, deja de salir pero se sigue viendo
// en la pantalla (regla 7). Datos inventados (T11). Deja las capturas en el artefacto del run (docs/conta/capturas/crm).
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('plantillas de tareas: crear, editar, usar y archivar, con su aviso', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  const nombre = `Prueba e2e plantilla ${info.project.name} ${Date.now()}`

  await page.goto('/conta/crm/plantillas')
  await expect(page.getByRole('heading', { name: 'Plantillas', level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Nexo › Ajustes › Plantillas')).toBeVisible()
  // Tareas es la pestaña con datos; las demás existen y dicen qué llegará y con qué entrega (nada de «Pronto»).
  await expect(page.getByRole('tab', { name: /^Tareas/ })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('tab', { name: /^Procesos/ }).click()
  await expect(page.getByRole('heading', { name: /Procesos llega con P1/ })).toBeVisible()
  await expect(page.getByText('Pronto', { exact: true })).toHaveCount(0)
  await page.getByRole('tab', { name: /^Tareas/ }).click()
  await expect(page.getByText('Ordenadas por uso · se ven todas')).toBeVisible()
  // El submenú propio «Ajustes · Plantillas» (maqueta) y el botón que explica las de serie.
  const lado = page.getByRole('navigation', { name: /^Menú del? / })
  // El menú va plegado y así un enlace con contador se llama solo «2»; además «Claro / Oscuro» no se ve: se deja abierto.
  await page.getByRole('button', { name: 'Dejar el menú abierto' }).click()
  await expect(lado.getByText('Ajustes · Plantillas')).toBeVisible()
  for (const et of ['Biblioteca', 'Editor de proceso', 'De serie', 'Mercado', 'Respuesta', 'Medidas']) {
    await expect(lado.getByRole('link', { name: new RegExp(`^${et}`) })).toHaveCount(1)
  }
  await page.getByRole('button', { name: 'Importar de serie' }).click()
  await expect(page.locator('.pt-aviso')).toContainText('Las plantillas de serie llegan con P2')
  await page.getByRole('button', { name: 'Cerrar el aviso' }).click()

  // Crear.
  await page.getByRole('button', { name: /Nueva plantilla/ }).click()
  const panel = page.getByRole('dialog', { name: 'Plantilla' })
  await panel.getByRole('button', { name: 'Crear plantilla' }).click()
  // Cada error va junto a su campo y desaparece al corregirlo.
  const errorNombre = panel.getByRole('textbox', { name: 'Nombre de la plantilla' }).locator('xpath=ancestor::label/following-sibling::*[1]')
  await expect(errorNombre).toContainText('Ponle un nombre')
  await expect(panel.getByRole('alert')).toHaveCount(1)
  await panel.getByRole('textbox', { name: 'Nombre de la plantilla' }).fill(nombre)
  await expect(panel.getByRole('alert')).toHaveCount(0)
  await panel.getByRole('textbox', { name: 'Título de la tarea' }).fill('Pedir la documentación de Talleres Inventados SL')
  await panel.getByRole('textbox', { name: 'Días para vencer' }).fill('5')
  await panel.getByRole('button', { name: /Añadir lista/ }).click()
  await panel.getByRole('textbox', { name: 'Nombre de la lista 1' }).fill('Papeles')
  await panel.getByRole('textbox', { name: 'Punto 1 de la lista 1' }).fill('Certificado inventado')
  await panel.getByRole('button', { name: /Añadir subtarea/ }).click()
  await panel.getByRole('textbox', { name: 'Título de la subtarea 1' }).fill('Llamar al cliente')
  // Una frase por fallo y junto a su campo: días fuera de rango sale en «Días para vencer», no en el nombre.
  await panel.getByRole('textbox', { name: 'Días para vencer' }).fill('9999')
  await panel.getByRole('button', { name: 'Crear plantilla' }).click()
  await expect(panel.getByRole('alert')).toHaveCount(1)
  await expect(panel.getByRole('alert')).toContainText('Los días para vencer van de 0 a 3650.')
  await expect(panel.getByRole('textbox', { name: 'Nombre de la plantilla' })).toHaveValue(nombre)
  await panel.getByRole('textbox', { name: 'Días para vencer' }).fill('5')
  await expect(panel.getByRole('alert')).toHaveCount(0)
  await panel.screenshot({ path: `docs/conta/capturas/crm/plantillas-editor-${info.project.name}.png` })
  await panel.getByRole('button', { name: 'Crear plantilla' }).click()
  const aviso = page.locator('.pt-aviso')
  await expect(aviso).toContainText(`Plantilla creada: «${nombre}», con 2 pasos.`)
  await expect(panel).toHaveCount(0)
  const fila = page.locator('.pt-fila').filter({ hasText: nombre })
  await expect(fila).toBeVisible()
  await expect(fila).toContainText('A los 5 días')
  await expect(fila).toContainText('Sin usar todavía')

  // Capturas de la biblioteca en claro y en oscuro.
  await page.screenshot({ path: `docs/conta/capturas/crm/plantillas-claro-${info.project.name}.png`, fullPage: true })
  await page.getByRole('radio', { name: 'Oscuro' }).click()
  await page.screenshot({ path: `docs/conta/capturas/crm/plantillas-oscuro-${info.project.name}.png`, fullPage: true })
  await page.getByRole('radio', { name: 'Claro' }).click()

  // Editar.
  await fila.getByRole('button', { name: `Abrir la plantilla ${nombre}` }).click()
  await expect(panel.getByRole('textbox', { name: 'Nombre de la plantilla' })).toHaveValue(nombre)
  await expect(panel.getByRole('textbox', { name: 'Punto 1 de la lista 1' })).toHaveValue('Certificado inventado')
  await panel.getByRole('textbox', { name: 'Días para vencer' }).fill('9')
  await panel.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(aviso).toContainText(`Plantilla guardada: «${nombre}», con 2 pasos.`)
  await expect(page.locator('.pt-fila').filter({ hasText: nombre })).toContainText('A los 9 días')

  // Se llega desde Tareas › Nueva tarea, y la plantilla sale en «Desde una plantilla».
  await page.goto('/conta/crm/tareas')
  await expect(page.getByRole('heading', { name: 'Tareas', level: 1 })).toBeVisible({ timeout: 30_000 })
  // Se llega también desde el menú del CRM.
  await expect(page.getByRole('navigation', { name: /^Menú del? / }).getByRole('link', { name: /Plantillas/ })).toHaveCount(1)
  await page.getByRole('button', { name: 'Nueva tarea', exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Desde una plantilla' }).locator('option', { hasText: nombre })).toHaveCount(1)
  await page.getByRole('link', { name: 'Gestionar plantillas' }).click()
  await expect(page).toHaveURL(/\/conta\/crm\/plantillas$/)
  await expect(page.getByRole('heading', { name: 'Plantillas', level: 1 })).toBeVisible()

  // Archivar: confirma con contenido, sigue a la vista en «Archivadas» y ya no sale en Nueva tarea.
  await page.locator('.pt-fila').filter({ hasText: nombre }).getByRole('button', { name: `Abrir la plantilla ${nombre}` }).click()
  await panel.getByRole('button', { name: 'Archivar' }).click()
  await panel.getByRole('button', { name: 'Sí, archivar' }).click()
  await expect(aviso).toContainText(`Plantilla archivada: «${nombre}». Aún no se había usado.`)
  await expect(page.locator('.pt-fila').filter({ hasText: nombre })).toHaveCount(0)
  const archivadas = page.getByRole('region', { name: 'Plantillas archivadas' })
  await expect(archivadas).toContainText(nombre)
  await page.goto('/conta/crm/tareas')
  await expect(page.getByRole('heading', { name: 'Tareas', level: 1 })).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Nueva tarea', exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Desde una plantilla' }).locator('option', { hasText: nombre })).toHaveCount(0)
  expect(errores, errores.join('\n')).toEqual([])
})

// T1b · Cada vista del submenú «Ajustes · Plantillas», en claro y en oscuro, a 1440 px: son las capturas que se ponen al lado de la maqueta
// (docs/conta/crm/plantillas_maqueta.html) en el PR. La biblioteca y el editor de una tarea, con las plantillas que haya en la cuenta.
test('plantillas T1b: cada vista del submenú y el editor de una tarea, en claro y en oscuro', async ({ page }, info) => {
  test.skip(info.project.name !== 'ordenador', 'Las capturas de comparación con la maqueta son de 1440 px')
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm/plantillas')
  await expect(page.getByRole('heading', { name: 'Plantillas', level: 1 })).toBeVisible({ timeout: 30_000 })
  const lado = page.getByRole('navigation', { name: /^Menú del? / })
  // La cuenta de pruebas puede no tener plantillas: se crean dos inventadas (y se archivan al acabar) para que la lista tenga filas.
  await expect(page.locator('.pt-pestanas .pt-n').nth(1)).not.toHaveText('…', { timeout: 30_000 })
  const sufijo = String(Date.now()).slice(-4)
  const nombres = [`Alta de cliente nuevo ${sufijo}`, `Cierre contable anual ${sufijo}`]
  for (const [i, n] of nombres.entries()) {
    await page.getByRole('button', { name: /Nueva plantilla/ }).click()
    const nuevo = page.getByRole('dialog', { name: 'Plantilla' })
    await nuevo.getByRole('textbox', { name: 'Nombre de la plantilla' }).fill(n)
    await nuevo.getByRole('textbox', { name: 'Título de la tarea' }).fill(i === 0 ? 'Dar de alta a Talleres Inventados SL' : 'Cerrar el ejercicio de Talleres Inventados SL')
    await nuevo.getByRole('textbox', { name: 'Días para vencer' }).fill(i === 0 ? '5' : '30')
    await nuevo.getByRole('button', { name: /Añadir lista/ }).click()
    await nuevo.getByRole('textbox', { name: 'Nombre de la lista 1' }).fill('Papeles')
    await nuevo.getByRole('textbox', { name: 'Punto 1 de la lista 1' }).fill('Certificado inventado')
    await nuevo.getByRole('button', { name: 'Crear plantilla' }).click()
    await expect(page.locator('.pt-fila').filter({ hasText: n })).toBeVisible()
  }
  const vistas = [
    ['biblioteca', 'Biblioteca', 'Plantillas'], ['editor', 'Editor de proceso', 'Editor de proceso'], ['serie', 'De serie', 'De serie'],
    ['mercado', 'Mercado', 'Mercado'], ['respuesta', 'Respuesta', 'Respuesta'], ['medidas', 'Medidas', 'Medidas'],
  ] as const
  // «Claro / Oscuro» y los nombres del submenú solo se ven con el menú abierto.
  await page.getByRole('button', { name: 'Dejar el menú abierto' }).click()
  for (const tema of ['Claro', 'Oscuro'] as const) {
    await page.getByRole('radio', { name: tema }).click()
    for (const [id, et, h1] of vistas) {
      await lado.getByRole('link', { name: new RegExp(`^${et}`) }).click()
      await expect(page.getByRole('heading', { name: h1, level: 1 })).toBeVisible()
      await expect(lado.getByRole('link', { name: new RegExp(`^${et}`) })).toHaveAttribute('aria-current', 'page')
      if (id !== 'biblioteca') await expect(page.getByRole('heading', { name: new RegExp(`${et} llega con `) })).toBeVisible()
      await page.screenshot({ path: `docs/conta/capturas/crm/plantillas-t1b-${id}-${tema.toLowerCase()}.png` })
    }
    // El editor de una tarea (la primera plantilla de la lista, o una nueva si la cuenta no tiene ninguna).
    await lado.getByRole('link', { name: /^Biblioteca/ }).click()
    const primera = page.locator('.pt-fila').first()
    if (await primera.count()) await primera.click(); else await page.getByRole('button', { name: /Nueva plantilla/ }).click()
    const panel = page.getByRole('dialog', { name: 'Plantilla' })
    await expect(panel).toBeVisible()
    for (const t of ['Título de la tarea', 'Quién', 'Cuándo vence', 'Lista de verificación', 'Si se pasa de fecha']) await expect(panel.getByText(t, { exact: true })).toBeVisible()
    await page.screenshot({ path: `docs/conta/capturas/crm/plantillas-t1b-editor-tarea-${tema.toLowerCase()}.png` })
    await panel.getByRole('button', { name: 'Cancelar' }).click()
  }
  for (const n of nombres) {
    await page.locator('.pt-fila').filter({ hasText: n }).getByRole('button', { name: `Abrir la plantilla ${n}` }).click()
    const panel = page.getByRole('dialog', { name: 'Plantilla' })
    await panel.getByRole('button', { name: 'Archivar' }).click()
    await panel.getByRole('button', { name: 'Sí, archivar' }).click()
    await expect(page.locator('.pt-fila').filter({ hasText: n })).toHaveCount(0)
  }
  // La caja del buscador, en oscuro: una sola caja, sin otra más oscura dentro.
  await page.getByRole('radio', { name: 'Oscuro' }).click()
  const campo = page.getByRole('textbox', { name: 'Buscar una plantilla' })
  await expect(campo).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(campo).toHaveCSS('border-top-width', '0px')
  await page.getByRole('radio', { name: 'Claro' }).click()
  expect(errores, errores.join('\n')).toEqual([])
})
