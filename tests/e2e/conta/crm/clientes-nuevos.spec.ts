// tests/e2e/conta/crm/clientes-nuevos.spec.ts
//
// EMB2 · La pestaña «Clientes nuevos» de Embudos (/conta/crm/embudos), contra staging, en ordenador y en móvil, como la
// administradora de la cuenta A: se llega desde el menú, se pone el tablero si aún no está, se crea un cliente, se le pone una
// tarea y una nota, se cambia su importe, se pasa de paso y se deshace, se ve en las cuatro vistas y se quita. Cada botón dice
// lo que ha hecho (regla 8) y lo guardado sigue ahí al volver. Datos inventados (T11). No se manda nada a nadie.
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('clientes nuevos: crear, apuntar, pasar de paso, verlo en las cuatro vistas y quitar', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  const nombre = `Panadería Inventada ${info.project.name} ${Date.now()}`
  // Lo que dice cada botón. Por su clase: la banda «NO ES PRODUCCIÓN» de staging también es un «status».
  const aviso = page.locator('.tar-tostada')

  await page.goto('/conta/crm/hoy')
  await page.getByRole('navigation', { name: /^Menú del? / }).getByRole('link', { name: 'Embudos' }).click({ force: true, timeout: 30_000 })
  await expect(page.getByRole('heading', { name: 'Embudos', level: 1 })).toBeVisible({ timeout: 30_000 })
  await page.getByRole('tab', { name: /^Clientes nuevos/ }).click()

  const nuevo = page.getByRole('button', { name: 'Nuevo cliente' })
  const poner = page.getByRole('button', { name: 'Poner el tablero de Sumied' })
  await expect(nuevo.or(poner)).toBeVisible({ timeout: 30_000 })
  if (await poner.isVisible()) {
    await poner.click()
    await expect(aviso).toContainText('Tablero puesto')
  }

  // Crear: sin nombre no se crea; al crearlo se abre su ficha, lista para poner qué toca hacer.
  await nuevo.click()
  const alta = page.getByRole('dialog', { name: 'Nuevo cliente' })
  await alta.getByRole('button', { name: 'Crear cliente' }).click()
  await expect(alta.getByRole('alert')).toContainText('Escribe su nombre')
  await alta.getByRole('textbox', { name: 'Nombre' }).fill(nombre)
  await alta.getByRole('textbox', { name: 'Importe, en euros' }).fill('1.200')
  await alta.getByRole('button', { name: 'Crear cliente' }).click()
  await expect(aviso).toContainText(`${nombre} está en «Nuevos».`)
  await expect(page.getByRole('heading', { name: nombre, level: 1 })).toBeVisible({ timeout: 30_000 })
  await page.getByRole('textbox', { name: 'Tarea', exact: true }).fill('Llamar para saber qué necesita mañana')
  await page.getByRole('button', { name: 'Crear tarea' }).click()
  await expect(aviso).toContainText('Tarea creada para ti: «Llamar para saber qué necesita», mañana.')
  const porHacer = page.locator('.cln-hacer', { hasText: 'Llamar para saber qué necesita' })
  await expect(porHacer).toBeVisible()

  // Una nota y otro importe: los dos quedan en el historial.
  const historial = page.locator('.cln-hist')
  await page.getByRole('button', { name: 'Nota', exact: true }).click()
  await page.getByRole('textbox', { name: 'Nota', exact: true }).fill('Quiere empezar en enero')
  await page.getByRole('button', { name: 'Guardar nota' }).click()
  await expect(historial).toContainText('Quiere empezar en enero')
  await page.getByRole('textbox', { name: 'Importe' }).fill('1.500')
  await page.getByRole('textbox', { name: 'Importe' }).press('Enter')
  await expect(historial).toContainText('Importe: 1.500 €')

  // Pasar de paso y deshacer.
  const pasos = page.getByRole('group', { name: 'Paso', exact: true })
  await pasos.getByRole('button', { name: 'En conversación' }).click()
  await expect(aviso).toContainText(`${nombre} está ahora en «En conversación».`)
  await aviso.getByRole('button', { name: 'Deshacer' }).click()
  await expect(aviso).toContainText('vuelve a «Nuevos».')
  await expect(pasos.locator('[aria-current=step]')).toHaveText('Nuevos')
  await page.screenshot({ path: `docs/conta/capturas/crm/clientes-nuevos-ficha-${info.project.name}.png` })

  // Al volver a entrar sigue todo, y se ve en las cuatro vistas.
  const ficha = new URL(page.url()).searchParams.get('ficha')
  await page.goto(`/conta/crm/embudos?ficha=${ficha}`)
  await expect(historial).toContainText('Quiere empezar en enero', { timeout: 30_000 })
  await page.getByRole('button', { name: 'Volver al embudo' }).click()
  await page.getByRole('searchbox', { name: 'Buscar en Clientes nuevos' }).fill(nombre)
  await expect(page.locator('[data-columna=nuevos] .cln-tj')).toContainText('1.500 €')
  await page.screenshot({ path: `docs/conta/capturas/crm/clientes-nuevos-${info.project.name}.png`, fullPage: true })
  const vistas = page.getByRole('group', { name: 'Cómo verlo' })
  await vistas.getByRole('button', { name: 'Actividades' }).click()
  await expect(page.locator('[data-columna=manana] .cln-tj')).toContainText(nombre)
  await vistas.getByRole('button', { name: 'Lista' }).click()
  await expect(page.getByRole('table', { name: 'Lista de Clientes nuevos' }).getByRole('row')).toHaveCount(2)
  await vistas.getByRole('button', { name: 'Tablero' }).click()

  // Quitarlo.
  await page.locator('.cln-tj').getByRole('button', { name: nombre, exact: true }).click()
  await porHacer.getByRole('button', { name: /como hecha$/ }).click()
  await expect(aviso).toContainText('Hecho: «Llamar para saber qué necesita».')
  await page.getByRole('button', { name: 'Quitar del tablero' }).click()
  await page.getByRole('button', { name: 'Sí, quitarlo' }).click()
  await expect(aviso).toContainText('se ha quitado del tablero')
  await expect(page.getByRole('searchbox', { name: 'Buscar en Clientes nuevos' })).toBeVisible()
  expect(errores).toEqual([])
})
