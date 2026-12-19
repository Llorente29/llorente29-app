// tests/e2e/conta/crm/fichaV4.spec.ts
//
// Ficha v4 · C v4.2, PR 1 (esqueleto), contra staging, como la cuenta A:
//   · el menú del CRM: carril de 56 px que se despliega POR ENCIMA al pasar el ratón y «Dejar el menú abierto», recordado;
//   · de la lista a la ficha: la medida «ficha-abierta» (requisito de la obra 1: menos de 300 ms hasta la cabecera, «Necesita
//     atención» y la primera pantalla de Actividad), J y K (requisito 2: menos de 100 ms) y que no saltan escribiendo;
//   · copiar el NIF («NIF … copiado») y el panel lateral de la derecha a 1366 px («Tareas (N)», Esc lo cierra);
//   · las capturas de la comparación con la maqueta: 1440 claro y oscuro, 1366 (y su panel), móvil y suspendido. El cliente
//     suspendido es el de la semilla con la lectura de suspendidos sustituida por una inventada (staging no tiene ninguno).
// Las medidas salen en el registro («── Medida: … ──») y en las anotaciones del informe.
import { test, expect, type Page } from '@playwright/test'
import { CUENTA_A, enCarril, entrarComo } from '../sesion'

const CLIENTE = enCarril('c0300000-0000-4000-8000-000000000011')   // Catering Eventos Norte (semilla C03, inventada)
const OTRO = enCarril('fd900000-0000-4000-8000-000000000001')   // Avisos Inventados FD9 SL (semilla FD9, inventada)
const OTRO_NOMBRE = 'Avisos Inventados FD9 SL'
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
const apuntar = (que: string, ms: number | null) => {
  console.log(`── Medida: ${que} = ${ms ?? 'sin medida'} ms ──`)
  test.info().annotations.push({ type: 'medida', description: `${que}: ${ms ?? 'sin medida'} ms` })
}

test('ficha v4: menú replegable, la medida de abrir la ficha, J/K y atajos que no saltan escribiendo', async ({ page }, info) => {
  test.skip(info.project.name !== 'ordenador', 'Es de ordenador: el móvil sale en las capturas')
  test.setTimeout(180_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)

  // ── El menú del CRM: plegado en 56 px; al pasar el ratón, 216 px por encima del contenido, sin moverlo ──
  await page.goto('/conta/crm/clientes')
  await expect(page.getByRole('tab', { name: /^Todos \d/ })).toBeVisible({ timeout: 30_000 })
  await borrarMenuFijo(page)
  const menu = page.getByRole('navigation', { name: /^Menú del / })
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

  // ── Abrir una ficha sin nada precargado: del cambio de URL (como el clic en la lista) a la primera pantalla pintada ──
  // Staging no tiene clientes calculados en la lista de Clientes, así que se abren dos clientes fijos de las semillas.
  await page.goto(`/conta/crm/clientes/${CLIENTE}`)
  await expect(page.getByRole('heading', { name: 'Catering Eventos Norte', level: 1 })).toBeVisible({ timeout: 45_000 })
  await expect(page.getByRole('tablist', { name: 'Qué ver en la línea de tiempo' })).toBeVisible({ timeout: 30_000 })
  const irSinRecargar = (id: string) => page.evaluate((url) => {
    performance.clearMeasures('ficha-abierta'); performance.mark('ficha-clic')
    history.pushState({}, '', url); window.dispatchEvent(new PopStateEvent('popstate'))
  }, `/conta/crm/clientes/${id}`)
  await irSinRecargar(OTRO)
  await expect(page.getByRole('heading', { name: OTRO_NOMBRE, level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect.poll(() => medida(page, 'ficha-abierta'), { timeout: 15_000 }).not.toBeNull()
  apuntar('abrir una ficha SIN precarga (cabecera, atención y actividad)', await medida(page, 'ficha-abierta'))
  // Con precarga (lo que hace la lista al pasar el ratón por el nombre, y la ficha con sus vecinos): se vuelve al primero.
  await irSinRecargar(CLIENTE)
  await expect(page.getByRole('heading', { name: 'Catering Eventos Norte', level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect.poll(() => medida(page, 'ficha-abierta'), { timeout: 15_000 }).not.toBeNull()
  apuntar('abrir una ficha YA precargada', await medida(page, 'ficha-abierta'))

  // ── J/K: la lista de la que se viene, con sus dos clientes; los vecinos se precargan solos ──
  await page.evaluate((ids) => sessionStorage.setItem('sumied.crm.fichaLista', JSON.stringify({ ids, etiqueta: 'Clientes · prueba' })), [CLIENTE, OTRO])
  await page.goto(`/conta/crm/clientes/${CLIENTE}`)
  await expect(page.getByRole('heading', { name: 'Catering Eventos Norte', level: 1 })).toBeVisible({ timeout: 45_000 })
  const primero = 'Catering Eventos Norte'
  const barra = page.getByRole('toolbar', { name: 'Barra de la ficha' })
  await expect(barra).toContainText('1 de 2')
  await expect(barra.getByRole('button', { name: 'Cliente anterior' })).toBeDisabled()
  await page.waitForTimeout(2_000)   // la precarga del vecino
  await page.evaluate(() => { (window as unknown as { __sinRecargar: boolean }).__sinRecargar = true; performance.clearMeasures('ficha-abierta') })
  await page.keyboard.press('j')
  await expect(page.getByRole('heading', { name: OTRO_NOMBRE, level: 1 })).toBeVisible({ timeout: 10_000 })
  await expect(barra).toContainText('2 de 2')
  expect(await page.evaluate(() => (window as unknown as { __sinRecargar?: boolean }).__sinRecargar)).toBe(true)
  await expect.poll(() => medida(page, 'ficha-abierta'), { timeout: 10_000 }).not.toBeNull()
  apuntar('J (cliente siguiente)', await medida(page, 'ficha-abierta'))
  await page.waitForTimeout(1_000)
  await page.evaluate(() => performance.clearMeasures('ficha-abierta'))
  await page.keyboard.press('k')
  await expect(page.getByRole('heading', { name: primero, level: 1 })).toBeVisible({ timeout: 10_000 })
  await expect.poll(() => medida(page, 'ficha-abierta'), { timeout: 10_000 }).not.toBeNull()
  apuntar('K (cliente anterior)', await medida(page, 'ficha-abierta'))

  // ── Escribiendo en un campo, ninguna tecla es un atajo ──
  const buscar = page.getByRole('searchbox', { name: 'Buscar en la actividad' })
  await buscar.click()
  await buscar.pressSequentially('jk')
  await expect(buscar).toHaveValue('jk')
  await expect(page.getByRole('heading', { name: primero, level: 1 })).toBeVisible()
  await buscar.fill('')

  // Ctrl K abre el buscador desde la barra; Esc lo cierra.
  await barra.getByRole('button', { name: /Buscar o hacer/ }).click()
  await expect(page.getByRole('dialog', { name: 'Buscar o hacer' })).toBeVisible()
  await page.keyboard.press('Escape')
  expect(errores).toEqual([])
})

test('ficha v4: copiar el NIF, panel lateral a 1366 px y las capturas frente a la maqueta', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'ordenador', 'Cambia el tamaño dentro de la prueba: una vez basta')
  test.setTimeout(240_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await entrarComo(page, CUENTA_A.email)
  await page.goto(`/conta/crm/clientes/${CLIENTE}`)
  await expect(page.getByRole('heading', { name: 'Catering Eventos Norte', level: 1 })).toBeVisible({ timeout: 45_000 })
  await borrarMenuFijo(page)
  const cab = page.locator('header.f4-cab')
  await expect(page.getByRole('heading', { name: 'Catering Eventos Norte', level: 1 })).toBeVisible({ timeout: 45_000 })
  await expect(page.getByLabel('Cifras del cliente')).toContainText(/Al mes.*Debe.*Plazo.*Contacto/s)
  await expect(page.getByLabel('Cifras del cliente').getByRole('button', { name: /^Al mes/ })).not.toContainText('…', { timeout: 30_000 })

  // ── Copiar el NIF: confirma con contenido y deja el NIF en el portapapeles ──
  const copiar = cab.first().getByRole('button', { name: /^Copiar el NIF / })
  if (await copiar.count()) {
    const nif = ((await copiar.getAttribute('aria-label')) ?? '').replace('Copiar el NIF ', '')
    await copiar.click()
    await expect(page.getByText(`NIF ${nif} copiado`)).toBeVisible()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(nif)
    // Y un dato de la izquierda, en un clic.
    await page.getByRole('region', { name: 'Datos del cliente' }).getByRole('button', { name: nif, exact: true }).click()
    await expect(page.getByText('NIF copiado')).toBeVisible()
  } else {
    test.info().annotations.push({ type: 'aviso', description: 'El cliente de la semilla no tiene NIF: no se ha probado copiar.' })
  }

  // ── Capturas a 1440 (claro y oscuro) ──
  await page.mouse.move(700, 450)
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${CAPTURAS}/real-1440-claro.png` })
  await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'oscuro'))
  await page.screenshot({ path: `${CAPTURAS}/real-1440-oscuro.png` })
  await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-densidad', 'compacto'))
  await page.screenshot({ path: `${CAPTURAS}/real-1440-oscuro-compacto.png` })
  await page.locator('.crm-piel').first().evaluate((el) => { el.setAttribute('data-tema', 'claro'); el.setAttribute('data-densidad', 'comodo') })

  // ── 1366: la derecha pasa a panel lateral; «Tareas (N)» lo abre y Esc lo cierra ──
  await page.setViewportSize({ width: 1366, height: 768 })
  const derecha = page.getByLabel('Siguiente paso, resumen y contratado')
  await expect(derecha).not.toBeInViewport()
  await page.screenshot({ path: `${CAPTURAS}/real-1366-claro.png` })
  await page.getByRole('button', { name: /^Tareas \(\d+\)$/ }).click()
  await expect(derecha.getByRole('region', { name: 'Siguiente paso' })).toBeInViewport()
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${CAPTURAS}/real-1366-claro-panel.png` })
  await page.keyboard.press('Escape')
  await expect(derecha).not.toBeInViewport()

  // ── Móvil: cabecera compacta y, en la primera pantalla, «Necesita atención» (si tiene avisos) ──
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${CAPTURAS}/real-movil-claro.png` })
  const atencion = page.getByRole('heading', { name: 'Necesita atención' })
  if (await atencion.count()) {
    const caja = await atencion.boundingBox()
    test.info().annotations.push({ type: 'medida', description: `Móvil: «Necesita atención» empieza a ${Math.round(caja!.y)} px (pantalla de 844)` })
    expect(caja!.y).toBeLessThan(844)
  }
  await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'oscuro'))
  await page.screenshot({ path: `${CAPTURAS}/real-movil-oscuro.png` })
  await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'claro'))

  // ── Suspendido (solo mostrar, lo de SUS1): la lectura de suspendidos, sustituida por una inventada ──
  await page.route('**/rest/v1/rpc/conta_clientes_suspendidos*', (r) => r.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify([{ id: '00000000-0000-4000-8000-000000000505', party_id: CLIENTE, company_id: '00000000-0000-4000-8000-0000000000e0', cliente: 'Catering Eventos Norte',
      empresa: 'Gestoría Inventada', deuda_cent: 37000, deuda_al_suspender_cent: 37000, desde_at: '2026-11-12T09:00:00Z', quien: 'Ana Prueba',
      recibo_id: null, recibo_pago_id: null, registros: [], puedo_levantar: true }]),
  }))
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.reload()
  await expect(page.getByRole('button', { name: 'Estado: Suspendido. Ver por qué' })).toBeVisible({ timeout: 45_000 })
  await expect(page.getByRole('region', { name: /suspendido por impago/ })).toContainText(/debe 370\s€/)
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${CAPTURAS}/real-suspendido-1440-claro.png` })
  await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'oscuro'))
  await page.screenshot({ path: `${CAPTURAS}/real-suspendido-1440-oscuro.png` })
  await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'claro'))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${CAPTURAS}/real-suspendido-movil-claro.png` })
  expect(errores).toEqual([])
})
