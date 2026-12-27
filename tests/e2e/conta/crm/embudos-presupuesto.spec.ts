// tests/e2e/conta/crm/embudos-presupuesto.spec.ts
//
// EMB5 · El presupuesto desde la ficha (/conta/crm/embudos), contra staging, como la administradora de la cuenta A: se crea a
// alguien, se prepara su presupuesto, sin importe no sigue, se lee el mensaje entero, se abre su enlace como lo vería el cliente y se cierra sin mandarlo.
// Datos inventados (T11). No se manda nada a nadie: el envío lo prueba supabase/staging/sql/20261224_emb5_presupuesto_prueba.sql.
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('el presupuesto de una ficha: prepararlo y ver lo que le llegaría', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  const nombre = `Persona Inventada ${Date.now()}`, aviso = page.locator('.tar-tostada')

  await page.goto('/conta/crm/embudos?embudo=clientes')
  const nuevo = page.getByRole('button', { name: 'Nuevo embudo' }), poner = page.getByRole('button', { name: 'Poner el tablero de Sumied' })
  await expect(nuevo.or(poner).first()).toBeVisible({ timeout: 30_000 })
  if (await poner.isVisible()) { await poner.click(); await expect(aviso).toContainText('Tablero puesto') }
  await page.getByRole('button', { name: /^(Nuevo cliente|Añadir a (?!favoritas))/ }).first().click()
  const alta = page.getByRole('dialog')
  await alta.getByRole('textbox', { name: 'Nombre' }).fill(nombre)
  await alta.getByRole('button', { name: /^Crear/ }).click()
  await expect(page.getByRole('heading', { name: nombre, level: 1 })).toBeVisible({ timeout: 30_000 })

  await page.getByRole('button', { name: 'Presupuesto', exact: true }).click()
  const preparar = page.getByRole('dialog', { name: `Presupuesto para ${nombre}` })
  await preparar.getByRole('textbox', { name: 'Servicio 1' }).fill('Renta inventada')
  await expect(preparar.getByRole('group', { name: 'Cómo lo paga' })).toBeVisible({ timeout: 20_000 })
  await preparar.getByRole('button', { name: 'Ver el mensaje' }).click()
  await expect(preparar.getByRole('alert')).toContainText('Escribe el precio')
  await preparar.getByRole('textbox', { name: 'Precio 1' }).fill('48,40')
  // EMB9 · Una segunda línea: 2 × 10 € más IVA, menos el 50 %. La suma que se manda es la de la base.
  await preparar.getByRole('button', { name: 'Otra línea' }).click()
  await preparar.getByRole('textbox', { name: 'Servicio 2' }).fill('Alta inventada')
  await preparar.getByRole('textbox', { name: 'Cantidad 2' }).fill('2')
  await preparar.getByRole('textbox', { name: 'Precio 2' }).fill('10')
  await preparar.getByRole('combobox', { name: 'IVA 2' }).selectOption('21-')
  await preparar.getByRole('combobox', { name: 'Se cobra 2' }).selectOption('mes')
  await preparar.getByRole('textbox', { name: 'Descuento 2' }).fill('50')
  await expect(preparar.getByText('60,50 €', { exact: true })).toBeVisible()
  await preparar.getByRole('button', { name: 'Ver el mensaje' }).click()
  const llega = page.getByRole('dialog', { name: `Esto le llega a ${nombre}` })
  await expect(llega.getByRole('textbox', { name: 'Mensaje' })).toHaveValue(/- Renta inventada: 48,40 €\n- Alta inventada \(2 × 10 € \+ IVA, 50 % de descuento\): 12,10 € al mes[\s\S]*Total: 60,50 €, IVA incluido[\s\S]*pagar\.html\?t=[0-9a-f]{64}/)
  // EMB6 · Su enlace abre el presupuesto; sin mandar todavía, no se puede contestar, y lo dice la base.
  const token = /t=([0-9a-f]{64})/.exec(await llega.getByRole('textbox', { name: 'Mensaje' }).inputValue())![1]
  const cliente = await page.context().newPage()
  await cliente.goto(`/pagar.html?t=${token}`)
  await expect(cliente.getByRole('heading', { name: 'Tu presupuesto' })).toBeVisible({ timeout: 20_000 })
  await expect(cliente.getByRole('list', { name: 'Qué incluye' }).getByRole('listitem')).toHaveCount(2)
  await expect(cliente.getByText('Después, 12,10 € al mes.')).toBeVisible()
  await cliente.getByRole('button', { name: /^Aceptar (el presupuesto|y pagar más tarde)$/ }).click()
  await expect(cliente.getByRole('alert')).toContainText('Este presupuesto ya no se puede contestar.')
  await cliente.close()
  // Sin correo ni WhatsApp no hay por dónde mandarlo, y lo dice.
  await expect(llega.getByText('Falta su correo en la ficha.')).toBeVisible({ timeout: 15_000 })
  await page.screenshot({ path: `docs/conta/capturas/crm/embudos-presupuesto-${info.project.name}.png` })
  await llega.getByRole('button', { name: /^Mandar presupuesto/ }).click()
  await expect(llega.getByRole('alert')).toContainText('Elige por dónde se manda.')
  await llega.getByRole('button', { name: 'Cerrar sin mandar nada' }).click()
  await expect(page.getByRole('region', { name: 'Presupuestos' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Quitar del tablero' }).click()
  await page.getByRole('button', { name: 'Sí, quitarlo' }).click()
  await expect(aviso).toContainText(`${nombre} se ha quitado del tablero.`)
  expect(errores).toEqual([])
})
