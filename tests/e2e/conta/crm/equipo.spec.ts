// tests/e2e/conta/crm/equipo.spec.ts
//
// CRM08 · «Equipo» (/conta/crm/equipo) contra staging, en ordenador y en móvil, como la cuenta A: sale la frase con
// los números, al menos una tarjeta con su cara (foto o iniciales), la búsqueda filtra y dice cuando nadie encaja, y la
// página no da errores. CRM10: al pulsar una persona se abre su ficha completa. Staging no copia ningún Bitrix24: las personas son las de Sumied, con sus iniciales.
// CRM16 · Y la pestaña «Departamentos» (segunda prueba).
// Deja la captura en el artefacto del run (docs/conta/capturas/crm, sin commitear).
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('el equipo con cara, buscar y nadie escondido', async ({ page }, info) => {
  test.setTimeout(90_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm/equipo')
  await expect(page.getByRole('heading', { name: 'Equipo', level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(/\d+ personas? en \d+ departamentos?; \d+ con acceso a Sumied y \d+ con foto\./)).toBeVisible({ timeout: 30_000 })

  const tarjetas = page.locator('.eq-tarjeta')
  await expect(tarjetas.first()).toBeVisible()
  await expect(tarjetas.first().locator('.eq-cara')).toBeVisible()
  await expect(page.getByText('Entra en Sumied').first()).toBeVisible()
  await page.screenshot({ path: `docs/conta/capturas/crm/equipo-${info.project.name}.png`, fullPage: true })

  // CRM10 · Al pulsar una persona se abre su ficha completa; Esc la cierra.
  await tarjetas.first().click()
  const ficha = page.getByRole('dialog', { name: /^Ficha de / })
  await expect(ficha).toBeVisible()
  await expect(ficha.getByRole('region', { name: 'Contacto' })).toBeVisible()
  await expect(ficha.getByRole('region', { name: 'En el despacho' })).toBeVisible()
  await page.screenshot({ path: `docs/conta/capturas/crm/equipo-ficha-${info.project.name}.png` })
  await page.keyboard.press('Escape')
  await expect(ficha).toBeHidden()

  const buscar = page.getByRole('textbox', { name: 'Buscar en el equipo' })
  await buscar.fill('zzzz-nadie-se-llama-asi')
  await expect(page.getByText('Nadie encaja con «zzzz-nadie-se-llama-asi»')).toBeVisible()
  await buscar.fill('')
  await expect(tarjetas.first()).toBeVisible()

  expect(errores).toEqual([])
})

// CRM16 · La pestaña «Departamentos» como administrador de la cuenta A: si aún no hay ninguno, empieza con la plantilla
// de asesoría; crea uno con nombre único, lo quita (vacío), lo deshace y lo vuelve a quitar. Cada paso dice en pantalla
// lo que ha pasado (regla 8). Staging no copia Bitrix24: no sale la columna de Bitrix24.
test('departamentos: empezar, crear, quitar y deshacer', async ({ page }, info) => {
  test.setTimeout(90_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm/equipo?pestana=departamentos')
  await expect(page.getByRole('tab', { name: /Departamentos/ })).toHaveAttribute('aria-selected', 'true', { timeout: 30_000 })
  const arbol = page.getByRole('region', { name: 'Departamentos del despacho' })
  await expect(arbol).toBeVisible({ timeout: 30_000 })
  const aviso = page.locator('.eq-hecho')

  const plantilla = arbol.getByRole('button', { name: /Usar los de una asesoría/ })
  const nuevo = arbol.getByRole('button', { name: 'Nuevo departamento' })
  await expect(plantilla.or(nuevo)).toBeVisible()
  if (await plantilla.isVisible()) {
    await plantilla.click()
    await expect(aviso).toContainText('8 departamentos creados')
  }
  await expect(page.getByRole('region', { name: 'Departamentos de Bitrix24' })).toHaveCount(0)

  const nombre = `Prueba e2e ${info.project.name} ${Date.now() % 100000}`
  await nuevo.click()
  await arbol.getByRole('textbox').fill(nombre)
  await arbol.getByRole('button', { name: 'Crear' }).click()
  await expect(aviso).toContainText(`Departamento «${nombre}» creado.`)
  // Por el botón de su nombre: el texto sale también en los «Mover a…» de las demás filas.
  const fila = arbol.getByRole('treeitem').filter({ has: page.getByRole('button', { name: nombre, exact: true }) })
  await expect(fila).toBeVisible()
  await page.screenshot({ path: `docs/conta/capturas/crm/equipo-departamentos-${info.project.name}.png`, fullPage: true })

  await fila.hover()
  await fila.getByRole('button', { name: `Quitar ${nombre}` }).click()
  await expect(fila.getByText(`«${nombre}» está vacío.`)).toBeVisible()
  await fila.getByRole('button', { name: 'Quitar departamento' }).click()
  await expect(aviso).toContainText(`Departamento «${nombre}» quitado.`)
  await expect(fila).toHaveCount(0)

  await aviso.getByRole('button', { name: 'Deshacer' }).click()
  await expect(aviso).toContainText(`Departamento «${nombre}» de vuelta.`)
  await expect(fila).toBeVisible()

  await fila.hover()
  await fila.getByRole('button', { name: `Quitar ${nombre}` }).click()
  await fila.getByRole('button', { name: 'Quitar departamento' }).click()
  await expect(aviso).toContainText('quitado')
  await expect(fila).toHaveCount(0)

  expect(errores).toEqual([])
})
