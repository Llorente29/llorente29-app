// tests/e2e/conta/crm/organigrama.spec.ts
//
// CRMORG3 · Equipo › Organigrama (/conta/crm/equipo?pestana=organigrama) y la ficha de persona
// (/conta/crm/equipo/persona/:id), contra staging, como la cuenta A (administradora).
//   1 · Con la base de verdad: la pestaña sustituye a «Departamentos» (la dirección vieja lleva a «Equipos», donde sigue
//       el árbol de departamentos), el árbol y la lista se pintan (o el vacío, si staging aún no tiene áreas), el
//       administrador pone a alguien en un área y lo deshace, se abre su ficha, y Ctrl K lleva al organigrama.
//   2 · Las capturas al lado de la maqueta, con el despacho inventado de la maqueta (organigrama-datos.ts): árbol y lista
//       a 1440 en claro y en oscuro, la ficha de persona, y las dos a 390. Las deja en el artefacto del run
//       (docs/conta/capturas/crm/organigrama, sin commitear).
import { test, expect, type Page } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { FICHA_CARLA, ID, ORGANIGRAMA, PERSONAS_EQUIPO } from './organigrama-datos'

const CAPTURAS = 'docs/conta/capturas/crm/organigrama'

test('organigrama con la base de verdad: pestaña, dirección vieja, área, ficha y Ctrl K', async ({ page }) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)

  // La dirección vieja de «Departamentos» abre el organigrama en «Equipos», con el árbol de departamentos de siempre.
  await page.goto('/conta/crm/equipo?pestana=departamentos')
  await expect(page.getByRole('tab', { name: /Organigrama/ })).toHaveAttribute('aria-selected', 'true', { timeout: 30_000 })
  await expect(page).toHaveURL(/pestana=organigrama&vista=equipos/)
  await expect(page.getByRole('region', { name: 'Departamentos del despacho' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('tab', { name: /Departamentos/ })).toHaveCount(0)

  // CRMORG3b · La pestaña abre el organigrama clásico: cajas de arriba abajo, con zoom (o el vacío que explica qué falta).
  await page.goto('/conta/crm/equipo?pestana=organigrama')
  const resumen = page.getByRole('region', { name: 'Resumen del organigrama' })
  await expect(resumen).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'Organigrama', exact: true })).toHaveAttribute('aria-pressed', 'true')
  // CRMORG5 · En la vista clásica sigue el botón de «Montar el organigrama» (y «Ajustes avanzados»).
  await expect(page.getByRole('link', { name: 'Montar el organigrama' }).last()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ajustes avanzados' })).toBeVisible()
  const clasico = page.locator('.orgc-marco')
  await expect(clasico.or(page.getByText('Aún no hay áreas en el organigrama'))).toBeVisible()
  if (await clasico.count() > 0) {
    await expect(clasico.locator('.orgc-raiz')).toBeVisible()
    const pct = clasico.locator('.orgc-pct')
    const antes = await pct.innerText()
    await clasico.getByRole('button', { name: 'Acercar' }).click()
    await expect(pct).not.toHaveText(antes)
    await clasico.getByRole('button', { name: 'Ajustar' }).click()
    await expect(pct).toHaveText(antes)
  }

  // El árbol por columnas, la otra vista.
  await page.getByRole('button', { name: 'Por áreas' }).click()
  await expect(page).toHaveURL(/vista=arbol/)
  await expect(resumen).toContainText(/\d+ en el organigrama/)
  const areas = page.locator('.org-rama')
  const vacio = page.getByText('Aún no hay áreas en el organigrama')
  await expect(areas.first().or(vacio)).toBeVisible()

  // El administrador pone a alguien en un área (si hay alguna) y lo deshace; cada paso lo dice en pantalla (regla 8).
  if (await areas.count() > 0) {
    const area = areas.first()
    const nombreArea = (await area.locator('h3').innerText()).trim()
    await area.getByRole('button', { name: 'Añadir persona' }).click()
    const hoja = page.getByRole('dialog', { name: `Añadir persona a ${nombreArea}` })
    await expect(hoja).toBeVisible()
    const anadir = hoja.getByRole('button', { name: `Añadir a ${nombreArea}` })
    // Solo con una persona con nombre: lo que haya sin nombre en la cuenta no es de esta prueba.
    const opciones = await anadir.count() > 0 ? (await hoja.getByRole('combobox').locator('option').allInnerTexts()).map((t) => t.trim()) : []
    const elegida = opciones.find((t) => !t.startsWith('Sin nombre'))
    if (elegida) {
      await hoja.getByRole('combobox').selectOption({ label: elegida })
      const persona = elegida.replace(' (sin usuario)', '').trim()
      await hoja.getByRole('radio', { name: /Apoyo/ }).check()
      await anadir.click()
      const aviso = page.locator('.eq-hecho')
      await expect(aviso).toContainText(`${persona} está en ${nombreArea} como apoyo.`)
      await aviso.getByRole('button', { name: 'Deshacer' }).click()
      await expect(aviso).toContainText(`${persona} ya no está en ${nombreArea}.`)
    } else {
      await hoja.getByRole('button', { name: 'Cerrar' }).click()
    }

    // La lista: una fila por persona y área; al pulsarla se abre su ficha.
    await page.getByRole('button', { name: 'Lista' }).click()
    await expect(page).toHaveURL(/vista=lista/)
    const fila = page.locator('.org-tabla tbody tr:not(.org-grupo)').first()
    await expect(fila).toBeVisible()
    await fila.click()
    await expect(page).toHaveURL(/\/conta\/crm\/equipo\/persona\/[0-9a-f-]{36}/)
    await expect(page.getByRole('region', { name: 'Carga' })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByRole('region', { name: 'Quién la cubre' })).toBeVisible()
    await page.getByRole('navigation', { name: 'Estás en' }).getByRole('link', { name: 'Organigrama' }).click()
    await expect(page.getByRole('tab', { name: /Organigrama/ })).toHaveAttribute('aria-selected', 'true', { timeout: 30_000 })
  }

  // Ctrl K: «organigrama» lleva a la pestaña (regla 50: la pantalla nace con su botón).
  // Con su botón, que espera a que Hoy esté pintada (un Ctrl K pulsado antes de cargar no llega a nadie).
  await page.goto('/conta/crm/hoy')
  await page.getByRole('button', { name: /^Buscar todo/ }).click()
  await page.keyboard.type('organigrama')
  await page.getByRole('option', { name: /Organigrama/ }).first().click()
  await expect(page).toHaveURL(/\/conta\/crm\/equipo\?pestana=organigrama$/)
  await expect(page.getByRole('tab', { name: /Organigrama/ })).toHaveAttribute('aria-selected', 'true', { timeout: 30_000 })
  // Ctrl K abre la vista clásica (la de por defecto).
  await expect(page.getByRole('button', { name: 'Organigrama', exact: true })).toHaveAttribute('aria-pressed', 'true')

  expect(errores).toEqual([])
})

/** Contesta a las dos lecturas del organigrama con el despacho inventado de la maqueta. */
async function conDatosDeLaMaqueta(page: Page) {
  await page.route('**/rest/v1/rpc/conta_crm_organigrama', (r) => r.fulfill({ json: ORGANIGRAMA }))
  await page.route('**/rest/v1/rpc/conta_crm_organigrama_persona', (r) => r.fulfill({ json: FICHA_CARLA }))
  // La pestaña «Personas» cuenta las mismas 15: las dos cifras, de la misma fuente (regla 30).
  await page.route('**/rest/v1/rpc/conta_crm_personas', (r) => r.fulfill({ json: PERSONAS_EQUIPO }))
}

async function claroYOscuro(page: Page, nombre: string) {
  await page.waitForTimeout(400)
  // La página del CRM tiene su propio scroll (.crm-principal): para la captura entera, la ventana se alarga hasta su alto.
  const ancho = page.viewportSize()!.width
  const alto = await page.locator('.crm-principal').first().evaluate((el) => el.scrollHeight).catch(() => 900)
  await page.setViewportSize({ width: ancho, height: Math.max(ancho === 390 ? 844 : 900, Math.min(alto + 40, 6000)) })
  await page.waitForTimeout(200)
  await page.screenshot({ path: `${CAPTURAS}/${nombre}-claro.png`, fullPage: true })
  await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'oscuro'))
  await page.waitForTimeout(200)
  await page.screenshot({ path: `${CAPTURAS}/${nombre}-oscuro.png`, fullPage: true })
  await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'claro'))
  await page.setViewportSize({ width: ancho, height: ancho === 390 ? 844 : 900 })
}

test('organigrama: capturas al lado de la maqueta (datos inventados)', async ({ page }, info) => {
  test.skip(info.project.name !== 'ordenador', 'las capturas a 390 se hacen aquí mismo, cambiando el tamaño')
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  await conDatosDeLaMaqueta(page)

  for (const ancho of [1440, 390]) {
    await page.setViewportSize({ width: ancho, height: ancho === 1440 ? 900 : 844 })
    // CRMORG3b · El organigrama clásico, la vista de por defecto.
    await page.goto('/conta/crm/equipo?pestana=organigrama')
    // A 1440, el lienzo; a 390, la pila por niveles (el lienzo queda escondido).
    await expect(page.locator(ancho === 390 ? '.orgc-pila' : '.orgc-marco').getByText('Bruno Prueba')).toBeVisible({ timeout: 30_000 })
    await claroYOscuro(page, `clasico-${ancho}`)
    if (ancho === 1440) {
      // Revisión del #1399 · Arrastrar el lienzo, y luego con el teclado: + cambia el zoom, 0 lo ajusta, Tab llega a una
      // caja e Intro abre su ficha (un arrastre anterior no se traga el Intro).
      const lienzo = page.locator('.orgc-hueco')
      const caja = await lienzo.boundingBox()
      await page.mouse.move(caja!.x + 20, caja!.y + caja!.height - 20)
      await page.mouse.down()
      await page.mouse.move(caja!.x + 140, caja!.y + caja!.height - 60, { steps: 6 })
      await page.mouse.up()
      const pct = page.locator('.orgc-pct')
      const antes = await pct.innerText()
      await lienzo.focus()
      await page.keyboard.press('+')
      await expect(pct).not.toHaveText(antes)
      await page.keyboard.press('0')
      await expect(pct).toHaveText(antes)
      await page.keyboard.press('Tab')
      await expect(page.locator('.orgc-marco button.orgc-jefe').first()).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(page).toHaveURL(new RegExp(`/conta/crm/equipo/persona/${ID.bruno}$`))
    }

    await page.goto('/conta/crm/equipo?pestana=organigrama&vista=arbol')
    await expect(page.getByRole('region', { name: 'Área Fiscal' })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('2 personas aún sin usuario')).toBeVisible()
    await expect(page.getByRole('tab', { name: /Personas/ })).toContainText('15')
    if (ancho === 390) {
      await page.getByRole('button', { name: /Carga media 85 %/ }).click()
      await page.getByRole('region', { name: 'Área Fiscal' }).getByRole('button', { name: /Fiscal/ }).click()
    } else {
      await expect(page.getByRole('region', { name: 'Resumen del organigrama' })).toContainText('85 %')
    }
    await claroYOscuro(page, `arbol-${ancho}`)

    await page.goto('/conta/crm/equipo?pestana=organigrama&vista=lista')
    // A 390 la columna «Función» se oculta (como en la maqueta): se espera a una persona de la lista.
    await expect(page.locator('.org-tabla').getByText('Carla Ficticia').first()).toBeVisible({ timeout: 30_000 })
    await claroYOscuro(page, `lista-${ancho}`)

    await page.goto(`/conta/crm/equipo/persona/${ID.carla}`)
    await expect(page.getByRole('heading', { name: 'Carla Ficticia', level: 1 })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('Le caben 12 clientes más de Fiscal')).toBeVisible()
    await claroYOscuro(page, `persona-${ancho}`)
  }
  expect(errores).toEqual([])
})
