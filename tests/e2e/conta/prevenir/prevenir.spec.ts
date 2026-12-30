// tests/e2e/conta/prevenir/prevenir.spec.ts
//
// SIM2 y SUB2 · El simulacro de inspección, las cartas parecidas y las subvenciones, contra staging, como la cuenta A, en ordenador y en móvil.
// Las funciones de la base se llaman de verdad para ver que contestan; lo que enseñan las pantallas va sembrado con clientes inventados (datos.ts).
// Capturas en el artefacto del run (docs/conta/capturas/prevenir, sin commitear).
import { test, expect } from '@playwright/test'
import { CUENTA_A, STAGING_URL, anonKey, entrarComo } from '../sesion'
import { BAR, buzon, clientesDe, simulacros, subvenciones } from './datos'

test('El simulacro, las cartas parecidas y las subvenciones', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email)
  const foto = (n: string) => page.screenshot({ path: `docs/conta/capturas/prevenir/${n}-${info.project.name}.png` })

  // La base de verdad: contesta a su cuenta y no a otra. Antes de fusionar, en staging estas funciones solo existen dentro del ensayo (su prueba SQL
  // las llama allí): entonces la API dice que no la encuentra y se anota. En main, ya puestas, se comprueba siempre.
  const llamar = (f: string, cuerpo: object) => fetch(`${STAGING_URL}/rest/v1/rpc/${f}`, { method: 'POST', headers: { apikey: anonKey(), Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) })
  const lista = await llamar('conta_cyn_simulacro_lista', { p_cuenta: CUENTA_A.id, p_party: null })
  if (lista.status === 404) info.annotations.push({ type: 'aviso', description: 'SIM1 y SUB1 todavía no están en staging: las funciones de verdad no se han llamado aquí' })
  else {
    expect(lista.status).toBe(200); expect(Array.isArray(await lista.json())).toBe(true)
    const subv = await llamar('conta_cyn_subv_lista', { p_cuenta: CUENTA_A.id })
    expect(subv.status).toBe(200); expect(await subv.json()).toHaveProperty('filas')
    expect((await llamar('conta_cyn_simulacro_lista', { p_cuenta: '00000000-0000-0000-0000-000000000001', p_party: null })).status).toBeGreaterThanOrEqual(400)
  }

  // Lo que se manda a la base desde la pantalla queda apuntado aquí.
  const pedido: { f: string; c: Record<string, unknown> }[] = []
  const clientes = simulacros()
  await page.route(/\/rest\/v1\/rpc\/(conta_cyn_(simulacro|subv)_\w+|conta_cyn_buzon|conta_crm_cliente_tarea)/, (r) => {
    const f = r.request().url().match(/rpc\/(\w+)/)![1], c = (r.request().postDataJSON() ?? {}) as Record<string, unknown>
    pedido.push({ f, c })
    if (f === 'conta_cyn_simulacro_decir') Object.assign(clientes.find((x) => x.party_id === c.p_party)!.notas, { [c.p_clave as string]: { que: c.p_que, n: null, motivo: c.p_motivo, por: 'Ana Inventada', at: new Date().toISOString() } })
    return r.fulfill({ json: ({ conta_cyn_simulacro_lista: clientes, conta_cyn_simulacro_pasar: (c.p_clientes as string[] | undefined)?.length, conta_cyn_simulacro_decir: 'Apuntado: lo tiene.', conta_cyn_buzon: buzon(), conta_cyn_subv_lista: subvenciones(), conta_cyn_subv_clientes: clientesDe(),
      conta_cyn_subv_decidir: 'Apuntada: le interesa a Bar Inventado. No se le ha avisado.', conta_crm_cliente_tarea: BAR } as Record<string, unknown>)[f] ?? null })
  })

  await page.goto('/conta/despacho/simulacro')
  await expect(page.getByRole('heading', { name: 'Simulacro de inspección', exact: true })).toBeVisible({ timeout: 45_000 })
  await expect(page.getByText('3 graves')).toBeVisible()
  // Todos salen, también el que no se ha mirado (regla 7).
  await expect(page.getByText('Nuevo Inventado')).toBeVisible()
  await foto('simulacro')
  await page.getByRole('button', { name: 'Pasar el simulacro a 5 clientes' }).click()
  await expect(page.getByText('Simulacro pasado a 5 clientes.')).toBeVisible()

  await page.goto(`/conta/despacho/simulacro?c=${BAR}`)
  const panel = page.getByRole('dialog', { name: 'Bar Inventado' })
  await expect(panel.getByText('14 de 212 facturas · 1.843,20 € de IVA')).toBeVisible({ timeout: 45_000 })
  await foto('simulacro-cliente')
  await panel.getByRole('button', { name: 'Lo tiene: Documentos del cliente que faltan' }).click()
  await expect(panel.getByText('Apuntado: lo tiene.')).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Quitar lo apuntado de Documentos del cliente que faltan' })).toBeVisible()
  await panel.getByRole('button', { name: 'Crear tarea para mí' }).click()
  await expect(panel.getByText('a tu nombre y solo en Sumied', { exact: false })).toBeVisible()
  expect(pedido.find((p) => p.f === 'conta_crm_cliente_tarea')!.c.p_datos).toMatchObject({ solo_sumied: true, responsable_id: expect.stringMatching(/^[0-9a-f-]{36}$/) })

  await page.goto('/conta/despacho/simulacro?ver=cartas')
  const racha = page.getByRole('region', { name: 'Agencia Tributaria: IVA' })
  await expect(racha.getByText('2 clientes')).toBeVisible({ timeout: 45_000 })
  await expect(racha.getByRole('button', { name: 'Ver el simulacro de Flores Inventadas' })).toBeVisible()
  await foto('cartas-parecidas')

  await page.goto('/conta/despacho/subvenciones')
  await expect(page.getByRole('heading', { name: 'Subvenciones', exact: true })).toBeVisible({ timeout: 45_000 })
  await expect(page.getByText('Bonos inventados para contratar a jóvenes')).toBeVisible()
  await foto('subvenciones')
  await page.goto('/conta/despacho/subvenciones?n=900001')
  const ayuda = page.getByRole('dialog')
  await ayuda.getByRole('button', { name: 'Le interesa a Bar Inventado' }).click({ timeout: 45_000 })
  await expect(ayuda.getByText('No se le ha avisado.', { exact: false })).toBeVisible()
  await expect(ayuda.getByRole('link', { name: 'Ver la convocatoria oficial' })).toHaveAttribute('href', 'https://www.infosubvenciones.es/bdnstrans/GE/es/convocatorias/900001')
  await foto('subvencion')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no se sale a lo ancho').toBe(true)
  expect(errores).toEqual([])
})
