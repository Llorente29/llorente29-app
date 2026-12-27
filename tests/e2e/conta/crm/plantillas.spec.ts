// tests/e2e/conta/crm/plantillas.spec.ts
//
// T1 · «CRM › Ajustes › Plantillas» (/conta/crm/plantillas), pestaña Tareas, contra staging, en ordenador y en móvil, como la
// administradora de la cuenta A. Crea, edita y archiva una plantilla de conta_crm_tarea_plantilla (sin base nueva) y comprueba
// que cada paso dice en pantalla lo que ha hecho (regla 8); que se llega desde el menú del CRM y desde Tareas › Nueva tarea ›
// «Gestionar plantillas»; que la plantilla nueva sale en «Desde una plantilla» y, archivada, deja de salir pero se sigue viendo
// en la pantalla (regla 7). Datos inventados (T11). Deja las capturas en el artefacto del run (docs/conta/capturas/crm).
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { abrirArea } from '../menuNuevo'

test('plantillas de tareas: crear, editar, usar y archivar, con su aviso', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  const nombre = `Prueba e2e plantilla ${info.project.name} ${Date.now()}`

  await page.goto('/conta/crm/plantillas')
  await expect(page.getByRole('heading', { name: 'Plantillas', level: 1 })).toBeVisible({ timeout: 30_000 })
  // CRMP1 · Cuatro pestañas con lo que hay, y ninguna que diga que algo llegará.
  const vistas = page.getByRole('navigation', { name: 'Qué plantillas' })
  await expect(vistas.getByRole('link', { name: /^De tareas/ })).toHaveAttribute('aria-current', 'page')
  await expect(vistas.getByRole('link', { name: 'Documentos' })).toHaveAttribute('href', /crm\/embudos\?plantillas=lista$/)
  await expect(page.getByText(/llegará|Llega con|Pronto/)).toHaveCount(0)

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
  // El color se elige en el menú abierto, que aquí está plegado: para la foto basta con ponerlo.
  const piel = page.locator('.crm-piel').first()
  await piel.evaluate((el) => el.setAttribute('data-tema', 'oscuro'))
  await page.screenshot({ path: `docs/conta/capturas/crm/plantillas-oscuro-${info.project.name}.png`, fullPage: true })
  await piel.evaluate((el) => el.setAttribute('data-tema', 'claro'))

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
  // Se llega también desde el menú: Nexo › Plantillas.
  await expect((await abrirArea(page, 'crm')).locator('[data-prueba="menu-ir-plantillas"]')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Nueva tarea', exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Desde una plantilla' }).locator('option', { hasText: nombre })).toHaveCount(1)
  await page.getByRole('link', { name: 'Gestionar plantillas' }).click()
  await expect(page).toHaveURL(/\/conta\/crm\/plantillas(\?|$)/)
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

// CRMP1 · «De serie» y «Respuestas», en ordenador y en móvil, contra staging: añade una de serie (o ve que ya se tiene), crea una respuesta
// con lo que hay que escribir cada vez, la cambia y la quita. Datos inventados.
test('plantillas de serie y respuestas: añadir, crear, cambiar y quitar, con su aviso', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm/plantillas?vista=serie')
  const fiscal = page.getByRole('region', { name: 'Fiscal', exact: true })
  await expect(fiscal).toBeVisible({ timeout: 30_000 })
  const aviso = page.locator('.pt-aviso')
  const una = fiscal.locator('.pt-serie > li').filter({ hasText: 'IVA trimestral (303)' })
  await una.getByText('IVA trimestral (303)').click()
  await expect(una.getByText('Revisar y cuadrar')).toBeVisible()
  const boton = una.getByRole('button', { name: 'Añadir IVA trimestral (303)' })
  if (await boton.count()) { await boton.click(); await expect(aviso).toContainText('Añadida «IVA trimestral (303)»') }
  await expect(una.getByText('La tienes')).toBeVisible()
  await page.getByRole('group', { name: 'Área' }).getByRole('button', { name: /^Laboral/ }).click()
  await expect(fiscal).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)

  await page.getByRole('navigation', { name: 'Qué plantillas' }).getByRole('link', { name: 'Respuestas' }).click()
  const nombre = `Prueba e2e ${info.project.name} ${Date.now()}`
  await page.getByRole('button', { name: 'Nueva respuesta' }).click()
  const panel = page.getByRole('dialog', { name: 'Respuesta' })
  await panel.getByRole('textbox', { name: 'Texto de la respuesta' }).fill('Hola {nombre}: son [importe] {mal}')
  await panel.getByRole('textbox', { name: 'Nombre de la respuesta' }).fill(nombre)
  await panel.getByRole('button', { name: 'Crear respuesta' }).click()
  await expect(panel.getByRole('alert')).toContainText('{mal}')
  await panel.getByRole('textbox', { name: 'Texto de la respuesta' }).fill('Hola {nombre}: son [importe]')
  await panel.getByRole('button', { name: 'Crear respuesta' }).click()
  await expect(aviso).toContainText(`«${nombre}» creada`)
  await page.getByRole('button', { name: `Abrir la respuesta ${nombre}` }).click()
  await panel.getByRole('textbox', { name: 'Texto de la respuesta' }).fill('Buenos días: son [importe]')
  await panel.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(aviso).toContainText(`«${nombre}» guardada`)
  await page.getByRole('button', { name: `Abrir la respuesta ${nombre}` }).click()
  await panel.getByRole('button', { name: 'Quitar', exact: true }).click()
  await panel.getByRole('button', { name: 'Sí, quitarla' }).click()
  await expect(aviso).toContainText(`«${nombre}» se ha quitado`)
  await expect(page.getByRole('button', { name: `Abrir la respuesta ${nombre}` })).toHaveCount(0)
  expect(errores, errores.join('\n')).toEqual([])
})
