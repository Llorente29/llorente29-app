// tests/e2e/conta/renta/presentar.spec.ts
//
// REN24 · «Presentar las aprobadas», contra staging, en ordenador: se comprueban, sale el fichero, se presentan de una vez y se dice lo que ha pasado con cada una.
// La base, el cálculo y el fichero son de verdad. Se SIMULAN en el navegador lo que contesta Hacienda (la función) y el visto bueno del cliente (la lectura de
// conta_renta_vistos: el recorrido del cliente está en visto.spec.ts). No se llama a Hacienda ni se presenta nada. Todo inventado (T11).
import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { fiscalesDePrueba } from '../../../../supabase/functions/conta-renta-hacienda/hacienda'
import { leerXml } from '../../../../supabase/functions/conta-renta-hacienda/leerXml'
import { anonKey, CUENTA_A, entrarComo, pedirSesion, STAGING_URL, type Sesion } from '../sesion'
import { clienteInventado } from './mesa-datos'

const ANO = 2025, NIF = '12345678Z', CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
async function rpc<T>(s: Sesion, fn: string, cuerpo: unknown): Promise<T> {
  const r = await fetch(`${STAGING_URL}/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(cuerpo), headers: { apikey: anonKey(), Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json' } })
  if (!r.ok) throw new Error(`${fn}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`)
  return await r.json() as T
}
/** La persona del doble, soltera, de Madrid y con cuenta. */
function ficheroFiscal(): string {
  const f = fiscalesDePrueba({ nif: NIF, ejercicio: ANO })
  if (!f.ok) throw new Error(f.mensaje)
  return f.fichero.replace('3DG000012', '3DG000011').replace('  19850101H', `  19850101H${' '.repeat(9)}12${'ES9121000418450200051332'.padEnd(34)}`)
}

test('las aprobadas: se comprueban y se presentan de una vez', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const lista = `Iris Presenta ${info.project.name} ${Date.now()}`, otra = `Olmo Cambia ${info.project.name} ${Date.now()}`
  const sesion = await pedirSesion(CUENTA_A.email)
  const clientes = [await clienteInventado(sesion, CUENTA_A.id, lista), await clienteInventado(sesion, CUENTA_A.id, otra)]
  await rpc(sesion, 'conta_renta_abrir', { p_cuenta: CUENTA_A.id, p_ejercicio: ANO, p_clientes: clientes })
  const rentas = (await rpc<{ id: string; titular_party_id: string }[]>(sesion, 'conta_renta_lista', { p_cuenta: CUENTA_A.id, p_ejercicio: ANO })).filter((x) => clientes.includes(x.titular_party_id))
  const suya = rentas.find((x) => x.titular_party_id === clientes[0])!.id, laOtra = rentas.find((x) => x.titular_party_id === clientes[1])!.id

  const quien = new Map<string, string>()
  for (const id of [suya, laOtra]) quien.set(id, (await rpc<{ personas: { id: string }[] }>(sesion, 'conta_renta_fiscal_pedir', { p_declaracion: id })).personas[0].id)
  let presenta = false
  const mandadas: { presentar: string; xml: string }[] = []
  await page.route(/\/functions\/v1\/conta-renta-hacienda/, (r) => {
    const c = r.request().postDataJSON() as { declaracion?: string; presentar?: string; xml: string } | null
    if (c?.presentar) mandadas.push({ presentar: c.presentar, xml: c.xml })
    const cuerpo = c?.presentar ? { estado: 'presentada', mensaje: 'Presentada, con su justificante guardado.', csv: 'ABCD1234EFGH5678' }
      : c?.declaracion ? { lista: true, entorno: 'real', personas: [{ id: quien.get(c.declaracion), papel: 'declarante', ok: true, fichero: ficheroFiscal() }] }
        : { lista: true, entorno: 'real', ejercicios: [ANO], presenta }
    return r.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(cuerpo) })
  })

  // Lo que sale de verdad, para que el cliente «apruebe» eso; en la otra, otra cifra.
  let aprobado = 0, vistos: unknown[] = []
  await page.route(/\/rest\/v1\/rpc\/conta_renta_vistos/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(vistos) }))
  await entrarComo(page, CUENTA_A.email)
  await page.goto(`/conta/renta/declaraciones?ano=${ANO}&ficha=${suya}`)
  await page.getByRole('region', { name: `${lista}, al lado` }).getByRole('button', { name: /^Calcular/ }).first().click({ timeout: 45_000 })
  await expect.poll(async () => {
    const p = (await rpc<{ declaracion_id: string; resultado_cents: number | null; detalle: { completa?: boolean } }[]>(sesion, 'conta_renta_prerentas', { p_cuenta: CUENTA_A.id, p_ejercicio: ANO })).find((x) => x.declaracion_id === suya)
    aprobado = p?.resultado_cents ?? 0
    return !!p?.detalle.completa
  }, { timeout: 40_000 }).toBe(true)
  const visto = (id: string, cents: number) => ({ id, declaracion_id: id, resultado_cents: cents, precio_cents: 9_900, modalidad: 'individual', nota: null, puesto_at: '2026-04-10T10:00:00Z', puesto_por: null, visto_at: '2026-04-10T10:00:00Z', aprobado_at: '2026-04-11T10:00:00Z', duda: null, duda_at: null })
  vistos = [visto(suya, aprobado), visto(laOtra, aprobado + 100)]

  // Sin encender: no se presenta, pero el fichero se baja.
  await page.goto(`/conta/renta/declaraciones?ano=${ANO}`)
  const abrir = page.getByRole('button', { name: 'Presentar las 2 aprobadas' }), cuadro = page.getByRole('dialog', { name: `Presentar las rentas aprobadas de ${ANO}` })
  await abrir.click({ timeout: 45_000 })
  await expect(cuadro).toContainText('Hay 1 lista para presentar. A una le falta algo.', { timeout: 45_000 })
  await expect(cuadro).toContainText('todavía no está encendido')
  await expect(cuadro).toContainText('Ahora sale otra cosa')
  await expect(cuadro.getByRole('button', { name: /en Hacienda$/ })).toHaveCount(0)
  const [bajado] = await Promise.all([page.waitForEvent('download'), cuadro.getByRole('button', { name: `Bajar el fichero de ${lista}` }).click()])
  expect(leerXml(await readFile((await bajado.path())!, 'utf8'))).toEqual({ nif: NIF, nombre: expect.any(String), ejercicio: ANO, resultadoCents: aprobado, modalidad: 'individual' })

  // Encendido: un clic, y solo la que está lista.
  presenta = true
  await page.reload()
  await abrir.click({ timeout: 45_000 })
  await expect(cuadro.getByRole('checkbox')).toBeChecked({ timeout: 45_000 })
  await page.screenshot({ path: `docs/conta/capturas/renta/presentar-${info.project.name}.png` })
  await cuadro.getByRole('button', { name: 'Presentar 1 en Hacienda' }).click()
  await expect(cuadro.getByRole('status')).toHaveText('Presentada 1 renta.', { timeout: 30_000 })
  await expect(cuadro.getByRole('list', { name: 'Lo que ha salido' })).toContainText('con su justificante guardado')
  expect(mandadas).toHaveLength(1)
  expect(mandadas[0].presentar).toBe(suya)
  expect(leerXml(mandadas[0].xml)?.resultadoCents).toBe(aprobado)
  expect(errores).toEqual([])
})

test('ya presentada: el cliente ve en su enlace qué le sale y su justificante', async ({ page }, info) => {
  const errores: string[] = [], casa = { ok: true, despacho: 'Despacho de Prueba', color: null }
  page.on('pageerror', (e) => errores.push(e.message))
  // Lo que contesta el servidor se simula: solo hay un justificante de verdad si se presenta en Hacienda.
  await page.route(/\/functions\/v1\/conta-renta-papeles/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify((r.request().postDataJSON() as { clave?: string } | null)?.clave
    ? { ...casa, estado: 'presentada', ejercicio: ANO, resultado_cents: -45_010, csv: 'ABCD1234EFGH5678', presentada_at: '2026-05-01T10:00:00Z', justificante: 'https://ejemplo.test/justificante.pdf' }
    : { ...casa, estado: 'pide_clave' }) }))
  await page.goto(`/mi-renta.html#${'a'.repeat(32)}`)
  await page.getByLabel('Los cuatro últimos').fill('678Z')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: `Tu renta de ${ANO} está presentada` })).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText('450,10 €')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Descargar el justificante' })).toHaveAttribute('href', 'https://ejemplo.test/justificante.pdf')
  await page.screenshot({ path: `docs/conta/capturas/renta/justificante-${info.project.name}.png` })
  expect(errores).toEqual([])
})
