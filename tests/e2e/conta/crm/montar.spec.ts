// tests/e2e/conta/crm/montar.spec.ts
//
// CRMORG5 · «Montar el organigrama» (/conta/crm/equipo/empezar), contra staging, como la cuenta A (administradora).
//   1 · Con los datos de verdad, solo lectura: se llega por el botón de Organigrama (Ctrl K lo prueba buscar.test.ts), se
//       recorren los tres pasos (una tarjeta por persona que devuelve la base) y «Listo» con su frase (regla 8) y deshacer,
//       con montar y deshacer contestados por la prueba: la cuenta A es compartida y esta prueba no deja filas.
//   2 · EL CRITERIO DE JULIO: un despacho inventado de 12 personas, sin Bitrix24 y con Bitrix24. Se recorre el camino
//       como lo haría una persona (cada clic, contado) y se cronometra. La máquina va más deprisa que una persona: lo que
//       se compara con los 5 minutos es el tiempo de una persona ESTIMADO con el modelo de pulsaciones (KLM: 1,1 s por
//       señalar y pulsar y 0,2 s más por pensarlo, redondeado a 3 s por clic) más 20 s por leer cada pantalla. Los dos
//       números salen en el registro: «── Cronómetro: … ──».
//   3 · Las capturas, con ese despacho inventado (T11): cada paso a 1440 en claro y en oscuro, y a 390. Van al artefacto
//       del run (docs/conta/capturas/crm/montar, sin commitear).
import { test, expect, type Page } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { CON_BITRIX, CON_FICHA_SUELTA, REPARTO_VACIO, SIN_BITRIX, repartoConRepetidos, resultadoDe } from './montar-datos'
import type { DatosMontar, Plan } from '../../../../src/modules/conta/crm/equipo/montar'

const CAPTURAS = 'docs/conta/capturas/crm/montar'
const SEGUNDOS_POR_CLIC = 3
const SEGUNDOS_POR_PANTALLA = 20
const SEGUNDOS_POR_CAMPO = 2 // teclear una cifra en un campo, además del clic que lo enfoca
const CINCO_MINUTOS = 300

test('montar con la base de verdad (solo lectura): botón, tres pasos con lo que devuelve la base, y «Listo» con deshacer', async ({ page }) => {
  // La cuenta A de staging es compartida: esta prueba NO monta de verdad ni deja filas. Lee los datos reales
  // (conta_crm_montar_datos) y contesta ella a montar y a deshacer; el montaje real y su deshacer los prueba, en una
  // transacción revertida, supabase/staging/sql/20261219_crmorg5_montar_prueba.sql.
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  let plan: Plan | null = null; let deshecho = false
  await page.route('**/rest/v1/rpc/conta_crm_montar', (r) => {
    plan = (r.request().postDataJSON() as { p_plan: Plan }).p_plan
    return r.fulfill({ json: { id: '0fa0c0de-0000-4000-8600-0000000000aa', areas: plan.areas.length, personas: 7, clientes: 11, frase: `Listo: ${plan.areas.length} áreas, 7 personas y 11 clientes repartidos.` } })
  })
  await page.route('**/rest/v1/rpc/conta_crm_montar_deshacer', (r) => {
    deshecho = true
    return r.fulfill({ json: { id: '0fa0c0de-0000-4000-8600-0000000000aa', frase: 'Deshecho: el organigrama vuelve a como estaba antes de montarlo.' } })
  })
  await entrarComo(page, CUENTA_A.email)

  await page.goto('/conta/crm/equipo?pestana=organigrama')
  await expect(page.getByRole('region', { name: 'Resumen del organigrama' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'Ajustes avanzados' })).toBeVisible()
  // El botón de Organigrama lleva al asistente (los datos reales los pide la propia pantalla).
  const respuesta = page.waitForResponse((r) => r.url().includes('/rpc/conta_crm_montar_datos'))
  await page.getByRole('link', { name: 'Montar el organigrama' }).click()
  await expect(page).toHaveURL(/crm\/equipo\/empezar/)
  const datos = (await (await respuesta).json()) as DatosMontar
  // Si staging tiene a alguien repetido, sale antes el paso «Repetidos»: aquí no se une nada (lo prueba la de abajo).
  const repetidos = page.getByRole('heading', { name: 'Repetidos' })
  await expect(page.getByRole('heading', { name: 'Tus áreas' }).or(repetidos)).toBeVisible({ timeout: 30_000 })
  if (await repetidos.isVisible()) await page.getByRole('button', { name: 'Siguiente' }).click()
  await expect(page.getByRole('heading', { name: 'Tus áreas' })).toBeVisible()

  await page.getByRole('button', { name: 'Siguiente' }).click()
  // Una tarjeta por persona de la base (o el vacío que lo explica).
  if (datos.personas.length === 0) {
    await expect(page.getByText('Aún no hay nadie en el equipo')).toBeVisible()
    expect(errores).toEqual([])
    return
  }
  await expect(page.getByRole('heading', { name: 'Quién está en cada área' })).toBeVisible()
  await expect(page.locator('.mnt-tarjeta')).toHaveCount(datos.personas.length)
  await expect(page.locator('.mnt-cuenta')).toContainText(`de ${datos.personas.length} ${datos.personas.length === 1 ? 'persona colocada' : 'personas colocadas'}`)
  // Si alguien está sin área, se le pone en la primera, para poder seguir.
  const sin = page.locator('.mnt-tarjeta-sin').first()
  if (await sin.count() > 0) await sin.locator('.mnt-chip button[aria-pressed="false"]').first().click()
  await page.getByRole('button', { name: 'Siguiente' }).click()
  await expect(page.getByRole('heading', { name: 'Capacidad' })).toBeVisible()
  await page.getByRole('button', { name: 'Montar el organigrama' }).click()

  const listo = page.locator('.mnt-listo')
  // El plan lo guarda la ruta simulada al recibir la llamada: se lee DESPUÉS de que «Listo» salga, y con él se comprueba la frase exacta.
  await expect(listo).toContainText(/Listo: \d+ áreas?, 7 personas y 11 clientes repartidos\./, { timeout: 30_000 })
  await botonListoSeVe(page)
  expect(plan).not.toBeNull()
  const nAreas = plan!.areas.length
  expect(nAreas).toBeGreaterThan(0)
  await expect(listo).toContainText(`Listo: ${nAreas} ${nAreas === 1 ? 'área' : 'áreas'}, 7 personas y 11 clientes repartidos.`)
  await listo.getByRole('button', { name: 'Deshacer' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Deshecho' })).toContainText('el organigrama vuelve a como estaba')
  expect(deshecho).toBe(true)
  expect(errores).toEqual([])
})

/** Contesta a conta_crm_montar_datos con el despacho inventado y a conta_crm_montar con la misma frase que la base. */
async function conDespachoInventado(page: Page, d: DatosMontar): Promise<{ plan: () => Plan | null }> {
  let ultimo: Plan | null = null
  await page.route('**/rest/v1/rpc/conta_crm_montar_datos', (r) => r.fulfill({ json: d }))
  await page.route('**/rest/v1/rpc/conta_crm_reparto_personas', (r) => r.fulfill({ json: REPARTO_VACIO }))
  await page.route('**/rest/v1/rpc/conta_crm_montar', (r) => {
    ultimo = (r.request().postDataJSON() as { p_plan: Plan }).p_plan
    return r.fulfill({ json: resultadoDe(ultimo, d) })
  })
  return { plan: () => ultimo }
}

async function claroYOscuro(page: Page, nombre: string) {
  // Sin desplazar: la página arriba (si no, la captura corta «Volver a Sumied»).
  await page.evaluate(() => { window.scrollTo(0, 0); document.querySelectorAll('*').forEach((e) => { if (e.scrollTop) e.scrollTop = 0 }) })
  await page.waitForTimeout(300)
  const ancho = page.viewportSize()!.width
  const alto = await page.locator('.crm-principal').first().evaluate((el) => el.scrollHeight).catch(() => 900)
  await page.setViewportSize({ width: ancho, height: Math.max(ancho === 390 ? 844 : 900, Math.min(alto + 40, 6000)) })
  await page.waitForTimeout(200)
  await page.screenshot({ path: `${CAPTURAS}/${nombre}-claro.png`, fullPage: true })
  if (ancho !== 390) {
    await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'oscuro'))
    await page.waitForTimeout(200)
    await page.screenshot({ path: `${CAPTURAS}/${nombre}-oscuro.png`, fullPage: true })
    await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'claro'))
  }
  await page.setViewportSize({ width: ancho, height: ancho === 390 ? 844 : 900 })
}

/** El botón «Ver el organigrama» de «Listo» se ve con su nombre y su letra no es del color de su fondo (el 19/12 salía una caja negra sin texto). */
async function botonListoSeVe(page: Page) {
  const enlace = page.locator('.mnt-listo').getByRole('link', { name: 'Ver el organigrama' })
  await expect(enlace).toBeVisible()
  await expect(enlace).toHaveText('Ver el organigrama')
  const c = await enlace.evaluate((e) => { const s = getComputedStyle(e); return { letra: s.color, fondo: s.backgroundColor } })
  expect(c.letra).not.toBe(c.fondo)
}

function cronometro(nombre: string, ms: number, clics: number, campos = 0) {
  const persona = clics * SEGUNDOS_POR_CLIC + campos * SEGUNDOS_POR_CAMPO + 3 * SEGUNDOS_POR_PANTALLA
  console.log(`── Cronómetro (estimación por pulsaciones KLM, no medida con una persona): ${nombre} · 12 personas · ${clics} clics${campos ? ` + ${campos} campos tecleados` : ''} · máquina ${Math.round(ms / 100) / 10} s · persona estimada ${persona} s (tope ${CINCO_MINUTOS} s) ──`)
  return persona
}

test('el criterio de los 5 minutos: 12 personas sin Bitrix24 (y capturas)', async ({ page }, info) => {
  test.setTimeout(120_000)
  const capturas = info.project.name === 'ordenador'
  const r = await conDespachoInventado(page, SIN_BITRIX)
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm/equipo/empezar')
  await expect(page.getByRole('heading', { name: 'Tus áreas' })).toBeVisible({ timeout: 30_000 })
  const t0 = Date.now(); let clics = 0
  const clic = async (l: ReturnType<Page['getByRole']>) => { await l.click(); clics++ }

  // 1 · Las seis vienen marcadas; este despacho no hace Mercantil.
  await expect(page.locator('.mnt-area[aria-pressed="true"]')).toHaveCount(6)
  if (capturas) await claroYOscuro(page, '1-areas-1440')
  await clic(page.getByRole('button', { name: /^Mercantil/ }))
  await expect(page.locator('.mnt-area[aria-pressed="true"]')).toHaveCount(5)
  await clic(page.getByRole('button', { name: 'Siguiente' }))

  // 2 · Cada persona, su área; y la corona de los cinco jefes. Jaime está en Renta y en Fiscal.
  const AREA: Record<string, string> = {
    'Ana Ejemplo': 'General', 'Bruno Prueba': 'Contable', 'Carla Inventada': 'Contable', 'Darío Muestra': 'Contable',
    'Elena Ficticia': 'Fiscal', 'Fabio Ejemplo': 'Fiscal', 'Gloria Prueba': 'Laboral', 'Hugo Inventado': 'Laboral',
    'Irene Muestra': 'Laboral', 'Jaime Ficticio': 'Renta', 'Lucía Ejemplo': 'General', 'Marco Prueba': 'General',
  }
  for (const [nombre, area] of Object.entries(AREA)) {
    await clic(page.getByRole('listitem', { name: nombre }).getByRole('button', { name: area, exact: true }))
  }
  await clic(page.getByRole('listitem', { name: 'Jaime Ficticio' }).getByRole('button', { name: 'Fiscal', exact: true }))
  for (const [nombre, area] of [['Ana Ejemplo', 'General'], ['Bruno Prueba', 'Contable'], ['Elena Ficticia', 'Fiscal'], ['Gloria Prueba', 'Laboral'], ['Jaime Ficticio', 'Renta']]) {
    await clic(page.getByRole('button', { name: `${nombre}, jefe de ${area}` }))
  }
  await expect(page.locator('.mnt-cuenta')).toHaveText('12 de 12 personas colocadas')
  if (capturas) await claroYOscuro(page, '2-quien-1440')
  await clic(page.getByRole('button', { name: 'Siguiente' }))

  // 3 · La capacidad ya va propuesta: se deja. Contable: 300 clientes ÷ 3 × 1,15 = 115 → 120.
  await expect(page.getByLabel('Capacidad de Carla Inventada en Contable')).toHaveValue('120')
  await expect(page.getByText('Sugerida 120 (300 clientes ÷ 3 × 1,15)').first()).toBeVisible()
  if (capturas) await claroYOscuro(page, '3-capacidad-1440')
  await clic(page.getByRole('button', { name: 'Montar el organigrama' }))
  await expect(page.locator('.mnt-listo')).toContainText('Listo: 5 áreas, 12 personas y 0 clientes repartidos.')
  await botonListoSeVe(page)
  const ms = Date.now() - t0
  if (capturas) await claroYOscuro(page, '4-listo-1440')

  const plan = r.plan()!
  expect(plan.areas).toEqual(['general', 'fiscal', 'contable', 'laboral', 'renta'])
  expect(plan.personas).toHaveLength(12)
  expect(plan.personas.find((p) => p.jefe_de.includes('renta'))?.areas.map((a) => a.area)).toEqual(['fiscal', 'renta'])
  expect(cronometro('sin Bitrix24', ms, clics)).toBeLessThanOrEqual(CINCO_MINUTOS)
})

test('el criterio de los 5 minutos: 12 personas con Bitrix24, todo relleno (y capturas a 390)', async ({ page }, info) => {
  test.setTimeout(120_000)
  const r = await conDespachoInventado(page, CON_BITRIX)
  await entrarComo(page, CUENTA_A.email)
  if (info.project.name === 'ordenador') await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/conta/crm/equipo/empezar')
  await expect(page.getByRole('heading', { name: 'Tus áreas' })).toBeVisible({ timeout: 30_000 })
  const t0 = Date.now(); let clics = 0
  const clic = async (l: ReturnType<Page['getByRole']>) => { await l.click(); clics++ }

  // 1 · Las áreas, por el nombre de sus departamentos; «Recepción», a General.
  await expect(page.getByLabel('Área de Contabilidad')).toHaveValue('contable')
  await expect(page.getByLabel('Área de Laboral y nóminas')).toHaveValue('laboral')
  await expect(page.getByLabel('Área de Sociedades')).toHaveValue('mercantil')
  if (info.project.name === 'ordenador') await claroYOscuro(page, '1-areas-bitrix-1440')
  await clic(page.getByRole('button', { name: 'Siguiente' }))
  // 2 · Su gente y su jefe, ya puestos.
  await expect(page.locator('.mnt-cuenta')).toHaveText('12 de 12 personas colocadas')
  await expect(page.getByRole('button', { name: 'Bruno Prueba, jefe de Contable' })).toHaveAttribute('aria-pressed', 'true')
  await clic(page.getByRole('button', { name: 'Siguiente' }))
  // 3 · La capacidad, por lo que llevaba: 96 × 1,15 = 110,4 → 120.
  await expect(page.getByLabel('Capacidad de Bruno Prueba en Contable')).toHaveValue('120')
  await clic(page.getByRole('button', { name: 'Montar el organigrama' }))
  await expect(page.locator('.mnt-listo')).toContainText('Listo: 6 áreas, 12 personas y')
  await botonListoSeVe(page)
  const ms = Date.now() - t0

  const plan = r.plan()!
  expect(plan.bitrix).toHaveLength(7)
  expect(plan.personas.filter((p) => p.jefe_de.length > 0)).toHaveLength(6)
  expect(cronometro('con Bitrix24', ms, clics)).toBeLessThanOrEqual(CINCO_MINUTOS)

  // Las capturas a 390: cada paso, otra vez desde el principio.
  if (info.project.name === 'ordenador') {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/conta/crm/equipo/empezar')
    await expect(page.getByRole('heading', { name: 'Tus áreas' })).toBeVisible({ timeout: 30_000 })
    await claroYOscuro(page, '1-areas-390')
    await page.getByRole('button', { name: 'Siguiente' }).click()
    await claroYOscuro(page, '2-quien-390')
    await page.getByRole('button', { name: 'Siguiente' }).click()
    await claroYOscuro(page, '3-capacidad-390')
  }
})

test('repetidos: tres usuarios de la misma persona y una ficha suelta, unidos con su recuento (y capturas)', async ({ page }, info) => {
  test.setTimeout(120_000)
  const capturas = info.project.name === 'ordenador'
  await conDespachoInventado(page, CON_FICHA_SUELTA)
  const sesion = await entrarComo(page, CUENTA_A.email)
  const yo = sesion.user.id
  // Va después de conDespachoInventado: la última ruta que encaja es la que contesta.
  await page.route('**/rest/v1/rpc/conta_crm_reparto_personas', (r) => r.fulfill({ json: repartoConRepetidos(yo) }))
  const unidos: string[] = []
  // Cada usuario unido devuelve SU frase (no la misma dos veces): el recuento de cada uno es distinto.
  const FRASE_USUARIO: Record<string, string> = {
    '0fa0c0de-0000-4000-8800-000000000002': 'Unido en Pepe Repetido. Pasan 7 tareas abiertas, 31 fichas, 12 clientes, 0 propuestas y 0 conversaciones; y su usuario de Bitrix24. Su ficha del equipo (áreas y equipo) pasa también; se puede separar.',
    '0fa0c0de-0000-4000-8800-000000000003': 'Unido en Pepe Repetido. Pasan 1 tarea abierta, 0 fichas, 0 clientes, 0 propuestas y 0 conversaciones.',
  }
  await page.route('**/rest/v1/rpc/conta_crm_reparto_unir_usuarios', (r) => {
    const { p_malo, p_bueno } = r.request().postDataJSON() as { p_malo: string; p_bueno: string }
    unidos.push(`${p_malo}>${p_bueno}`)
    return r.fulfill({ json: { frase: FRASE_USUARIO[p_malo] } })
  })
  let ficha: unknown = null; let separada: unknown = null
  await page.route('**/rest/v1/rpc/conta_crm_persona_unir', (r) => {
    ficha = r.request().postDataJSON()
    return r.fulfill({ json: { frase: 'Unidas en Ana Ejemplo. Pasan 1 área, 2 clientes y 0 tareas apartadas. Se puede separar después.' } })
  })
  await page.route('**/rest/v1/rpc/conta_crm_persona_separar', (r) => {
    separada = r.request().postDataJSON()
    return r.fulfill({ json: { frase: 'Separadas: Ana Ejemplo vuelve al equipo con sus 2 clientes (filas), 0 tareas apartadas y 1 área.' } })
  })
  await page.goto('/conta/crm/equipo/empezar')
  await expect(page.getByRole('heading', { name: 'Repetidos' })).toBeVisible({ timeout: 30_000 })
  // Se queda quien mira; los otros dos, con su recuento antes del botón.
  const grupo = page.getByRole('listitem', { name: 'Pepe Repetido: 3 usuarios de Sumied' })
  await expect(grupo).toContainText('Se queda pepe@prueba.folvy.test')
  await expect(grupo).toContainText('pepe.despacho@prueba.folvy.test (7 tareas abiertas, 31 fichas y 12 clientes)')
  await expect(page.getByRole('listitem', { name: 'Ana Ejemplo: una ficha suelta y su persona' })).toBeVisible()
  if (capturas) await claroYOscuro(page, '0-repetidos-1440')
  // La ficha suelta enseña sus cifras ANTES del clic.
  const suelta = page.getByRole('listitem', { name: 'Ana Ejemplo: una ficha suelta y su persona' })
  await expect(suelta).toContainText('Tiene 1 área y 7 clientes; pasan a Ana Ejemplo')
  // Unir pide confirmar, con lo que pasa; y como se fían solo del nombre, hay que marcar «Son la misma persona».
  await grupo.getByRole('button', { name: 'Unir en pepe@prueba.folvy.test' }).click()
  await expect(grupo).toContainText('Pasan 7 tareas abiertas, 31 fichas y 12 clientes de pepe.despacho@prueba.folvy.test a pepe@prueba.folvy.test.')
  const confirmar = grupo.getByRole('button', { name: /^Confirmar: Unir en/ })
  await expect(confirmar).toBeDisabled()
  expect(unidos).toEqual([])
  if (capturas) await claroYOscuro(page, '0-repetidos-confirmar-1440')
  await grupo.getByLabel('Son la misma persona').check()
  await expect(confirmar).toBeEnabled()
  await confirmar.click()
  await expect(page.getByRole('status').filter({ hasText: 'Pasan 7 tareas abiertas, 31 fichas, 12 clientes' }).first()).toContainText('Su ficha del equipo')
  await expect(page.getByRole('status').filter({ hasText: 'Pasan 1 tarea abierta, 0 fichas, 0 clientes' }).first()).toBeVisible()
  expect(unidos).toEqual([`0fa0c0de-0000-4000-8800-000000000002>${yo}`, `0fa0c0de-0000-4000-8800-000000000003>${yo}`])
  await suelta.getByRole('button', { name: 'Unir', exact: true }).click()
  await expect(suelta).toContainText('Pasan 1 área, 7 clientes y sus tareas apartadas')
  await expect(suelta.getByRole('button', { name: /^Confirmar/ })).toBeDisabled()
  await suelta.getByLabel('Son la misma persona').check()
  await suelta.getByRole('button', { name: /^Confirmar/ }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Unidas en Ana Ejemplo' })).toContainText('Se puede separar después')
  expect(ficha).toMatchObject({ p_de: '0fa0c0de-0000-4000-8900-000000000001', p_a: SIN_BITRIX.personas[0].clave })
  // Y se puede separar.
  await page.getByRole('status').filter({ hasText: 'Unidas en Ana Ejemplo' }).getByRole('button', { name: 'Separar' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Separadas: Ana Ejemplo vuelve al equipo' })).toBeVisible()
  expect(separada).toMatchObject({ p_persona: '0fa0c0de-0000-4000-8900-000000000001' })
  if (capturas) {
    await page.setViewportSize({ width: 390, height: 844 })
    await claroYOscuro(page, '0-repetidos-390')
  }
  await page.getByRole('button', { name: 'Siguiente' }).click()
  await expect(page.getByRole('heading', { name: 'Tus áreas' })).toBeVisible()
})

test('el criterio de los 5 minutos: caso realista con Bitrix24, retocando 3 áreas, 1 corona y 5 capacidades', async ({ page }) => {
  test.setTimeout(120_000)
  const r = await conDespachoInventado(page, CON_BITRIX)
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm/equipo/empezar')
  await expect(page.getByRole('heading', { name: 'Tus áreas' })).toBeVisible({ timeout: 30_000 })
  const t0 = Date.now(); let clics = 0; let campos = 0
  const clic = async (l: ReturnType<Page['getByRole']>) => { await l.click(); clics++ }

  // 1 · Tres departamentos a otra área que la propuesta (cada uno: un clic en el desplegable y otro en la opción).
  for (const [dep, area] of [['Recepción', 'fiscal'], ['Dirección', 'laboral'], ['Sociedades', 'general']]) {
    await page.getByLabel(`Área de ${dep}`).selectOption(area); clics += 2
  }
  await clic(page.getByRole('button', { name: 'Siguiente' }))
  // 2 · Una corona cambiada.
  await clic(page.getByRole('button', { name: 'Carla Inventada, jefe de Contable' }))
  await clic(page.getByRole('button', { name: 'Siguiente' }))
  // 3 · Cinco capacidades tecleadas (clic para enfocar + 2 s de tecleo cada una).
  for (const [quien, area, cap] of [['Carla Inventada', 'Contable', '100'], ['Darío Muestra', 'Contable', '90'], ['Hugo Inventado', 'Laboral', '80'], ['Irene Muestra', 'Laboral', '85'], ['Fabio Ejemplo', 'Fiscal', '70']]) {
    const campo = page.getByLabel(`Capacidad de ${quien} en ${area}`)
    await campo.click(); clics++
    await campo.fill(cap); campos++
  }
  await clic(page.getByRole('button', { name: 'Montar el organigrama' }))
  await expect(page.locator('.mnt-listo')).toContainText(/Listo: \d+ áreas?, 12 personas y \d+ clientes? repartidos?\./)
  const ms = Date.now() - t0

  const plan = r.plan()!
  expect(plan.bitrix).toHaveLength(7)
  const cap = (clave: string, area: string) => plan.personas.find((p) => p.clave === clave)?.areas.find((a) => a.area === area)?.capacidad
  expect(Number(cap('b:bx3', 'contable'))).toBe(100)
  expect(Number(cap('b:bx8', 'laboral'))).toBe(80)
  expect(plan.personas.find((p) => p.clave === 'b:bx3')?.jefe_de).toContain('contable')
  expect(cronometro('con Bitrix24, retocando', ms, clics, campos)).toBeLessThanOrEqual(CINCO_MINUTOS)
})
