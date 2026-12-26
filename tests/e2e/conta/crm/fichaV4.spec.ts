// tests/e2e/conta/crm/fichaV4.spec.ts
//
// Ficha v4 · C v4.2, PR 1 (esqueleto), contra staging, como la cuenta A, con los clientes de la semilla
// supabase/seeds/conta/seed_ficha_v4_staging.sql (inventados): «Talleres Ejemplo del Norte, S.L.», lleno, y «Suspensiones
// Inventadas, S.L.», suspendido por impago.
//   · el menú del CRM: carril de 56 px que se despliega POR ENCIMA al pasar el ratón y «Dejar el menú abierto», recordado;
//   · las medidas (requisitos de la obra 1 y 2): de la lista a la ficha (precargada al pasar el ratón), un enlace directo sin
//     nada precargado (como desde la Bandeja o Tareas), y J y K; que J/K no saltan escribiendo y que sin lista lo dicen;
//   · las cifras: «Debe» del suspendido sale de la misma fuente que la banda, y lo vencido de «Plazo» se ve;
//   · las tareas, a la derecha a 1366 px y debajo en tableta («Tareas (N)» lleva a ellas), copiar el NIF y los accesos sin dato;
//   · las capturas de la comparación con la maqueta: 1440 claro y oscuro, 1366 (y tableta), móvil y suspendido.
// Las medidas salen en el registro («── Medida: … ──») y en las anotaciones del informe.
import { test, expect, type Page } from '@playwright/test'
import { CUENTA_A, enCarril, entrarComo } from '../sesion'

const LLENO_NOMBRE = 'Talleres Ejemplo del Norte, S.L.'
const SUSP_NOMBRE = 'Suspensiones Inventadas, S.L.'
const SIN_LISTA = enCarril('fd900000-0000-4000-8000-000000000001')   // Avisos Inventados FD9 SL: no está en la lista de Clientes
const SIN_LISTA_NOMBRE = 'Avisos Inventados FD9 SL'
const CAPTURAS = 'docs/conta/capturas/crm/ficha-v4'

async function medida(page: Page, nombre: string): Promise<number | null> {
  return page.evaluate((n) => {
    const m = performance.getEntriesByName(n, 'measure')
    return m.length ? Math.round(m[m.length - 1].duration) : null
  }, nombre)
}
/** Deja el menú como de serie (plegado) para esta persona, y recarga. */
async function borrarMenuFijo(page: Page) {
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('sumied.crm.menuFijo')) localStorage.removeItem(k) })
  await page.reload()
  await expect(page.locator('.crm-marco')).toBeVisible({ timeout: 45_000 })
}
/** PR 2 · Ninguna cifra de la cabecera sale cortada (una línea corta; lo secundario, en el tooltip). */
async function cifrasEnteras(page: Page) {
  const cortadas = await page.locator('.f4-cifra dd').evaluateAll((ds) => ds.filter((d) => d.scrollWidth > d.clientWidth + 1).map((d) => d.textContent))
  expect(cortadas).toEqual([])
}
const apuntar = (que: string, ms: number | null) => {
  console.log(`── Medida: ${que} = ${ms ?? 'sin medida'} ms ──`)
  test.info().annotations.push({ type: 'medida', description: `${que}: ${ms ?? 'sin medida'} ms` })
}
/**
 * De la lista de Clientes a la ficha de un cliente: pasa el ratón (la precarga) y pulsa. Entra por «Activos», la pestaña de
 * serie, donde están los dos de la semilla (así J/K tienen vecino); si no está ahí, lo busca por su nombre.
 */
async function desdeLaLista(page: Page, nombre: string) {
  await page.goto('/conta/crm/clientes')
  await expect(page.getByRole('tab', { name: /^Activos \d/ })).toHaveAttribute('aria-selected', 'true', { timeout: 45_000 })
  const enlace = page.locator('a.cl-a-ficha', { hasText: nombre })
  await expect(page.locator('a.cl-a-ficha, .crm-vacio').first()).toBeVisible({ timeout: 30_000 })
  if (!(await enlace.count())) await page.getByRole('textbox', { name: 'Buscar clientes' }).fill(nombre)
  await expect(enlace).toBeVisible({ timeout: 30_000 })
  await enlace.hover()
  await page.waitForTimeout(2_000)   // lo que tarda una persona en ir del nombre al clic: la precarga ya ha vuelto
  await page.evaluate(() => performance.clearMeasures('ficha-abierta'))
  await enlace.click()
  await expect(page.getByRole('heading', { name: nombre, level: 1 })).toBeVisible({ timeout: 30_000 })
}

test('ficha v4: menú replegable, medidas de abrir y de J/K, atajos que no saltan escribiendo', async ({ page }, info) => {
  test.skip(info.project.name !== 'ordenador', 'Es de ordenador: el móvil sale en las capturas')
  test.setTimeout(180_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)

  // ── El menú del CRM: plegado en 56 px; al pasar el ratón, 216 px por encima del contenido, sin moverlo ──
  await page.goto('/conta/crm/clientes')
  await expect(page.getByRole('tab', { name: /^Todos \d/ })).toBeVisible({ timeout: 30_000 })
  await borrarMenuFijo(page)
  const menu = page.getByRole('navigation', { name: /^Menú del? / })
  const principal = page.locator('.crm-principal')
  await expect(page.locator('.crm-marco')).toHaveAttribute('data-menu', 'carril')
  expect(Math.round((await menu.boundingBox())!.width)).toBe(56)
  const xAntes = (await principal.boundingBox())!.x
  await menu.getByRole('link', { name: 'Clientes' }).hover()
  await expect.poll(async () => Math.round((await menu.boundingBox())!.width)).toBe(216)
  expect((await principal.boundingBox())!.x).toBe(xAntes)   // por encima: el contenido no se mueve
  await expect(menu.getByRole('link', { name: 'Clientes' })).toHaveAttribute('title', 'Clientes')
  await page.screenshot({ path: `${CAPTURAS}/menu-desplegado.png` })
  await menu.getByRole('button', { name: 'Dejar el menú abierto' }).click()
  await expect(page.locator('.crm-marco')).toHaveAttribute('data-menu', 'fijo')
  await page.mouse.move(900, 500)
  await page.reload()
  await expect(page.locator('.crm-marco')).toHaveAttribute('data-menu', 'fijo', { timeout: 30_000 })   // recordado
  expect(Math.round((await menu.boundingBox())!.width)).toBe(216)
  await menu.getByRole('button', { name: 'Plegar el menú' }).click()
  await expect(page.locator('.crm-marco')).toHaveAttribute('data-menu', 'carril')
  await page.mouse.move(900, 500)

  // ── De la lista a la ficha (precargada al pasar el ratón), hasta la cabecera, «Necesita atención» y Actividad pintadas ──
  await desdeLaLista(page, LLENO_NOMBRE)
  await expect(page.getByRole('tablist', { name: 'Qué ver en la línea de tiempo' })).toBeVisible({ timeout: 30_000 })
  await expect.poll(() => medida(page, 'ficha-abierta'), { timeout: 15_000 }).not.toBeNull()
  apuntar('de la lista a la ficha, precargada al pasar el ratón', await medida(page, 'ficha-abierta'))
  await expect(page.getByRole('heading', { name: 'Necesita atención' })).toBeVisible()

  // «↑ ↓ N de M»: dónde estás en la lista de la que vienes.
  const barra = page.getByRole('toolbar', { name: 'Barra de la ficha' })
  await expect(barra).toContainText(/\d+ de \d+/)
  const antes = (await barra.locator('.f4-posicion').textContent())?.trim() ?? ''

  // ── J y K: el vecino, sin recargar (precargado mientras se miraba este) ──
  await page.waitForTimeout(2_000)
  await page.evaluate(() => { (window as unknown as { __sinRecargar: boolean }).__sinRecargar = true; performance.clearMeasures('ficha-abierta') })
  const haySiguiente = await barra.getByRole('button', { name: 'Cliente siguiente' }).isEnabled()
  await page.keyboard.press(haySiguiente ? 'j' : 'k')
  await expect(page.getByRole('heading', { name: LLENO_NOMBRE, level: 1 })).toHaveCount(0, { timeout: 10_000 })
  await expect(barra.locator('.f4-posicion')).not.toHaveText(antes)
  expect(await page.evaluate(() => (window as unknown as { __sinRecargar?: boolean }).__sinRecargar)).toBe(true)
  await expect.poll(() => medida(page, 'ficha-abierta'), { timeout: 10_000 }).not.toBeNull()
  apuntar(haySiguiente ? 'J (cliente siguiente)' : 'K (cliente anterior)', await medida(page, 'ficha-abierta'))
  await page.waitForTimeout(1_000)
  await page.evaluate(() => performance.clearMeasures('ficha-abierta'))
  await page.keyboard.press(haySiguiente ? 'k' : 'j')
  await expect(page.getByRole('heading', { name: LLENO_NOMBRE, level: 1 })).toBeVisible({ timeout: 10_000 })
  await expect.poll(() => medida(page, 'ficha-abierta'), { timeout: 10_000 }).not.toBeNull()
  apuntar(haySiguiente ? 'K (de vuelta)' : 'J (de vuelta)', await medida(page, 'ficha-abierta'))

  // ── Escribiendo en un campo, ninguna tecla es un atajo ──
  const buscar = page.getByRole('searchbox', { name: 'Buscar en la actividad' })
  await buscar.click()
  await buscar.pressSequentially('jk')
  await expect(buscar).toHaveValue('jk')
  await expect(page.getByRole('heading', { name: LLENO_NOMBRE, level: 1 })).toBeVisible()
  await buscar.fill('')

  // Ctrl K abre el buscador de siempre (la ficha ya no tiene otro); Esc lo cierra.
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('dialog', { name: 'Buscar o hacer' })).toBeVisible()
  await page.keyboard.press('Escape')

  // ── Un enlace directo, sin nada precargado (Bandeja, Tareas, un aviso, un enlace compartido): sin recargar la app ──
  await page.evaluate((url) => {
    sessionStorage.removeItem('sumied.crm.fichaLista')
    performance.clearMeasures('ficha-abierta'); performance.clearMeasures('ficha-completa'); performance.mark('ficha-clic')
    history.pushState({}, '', url); window.dispatchEvent(new PopStateEvent('popstate'))
  }, `/conta/crm/clientes/${SIN_LISTA}`)
  await expect(page.getByRole('heading', { name: SIN_LISTA_NOMBRE, level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect.poll(() => medida(page, 'ficha-abierta'), { timeout: 15_000 }).not.toBeNull()
  apuntar('enlace directo, SIN precarga (cabecera, atención y actividad)', await medida(page, 'ficha-abierta'))
  await expect.poll(() => medida(page, 'ficha-completa'), { timeout: 15_000 }).not.toBeNull()
  apuntar('enlace directo, SIN precarga, hasta la actividad completa', await medida(page, 'ficha-completa'))
  // Sin teléfono ni correo (ni fiscales ni del CRM), los tres accesos salen apagados y dicen por qué.
  for (const a of ['WhatsApp', 'Correo', 'Llamar']) await expect(page.locator('.f4-acceso-sin', { hasText: a })).toHaveAttribute('title', /^No tiene/)
  expect(errores).toEqual([])
})

test('ficha v4: cifras, accesos, las tareas a 1366 y en tableta, copiar el NIF y las capturas frente a la maqueta', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'ordenador', 'Cambia el tamaño dentro de la prueba: una vez basta')
  test.setTimeout(240_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm/clientes')
  await expect(page.getByRole('tab', { name: /^Todos \d/ })).toBeVisible({ timeout: 45_000 })
  await borrarMenuFijo(page)

  // ── El cliente lleno, desde la lista (con su «N de M») ──
  await desdeLaLista(page, LLENO_NOMBRE)
  const cifras = page.getByLabel('Cifras del cliente')
  await expect(cifras.getByRole('button', { name: /^Próximo cobro/ })).not.toContainText('…', { timeout: 30_000 })
  await expect(cifras.getByRole('button', { name: /^(Próximo plazo|Fuera de plazo)/ })).toHaveAttribute('aria-label', /fuera de plazo/, { timeout: 30_000 })   // el 111 del 3T, en el tooltip (PR 2: una línea)
  await expect(page.getByRole('heading', { name: 'Necesita atención' })).toBeVisible()
  await expect(page.locator('.f4-personas')).toContainText('Administrador')
  await expect(page.getByRole('list', { name: 'Línea de tiempo' })).toContainText('Pide cita para revisar el trimestre', { timeout: 30_000 })
  await page.mouse.move(700, 450)
  await page.waitForTimeout(800)
  await page.screenshot({ path: `${CAPTURAS}/real-1440-claro.png` })
  await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'oscuro'))
  await page.waitForTimeout(400)   // las transiciones de color (0,12–0,16 s): la foto, ya en oscuro
  await page.screenshot({ path: `${CAPTURAS}/real-1440-oscuro.png` })
  // PR 2 · El mes de Actividad, con la piel oscura (salía en claro): su fondo, al registro (y se ve en la captura).
  const fondoMes = await page.locator('.f4-elegir .fc-vercomo-boton').first().evaluate((el) => getComputedStyle(el).backgroundColor)
  console.log(`── Medida: fondo del mes en oscuro = ${fondoMes} ──`)
  await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-densidad', 'compacto'))
  await page.screenshot({ path: `${CAPTURAS}/real-1440-oscuro-compacto.png` })
  await page.locator('.crm-piel').first().evaluate((el) => { el.setAttribute('data-tema', 'claro'); el.setAttribute('data-densidad', 'comodo') })

  // ── 1366: las tareas siguen a la derecha; en tableta van debajo y «Tareas (N)» lleva a ellas ──
  await page.setViewportSize({ width: 1366, height: 768 })
  const tareas = page.getByLabel('Tareas, resumen y contratado').getByRole('region', { name: 'Tareas' })
  await expect(tareas).toBeInViewport()
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${CAPTURAS}/real-1366-claro.png` })
  await page.setViewportSize({ width: 1024, height: 768 })
  await expect(tareas).not.toBeInViewport()
  await page.screenshot({ path: `${CAPTURAS}/real-1024-claro.png` })
  await page.getByRole('button', { name: /^Tareas \(\d+\)$/ }).click()
  await expect(tareas).toBeInViewport()
  await page.locator('.crm-principal').first().evaluate((el) => el.scrollTo(0, 0))

  // ── Móvil: cabecera compacta y, en la primera pantalla, «Necesita atención»; nada se sale a lo ancho ──
  // (Queda el foco en «Tareas (N)» y Chrome lo marca: al tocar con el dedo no sale; se quita antes de la foto.)
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(400)
  const caja = await page.getByRole('heading', { name: 'Necesita atención' }).boundingBox()
  test.info().annotations.push({ type: 'medida', description: `Móvil: «Necesita atención» empieza a ${Math.round(caja!.y)} px (pantalla de 844)` })
  expect(caja!.y).toBeLessThan(844)
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  test.info().annotations.push({ type: 'medida', description: `Móvil: ${sobra > 1 ? `se sale ${sobra} px a lo ancho` : 'nada se sale a lo ancho'}` })
  console.log(`── Medida: móvil, lo que se sale a lo ancho = ${Math.max(0, sobra)} px ──`)
  await page.screenshot({ path: `${CAPTURAS}/real-movil-claro.png` })
  await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'oscuro'))
  await page.waitForTimeout(400)   // las transiciones de color (0,12–0,16 s): la foto, ya en oscuro
  await page.screenshot({ path: `${CAPTURAS}/real-movil-oscuro.png` })
  await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'claro'))
  await page.setViewportSize({ width: 1440, height: 900 })

  // ── Copiar el NIF (después de las capturas: el aviso «NIF copiado» no sale en ellas) ──
  const copiar = page.locator('header.f4-cab').getByRole('button', { name: /^Copiar el NIF / })
  const nif = ((await copiar.getAttribute('aria-label')) ?? '').replace('Copiar el NIF ', '')
  await copiar.click()
  await expect(page.getByText(`NIF ${nif} copiado`)).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(nif)
  await page.getByRole('tab', { name: /^Datos y contrato/ }).click()
  await page.getByRole('region', { name: 'Datos del cliente' }).getByRole('button', { name: nif, exact: true }).click()
  await expect(page.getByText('NIF copiado', { exact: true })).toBeVisible()

  // ── El suspendido, con sus datos de semilla: la banda y «Debe» dicen lo mismo; sin contacto, los accesos apagados ──
  await desdeLaLista(page, SUSP_NOMBRE)
  await expect(page.getByRole('button', { name: 'Estado: Suspendido. Ver por qué' })).toBeVisible({ timeout: 45_000 })
  // La banda y «Debe» salen de la misma lectura (conta_clientes_suspendidos, que calcula la deuda de hoy): dicen lo mismo.
  const banda = page.getByRole('region', { name: /suspendido por impago/ })
  await expect(banda).toBeVisible()
  const enBanda = ((await banda.textContent()) ?? '').match(/debe ([\d.]+(?:,\d+)?)\s€/)
  const cifraDebe = ((await cifras.getByRole('button', { name: /^Debe/ }).locator('dd').first().textContent()) ?? '').trim()
  const aNumero = (t: string) => Number(t.replace(/[^\d,]/g, '').replace(',', '.'))
  expect(aNumero(cifraDebe)).toBe(enBanda ? aNumero(enBanda[1]) : 0)
  // Los accesos leen el teléfono y el correo de la misma fuente que «Datos» (regla 30): aquí, los fiscales.
  // D2 (19/12) · El teléfono va bajo «Ver los N datos» (a la vista, los seis de la maqueta).
  await page.getByRole('tab', { name: /^Datos y contrato/ }).click()
  const regionDatos = page.getByRole('region', { name: 'Datos del cliente' })
  const verDatos = regionDatos.getByRole('button', { name: /^Ver los \d+ datos$/ })
  if (await verDatos.count()) await verDatos.click()
  const telDatos = ((await regionDatos.getByRole('button', { name: /^600 / }).first().textContent()) ?? '').trim()
  await expect(page.locator('header.f4-cab a.f4-acceso', { hasText: 'Llamar' })).toHaveAttribute('href', `tel:${telDatos}`)
  await expect(page.locator('header.f4-cab .f4-acceso', { hasText: 'WhatsApp' })).toBeEnabled()
  await page.getByRole('tab', { name: /^Actividad/ }).first().click()
  await page.mouse.move(700, 450)
  await page.waitForTimeout(800)
  await page.screenshot({ path: `${CAPTURAS}/real-suspendido-1440-claro.png` })
  await cifrasEnteras(page)
  await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'oscuro'))
  await page.waitForTimeout(400)   // las transiciones de color (0,12–0,16 s): la foto, ya en oscuro
  await page.screenshot({ path: `${CAPTURAS}/real-suspendido-1440-oscuro.png` })
  await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'claro'))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${CAPTURAS}/real-suspendido-movil-claro.png` })

  // Sin lista de origen, J/K dicen por qué están apagados.
  await page.evaluate(() => sessionStorage.removeItem('sumied.crm.fichaLista'))
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.reload()
  await expect(page.getByRole('heading', { name: SUSP_NOMBRE, level: 1 })).toBeVisible({ timeout: 45_000 })
  await expect(page.locator('.f4-nav-caja').first()).toHaveAttribute('title', /Sin lista/)
  expect(errores).toEqual([])
})

// ── PR 2 · «Necesita atención» (regla a), posponer, Tareas, escritor plegado, filtros y cabecera mínima ──
test('ficha v4 · PR 2: plazo legal primero, posponer con motivo, escritor N/T, filtros y cabecera mínima', async ({ page }, info) => {
  test.skip(info.project.name !== 'ordenador', 'Cambia el tamaño dentro de la prueba: una vez basta')
  test.setTimeout(240_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  await page.setViewportSize({ width: 1440, height: 900 })
  await desdeLaLista(page, LLENO_NOMBRE)

  await cifrasEnteras(page)
  // El plazo legal vencido, el primero, urgente y protagonista (fondo tintado y el botón azul).
  const zona = page.getByRole('region', { name: 'Avisos' })
  const primero = zona.locator('li.fa-aviso').first()
  await expect(primero).toContainText(/El 111 del 3T está fuera de plazo desde hace \d+ días/, { timeout: 30_000 })
  await expect(primero).toHaveClass(/fa-protagonista/)
  await expect(primero.getByRole('button', { name: 'Abrir el 111' })).toHaveClass(/fa-principal/)
  await expect(page.locator('.f4-atencion-cab')).toContainText(/urgente/)

  // Posponer: 7 días como mucho para lo urgente, con motivo; sale de la cuenta, queda a la vista y se deshace.
  // La deuda entra en la cuenta cuando llega lo que paga («Debe» deja de ser «…»): se cuenta después.
  await expect(page.getByLabel('Cifras del cliente').getByRole('button', { name: /^Debe/ })).not.toContainText('…', { timeout: 30_000 })
  await page.waitForTimeout(500)
  const total = Number((await page.locator('.f4-atencion-cab .f4-cuenta').textContent())?.trim())
  await primero.getByRole('button', { name: /^Posponer el aviso: El 111/ }).click()
  const pos = primero.getByRole('group', { name: 'Posponer este aviso' })
  await expect(pos).toBeVisible()
  await page.screenshot({ path: `${CAPTURAS}/real-pr2-posponer.png` })
  await pos.getByRole('button', { name: 'Hasta una fecha…' }).click()
  await expect(pos.getByLabel('Hasta')).toHaveAttribute('max', /^\d{4}-\d{2}-\d{2}$/)
  await pos.getByRole('button', { name: 'Cancelar' }).click()
  await primero.getByRole('button', { name: /^Posponer el aviso: El 111/ }).click()
  await pos.getByRole('button', { name: '7 días' }).click()
  await pos.getByRole('button', { name: 'Posponer' }).click()
  await expect(pos.getByRole('alert')).toContainText('por qué')
  await pos.getByLabel('Por qué lo pospones').fill('Lo presenta su gestor anterior (prueba e2e)')
  await pos.getByRole('button', { name: 'Posponer' }).click()
  await expect(page.getByText(/^Pospuesto hasta el \d{2}\/\d{2} para todos/)).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.f4-atencion-cab .f4-cuenta')).toHaveText(String(total - 1), { timeout: 15_000 })
  await zona.getByRole('button', { name: '1 pospuesto' }).click()
  const pospuesto = zona.locator('li.fa-pospuesto')
  await expect(pospuesto).toContainText('«Lo presenta su gestor anterior (prueba e2e)»')
  await pospuesto.getByRole('button', { name: 'Volver a mostrar' }).click()
  await expect(page.getByText('El aviso vuelve a salir para todos.')).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.f4-atencion-cab .f4-cuenta')).toHaveText(String(total), { timeout: 15_000 })

  // Tareas: un solo bloque, «Abiertas» y, si las hay, «Sugeridas» (nunca repiten un aviso).
  await expect(page.getByRole('region', { name: 'Tareas' })).toContainText('Abiertas')

  // El escritor, plegado en una línea: N lo abre en Nota interna; Esc (vacío) lo pliega; T, en Tarea.
  const linea = page.getByRole('button', { name: /^Escribir una nota interna o un mensaje al cliente/ })
  await expect(linea).toBeVisible()
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('n')
  const escribir = page.getByRole('region', { name: 'Escribir', exact: true })
  await expect(escribir.getByLabel('Nota')).toBeFocused({ timeout: 5_000 })
  await expect(escribir).toContainText('Nota interna · solo la ve el despacho')
  await page.screenshot({ path: `${CAPTURAS}/real-pr2-escribir.png` })
  await escribir.getByRole('tab', { name: 'WhatsApp' }).click()
  await expect(escribir).toContainText(/Para:|No tiene teléfono/)
  await escribir.getByRole('tab', { name: 'Nota' }).click()
  await escribir.getByLabel('Nota').press('Escape')
  await expect(linea).toBeVisible()
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('t')
  await expect(escribir.getByRole('tab', { name: 'Tarea' })).toHaveAttribute('aria-selected', 'true')
  await escribir.getByLabel('Qué hay que hacer').press('Escape')

  // Los filtros de la actividad, como en la maqueta.
  const filtros = page.getByRole('tablist', { name: 'Qué ver en la línea de tiempo' })
  // D4 (19/12) · Un filtro a 0 no se enseña: está «Todo» y ninguna pastilla vacía.
  await expect(filtros.getByRole('tab', { name: /^Todo/ })).toBeVisible()
  await expect(filtros.locator('.fc-act-cero')).toHaveCount(0)

  // Cabecera mínima al bajar: avatar, nombre y estado encima de las pestañas.
  await page.locator('.crm-principal').first().evaluate((el) => el.scrollTo(0, 0))   // escribir pudo bajarla
  await expect(page.locator('.f4-mini')).toBeHidden()
  await page.mouse.wheel(0, 1600)
  await expect(page.locator('.f4-mini')).toBeVisible({ timeout: 5_000 })
  await expect(page.locator('.f4-mini')).toContainText(LLENO_NOMBRE)
  await page.screenshot({ path: `${CAPTURAS}/real-pr2-bajado.png` })
  // Hasta el final, de verdad: el lienzo y la derecha llegan abajo (la ficha crece con su contenido y no desborda su caja).
  await page.locator('.crm-principal').first().evaluate((el) => el.scrollTo(0, el.scrollHeight))
  await page.waitForTimeout(300)
  const desborda = await page.locator('.f4').first().evaluate((el) => el.scrollHeight - el.clientHeight)
  expect(desborda).toBeLessThanOrEqual(1)
  await page.screenshot({ path: `${CAPTURAS}/real-pr2-final-claro.png` })
  await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'oscuro'))
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${CAPTURAS}/real-pr2-final-oscuro.png` })
  await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'claro'))

  // «¿A quién escribes por WhatsApp?» cuando hay más de un teléfono (el de la ficha y los de sus personas de contacto).
  await page.mouse.wheel(0, -3000)
  const wa = page.locator('header.f4-cab .f4-acceso', { hasText: 'WhatsApp' }).first()
  if ((await wa.getAttribute('aria-haspopup')) === 'menu') {
    await wa.click()
    await expect(page.getByRole('menu', { name: '¿A quién escribes por WhatsApp?' })).toBeVisible()
    await page.screenshot({ path: `${CAPTURAS}/real-pr2-a-quien.png` })
    await page.keyboard.press('Escape')
  }
  expect(errores).toEqual([])
})
