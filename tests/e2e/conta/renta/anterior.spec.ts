// tests/e2e/conta/renta/anterior.spec.ts
//
// REN5 · «Traer rentas de 2024» en la mesa de 2025, contra staging, en ordenador y en móvil, como la administradora de la cuenta A: se eligen los
// ficheros, la vista previa dice de quién es cada renta y cuál no se ha podido leer, no se guarda nada hasta confirmar, y la renta abierta de ese
// cliente queda con la familia y la comunidad puestas. Todo de verdad contra la base; las personas y sus NIF son inventados (T11).
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo, pedirSesion, anonKey, STAGING_URL, type Sesion } from '../sesion'
import { clienteInventado } from './mesa-datos'

const ANO = 2025
async function rest(s: Sesion, ruta: string, method = 'GET', cuerpo?: unknown): Promise<unknown> {
  const r = await fetch(`${STAGING_URL}/rest/v1/${ruta}`, { method, body: cuerpo ? JSON.stringify(cuerpo) : undefined, headers: { apikey: anonKey(), Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' } })
  if (!r.ok) throw new Error(`${ruta}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`)
  return r.status === 204 ? null : await r.json()
}
/** Un NIF de una serie que no se expide (empieza por 000), distinto en cada ejecución. */
const nifInventado = (n: number) => { const d = n % 100_000; return `000${String(d).padStart(5, '0')}${'TRWAGMYFPDXBNJZSQVHLCKE'[d % 23]}` }
const renta = (nif: string, nombre: string, ejercicio: number) => ({ nif, nombre, ejercicio, resultado: -12345, datos: {
  modalidad: 'conjunta', comunidad: 'andalucia', presentada: '2025-05-14', casas: [{ uso: 'habitual', porcentaje: 50 }],
  personas: [{ papel: 'declarante', nombre, nif, nacimiento: '1980-05-01' }, { papel: 'conyuge', nombre: 'INVENTADO UNO', nacimiento: '1979-02-03' }, { papel: 'descendiente', nombre: 'INVENTADA DOS', nacimiento: '2015-06-07' }] } })

test('rentas del año anterior: vista previa, guardar y la familia puesta en la renta abierta', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const ahora = Date.now(), marca = `${info.project.name} ${ahora}`
  const ana = `Ana Anterior ${marca}`, zoe = `ZOE SIN FICHA ${marca}`, nif = nifInventado(ahora), nif2 = nifInventado(ahora + 50_000)
  const sesion = await pedirSesion(CUENTA_A.email)
  const cliente = await clienteInventado(sesion, CUENTA_A.id, ana)
  expect(await rest(sesion, `party?id=eq.${cliente}`, 'PATCH', { tax_id: nif })).toHaveLength(1)
  await rest(sesion, 'rpc/conta_renta_abrir', 'POST', { p_cuenta: CUENTA_A.id, p_ejercicio: ANO, p_clientes: [cliente] })
  await entrarComo(page, CUENTA_A.email)
  await page.goto(`/conta/renta/declaraciones?ano=${ANO}`)
  await page.getByRole('button', { name: `Traer rentas de ${ANO - 1}` }).click({ timeout: 30_000 })
  const dialogo = page.getByRole('dialog', { name: `Traer rentas de ${ANO - 1}` })
  await dialogo.getByLabel('Ficheros de las rentas').setInputFiles([
    { name: 'rentas.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ tipo: 'sumied-rentas-modelo-100', rentas: [renta(nif, 'ANTERIOR ANA', ANO - 1), renta(nif2, zoe, ANO - 1), renta(nif2, zoe, ANO - 2)] })) },
    { name: 'roto.pdf', mimeType: 'application/pdf', buffer: Buffer.from('esto no es un PDF') },
  ])
  const estado = dialogo.getByRole('status')
  await expect(estado).toContainText('Aún no se ha guardado nada. 2 rentas de 2024, 1 sin ficha de cliente, 1 de otro año, 1 sin poder leer.', { timeout: 30_000 })
  await expect(dialogo.getByRole('list', { name: 'No se han podido leer' })).toContainText('El PDF está dañado o lleva contraseña')
  const leidas = dialogo.getByRole('list', { name: 'Rentas leídas' }).getByRole('listitem')
  await expect(leidas).toHaveCount(3)
  await expect(leidas.filter({ hasText: ana })).toContainText('Conjunta · Andalucía · cónyuge, 1 hijo · 1 inmueble')
  await expect(leidas.filter({ hasText: 'Es la de 2023' }).getByRole('checkbox')).toBeDisabled()
  expect(await rest(sesion, `conta_renta_anterior?select=id&nif=in.(${nif},${nif2})`)).toEqual([])
  await page.screenshot({ path: `docs/conta/capturas/renta/anterior-vista-${info.project.name}.png` })
  await leidas.filter({ hasText: 'sin ficha de cliente' }).filter({ hasNotText: 'Es la de' }).getByRole('checkbox').uncheck()
  await dialogo.getByRole('button', { name: 'Guardar 1', exact: true }).click()
  await expect(estado).toContainText('1 renta de 2024 guardada. 1 renta abierta de 2025 ya tiene la familia puesta.', { timeout: 30_000 })
  expect(await rest(sesion, `conta_renta_anterior?select=nif&nif=in.(${nif},${nif2})`)).toEqual([{ nif }])
  await dialogo.getByRole('button', { name: 'Ver la mesa' }).click()

  await page.getByRole('searchbox', { name: `Buscar en Rentas de ${ANO}` }).fill(ana)
  await page.getByRole('list', { name: `Tablero de Rentas de ${ANO}` }).getByRole('article').getByText(ana).click()
  const panel = page.getByRole('region', { name: `${ana}, al lado` })
  await expect(panel).toContainText('INVENTADO UNO', { timeout: 30_000 })
  await expect(panel).toContainText('INVENTADA DOS')
  await page.screenshot({ path: `docs/conta/capturas/renta/anterior-panel-${info.project.name}.png` })
  expect(errores).toEqual([])
})
