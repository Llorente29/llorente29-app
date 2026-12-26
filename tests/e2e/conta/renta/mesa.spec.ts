// tests/e2e/conta/renta/mesa.spec.ts
//
// REN3 · La mesa de rentas (/conta/renta/declaraciones), contra staging, en ordenador y en móvil, como la administradora de la cuenta A: se abren
// dos rentas de una vez y se deshace, se vuelve a abrir una, se le apunta la familia, se le cambia el paso (y se deshace), se da por
// presentada con su importe y vuelve atrás; se ve en lista y se busca. Quien no lleva Renta no entra y se le dice cómo pedirlo.
// Cada botón dice lo que ha hecho (regla 8). Datos inventados (T11). Capturas en el artefacto.
import { test, expect } from '@playwright/test'
import { CUENTA_A, ENCARGADO_A, entrarComo, pedirSesion } from '../sesion'
import { clienteInventado } from './mesa-datos'

test('mesa de rentas: abrir, deshacer, familia, pasos y presentada', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const marca = `${info.project.name} ${Date.now()}`
  const uno = `Ana Inventada ${marca}`, dos = `Bruno Inventado ${marca}`
  const sesion = await pedirSesion(CUENTA_A.email)
  await clienteInventado(sesion, CUENTA_A.id, uno)
  await clienteInventado(sesion, CUENTA_A.id, dos)
  await entrarComo(page, CUENTA_A.email)
  const aviso = page.locator('.tar-tostada')

  // Las dos a la vez, y deshacer.
  await page.goto('/conta/renta/declaraciones?ano=2025')
  await expect(page.getByRole('heading', { name: 'Rentas de 2025', level: 1 })).toBeVisible({ timeout: 30_000 })
  const abrir = page.getByRole('dialog', { name: 'Abrir rentas de 2025' })
  await page.getByRole('button', { name: 'Abrir rentas' }).click()
  await abrir.getByRole('button', { name: 'Abrir renta', exact: true }).click()
  await expect(abrir.getByRole('alert')).toContainText('Marca al menos una persona.')
  await abrir.getByRole('searchbox').fill(marca)
  await abrir.getByRole('checkbox', { name: 'Marcar las 2 que salen' }).check()
  await page.screenshot({ path: `docs/conta/capturas/renta/mesa-abrir-${info.project.name}.png` })
  await abrir.getByRole('button', { name: 'Abrir 2 rentas' }).click()
  await expect(aviso).toContainText('Abiertas 2 rentas de 2025.')
  await aviso.getByRole('button', { name: 'Deshacer' }).click()
  await expect(aviso).toContainText('Las 2 rentas que habías abierto se han quitado.')

  // Solo una.
  await page.getByRole('button', { name: 'Abrir rentas' }).click()
  await abrir.getByRole('searchbox').fill(uno)
  await abrir.getByRole('checkbox', { name: new RegExp(uno) }).check()
  await abrir.getByRole('button', { name: 'Abrir renta', exact: true }).click()
  await expect(aviso).toContainText('Abierta 1 renta de 2025.')
  await page.getByRole('searchbox', { name: 'Buscar en Rentas de 2025' }).fill(marca)
  const tarjeta = page.getByRole('list', { name: 'Tablero de Rentas de 2025' }).getByRole('article')
  await expect(tarjeta).toHaveCount(1)
  await tarjeta.getByText(uno).click()

  // Su familia: la conjunta pide cónyuge o hijos.
  const panel = page.getByRole('region', { name: `${uno}, al lado` })
  await panel.getByRole('button', { name: 'Apuntar cónyuge e hijos' }).click()
  const familia = page.getByRole('dialog', { name: `La familia de ${uno}` })
  await familia.getByRole('combobox', { name: 'Cómo se presenta' }).selectOption('conjunta')
  await familia.getByRole('button', { name: 'Guardar la familia' }).click()
  await expect(familia.getByRole('alert')).toContainText('Para la conjunta hace falta el cónyuge o un hijo.')
  await familia.getByRole('button', { name: 'Cónyuge' }).click()
  await familia.getByRole('group', { name: 'Cónyuge' }).getByRole('textbox', { name: 'Nombre y apellidos' }).fill('Marta Inventada')
  await familia.getByRole('button', { name: 'Hijo' }).click()
  const hijo = familia.getByRole('group', { name: 'Hijo o descendiente' })
  await hijo.getByRole('textbox', { name: 'Nombre y apellidos' }).fill('Leo Inventado')
  await hijo.getByLabel('Fecha de nacimiento').fill('2015-05-04')
  await familia.getByRole('combobox', { name: /^Dónde vivía/ }).selectOption('madrid')
  await page.screenshot({ path: `docs/conta/capturas/renta/mesa-familia-${info.project.name}.png` })
  await familia.getByRole('button', { name: 'Guardar la familia' }).click()
  await expect(aviso).toContainText(`Guardada la familia de ${uno}: 3 personas, conjunta.`)
  await expect(panel).toContainText('Leo Inventado')
  await expect(panel).toContainText('10 años')

  // De paso en paso, y deshacer.
  await panel.getByRole('button', { name: 'Pasar a Papeles pedidos' }).click()
  await expect(aviso).toContainText(`${uno} está ahora en «Papeles pedidos».`)
  await expect(panel).toContainText('paso 2 de 5')
  await aviso.getByRole('button', { name: 'Deshacer' }).click()
  await expect(aviso).toContainText('vuelve a «Por pedir».')
  await expect(panel).toContainText('paso 1 de 5')
  await page.screenshot({ path: `docs/conta/capturas/renta/mesa-panel-${info.project.name}.png` })

  // REN6: adelante y atrás desde la tarjeta, sin «Deshacer».
  await panel.getByRole('button', { name: 'Pasar a Papeles pedidos' }).click()
  await expect(panel).toContainText('paso 2 de 5')
  await panel.getByRole('button', { name: 'Volver a Por pedir' }).click()
  await expect(panel).toContainText('paso 1 de 5')

  // Presentada: pide el día y lo que ha salido.
  await panel.getByRole('button', { name: 'Mover a Presentada' }).click()
  const presentada = page.getByRole('dialog', { name: `Dar por presentada la renta de ${uno}` })
  await presentada.getByRole('button', { name: 'Dar por presentada' }).click()
  await expect(presentada.getByRole('alert')).toContainText('Elige qué ha salido')
  await presentada.getByRole('combobox', { name: 'Ha salido' }).selectOption('devolver')
  await presentada.getByRole('textbox', { name: 'Importe, en euros' }).fill('1.312,40')
  // REN20: sin el visto bueno del cliente, con el motivo.
  await presentada.getByRole('button', { name: 'Dar por presentada' }).click()
  await expect(presentada.getByRole('alert')).toContainText('no la ha aprobado en su enlace')
  await presentada.getByRole('textbox', { name: 'Por qué va sin el visto bueno del cliente' }).fill('La aprobó por teléfono')
  await presentada.getByRole('button', { name: 'Dar por presentada' }).click()
  await expect(aviso).toContainText(`Renta de ${uno} presentada: a devolver 1.312,40 €.`)
  await expect(panel).toContainText('A devolver 1.312,40 €')
  await expect(panel).toContainText('Ya está presentada: la familia no se cambia.')

  // Lo guardado sigue ahí al volver con su dirección, también sin decir el año.
  const ficha = new URL(page.url()).searchParams.get('ficha')
  await page.goto(`/conta/renta?ficha=${ficha}`)
  await expect(panel).toContainText('A devolver 1.312,40 €', { timeout: 30_000 })
  await expect(page).toHaveURL(/ano=2025/)
  await panel.getByRole('button', { name: 'Mover a Por pedir' }).click()
  await expect(aviso).toContainText('está ahora en «Por pedir».')
  await expect(panel).not.toContainText('A devolver')
  await panel.getByRole('button', { name: 'Cerrar el panel' }).click()

  // En lista.
  await page.getByRole('button', { name: 'Lista' }).click()
  await page.getByRole('searchbox', { name: 'Buscar en Rentas de 2025' }).fill(marca)
  await expect(page.getByRole('table', { name: 'Lista de Rentas de 2025' }).getByRole('row', { name: new RegExp(uno) })).toContainText('Conjunta, cónyuge Marta Inventada, 1 hijo')
  await page.screenshot({ path: `docs/conta/capturas/renta/mesa-lista-${info.project.name}.png` })
  expect(errores).toEqual([])
})

test('quien no lleva Renta no entra, y se le dice cómo pedirlo', async ({ page }) => {
  await entrarComo(page, ENCARGADO_A.email)
  await page.goto('/conta/renta')
  await expect(page.getByText('No llevas Renta en este despacho')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'Abrir rentas' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Ver los ejemplos inventados' }).click()
  await expect(page.getByRole('note').filter({ hasText: 'Inventados, no se guardan' })).toBeVisible({ timeout: 30_000 })
})
