// tests/e2e/conta/crm/equipo.spec.ts
//
// CRM08 · «Equipo» (/conta/crm/equipo) contra staging, en ordenador y en móvil, como la cuenta A: sale la frase con
// los números, al menos una tarjeta con su cara (foto o iniciales), la búsqueda filtra y dice cuando nadie encaja, y la
// página no da errores. CRM10: al pulsar una persona se abre su ficha completa. Staging no copia ningún Bitrix24: las personas son las de Sumied, con sus iniciales.
// CRM16 · Y la pestaña «Departamentos» (segunda prueba); desde el CRMORG3, dentro de Organigrama › Equipos.
// CRM17 · Y la pestaña «Roles» (tercera): crear un rol propio, cambiar lo que ve, deshacerlo y quitarlo.
// Deja la captura en el artefacto del run (docs/conta/capturas/crm, sin commitear).
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('el equipo con cara, buscar y nadie escondido', async ({ page }, info) => {
  test.setTimeout(90_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm/equipo')
  await expect(page.getByRole('heading', { name: 'Personas del despacho', level: 1 })).toBeVisible({ timeout: 30_000 })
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
  // Otros correos: se añade, sale escrito y se quita (correo inventado, distinto en cada vuelta).
  const otro = `e2e-${info.project.name}-${Date.now() % 100000}@ejemplo.test`
  await ficha.getByRole('button', { name: 'Añadir correo' }).click()
  await ficha.getByRole('textbox', { name: 'Otro correo' }).fill(otro)
  await ficha.getByRole('button', { name: 'Guardar' }).click()
  await expect(ficha.getByRole('status')).toContainText(`Añadido ${otro}.`)
  await ficha.getByRole('button', { name: `Quitar ${otro}` }).click()
  await expect(ficha.getByRole('status')).toContainText(`Quitado ${otro}.`)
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
  // CRMORG3 (D1) · Los departamentos viven ahora en Organigrama › Equipos; la dirección vieja lleva allí.
  await page.goto('/conta/crm/equipo?pestana=departamentos')
  await expect(page.getByRole('tab', { name: /Organigrama/ })).toHaveAttribute('aria-selected', 'true', { timeout: 30_000 })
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

test('roles: crear uno propio, cambiar lo que ve, deshacer y quitar', async ({ page }, info) => {
  test.setTimeout(90_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm/equipo?pestana=roles')
  await expect(page.getByRole('tab', { name: /Roles/ })).toHaveAttribute('aria-selected', 'true', { timeout: 30_000 })
  const lista = page.getByRole('listbox', { name: 'Elige un rol' })
  await expect(lista.getByRole('button', { name: /^Técnico/ })).toBeVisible({ timeout: 30_000 })
  for (const n of ['Administrador', 'Responsable de departamento', 'Comercial', 'Técnico', 'Solo lectura']) {
    await expect(lista.getByRole('button', { name: new RegExp(`^${n}`) })).toBeVisible()
  }
  const aviso = page.locator('.eq-hecho')

  // El Administrador no se cambia.
  await lista.getByRole('button', { name: /^Administrador/ }).click()
  await expect(page.getByText('El Administrador no se cambia', { exact: false })).toBeVisible()
  await expect(page.getByRole('switch', { name: /Cambiar ajustes/ })).toBeDisabled()

  const nombre = `Rol e2e ${info.project.name} ${Date.now() % 100000}`
  await page.getByRole('button', { name: 'Nuevo rol' }).click()
  await page.getByRole('textbox', { name: 'Nombre del rol nuevo' }).fill(nombre)
  await page.getByRole('combobox', { name: 'Parte de' }).selectOption({ label: 'Técnico' })
  await page.getByRole('button', { name: 'Crear rol' }).click()
  await expect(aviso).toContainText(`Rol «${nombre}» creado.`)
  const detalle = page.getByRole('region', { name: `Rol ${nombre}` })
  await expect(detalle).toBeVisible()
  const fichas = detalle.getByRole('radiogroup', { name: 'Qué ve de fichas' })
  await expect(fichas.getByRole('radio', { name: 'Lo suyo' })).toBeChecked()

  await fichas.getByText('Su departamento', { exact: true }).click()
  await detalle.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(aviso).toContainText(`«${nombre}» guardado`)
  await expect(fichas.getByRole('radio', { name: 'Su departamento' })).toBeChecked()
  await page.screenshot({ path: `docs/conta/capturas/crm/equipo-roles-${info.project.name}.png`, fullPage: true })
  // FIX-RL (14/12): las clases de la pestaña son «eq-rl…» (antes «rl…», que rompía la tabla de
  // «Recibos y cobros»). A 1366 y a 1920, la lista a la izquierda y el rol elegido a su derecha.
  if (info.project.name === 'ordenador') {
    for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
      await page.setViewportSize({ width: ancho, height: alto })
      const l = (await page.locator('.eq-rl-lista').boundingBox())!
      const d = (await detalle.boundingBox())!
      expect(d.x, `a ${ancho}: el rol elegido, a la derecha de la lista`).toBeGreaterThanOrEqual(l.x + l.width)
      expect(Math.abs(d.y - l.y), `a ${ancho}: los dos arriba, a la misma altura`).toBeLessThan(2)
      await page.screenshot({ path: `docs/conta/capturas/crm/equipo-roles-${ancho}.png`, fullPage: true })
    }
    await page.setViewportSize({ width: 1440, height: 900 })
  }

  await aviso.getByRole('button', { name: 'Deshacer' }).click()
  await expect(aviso).toContainText('Deshecho.')
  await expect(fichas.getByRole('radio', { name: 'Lo suyo' })).toBeChecked()

  await detalle.getByRole('button', { name: 'Quitar rol' }).click()
  await expect(detalle.getByText('Nadie lo tiene: se quita sin más.')).toBeVisible()
  await detalle.getByRole('button', { name: `Quitar «${nombre}»` }).click()
  await expect(aviso).toContainText(`Rol «${nombre}» quitado.`)
  await expect(lista.getByRole('button', { name: new RegExp(`^${nombre}`) })).toHaveCount(0)

  expect(errores).toEqual([])
})
