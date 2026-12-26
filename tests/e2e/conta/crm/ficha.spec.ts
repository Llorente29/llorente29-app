// tests/e2e/conta/crm/ficha.spec.ts
//
// CRM23 · La ficha 360 del cliente (/conta/crm/clientes/:cliente) contra staging, como la cuenta A, en ordenador y en
// móvil. Staging no copia ningún Bitrix24 y puede no tener estados calculados, así que se prueban los dos caminos:
//   · un cliente que no es de la cuenta dice que no está (nunca una pantalla en blanco);
//   · si la lista tiene alguno, su nombre abre la ficha con sus cifras, su línea de tiempo, «Lo que paga» y lo que está
//     por llegar marcado como «Próximamente».
// CRM24 · Escribir en la ficha: en un cliente fijo de la semilla C03 de la cuenta A (Catering Eventos Norte), se apunta
// una nota, sale en la línea de tiempo con su confirmación, se fija arriba, se suelta y se borra.
// Deja la captura en el artefacto del run (docs/conta/capturas/crm, sin commitear).
import { test, expect } from '@playwright/test'
import { CUENTA_A, enCarril, entrarComo } from '../sesion'

test('la ficha 360 del cliente: abre desde la lista y no inventa', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)

  // Un cliente que no existe en la cuenta: lo dice.
  await page.goto('/conta/crm/clientes/00000000-0000-0000-0000-00000000abcd')
  await expect(page.getByText('Este cliente no está en esta cuenta')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('link', { name: 'Clientes' }).first()).toBeVisible()

  // Desde la lista: el primer cliente, si hay.
  await page.goto('/conta/crm/clientes')
  await expect(page.getByRole('tab', { name: /^Todos \d/ })).toBeVisible({ timeout: 30_000 })
  await page.getByRole('tab', { name: /^Todos \d/ }).click()
  const nombres = page.locator('a.cl-a-ficha')
  if (await nombres.count() === 0) {
    test.info().annotations.push({ type: 'aviso', description: 'Staging sin clientes calculados: solo se ha probado el cliente que no existe.' })
  } else {
    const nombre = (await nombres.first().textContent())?.trim() ?? ''
    await nombres.first().click()
    await expect(page.getByRole('heading', { name: nombre, level: 1 })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByLabel('Cifras del cliente')).toBeVisible()
    await expect(page.getByRole('tablist', { name: 'Qué ver en la línea de tiempo' })).toBeVisible()
    // Ficha v4: las secciones de hoy, recolocadas en pestañas (Actividad primero) y los datos en la columna izquierda.
    const pestanas = page.getByRole('tablist', { name: 'Pestañas de la ficha' })
    await expect(pestanas.getByRole('tab')).toHaveText([/^Actividad/, /^Contabilidad/, /^Obligaciones/, /^Cobros/, /^Trámites/, /^Documentos/, /^Más/])
    await expect(pestanas.getByRole('tab', { name: /^Actividad/ })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('region', { name: 'Datos del cliente', exact: true })).toBeVisible()
    // FD5: «Contratado» (Cuotas y trabajos sueltos, en «Más») y «Cobros y facturas» (en Cobros) en solo lectura, sin botones de cobro.
    await pestanas.getByRole('tab', { name: /^Cobros/ }).click()
    await expect(page.getByRole('region', { name: 'Cobrado por mes', exact: true })).toBeVisible()
    await pestanas.getByRole('tab', { name: /^Más/ }).click()
    await expect(page.getByRole('region', { name: 'Cuotas', exact: true })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Datos', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: /Enviar enlace|Cobro suelto|Cambiar forma/ })).toHaveCount(0)
    await pestanas.getByRole('tab', { name: /^Actividad/ }).click()
    await page.screenshot({ path: `docs/conta/capturas/crm/ficha-${info.project.name}.png`, fullPage: true })
    // FD6 / v4: la derecha con Siguiente paso, el Resumen plegado y Contratado; quién lo lleva y Bitrix24 (solo lectura), en «Más».
    const lado = page.getByLabel('Tareas, resumen y contratado')
    await expect(lado.getByRole('region', { name: 'Tareas' })).toBeVisible()
    await expect(lado.getByRole('region', { name: 'Contratado' })).toBeVisible()
    await expect(lado.getByRole('button', { name: /^Resumen/ })).toHaveAttribute('aria-expanded', 'false')
    await expect(lado).not.toContainText(/llegan con|Próximamente/)
    await pestanas.getByRole('tab', { name: /^Más/ }).click()
    await expect(page.getByRole('region', { name: 'Quién lo lleva' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'En Bitrix24, solo lectura' })).toContainText('solo lectura')
    await pestanas.getByRole('tab', { name: /^Actividad/ }).click()
    // FD3: ninguna cifra con un «—» grande; si la banda está, «Por qué» abre el porqué y los botones de contacto salen solo con dato.
    // Revisión v4: «—» es «no se sabe», y entonces la cifra dice por qué en su tooltip.
    for (const c of await page.locator('.f4-cifra', { has: page.locator('dd', { hasText: /^—$/ }) }).all()) expect(((await c.getAttribute('title')) ?? '').length).toBeGreaterThan(5)
    // NC1: «Próximo cobro» abre la nota de cargo del mes (preparada, estimada o su porqué) en un panel a la derecha, con
    // la ficha detrás y en solo lectura; «Paga al mes», la última factura emitida. Escape y la X los cierran.
    const cifras = page.getByLabel('Cifras del cliente')
    await expect(cifras.getByRole('button', { name: /^Al mes/ })).not.toContainText('…', { timeout: 30_000 })
    await pestanas.getByRole('tab', { name: /^Cobros/ }).click()
    await page.getByRole('button', { name: /^Próximo cobro/ }).click()
    const nota = page.getByRole('dialog', { name: /^Nota de cargo/ })
    await expect(nota).toBeVisible()
    await expect(nota).not.toContainText('Leyendo la nota de cargo', { timeout: 30_000 })
    await expect(nota).toContainText(/Estimada|Nota emitida|Preparada|Sin cuota|De baja|Solo renta|Sin nota/)
    await expect(nota.getByRole('button', { name: /Preparar|Emitir|Cobrar|Enviar|Aprobar/ })).toHaveCount(0)
    await page.screenshot({ path: `docs/conta/capturas/crm/ficha-proximo-cobro-${info.project.name}.png` })
    await page.keyboard.press('Escape')
    await expect(nota).toHaveCount(0)
    await cifras.getByRole('button', { name: /^Al mes/ }).click()
    const factura = page.getByRole('dialog', { name: 'Última factura emitida' })
    await expect(factura).toBeVisible()
    await expect(factura).not.toContainText('Leyendo sus facturas', { timeout: 30_000 })
    await page.screenshot({ path: `docs/conta/capturas/crm/ficha-ultima-factura-${info.project.name}.png` })
    await factura.getByRole('button', { name: 'Cerrar el panel' }).click()
    await expect(factura).toHaveCount(0)
    // FD3 / v4: el estado único, al pulsarlo, dice por qué.
    await page.getByRole('button', { name: /^Estado: / }).click()
    const detalle = page.getByRole('region', { name: 'Detalle del estado' })
    await expect(detalle).toBeVisible()
    if (await detalle.locator('button', { hasText: 'Por qué' }).count()) {
      await detalle.getByRole('button', { name: 'Por qué' }).click()
      await expect(page.getByRole('region', { name: 'Por qué tiene este estado' })).toBeVisible()
    }
    // FD1 (piel común): cada sección dentro de su marco, y las mismas capturas en oscuro y en compacto (lista de comprobación §5).
    await pestanas.getByRole('tab', { name: /^Documentos/ }).click()
    await expect(page.getByRole('region', { name: 'Documentos', exact: true })).toBeVisible()
    await pestanas.getByRole('tab', { name: /^Obligaciones/ }).click()
    // FD12a/b: «Obligaciones»: la rejilla de modelos y periodos, o el vacío que lo dice; nunca un error. El ciclo escrito se
    // prueba en crm/obligaciones.spec.ts.
    const obl = page.getByRole('region', { name: 'Obligaciones', exact: true })
    await expect(obl).toBeVisible()
    await expect(obl).toContainText(/No hay modelos apuntados|Presenta \d{3}/, { timeout: 30_000 })
    await expect(obl.getByRole('alert')).toHaveCount(0)
    await pestanas.getByRole('tab', { name: /^Actividad/ }).click()
    await expect(page.getByRole('region', { name: 'Actividad', exact: true })).toBeVisible()
    const desborda = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
    if (desborda) test.info().annotations.push({ type: 'aviso', description: 'La ficha se sale en horizontal a este ancho (§5, móvil).' })
    // FD7: la Actividad con sus filtros (número en cada píldora, búsqueda y mes), en claro y en oscuro.
    const act = page.getByRole('region', { name: 'Actividad', exact: true })
    await expect(act.getByRole('tab', { name: /^Todo/ })).toBeVisible()
    await expect(act.getByRole('searchbox', { name: 'Buscar en la actividad' })).toBeVisible()
    await act.screenshot({ path: `docs/conta/capturas/crm/ficha-actividad-${info.project.name}.png` })
    await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'oscuro'))
    await page.screenshot({ path: `docs/conta/capturas/crm/ficha-oscuro-${info.project.name}.png`, fullPage: true })
    await act.screenshot({ path: `docs/conta/capturas/crm/ficha-actividad-oscuro-${info.project.name}.png` })
    await page.locator('.crm-piel').first().evaluate((el) => { el.setAttribute('data-tema', 'claro'); el.setAttribute('data-densidad', 'compacto') })
    await page.screenshot({ path: `docs/conta/capturas/crm/ficha-compacto-${info.project.name}.png`, fullPage: true })
    // FD4: «Ver como» deja siempre Datos y Actividad, se recuerda, y `?s=` abre la ficha posada en su sección.
    const indice = page.getByRole('tablist', { name: 'Pestañas de la ficha' })
    await page.getByRole('button', { name: /^Ver como/ }).click()
    await page.getByRole('menuitemradio', { name: 'Laboral' }).click()
    await expect(indice.getByRole('tab', { name: /^Actividad/ })).toBeVisible()
    await expect(indice.getByRole('tab', { name: /^Cobros/ })).toHaveClass(/f4-pestana-tenue/)
    await expect(page.getByRole('region', { name: 'Datos del cliente', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Ver como: Laboral' })).toBeVisible()
    const url = page.url().split('?')[0]
    await page.goto(`${url}?s=actividad`)
    await expect(indice.getByRole('tab', { name: /^Actividad/ })).toHaveAttribute('aria-selected', 'true', { timeout: 30_000 })
    await expect(page.getByRole('button', { name: 'Ver como: Laboral' })).toBeVisible()   // recordado al volver
    await page.getByRole('button', { name: /^Ver como/ }).click()
    await page.getByRole('menuitemradio', { name: 'Todo' }).click()
  }
  expect(errores).toEqual([])
})

test('escribir en la ficha: nota, fijarla y borrarla', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  page.on('dialog', (d) => void d.accept())
  await entrarComo(page, CUENTA_A.email)

  // El id de la semilla, en el carril de esta e2e (cada carril tiene sus propias cuentas y fichas).
  await page.goto(`/conta/crm/clientes/${enCarril('c0300000-0000-4000-8000-000000000011')}`)
  await expect(page.getByRole('heading', { name: 'Catering Eventos Norte', level: 1 })).toBeVisible({ timeout: 30_000 })
  // Ficha v4 · PR 2: el escritor está plegado en una línea; se abre al pulsarla (o con N).
  await page.getByRole('button', { name: /^Escribir una nota interna o un mensaje al cliente/ }).click()
  const escribir = page.getByRole('region', { name: 'Escribir', exact: true })
  await expect(escribir.getByRole('tab', { name: 'Nota' })).toHaveAttribute('aria-selected', 'true')

  // WhatsApp y correo llevan a la Bandeja: no fingen un envío.
  await escribir.getByRole('tab', { name: 'WhatsApp' }).click()
  await expect(escribir).toContainText('se envían desde Conversaciones')
  await escribir.getByRole('tab', { name: 'Nota' }).click()

  const texto = `Nota de prueba e2e ${info.project.name} ${Date.now()}`
  await escribir.getByLabel('Nota').fill(texto)
  await escribir.getByRole('button', { name: 'Guardar' }).click()
  await expect(escribir.getByRole('status')).toContainText('Nota guardada en la ficha de Catering Eventos Norte')
  const tiempo = page.getByRole('list', { name: 'Línea de tiempo' })
  const momento = tiempo.locator('li.fc-momento', { hasText: texto })
  await expect(momento).toBeVisible()

  await momento.getByRole('button', { name: 'Fijar arriba' }).click()
  const fijada = page.getByRole('list', { name: 'Nota fijada' })
  await expect(fijada).toContainText(texto)
  await expect(page.getByText('Nota fijada arriba de la línea de tiempo.')).toBeVisible()
  await page.screenshot({ path: `docs/conta/capturas/crm/ficha-escribir-${info.project.name}.png`, fullPage: true })
  // FD6 / v4: la columna derecha, en claro y en oscuro.
  const lado = page.getByLabel('Tareas, resumen y contratado')
  await lado.scrollIntoViewIfNeeded()
  await lado.screenshot({ path: `docs/conta/capturas/crm/ficha-lado-${info.project.name}.png` })
  await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'oscuro'))
  await lado.screenshot({ path: `docs/conta/capturas/crm/ficha-lado-oscuro-${info.project.name}.png` })
  await page.locator('.crm-piel').first().evaluate((el) => el.removeAttribute('data-tema'))

  await fijada.getByRole('button', { name: 'Soltar' }).click()
  await expect(fijada).toHaveCount(0)
  await tiempo.locator('li.fc-momento', { hasText: texto }).getByRole('button', { name: 'Borrar' }).click()
  await expect(page.getByText('Nota borrada de la ficha.')).toBeVisible()
  await expect(tiempo.locator('li.fc-momento', { hasText: texto })).toHaveCount(0)
  expect(errores).toEqual([])
})

// FD10 · «Quién lo lleva»: cinco áreas con cara; cambiar Laboral confirma con el nombre (regla 8) y «Deshacer» lo devuelve.
// En el cliente fijo de la semilla C03 de la cuenta A (administradora: puede cambiar). Staging no copia Bitrix24: sin propuestas.
test('quién lo lleva: cambiar el de laboral y deshacer', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  await page.goto(`/conta/crm/clientes/${enCarril('c0300000-0000-4000-8000-000000000011')}`)
  await expect(page.getByRole('heading', { name: 'Catering Eventos Norte', level: 1 })).toBeVisible({ timeout: 30_000 })
  // Ficha v4: «Quién lo lleva» se cambia en «Más» (en la cabecera quedan los avatares, que llevan aquí).
  await page.getByRole('tablist', { name: 'Pestañas de la ficha' }).getByRole('tab', { name: /^Más/ }).click()
  const quien = page.getByRole('region', { name: 'Quién lo lleva' })
  await quien.scrollIntoViewIfNeeded()
  for (const area of ['General', 'Fiscal', 'Contable', 'Laboral', 'Renta']) await expect(quien.locator('.rp-area', { hasText: area })).toBeVisible({ timeout: 30_000 })
  await expect(quien).not.toContainText(/llegan con|Próximamente/)
  await quien.getByRole('button', { name: 'Cambiar', exact: true }).click()
  await quien.getByRole('button', { name: 'Cambiar quién lleva Laboral' }).click()
  const opciones = page.getByRole('listbox', { name: 'Personas del equipo' })
  await expect(opciones.getByRole('option').first()).toBeVisible()
  const otra = opciones.locator('[role="option"][aria-selected="false"]').first()
  const nombre = ((await otra.locator('.rp-op-texto > span').first().textContent()) ?? '').trim()
  await otra.getByRole('button').click()
  const confirma = quien.getByRole('status')
  await expect(confirma).toContainText(`Laboral: ahora lo lleva ${nombre}`)
  await expect(quien.locator('.rp-fila[data-area="laboral"]')).toContainText(nombre)
  await quien.screenshot({ path: `docs/conta/capturas/crm/ficha-responsables-${info.project.name}.png` })
  await confirma.getByRole('button', { name: 'Deshacer' }).click()
  await expect(confirma).toContainText('Deshecho.')
  expect(errores).toEqual([])
})
