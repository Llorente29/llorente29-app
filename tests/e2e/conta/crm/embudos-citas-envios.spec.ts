// tests/e2e/conta/crm/embudos-citas-envios.spec.ts
//
// EMB10 y EMB11 · Citas (/conta/crm/embudos?citas=agendas) y Envíos (?envios=nuevo), contra staging, como la administradora de la cuenta A: se
// crea una agenda, se reserva como el cliente, se ve en la semana y en su ficha, el cliente la anula y se quita todo. El envío se escribe y se
// revisa, pero NO se manda. Datos inventados (T11). La agenda no manda correos: los suyos los prueba supabase/staging/sql/20261224_emb1*_prueba.sql.
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('citas y envíos: reservar como el cliente, verla y anularla, y revisar un envío sin mandarlo', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  const marca = Date.now(), nombre = `Persona Inventada ${marca}`, agenda = `Agenda inventada ${marca}`, aviso = page.locator('.tar-tostada')

  await page.goto('/conta/crm/embudos?embudo=clientes')
  const nuevo = page.getByRole('button', { name: 'Nuevo embudo' }), tablero = page.getByRole('button', { name: 'Poner el tablero de Sumied' })
  await expect(nuevo.or(tablero).first()).toBeVisible({ timeout: 30_000 })
  if (await tablero.isVisible()) { await tablero.click(); await expect(aviso).toContainText('Tablero puesto') }

  await page.getByRole('button', { name: 'Citas', exact: true }).click()
  await page.getByRole('tab', { name: 'Agendas para reservar' }).click()
  await page.getByRole('button', { name: 'Nueva agenda' }).click({ timeout: 30_000 })
  await page.getByRole('textbox', { name: 'Nombre de la agenda' }).fill(agenda)
  await page.getByRole('textbox', { name: 'Título' }).fill('Reserva tu consulta')
  await page.getByRole('checkbox', { name: 'Mandarle un correo con su cita' }).uncheck()
  await page.getByRole('checkbox', { name: 'Recordársela el día antes' }).uncheck()
  await page.screenshot({ path: `docs/conta/capturas/crm/embudos-agenda-${info.project.name}.png` })
  await page.getByRole('button', { name: 'Crear agenda' }).click()
  await expect(aviso).toContainText(`«${agenda}» creada.`, { timeout: 30_000 })
  const suya = page.locator('.for-lista > li').filter({ hasText: agenda })

  // Como el cliente, con su enlace y sin cuenta.
  const cliente = await page.context().newPage()
  cliente.on('pageerror', (e) => errores.push(e.message))
  await cliente.goto((await suya.getByRole('link', { name: 'Verla' }).getAttribute('href'))!)
  await expect(cliente.getByRole('heading', { name: 'Reserva tu consulta' })).toBeVisible({ timeout: 30_000 })
  await cliente.getByRole('group', { name: 'Días' }).getByRole('button').last().click()
  await cliente.getByRole('group', { name: /^Horas del/ }).getByRole('button').last().click()
  await cliente.getByLabel('Nombre y apellidos').fill(nombre)
  await cliente.getByLabel('Correo electrónico').fill(`c${marca}@ejemplo.invalid`)
  await cliente.getByLabel('Teléfono').fill('600 000 001')
  await cliente.getByRole('checkbox').check()
  await cliente.getByRole('button', { name: 'Reservar', exact: true }).click()
  await expect(cliente.getByRole('status')).toContainText('Guarda esta página', { timeout: 30_000 })
  await cliente.screenshot({ path: `docs/conta/capturas/crm/cita-cliente-${info.project.name}.png` })

  // Su ficha la cuenta, y la anula el cliente.
  await page.goto('/conta/crm/embudos?embudo=clientes')
  await page.getByText(nombre).first().click({ timeout: 30_000 })
  await expect(page.getByRole('heading', { name: nombre, level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(/reservada por el cliente/).first()).toBeVisible()
  await cliente.getByRole('button', { name: 'Anular la cita' }).click()
  await cliente.getByRole('button', { name: 'Sí, anularla' }).click()
  await expect(cliente.getByRole('heading', { name: 'Tu cita está anulada' })).toBeVisible({ timeout: 30_000 })
  await cliente.close()

  // Un envío: a quién llega se ve antes, y aquí no se manda.
  await page.goto('/conta/crm/embudos?embudo=clientes&envios=nuevo')
  await page.getByRole('textbox', { name: 'Nombre del envío' }).fill(`Envío inventado ${marca}`, { timeout: 30_000 })
  await page.getByRole('textbox', { name: 'Asunto' }).fill('Hola, {nombre}')
  await page.getByRole('textbox', { name: 'Texto', exact: true }).fill('Hola, {nombre}:\n\nEsto es una prueba.')
  await expect(page.locator('.env-van b')).toHaveText(/^[1-9]\d*$/, { timeout: 30_000 })
  await page.getByRole('button', { name: 'Revisar y mandar' }).click()
  await expect(page.getByRole('button', { name: /^Sí, mandar a \d+$/ })).toBeVisible()
  await page.screenshot({ path: `docs/conta/capturas/crm/embudos-envio-${info.project.name}.png` })
  await page.getByRole('button', { name: 'Todavía no' }).click()

  // Se quita todo.
  await page.goto('/conta/crm/embudos?embudo=clientes')
  await page.getByText(nombre).first().click({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Quitar del tablero' }).click({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Sí, quitarlo' }).click()
  await expect(aviso).toContainText(`${nombre} se ha quitado del tablero.`)
  await page.goto('/conta/crm/embudos?embudo=clientes&citas=agendas')
  await suya.getByRole('button', { name: 'Editar' }).click({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Quitar la agenda' }).click()
  await page.getByRole('button', { name: 'Sí, quitarla' }).click()
  await expect(aviso).toContainText(`«${agenda}» se ha quitado.`, { timeout: 30_000 })
  expect(errores).toEqual([])
})
