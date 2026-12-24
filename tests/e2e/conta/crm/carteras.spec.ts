// tests/e2e/conta/crm/carteras.spec.ts
//
// CAR2 · La pestaña «Carteras» de Equipo (/conta/crm/equipo?pestana=carteras), en ordenador y en móvil, como la cuenta A:
//   · DE VERDAD: crear una cartera, ponerle dos clientes, cambiar el titular (una ficha inventada sin usuario: quedan a la
//     espera, no avisa a nadie), deshacerlo y dejarlo como estaba;
//   · la pantalla con un despacho inventado (la base se sirve), en claro y en oscuro: la cifra que cuadra, los avisos,
//     la lista de una cartera y lo que se lee antes de cambiar el titular. De aquí salen las capturas (sin datos reales).
import { test, expect, type Page } from '@playwright/test'
import { CUENTA_A, STAGING_URL, anonKey, entrarComo, type Sesion } from '../sesion'

const PERSONA = 'Persona Inventada Carteras'
const CAPTURAS = 'docs/conta/capturas/crm/carteras'

async function rpc<T>(s: Sesion, nombre: string, args: Record<string, unknown>): Promise<T> {
  const r = await fetch(`${STAGING_URL}/rest/v1/rpc/${nombre}`, {
    method: 'POST',
    headers: { apikey: anonKey(), Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
  if (!r.ok) throw new Error(`${nombre}: ${r.status} ${await r.text()}`)
  return await r.json() as T
}

/** Quita las carteras de la prueba de este tamaño, con sus clientes. */
async function limpiar(s: Sesion, marca: string) {
  const d = await rpc<{ carteras: { id: string; nombre: string; area: string }[] }>(s, 'conta_crm_carteras', { p_cuenta: CUENTA_A.id })
  for (const c of d.carteras.filter((x) => x.nombre.startsWith(marca))) {
    const suyos = await rpc<{ party_id: string }[]>(s, 'conta_crm_cartera_clientes', { p_cuenta: CUENTA_A.id, p_cartera: c.id, p_area: null })
    if (suyos.length) await rpc(s, 'conta_crm_cartera_mover', { p_cuenta: CUENTA_A.id, p_parties: suyos.map((x) => x.party_id), p_area: c.area, p_cartera: null, p_avisar: false })
    await rpc(s, 'conta_crm_cartera_borrar', { p_cuenta: CUENTA_A.id, p_cartera: c.id })
  }
}

/** Lo que dejara una pasada a medias, fuera; y la ficha inventada, puesta. */
async function preparar(s: Sesion, marca: string) {
  await limpiar(s, marca)
  const o = await rpc<{ personas: { nombre: string | null }[] }>(s, 'conta_crm_organigrama', { p_cuenta: CUENTA_A.id })
  if (!o.personas.some((p) => p.nombre === PERSONA)) await rpc(s, 'conta_crm_persona_guardar', { p_cuenta: CUENTA_A.id, p_persona: null, p_datos: { nombre: PERSONA } })
}

test('carteras: crear, poner dos clientes, cambiar el titular y deshacer', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email)
  // Cada tamaño en su área: no se pisan los clientes.
  const area = info.project.name === 'ordenador' ? { clave: 'mercantil', nombre: 'Mercantil' } : { clave: 'fiscal', nombre: 'Fiscal' }
  const marca = `E2E ${info.project.name} `
  const nombre = `${marca}${Date.now() % 100000}`
  await preparar(s, marca)
  try {
    await page.goto('/conta/crm/equipo?pestana=carteras')
    await expect(page.getByRole('tab', { name: /Carteras/ })).toHaveAttribute('aria-selected', 'true', { timeout: 30_000 })
    const aviso = page.locator('.eq-hecho')
    await page.getByRole('button', { name: 'Nueva cartera' }).first().click()
    await page.getByRole('textbox', { name: 'Nombre de la cartera nueva' }).fill(nombre)
    await page.getByRole('combobox', { name: 'Área de la cartera nueva' }).selectOption(area.clave)
    await page.getByRole('button', { name: 'Crear cartera' }).click()
    await expect(aviso).toContainText(`Cartera ${nombre} creada.`)

    const bloque = page.getByRole('region', { name: `Carteras de ${area.nombre}` })
    const tarjeta = bloque.getByRole('listitem', { name: `Cartera ${nombre}` })
    await bloque.getByRole('button', { name: /^Ver sin cartera/ }).click()
    const sin = page.getByRole('region', { name: `Sin cartera de ${area.nombre}` })
    const otras = sin.getByRole('combobox', { name: /en otra cartera$/ })
    await expect(otras.first()).toBeVisible()
    const antes = await otras.count()
    expect(antes, 'la cuenta A tiene al menos dos clientes activos').toBeGreaterThanOrEqual(2)
    for (let i = 1; i <= 2; i++) {
      await otras.first().selectOption({ label: nombre })
      await expect(otras).toHaveCount(antes - i)
      await expect(aviso).toContainText(`1 cliente pasa a ${nombre}.`)
    }
    await expect(bloque.getByText(new RegExp(`= .*2 ${nombre}`))).toBeVisible()

    await tarjeta.getByRole('button', { name: 'Cambiar titular' }).click()
    const form = tarjeta.locator('form')
    await form.getByRole('combobox').selectOption({ label: `${PERSONA} (sin usuario)` })
    await expect(form.locator('.eq-ct-previa')).toContainText(`2 clientes de ${nombre} pasan a ${PERSONA}. Quedan a la espera`)
    await form.getByRole('button', { name: 'Cambiar titular' }).click()
    await expect(aviso).toContainText(`2 clientes de ${nombre} pasan a ${PERSONA}.`)
    await expect(tarjeta.getByText('A la espera: sin usuario en Sumied')).toBeVisible()

    await aviso.getByRole('button', { name: 'Deshacer' }).click()
    await expect(aviso).toContainText('Deshecho.')
    await expect(tarjeta.getByText('Sin titular', { exact: true })).toBeVisible()

    await tarjeta.getByRole('button', { name: 'Clientes' }).click()
    const lista = page.getByRole('region', { name: `Clientes de ${nombre}` })
    const marcas = lista.getByRole('checkbox')
    await expect(marcas).toHaveCount(2)
    await marcas.nth(0).check(); await marcas.nth(1).check()
    await lista.getByRole('combobox', { name: 'Mover a…' }).selectOption({ label: 'Sacar de la cartera' })
    await expect(aviso).toContainText('2 clientes salen de su cartera.')
    await tarjeta.getByRole('button', { name: `Quitar ${nombre}` }).click()
    await expect(aviso).toContainText(`Cartera ${nombre} quitada.`)
    await expect(tarjeta).toHaveCount(0)

    expect(errores).toEqual([])
  } finally { await limpiar(s, marca) }
})

// ── La pantalla con un despacho inventado ─────────────────────────────────────────────────────────────────────────

const id = (n: number) => `0ca20000-0000-4000-8000-${String(n).padStart(12, '0')}`
const cartera = (n: number, nombre: string, extra: Record<string, unknown>) => ({
  id: id(n), nombre, area: 'contable', orden: n, lleva_general: true, suplente: { persona_id: id(90), nombre: 'Suplente Ficticia' },
  clientes: 0, no_activos: 0, sociedades: 0, cobro_mes: 0, a_la_espera: 0, excepciones: 0, ...extra,
})
const titular = (n: number, nombre: string, con: boolean) => ({ persona_id: id(n), nombre, user_id: con ? id(n + 50) : null, con_usuario: con })
const CARTERAS = {
  activos: 12,
  carteras: [
    cartera(1, 'Roble', { titular: titular(11, 'Ana Prueba', true), clientes: 6, sociedades: 2, cobro_mes: 726, excepciones: 1 }),
    cartera(2, 'Olivo', { titular: titular(12, 'Bruno Ejemplo', false), clientes: 4, no_activos: 1, sociedades: 1, cobro_mes: 484.5, a_la_espera: 4 }),
    cartera(3, 'Renta', { area: 'renta', lleva_general: false, titular: null, suplente: null, clientes: 12, sociedades: 3, cobro_mes: 1210.5 }),
  ],
  sin_cartera: [{ area: 'contable', clientes: 2 }, { area: 'renta', clientes: 0 }],
  ajuste: { area_general: 'contable', sociedades_a: null, resto_a: 'menos_clientes' },
  deshacer: null,
  puede_cambiar: true,
}
const cliente = (n: number, nombre: string, extra: Record<string, unknown> = {}) =>
  ({ party_id: id(200 + n), nombre, nif: null, estado: 'activo', cobro_mes: 121, sociedad: /S[LA]$/.test(nombre), a_la_espera: false, otra_persona: false, ...extra })
const DE_ROBLE = ['Panadería Ficticia SL', 'Talleres Ejemplo SA', 'Hostal Simulado', 'Cliente Inventado Cuatro', 'Cliente Inventado Cinco', 'Cliente Inventado Seis']
  .map((n, i) => cliente(i, n, i === 2 ? { otra_persona: true } : {}))

async function servir(page: Page) {
  const json = (b: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(b) })
  await page.route(/\/rest\/v1\/rpc\/conta_crm_carteras$/, (r) => r.fulfill(json(CARTERAS)))
  await page.route(/\/rest\/v1\/rpc\/conta_crm_cartera_clientes$/, (r) => r.fulfill(json(DE_ROBLE)))
  await page.route(/\/rest\/v1\/rpc\/conta_crm_organigrama$/, (r) => r.fulfill(json({ personas: [
    { id: id(11), nombre: 'Ana Prueba', user_id: id(61), con_usuario: true }, { id: id(13), nombre: 'Luis Ejemplo', user_id: id(63), con_usuario: true },
  ] })))
  await page.route(/\/rest\/v1\/conta_crm_cliente_responsable\?/, (r) => r.fulfill(json([
    { party_id: id(202), area: 'contable', persona_id: id(77), user_id: id(78), estado: 'vigente', aceptada_at: null },
    { party_id: id(202), area: 'general', persona_id: id(77), user_id: id(78), estado: 'vigente', aceptada_at: null },
  ])))
}

test('carteras: la pantalla, en claro y en oscuro', async ({ page }, info) => {
  test.setTimeout(90_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  await servir(page)
  await page.goto(`/conta/crm/equipo?pestana=carteras&cartera=${id(1)}`)
  const contable = page.getByRole('region', { name: 'Carteras de Contable' })
  await expect(contable.getByText('12 clientes activos = 6 Roble + 4 Olivo + 2 sin cartera')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Olivo está preparada: empezará a mandar cuando su titular tenga usuario en Sumied.')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Clientes de Roble' }).getByText('Panadería Ficticia SL')).toBeVisible()
  const roble = contable.getByRole('listitem', { name: 'Cartera Roble' })
  await roble.getByRole('button', { name: 'Cambiar titular' }).click()
  await roble.locator('form').getByRole('combobox').selectOption({ label: 'Luis Ejemplo' })
  await expect(roble.locator('.eq-ct-previa')).toHaveText('5 clientes de Roble pasan de Ana Prueba a Luis Ejemplo. 1 tiene otra persona puesta a mano y no cambia.')
  await expect(roble.getByRole('checkbox', { name: 'Cambiar también ese 1' })).toBeVisible()
  await page.screenshot({ path: `${CAPTURAS}-claro-${info.project.name}.png`, fullPage: true })

  await page.addInitScript(() => window.localStorage.setItem('sumied.crm.forma', JSON.stringify({ tema: 'oscuro' })))
  await page.reload()
  await expect(contable.getByText('12 clientes activos = 6 Roble + 4 Olivo + 2 sin cartera')).toBeVisible({ timeout: 30_000 })
  await page.screenshot({ path: `${CAPTURAS}-oscuro-${info.project.name}.png`, fullPage: true })

  expect(errores).toEqual([])
})
