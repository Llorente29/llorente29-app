// tests/e2e/conta/crm/plantillas-publicar.spec.ts
//
// T2 · El diálogo «Publicar» del editor de plantillas (/conta/crm/plantillas), contra staging, en ordenador y en móvil, como
// la administradora de la cuenta A. Necesita la 2330 (20261218T2330_crmt2_plantillas_versiones) aplicada en staging.
// Publica v1 sin nada en curso; con cambios sin guardar no deja publicar; sin cambios no publica otra; con una tarea en
// curso, el aviso de la regla 8 dice dónde sigue (J5) y el botón opcional la pasa a la nueva, con su vista previa.
// Datos inventados (T11). Deja las capturas en el artefacto del run (docs/conta/capturas/crm).
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('plantillas: publicar versiones con su aviso y pasar lo no empezado', async ({ page }, info) => {
  test.setTimeout(180_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  const nombre = `Prueba e2e publicar ${info.project.name} ${Date.now()}`

  await page.goto('/conta/crm/plantillas')
  await expect(page.getByRole('heading', { name: 'Plantillas', level: 1 })).toBeVisible({ timeout: 30_000 })
  const panel = page.getByRole('dialog', { name: 'Plantilla' })
  const dialogo = page.getByRole('dialog', { name: 'Publicar la plantilla' })
  const fila = () => page.locator('.pt-fila').filter({ hasText: nombre })
  const abrir = async () => { await fila().getByRole('button', { name: `Abrir la plantilla ${nombre}` }).click(); await expect(panel).toBeVisible() }

  // Primero, que la biblioteca acabe de leerse (como T1b): con la cuenta sin plantillas y la lectura a medias, la nueva no
  // salía en la lista (e2e 50407898121, en rojo: «Plantillas de tareas 0» con la plantilla ya creada).
  await expect(page.locator('.pt-pestanas .pt-n').nth(1)).not.toHaveText('…', { timeout: 30_000 })

  // Crear (como en T1); una plantilla nueva todavía no se puede publicar: primero se crea.
  await page.getByRole('button', { name: /Nueva plantilla/ }).click()
  await expect(panel.getByRole('button', { name: /Publicar/ })).toHaveCount(0)
  await panel.getByRole('textbox', { name: 'Nombre de la plantilla' }).fill(nombre)
  await panel.getByRole('textbox', { name: 'Título de la tarea' }).fill('Revisar el modelo inventado')
  await panel.getByRole('button', { name: 'Crear plantilla' }).click()
  await expect(page.locator('.pt-aviso')).toContainText(`Plantilla creada: «${nombre}»`)

  // v1, sin nada en curso.
  await abrir()
  await expect(panel).toContainText('Sin publicar')
  await panel.getByRole('button', { name: /Publicar…/ }).click()
  await expect(dialogo.getByTestId('publicar-previa')).toHaveText('Vas a publicar v1. No hay nada en curso con esta plantilla.')
  await dialogo.getByRole('textbox', { name: 'Qué cambia' }).fill('Primera versión')
  await dialogo.screenshot({ path: `docs/conta/capturas/crm/plantillas-publicar-previa-${info.project.name}.png` })
  await dialogo.getByRole('button', { name: 'Publicar v1' }).click()
  await expect(dialogo.getByTestId('publicar-aviso')).toHaveText('Publicada v1. No hay nada en curso con esta plantilla.')
  await dialogo.getByRole('button', { name: 'Cerrar' }).last().click()
  await expect(panel).toContainText('v1 publicada')

  // Sin cambios, no hay otra versión que publicar.
  await panel.getByRole('button', { name: /Publicar…/ }).click()
  await expect(dialogo.getByTestId('publicar-previa')).toHaveText('Sin cambios desde v1: no hay nada que publicar.')
  await expect(dialogo.getByRole('button', { name: 'Publicar v2' })).toBeDisabled()
  await dialogo.getByRole('button', { name: 'Cancelar' }).click()

  // Con cambios sin guardar, se publica lo guardado: primero guardar.
  await panel.getByRole('textbox', { name: 'Título de la tarea' }).fill('Revisar el modelo inventado del trimestre')
  await panel.getByRole('button', { name: /Publicar…/ }).click()
  await expect(dialogo.getByRole('alert')).toHaveText('Tienes cambios sin guardar. Se publica lo guardado: guarda primero.')
  await expect(dialogo.getByRole('button', { name: 'Publicar v2' })).toBeDisabled()
  await dialogo.getByRole('button', { name: 'Cancelar' }).click()
  await panel.getByRole('button', { name: 'Cancelar' }).click()

  // Una tarea en curso, creada desde la plantilla en Tareas.
  await page.goto('/conta/crm/tareas')
  await expect(page.getByRole('heading', { name: 'Tareas', level: 1 })).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Nueva tarea', exact: true }).click()
  const elegir = page.getByRole('combobox', { name: 'Desde una plantilla' })
  const valor = await elegir.locator('option', { hasText: nombre }).getAttribute('value')
  await elegir.selectOption(valor!)
  await expect(page.getByText(`Creada desde «${nombre}»`)).toBeVisible({ timeout: 20_000 })

  // v2: el aviso dice dónde sigue lo que está en curso, y el botón opcional la pasa.
  await page.goto('/conta/crm/plantillas')
  await expect(page.locator('.pt-pestanas .pt-n').nth(1)).not.toHaveText('…', { timeout: 30_000 })
  await expect(fila()).toBeVisible({ timeout: 30_000 })
  await abrir()
  await panel.getByRole('textbox', { name: 'Título de la tarea' }).fill('Revisar el modelo inventado del trimestre')
  await panel.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(page.locator('.pt-aviso')).toContainText(`Plantilla guardada: «${nombre}»`)
  await abrir()
  await panel.getByRole('button', { name: /Publicar…/ }).click()
  await expect(dialogo.getByTestId('publicar-previa')).toHaveText('Vas a publicar v2. Lo que está en curso sigue como estaba: 1 tarea.')
  await dialogo.getByRole('button', { name: 'Publicar v2' }).click()
  await expect(dialogo.getByTestId('publicar-aviso')).toHaveText('Publicada v2. Lo que está en curso sigue como estaba: 1 tarea.')
  await expect(dialogo).toContainText('Publicada ahora: v2')
  await dialogo.screenshot({ path: `docs/conta/capturas/crm/plantillas-publicar-aviso-${info.project.name}.png` })
  await dialogo.getByRole('button', { name: 'Pasar la tarea sin empezar a v2' }).click()
  await expect(dialogo.getByTestId('pasar-previa')).toContainText('Pasarían a v2: 1 tarea sin empezar.')
  await expect(dialogo.getByTestId('pasar-previa')).toContainText('Revisar el modelo inventado')
  await dialogo.getByRole('button', { name: 'Sí, pasarlas' }).click()
  await expect(dialogo.getByTestId('pasar-aviso')).toHaveText('Pasadas a v2: 1 tarea.')
  await dialogo.getByRole('button', { name: 'Cerrar' }).last().click()
  await expect(panel).toContainText('v2 publicada')

  // Se archiva para no dejarla en la lista de staging.
  await panel.getByRole('button', { name: 'Archivar' }).click()
  await panel.getByRole('button', { name: 'Sí, archivar' }).click()
  await expect(page.locator('.pt-aviso')).toContainText(`Plantilla archivada: «${nombre}»`)
  expect(errores, errores.join('\n')).toEqual([])
})
