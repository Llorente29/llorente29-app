// tests/e2e/conta/gre1/grupos.spec.ts
//
// GRE1 (26/12) · Los grupos de empresas y sus informes juntos, con el menú nuevo y un grupo inventado (datos.ts). Lo que contesta la base va por
// la red, con la forma de la migración 20261226T1400: sus cuentas las prueba supabase/staging/sql/20261226_gokp3x_gre1_grupos_de_empresas_prueba.sql.
//   1. Clientes › Grupos de empresas: crear uno, marcar sus empresas, guardar y «Ver informes».
//   2. Las cuatro vistas: una columna por empresa, «Entre ellas» y «Grupo»; lo que no casa se dice; el I.V.A., sin «Entre ellas».
//   3. Contabilidad › Informes del grupo: si la empresa abierta no está en ninguno, se dice y se lleva a donde se mete.

import { expect, test, type Page, type Route } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { CUENTA_A, entrarComo } from '../sesion'
import { EMPRESAS, ESTE, GRUPO, IVA, NORTE, SALDOS, SUR, grupoInventado } from './datos'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })
const DIR = 'docs/conta/capturas/gre1'
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cuerpo) })
type Pedido = { p_grupo: string | null; p_nombre: string; p_empresas: string[]; p_company: string }
const pedido = (r: Route) => JSON.parse(r.request().postData() ?? '{}') as Pedido

async function preparar(page: Page, grupos: ReturnType<typeof grupoInventado>[]) {
  const estado = { grupos, guardados: [] as Pedido[] }
  await page.route('**/rest/v1/rpc/conta_grupos', (r) => json(r, { puede: true, grupos: estado.grupos, empresas: EMPRESAS }))
  await page.route('**/rest/v1/rpc/conta_grupo_guardar', (r) => {
    const p = pedido(r)
    estado.guardados.push(p)
    estado.grupos = [grupoInventado(p.p_empresas, p.p_nombre)]
    return json(r, { id: GRUPO, texto: `Guardado: ${p.p_nombre}, con ${p.p_empresas.length} empresas.` })
  })
  await page.route('**/rest/v1/rpc/conta_grupo_saldos', (r) => json(r, SALDOS[pedido(r).p_company]))
  await page.route('**/rest/v1/rpc/conta_grupo_iva', (r) => json(r, IVA[pedido(r).p_company]))
  await entrarComo(page, CUENTA_A.email, { menu: 'nuevo' })
  return estado
}
async function foto(page: Page, nombre: string) {
  mkdirSync(DIR, { recursive: true })
  await page.screenshot({ path: `${DIR}/gre1_${nombre}_${test.info().project.name}.png`, fullPage: true })
}
const fila = (page: Page, nombre: string) => page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: nombre }) })

test('se crea un grupo, se marcan sus empresas y se abren sus informes', async ({ page }) => {
  const estado = await preparar(page, [])
  await page.goto('/conta/despacho/grupos')
  await expect(page.getByText('Todavía no hay ningún grupo.')).toBeVisible()
  await page.getByLabel('Nombre del grupo nuevo').fill('Grupo Inventado')
  await page.getByRole('button', { name: 'Crear grupo' }).click()
  await page.getByLabel('Norte Inventada, S.L.').check()
  await page.getByLabel('Sur Inventada, S.L.').check()
  await expect(page.getByText('2 empresas marcadas')).toBeVisible()
  await foto(page, 'grupo')
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByText('Guardado: Grupo Inventado, con 2 empresas.')).toBeVisible()
  expect(estado.guardados.map((g) => [g.p_grupo, g.p_nombre, g.p_empresas])).toEqual([[null, 'Grupo Inventado', []], [GRUPO, 'Grupo Inventado', [NORTE, SUR]]])
  await page.getByRole('button', { name: 'Ver informes' }).click()
  await expect(page).toHaveURL(new RegExp(`/conta/despacho/grupos/informes\\?grupo=${GRUPO}`))
  await expect(page.getByRole('heading', { name: 'Informes del grupo' })).toBeVisible()
  await expect(page.getByText('Casan.')).toBeVisible()
})

test('las cuatro vistas: cada empresa, «Entre ellas» y el grupo; lo que no casa se dice', async ({ page }) => {
  await preparar(page, [grupoInventado()])
  await page.goto('/conta/despacho/grupos/informes')
  await expect(page.getByRole('columnheader')).toHaveText(['Pérdidas y ganancias', 'Norte Inventada', 'Sur Inventada', 'Este Inventada', 'Entre ellas', 'Grupo'])
  await expect(fila(page, 'Importe neto de la cifra de negocios').getByRole('cell')).toHaveText(['172.400,00 €', '71.940,60 €', '16.900,00 €', '−4.100,00 €', '257.140,60 €'])
  await expect(page.getByText('No casan.')).toBeVisible()
  await expect(page.getByText('Sur Inventada ha facturado 100,00 € a Este Inventada, que tiene de gasto con ella 0,00 €.')).toBeVisible()
  await expect(page.getByText('Autónoma De Prueba: es un autónomo y no lleva balance. Aquí solo sale en IVA.')).toBeVisible()
  await foto(page, 'resultados')

  const vistas = page.getByRole('group', { name: 'Qué informe' })
  await vistas.getByRole('button', { name: 'Balance' }).click()
  await expect(fila(page, 'TOTAL ACTIVO').getByRole('cell').last()).toHaveText('108.485,75 €')
  await expect(page.getByText('el balance del grupo descuadra 21,00 €')).toBeVisible()
  await foto(page, 'balance')

  await vistas.getByRole('button', { name: 'Banco, cobros y pagos' }).click()
  await expect(fila(page, 'Pendiente de cobrar').getByRole('cell')).toHaveText(['14.520,00 €', '1.452,00 €', '0,00 €', '−4.961,00 €', '11.011,00 €'])

  await vistas.getByRole('button', { name: 'IVA' }).click()
  await expect(page.getByRole('columnheader')).toHaveText(['I.V.A.', 'Norte Inventada', 'Sur Inventada', 'Este Inventada', 'Autónoma De Prueba', 'Grupo'])
  await expect(fila(page, 'A ingresar').getByRole('cell').last()).toHaveText('6.601,05 €')
  await foto(page, 'iva')

  const bajada = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Excel' }).click()
  expect((await bajada).suggestedFilename()).toMatch(/^Grupo Inventado · IVA · \dT \d{4}\.xlsx$/)
  await expect(page.getByText(/^Bajado: Grupo Inventado/)).toBeVisible()
})

test('desde Contabilidad, una empresa que no está en ningún grupo lo dice', async ({ page }) => {
  await preparar(page, [grupoInventado([NORTE, SUR, ESTE])])
  await page.goto('/conta/informe-del-grupo')
  await expect(page.getByText('no está en ningún grupo')).toBeVisible()
  await page.getByRole('link', { name: 'Grupos de empresas' }).last().click()
  await expect(page).toHaveURL(/\/conta\/despacho\/grupos$/)
})
