// tests/e2e/conta/crm/embudos-formularios.spec.ts
//
// EMB8 · Los formularios (/conta/crm/embudos?formularios=lista), contra staging, como la administradora de la cuenta A: se crea uno, se
// rellena como lo haría el cliente, sale su ficha con lo contestado, se pone su enlace en un correo sin mandarlo y se quita todo. Datos
// inventados (T11). No se manda nada a nadie: los correos que se repiten los prueba supabase/staging/sql/20261224_emb8_formularios_y_repetir_prueba.sql.
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('un formulario: crearlo, rellenarlo como el cliente y ver su ficha', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  const marca = Date.now(), nombre = `Persona Inventada ${marca}`, formulario = `Formulario inventado ${marca}`, aviso = page.locator('.tar-tostada')

  await page.goto('/conta/crm/embudos?embudo=clientes')
  const nuevo = page.getByRole('button', { name: 'Nuevo embudo' }), poner = page.getByRole('button', { name: 'Poner el tablero de Sumied' })
  await expect(nuevo.or(poner).first()).toBeVisible({ timeout: 30_000 })
  if (await poner.isVisible()) { await poner.click(); await expect(aviso).toContainText('Tablero puesto') }

  await page.getByRole('button', { name: 'Formularios', exact: true }).click()
  await page.getByRole('button', { name: 'Nuevo formulario' }).click({ timeout: 30_000 })
  await page.getByRole('textbox', { name: 'Nombre del formulario' }).fill(formulario)
  await page.getByRole('textbox', { name: 'Título' }).fill('Tus datos')
  await page.screenshot({ path: `docs/conta/capturas/crm/embudos-formulario-${info.project.name}.png` })
  await page.getByRole('button', { name: 'Crear formulario' }).click()
  await expect(aviso).toContainText(`«${formulario}» creado.`, { timeout: 30_000 })
  const suyo = page.locator('.for-lista > li').filter({ hasText: formulario })
  await expect(suyo.getByText('Aún sin respuestas')).toBeVisible()

  // Como el cliente, con su enlace y sin cuenta.
  const cliente = await page.context().newPage()
  cliente.on('pageerror', (e) => errores.push(e.message))
  await cliente.goto((await suyo.getByRole('link', { name: 'Verlo' }).getAttribute('href'))!)
  await expect(cliente.getByRole('heading', { name: 'Tus datos' })).toBeVisible({ timeout: 30_000 })
  await cliente.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect(cliente.getByRole('alert')).toContainText('Falta contestar: Nombre y apellidos, o empresa.')
  await cliente.getByLabel('Nombre y apellidos, o empresa').fill(nombre)
  await cliente.getByLabel('Correo electrónico').fill(`p${marca}@ejemplo.invalid`)
  await cliente.getByLabel('¿En qué te podemos ayudar?').fill('Quiero darme de alta')
  await cliente.getByRole('checkbox').check()
  await cliente.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect(cliente.getByRole('status')).toContainText('Enviado. Ya lo tenemos.', { timeout: 30_000 })
  await cliente.close()

  // Su ficha, con lo que ha contestado, y el enlace en un correo que no se manda.
  await page.goto('/conta/crm/embudos?embudo=clientes')
  await page.getByText(nombre).first().click({ timeout: 30_000 })
  await expect(page.getByRole('heading', { name: nombre, level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(`${nombre} ha rellenado «${formulario}».`)).toBeVisible()
  await expect(page.getByText('¿En qué te podemos ayudar?: Quiero darme de alta')).toBeVisible()
  await page.getByRole('group', { name: 'Qué se escribe' }).getByRole('button', { name: 'Correo' }).click()
  await page.getByRole('combobox', { name: 'Poner un formulario' }).selectOption({ label: formulario }, { timeout: 30_000 })
  await expect(page.getByPlaceholder('Escribe al cliente por correo')).toHaveValue(/formulario\.html\?t=[0-9a-f]{32}&f=[0-9a-f]{32}$/, { timeout: 30_000 })

  await page.getByRole('tab', { name: 'Datos' }).click()
  await page.getByRole('button', { name: 'Quitar del tablero' }).click()
  await page.getByRole('button', { name: 'Sí, quitarlo' }).click()
  await expect(aviso).toContainText(`${nombre} se ha quitado del tablero.`)
  await page.goto('/conta/crm/embudos?embudo=clientes&formularios=lista')
  await suyo.getByRole('button', { name: 'Editar' }).click({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Quitar el formulario' }).click()
  await page.getByRole('button', { name: 'Sí, quitarlo' }).click()
  await expect(aviso).toContainText(`«${formulario}» se ha quitado.`, { timeout: 30_000 })
  expect(errores).toEqual([])
})
