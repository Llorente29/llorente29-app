// tests/e2e/conta/crm/fichaAvisos.spec.ts
//
// FD9 · La zona de avisos de la ficha del cliente contra staging, como la administradora de la cuenta A, en ordenador y
// en móvil. Cliente inventado de la semilla FD9 (supabase/seeds/conta/seed_fd9_avisos_staging.sql): cuatro certificados
// que caducan. Se ven 3 (el rojo primero), «Ver 1 aviso más» enseña el cuarto (regla 7: ordena, no esconde); «Ya está»
// pide motivo, confirma con contenido (regla 8) y el aviso pasa a «1 descartado», a la vista con su motivo y en
// Actividad; «Deshacer» lo devuelve. Deja las capturas (claro y oscuro) en el artefacto del run.
import { test, expect } from '@playwright/test'
import { CUENTA_A, enCarril, entrarComo } from '../sesion'

test('avisos de la ficha: 3 a la vista, ver más, descartar con motivo y deshacer', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  await page.goto(`/conta/crm/clientes/${enCarril('fd900000-0000-4000-8000-000000000001')}`)
  await expect(page.getByRole('heading', { name: 'Avisos Inventados FD9 SL', level: 1 })).toBeVisible({ timeout: 30_000 })

  const zona = page.getByRole('region', { name: 'Avisos' })
  await expect(zona.locator('li.fa-aviso').first()).toBeVisible({ timeout: 30_000 })
  await expect(zona.locator('li.fa-aviso')).toHaveCount(3)
  await expect(zona.locator('li.fa-aviso').first()).toHaveClass(/fa-rojo/)
  await expect(zona.locator('li.fa-aviso').first()).toContainText('caducado')
  await expect(zona.locator('li.fa-aviso').first()).toContainText('Certificados del despacho')
  await page.screenshot({ path: `docs/conta/capturas/crm/ficha-avisos-${info.project.name}.png` })

  await zona.getByRole('button', { name: 'Ver 1 aviso más' }).click()
  await expect(zona.locator('li.fa-aviso')).toHaveCount(4)
  await zona.getByRole('button', { name: 'Ver menos' }).click()
  await expect(zona.locator('li.fa-aviso')).toHaveCount(3)

  // Descartar el rojo: pide motivo; uno corto no vale.
  const rojo = zona.locator('li.fa-aviso.fa-rojo').first()
  await rojo.getByRole('button', { name: /^Ya está/ }).click()
  await rojo.getByPlaceholder(/Por qué ya está/).fill('no')
  await rojo.getByRole('button', { name: 'Descartar para todos' }).click()
  await expect(rojo.getByRole('alert')).toContainText('al menos 3')
  await rojo.getByPlaceholder(/Por qué ya está/).fill('Renovado en la sede, prueba e2e')
  await rojo.getByRole('button', { name: 'Descartar para todos' }).click()
  await expect(page.getByText('Descartado para todos: «Renovado en la sede, prueba e2e». Queda en Actividad.')).toBeVisible()

  // Sigue a la vista: «1 descartado» lo enseña con su motivo; los otros tres suben.
  await expect(zona.locator('li.fa-aviso')).toHaveCount(3)
  await zona.getByRole('button', { name: '1 descartado' }).click()
  const descartado = zona.locator('li.fa-aviso.fa-descartado')
  await expect(descartado).toContainText('«Renovado en la sede, prueba e2e»')
  await expect(descartado.getByRole('button', { name: 'Volver a mostrar' })).toBeVisible()
  await zona.screenshot({ path: `docs/conta/capturas/crm/ficha-avisos-descartado-${info.project.name}.png` })
  await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'oscuro'))
  await zona.screenshot({ path: `docs/conta/capturas/crm/ficha-avisos-oscuro-${info.project.name}.png` })
  await page.locator('.crm-piel').first().evaluate((el) => el.removeAttribute('data-tema'))

  // Y en Actividad.
  await expect(page.getByText('Aviso descartado:').first()).toBeAttached({ timeout: 30_000 })

  // Volver a mostrar: el rojo vuelve arriba para todos (deja la ficha como estaba).
  await descartado.getByRole('button', { name: 'Volver a mostrar' }).click()
  await expect(page.getByText('El aviso vuelve a salir para todos.')).toBeVisible()
  await expect(zona.locator('li.fa-aviso.fa-descartado')).toHaveCount(0)
  await expect(zona.locator('li.fa-aviso').first()).toHaveClass(/fa-rojo/)
  expect(errores).toEqual([])
})
