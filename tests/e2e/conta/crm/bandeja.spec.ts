// tests/e2e/conta/crm/bandeja.spec.ts
//
// CRM P1 · Leído y no leído en la bandeja (/conta/crm), por persona y como en Gmail, contra staging como la cuenta A,
// con las conversaciones inventadas de la semilla seed_crmp1_bandeja_staging:
//   · abrir una conversación la deja leída;
//   · Mayús+U la marca no leída: lo dice, la fila va en negrita con su punto, y la cifra de la sección es la de la
//     lista; sigue así al recargar (está en la base, no en la pantalla);
//   · Mayús+I la deja leída; «Marcar leídas» deja leídas todas las de la vista y dice cuántas;
//   · capturas en claro y oscuro, a 1440 y a 390.
// Lo leído es de cada persona (cada frente y cada carril entra con su usuario): dos pasadas no se pisan. Al acabar,
// todo queda leído.
import { test, expect, type Page } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

const UNO = 'Lectura Inventada Uno'
const CAPTURAS = 'docs/conta/capturas/crm'

async function capturar(page: Page, nombre: string) {
  await page.screenshot({ path: `${CAPTURAS}/bandeja-${nombre}-claro.png`, fullPage: true })
  await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'oscuro'))
  await page.screenshot({ path: `${CAPTURAS}/bandeja-${nombre}-oscuro.png`, fullPage: true })
  await page.locator('.crm-piel').first().evaluate((el) => el.removeAttribute('data-tema'))
}

test('leído y no leído por persona: abrir, Mayús+U, Mayús+I y marcar leídas', async ({ page }) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm?bandeja=abiertas')

  const lista = page.getByRole('region', { name: 'Conversaciones' }).last()
  const uno = lista.locator('.bdj-fila').filter({ hasText: UNO })
  await expect(uno).toBeVisible({ timeout: 30_000 })
  const aviso = page.locator('.bdj-tostada')
  const cabecera = page.locator('.bdj-lista-cabecera')
  const todas = page.locator('.bdj-vista').filter({ hasText: 'Todas las abiertas' })
  // Abrir una sin leer la marca leída sin aviso: se espera a que conteste la base antes de seguir.
  const marcada = () => page.waitForResponse((r) => r.url().includes('/rpc/conta_crm_canal_marcar_leido'))

  // Abrirla la deja leída.
  await uno.click()
  await expect(page.getByRole('region', { name: `Conversación con ${UNO}` })).toBeVisible()
  await expect(uno).toHaveAttribute('data-sin-leer', 'false')

  // Mayús+U: no leída, con su aviso, su punto, la cifra de la vista y la cabecera.
  await page.keyboard.press('Shift+U')
  await expect(aviso).toContainText(`Marcada como no leída: ${UNO}.`)
  await expect(uno).toHaveAttribute('data-sin-leer', 'true')
  await expect(uno.getByRole('img', { name: 'Sin leer' })).toBeVisible()
  // La cifra de la sección elegida es la de la lista.
  await expect(cabecera.locator('strong + span')).toHaveText(await todas.locator('.bdj-num').innerText())
  // Sigue abierta y sin leer (no se vuelve a marcar leída sola mientras se mira).
  await page.waitForTimeout(1500)
  await expect(uno).toHaveAttribute('data-sin-leer', 'true')
  await expect(page.getByRole('button', { name: 'Marcar leída', exact: true })).toBeVisible()

  // Está en la base: al recargar sigue sin leer.
  await page.reload()
  await expect(uno).toBeVisible({ timeout: 30_000 })
  await expect(uno).toHaveAttribute('data-sin-leer', 'true')
  await capturar(page, 'lista-1440')

  // Abrirla otra vez la deja leída; Mayús+U y Mayús+I, con su aviso.
  await Promise.all([marcada(), uno.click()])
  await expect(uno).toHaveAttribute('data-sin-leer', 'false')
  await page.keyboard.press('Shift+U')
  await expect(aviso).toContainText(`Marcada como no leída: ${UNO}.`)
  await expect(uno).toHaveAttribute('data-sin-leer', 'true')
  await capturar(page, 'conversacion-1440')
  await page.keyboard.press('Shift+I')
  await expect(aviso).toContainText(`Marcada como leída: ${UNO}.`)
  await expect(uno).toHaveAttribute('data-sin-leer', 'false')

  // «Marcar leídas»: la dejo sin leer, me voy a otra y las elijo todas desde la cabecera y las marco.
  await page.keyboard.press('Shift+U')
  // El aviso sale cuando contesta la base: hasta entonces, recargar cortaría la llamada.
  await expect(aviso).toContainText(`Marcada como no leída: ${UNO}.`)
  await page.reload()
  await expect(uno).toHaveAttribute('data-sin-leer', 'true', { timeout: 30_000 })
  await cabecera.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Marcar leídas', exact: true }).click()
  // Con una sola, el aviso la nombra; con varias, dice cuántas.
  await expect(aviso).toContainText(/Marcada como leída: .+\.|Marcadas como leídas \d+ conversaciones\./)
  await expect(uno).toHaveAttribute('data-sin-leer', 'false')
  await expect(page.locator('.bdj-fila[data-sin-leer="true"]')).toHaveCount(0)

  // A 390: la lista y la conversación, en claro y oscuro (dejo una sin leer para que se vea, y al final, leída).
  await page.setViewportSize({ width: 390, height: 844 })
  await uno.click()
  await page.getByRole('button', { name: 'No leída', exact: true }).click()
  await expect(aviso).toContainText(`Marcada como no leída: ${UNO}.`)
  await capturar(page, 'conversacion-390')
  await page.reload()
  await expect(uno).toHaveAttribute('data-sin-leer', 'true', { timeout: 30_000 })
  const desborda = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  expect(desborda, 'la bandeja se sale en horizontal a 390').toBe(false)
  await capturar(page, 'lista-390')
  // A 390, con la conversación abierta la lista se esconde: lo dice el botón de la conversación.
  await Promise.all([marcada(), uno.click()])
  await expect(page.getByRole('button', { name: 'No leída', exact: true })).toBeVisible()

  expect(errores).toEqual([])
})

// CRM P2 · La firma del despacho: la pone quien puede cambiar los ajustes del CRM (la cuenta A es administradora), con
// {nombre} cambiado por el de quien escribe, y el aviso dice a cuántas personas llega.
test('firma del despacho: se pone en Ajustes del correo con el nombre de quien escribe', async ({ page }) => {
  test.setTimeout(90_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm?bandeja=abiertas')
  await page.getByRole('button', { name: 'Ajustes del correo', exact: true }).click()
  const seccion = page.getByRole('dialog', { name: 'Ajustes del correo' }).getByRole('region', { name: 'Firma del despacho' })
  const caja = seccion.getByRole('textbox', { name: 'Firma del despacho' })
  await expect(caja).toBeEditable({ timeout: 30_000 })

  const firma = `{nombre}\nDespacho Inventado · prueba ${Date.now()}`
  await caja.fill(firma)
  await seccion.getByRole('checkbox', { name: 'Ponerla en los correos' }).check()
  const muestra = seccion.getByLabel('Así la verá el cliente si escribes tú')
  await expect(muestra).toContainText('Despacho Inventado · prueba')
  await expect(muestra).not.toContainText('{nombre}')
  await seccion.getByRole('button', { name: 'Guardar la firma' }).click()
  await expect(page.locator('.bdj-tostada')).toContainText(
    /Firma guardada\. Saldrá al final de los correos que escriba cualquiera de las \d+ personas del despacho, con su nombre\./)
  // Guardada en la base: al recargar sigue ahí.
  await page.reload()
  await page.getByRole('button', { name: 'Ajustes del correo', exact: true }).click()
  await expect(caja).toHaveValue(firma, { timeout: 30_000 })
  expect(errores).toEqual([])
})

// CRM P3 · El borrador que no se pierde y «Deshacer envío», como Gmail, con la conversación con ficha de la semilla
// seed_crmp3_bandeja_staging. Se deshace antes de que salga: no se manda nada. Al acabar, sin borrador.
test('borrador que no se pierde y deshacer envío', async ({ page }) => {
  test.setTimeout(90_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm?bandeja=abiertas')
  const lista = page.getByRole('region', { name: 'Conversaciones' }).last()
  const cuatro = lista.locator('.bdj-fila').filter({ hasText: 'Borrador Inventado Cuatro' })
  await expect(cuatro).toBeVisible({ timeout: 30_000 })
  const texto = `Hola: la cuota de enero te la confirmo mañana. Prueba ${Date.now()}`

  // Escribir guarda el borrador; irse a otra deja la marca «Borrador» en la lista.
  await cuatro.click()
  const caja = page.getByRole('textbox', { name: 'Tu respuesta' })
  await caja.fill(texto)
  await expect(page.getByText('Borrador guardado')).toBeVisible()
  await lista.locator('.bdj-fila').filter({ hasText: 'Lectura Inventada Uno' }).click()
  await expect(cuatro.getByText('Borrador', { exact: true })).toBeVisible()

  // Recargar no lo pierde.
  await page.reload()
  await expect(cuatro).toBeVisible({ timeout: 30_000 })
  await cuatro.click()
  await expect(caja).toHaveValue(texto)

  // Enviar espera sus segundos con «Deshacer»; «z» lo deshace y el texto vuelve a la caja.
  await page.getByRole('button', { name: /^Enviar/ }).first().click()
  const pendiente = page.getByRole('status', { name: 'Envío pendiente' })
  await expect(pendiente).toContainText(/Se envía a Borrador Inventado Cuatro en \d+ s\./)
  await expect(caja).toHaveValue('')
  await page.keyboard.press('z')
  await expect(pendiente).toHaveCount(0)
  await expect(page.locator('.bdj-tostada')).toContainText('Envío deshecho: lo que escribiste a Borrador Inventado Cuatro vuelve a la caja.')
  await expect(page.getByRole('textbox', { name: 'Tu respuesta' })).toHaveValue(texto)

  // Limpieza: vaciar la caja quita el borrador.
  await page.getByRole('textbox', { name: 'Tu respuesta' }).fill('')
  await expect(cuatro.getByText('Borrador', { exact: true })).toHaveCount(0)
  expect(errores).toEqual([])
})

// CRM P4 · CC y CCO al contestar (como Gmail): una dirección mala lo dice y no deja enviar; con una buena, el envío
// espera su «Deshacer» y, deshecho, vuelven el texto y la copia. No se manda nada. Al acabar, sin borrador.
test('CC al contestar: la dirección mala se dice y deshacer devuelve el texto y la copia', async ({ page }) => {
  test.setTimeout(90_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm?bandeja=abiertas')
  const cuatro = page.getByRole('region', { name: 'Conversaciones' }).last().locator('.bdj-fila').filter({ hasText: 'Borrador Inventado Cuatro' })
  await expect(cuatro).toBeVisible({ timeout: 30_000 })
  await cuatro.click()

  await page.getByRole('button', { name: 'Cc', exact: true }).click()
  const cc = page.getByRole('textbox', { name: 'Con copia (Cc)' })
  await cc.fill('socio@ejemplo.invalid, no-es-correo')
  await expect(page.getByRole('alert')).toContainText('En CC, «no-es-correo» no es una dirección de correo.')
  const caja = page.getByRole('textbox', { name: 'Tu respuesta' })
  await caja.fill(`Te pongo en copia a tu socio. Prueba ${Date.now()}`)
  await expect(page.getByRole('button', { name: /^Enviar/ }).first()).toBeDisabled()

  await cc.fill('Socio@Ejemplo.invalid')
  await page.getByRole('button', { name: /^Enviar/ }).first().click()
  await expect(page.getByRole('status', { name: 'Envío pendiente' })).toContainText('Se envía a Borrador Inventado Cuatro en')
  await page.keyboard.press('z')
  await expect(page.locator('.bdj-tostada')).toContainText('Envío deshecho')
  await expect(page.getByRole('textbox', { name: 'Tu respuesta' })).toHaveValue(/Te pongo en copia a tu socio/)
  await expect(page.getByRole('textbox', { name: 'Con copia (Cc)' })).toHaveValue('Socio@Ejemplo.invalid')

  // Limpieza: sin texto ni copia, no queda borrador.
  await page.getByRole('textbox', { name: 'Tu respuesta' }).fill('')
  await page.getByRole('textbox', { name: 'Con copia (Cc)' }).fill('')
  await expect(cuatro.getByText('Borrador', { exact: true })).toHaveCount(0)
  expect(errores).toEqual([])
})
