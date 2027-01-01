// tests/e2e/conta/crm/embudos-chat-web.spec.ts
//
// CHW1 · El chat de la web (/conta/crm/embudos?chatweb=ver), contra staging, como la administradora de la cuenta A: se prepara y se enciende, alguien
// escribe como desde la web, se le contesta en Conversaciones y lo lee. Datos inventados (T11). No sale ningún correo: el chat vive en la página.
// Hay un chat por empresa: el que ya esté se usa y se deja, que el del móvil y el del ordenador corren a la vez.
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('el chat de la web: encenderlo, escribir desde fuera, contestar y que lo lea', async ({ page, browser }) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  const marca = Date.now(), nombre = `Visita Inventada ${marca}`, aviso = page.locator('.tar-tostada')

  await page.goto('/conta/crm/embudos?embudo=clientes')
  const nuevo = page.getByRole('button', { name: 'Nuevo embudo' }), poner = page.getByRole('button', { name: 'Poner el tablero de Sumied' })
  await expect(nuevo.or(poner).first()).toBeVisible({ timeout: 30_000 })
  if (await poner.isVisible()) { await poner.click(); await expect(aviso).toContainText('Tablero puesto') }
  await page.getByRole('button', { name: 'Chat web', exact: true }).click()
  const preparar = page.getByRole('button', { name: 'Preparar el chat' }), suyo = page.locator('.for-lista > li').first()
  await expect(preparar.or(suyo).first()).toBeVisible({ timeout: 30_000 })
  if (await preparar.isVisible()) {
    await preparar.click()
    await page.getByRole('button', { name: 'Crear el chat' }).click()
    await expect(aviso).toContainText(/Chat preparado y apagado|ya tiene su chat/, { timeout: 30_000 })
    await page.goto('/conta/crm/embudos?embudo=clientes&chatweb=ver')
  }
  const encendido = suyo.getByRole('switch', { name: 'Chat encendido' })
  await expect(encendido).toBeVisible({ timeout: 30_000 })
  if (!await encendido.isChecked()) { await encendido.click(); await expect(aviso).toContainText('Chat encendido') }
  await expect(page.getByLabel('Código para la web')).toHaveValue(/chat-web\.js" data-chat="[0-9a-f]{32}"/)

  // Como quien visita la web, en otro navegador y sin cuenta.
  const fuera = await browser.newContext(), visita = await fuera.newPage()
  visita.on('pageerror', (e) => errores.push(e.message))
  await visita.goto(new URL((await suyo.getByRole('link', { name: 'Probarlo' }).getAttribute('href'))!, page.url()).href)
  await visita.getByLabel('Tu mensaje').fill(`¿Lleváis autónomos? ${marca}`, { timeout: 30_000 })
  await visita.getByLabel('Tu nombre').fill(nombre)
  await visita.getByLabel('Tu correo o tu teléfono').fill(`v${marca}@ejemplo.invalid`)
  await visita.getByRole('button', { name: 'Enviar' }).click()
  await expect(visita.getByRole('alert')).toContainText('Marca que aceptas')
  await visita.getByRole('checkbox').check()
  await visita.getByRole('button', { name: 'Enviar' }).click()
  await expect(visita.getByRole('log')).toContainText(`¿Lleváis autónomos? ${marca}`, { timeout: 30_000 })

  await page.goto('/conta/crm?canal=web&bandeja=abiertas')
  await page.locator('.bdj-fila').filter({ hasText: nombre }).click({ timeout: 30_000 })
  await expect(page.getByText('Está en la web ahora')).toBeVisible({ timeout: 30_000 })
  await page.getByLabel('Tu respuesta').fill(`Sí, te ayudamos. ${marca}`)
  await page.getByRole('button', { name: /^Enviar/ }).click()
  await expect(visita.getByRole('log')).toContainText(`Sí, te ayudamos. ${marca}`, { timeout: 30_000 })
  // Vuelve a entrar y sigue donde estaba.
  await visita.reload()
  await expect(visita.getByRole('log')).toContainText(`Sí, te ayudamos. ${marca}`, { timeout: 30_000 })
  await fuera.close()
  await page.getByRole('button', { name: /^Cerrar/ }).first().click()
  expect(errores).toEqual([])
})
