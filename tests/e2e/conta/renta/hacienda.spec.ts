// tests/e2e/conta/renta/hacienda.spec.ts
//
// REN22 · «Traer de Hacienda» en una renta, contra staging, en ordenador y en móvil: sus sueldos entran en «Ingresos», lo que queda por aclarar se
// dice, y si Hacienda no los da se ve por qué sin perder lo de antes. La base es de verdad. Lo que contesta Hacienda se SIMULA (la función, en el
// navegador) con la persona inventada de su propio doble. No se llama a Hacienda ni se usa ningún certificado. Todo inventado (T11).
import { test, expect } from '@playwright/test'
import { fiscalesDePrueba } from '../../../../supabase/functions/conta-renta-hacienda/hacienda'
import { CUENTA_A, entrarComo, pedirSesion, anonKey, STAGING_URL, type Sesion } from '../sesion'
import { clienteInventado } from './mesa-datos'

const ANO = 2025
async function rpc<T>(s: Sesion, fn: string, cuerpo: unknown): Promise<T> {
  const r = await fetch(`${STAGING_URL}/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(cuerpo), headers: { apikey: anonKey(), Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json' } })
  if (!r.ok) throw new Error(`${fn}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`)
  return await r.json() as T
}

test('los datos de Hacienda: se traen, entran en la renta y se dice lo que falta', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const eva = `Eva Hacienda ${info.project.name} ${Date.now()}`
  const sesion = await pedirSesion(CUENTA_A.email), p = await clienteInventado(sesion, CUENTA_A.id, eva)
  await rpc(sesion, 'conta_renta_abrir', { p_cuenta: CUENTA_A.id, p_ejercicio: ANO, p_clientes: [p] })
  const renta = (await rpc<{ id: string; titular_party_id: string }[]>(sesion, 'conta_renta_lista', { p_cuenta: CUENTA_A.id, p_ejercicio: ANO })).find((x) => x.titular_party_id === p)!
  const { personas } = await rpc<{ personas: { id: string; papel: string }[] }>(sesion, 'conta_renta_fiscal_pedir', { p_declaracion: renta.id })
  expect(personas).toHaveLength(1)

  const bien = fiscalesDePrueba({ nif: '12345678Z', ejercicio: ANO }), sin = fiscalesDePrueba({ nif: '00000000T', ejercicio: ANO })
  if (!bien.ok || sin.ok) throw new Error('El doble no contesta lo que se espera')
  // Con una línea que Sumied no conoce: tiene que decirlo.
  let contesta: typeof bien | typeof sin = { ok: true, fichero: bien.fichero.replace('\r\n999', '\r\n2ZZZ0001 algo\r\n999') }
  const pedidos: unknown[] = []
  await page.route(/\/functions\/v1\/conta-renta-hacienda/, (r) => {
    const c = r.request().postDataJSON() as { declaracion?: string }
    if (c.declaracion) pedidos.push(c)
    return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(c.declaracion ? { lista: true, entorno: 'doble', personas: [{ ...personas[0], ...contesta }] } : { lista: true, entorno: 'doble', ejercicios: [ANO] }) })
  })
  await entrarComo(page, CUENTA_A.email)
  await page.goto(`/conta/renta/declaraciones?ano=${ANO}`)
  await page.getByRole('searchbox', { name: `Buscar en Rentas de ${ANO}` }).fill(eva, { timeout: 30_000 })
  await page.getByRole('list', { name: `Tablero de Rentas de ${ANO}` }).getByRole('article').getByText(eva).click()
  const panel = page.getByRole('region', { name: `${eva}, al lado` }), hacienda = panel.getByRole('region', { name: 'Datos de Hacienda' })
  await hacienda.getByRole('button', { name: 'Traer de Hacienda' }).click()
  await expect(page.locator('.tar-tostada')).toContainText('Datos de Hacienda traídos. Queda 1 cosa por aclarar.', { timeout: 30_000 })
  await expect(hacienda).toContainText('Sumied no lo conoce')
  await expect(hacienda).toContainText('Traídos el')
  await expect(panel.getByRole('region', { name: 'Ingresos' })).toContainText('5 de 6 apartados mirados')
  await hacienda.scrollIntoViewIfNeeded()
  await page.screenshot({ path: `docs/conta/capturas/renta/hacienda-${info.project.name}.png` })

  // La siguiente vez no los da: se dice por qué, y lo de antes sigue.
  contesta = sin
  await hacienda.getByRole('button', { name: 'Traer otra vez' }).click()
  await expect(hacienda.getByRole('status')).toContainText('confirme su domicilio', { timeout: 30_000 })
  await expect(hacienda).toContainText('Traídos el')
  expect(pedidos).toEqual([{ declaracion: renta.id }, { declaracion: renta.id }])
  expect(errores).toEqual([])
})
