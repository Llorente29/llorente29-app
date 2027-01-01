// tests/e2e/conta/renta/prerenta.spec.ts
//
// REN4 · «Preparar pre-rentas» en la mesa, contra staging, en ordenador y en móvil, como la administradora de la cuenta A: salen los autónomos
// marcados (los de módulos, sin marcar y con su porqué), se preparan, uno sale con cifra y el otro sin ella y se dice por qué, la tarjeta lleva
// «Aprox.», el panel dice lo que falta, y al cambiar la familia la pre-renta queda vieja y se vuelve a calcular. Y un enlace a la ficha del CRM
// de una renta abre la mesa. La mesa, las rentas, la familia y lo que se guarda son de verdad. Los LIBROS (los de una traductora inventada) y a
// quién se le puede hacer se SIMULAN en lo que lee el navegador, y el paso de los libros se comprueba y no se manda (lo prueba el SQL de la tanda):
// staging no recibe facturas. Todo inventado (T11).
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo, pedirSesion, anonKey, STAGING_URL, type Sesion, conCrmContratado } from '../sesion'
import { clienteInventado } from './mesa-datos'

const ANO = 2025
const ACT = 'c3e40000-0000-4000-8000-0000000e2e01', E1 = 'c3e40000-0000-4000-8000-0000000e2e11', E2 = 'c3e40000-0000-4000-8000-0000000e2e12'
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '*/*' }, body: JSON.stringify(cuerpo) })
const uno = (r: Route, filas: unknown[]) => (r.request().headers().accept?.includes('vnd.pgrst.object') ? json(r, filas[0] ?? null) : json(r, filas))
const casillas = (c19: number) => Object.fromEntries(Array.from({ length: 19 }, (_, i) => [String(i + 1).padStart(2, '0'), i === 18 ? c19 : 0]))

async function rpc<T>(s: Sesion, fn: string, cuerpo: unknown): Promise<T> {
  const r = await fetch(`${STAGING_URL}/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(cuerpo), headers: { apikey: anonKey(), Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json' } })
  if (!r.ok) throw new Error(`${fn}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`)
  return await r.json() as T
}

/** Los libros de cada empresa inventada: 30.000 € de ingresos con 1.500 € retenidos, 3.000 € de cuota y tres 130 pagados. La segunda, sin nada. */
async function simular(page: Page, filas: unknown[], rentas: Record<string, string>) {
  const de = (r: Route) => decodeURIComponent(r.request().url())
  const conLibros = (r: Route) => de(r).includes(E1)
  const nuestra = (r: Route) => de(r).includes(E1) || de(r).includes(E2)
  await page.route(/\/rpc\/conta_renta_prerenta_candidatos/, (r) => json(r, filas))
  await page.route(/\/rpc\/conta_renta_pasar_libros/, (r) => {
    const c = JSON.parse(r.request().postData() ?? '{}') as Record<string, unknown>
    return json(r, { declaracion_id: rentas[String(c.p_company)], creada: false, casillas: 4, sustituidas: 0, actividades: 1 })
  })
  await page.route(/\/rest\/v1\/company_tax_profile\?/, (r) => (nuestra(r) ? uno(r, [{ tax_regime: 'directa_simplificada', proponer_bloqueo: null }]) : r.fallback()))
  await page.route(/\/rest\/v1\/conta_grupo_estimacion\?/, (r) => json(r, (de(r).includes('gastos') ? [['08', 'SEGURIDAD SOCIAL EMPRESA', '02']] : [['01', 'INGRESOS DE EXPLOTACIÓN', '01']])
    .map(([codigo, descripcion, casilla]) => ({ codigo, descripcion, tipo_oficial: descripcion, casilla_130: casilla, no_computa: false }))))
  await page.route(/\/rest\/v1\/company_activity\?/, (r) => (nuestra(r) ? json(r, [{ id: ACT, kind: 'professional', iae_code: '2_774', description: 'Traducciones', started_on: '2015-01-01', ended_on: null, is_main: true, erp10_number: 1, vat_regime: 'general', income_group: '01', expense_group: '08' }]) : r.fallback()))
  await page.route(/\/rest\/v1\/conta_estimacion_emitida\?/, (r) => (nuestra(r) ? json(r, conLibros(r) ? [{ id: 'c3e40000-0000-4000-8000-0000000e1001', ejercicio: ANO, numero: 1, factura: 'E-1', fecha: `${ANO}-05-10`, actividad_id: ACT, actividad_erp10: 1,
    cliente_nombre: 'CLIENTE DE EJEMPLO, S.L.', cliente_nif: 'B00000000', grupo: '01', concepto: 'Traducciones', tramos: [{ base: 30000, pct: 21, cuota: 6300 }], base: 30000, iva: 6300, retencion_pct: 5, retencion: 1500, total: 34800,
    cobro_fecha: null, cobro_importe: null, cobro_datos: null, creado_por_nombre: 'ERP10', creado_en: `${ANO}-05-10` }] : []) : r.fallback()))
  await page.route(/\/rest\/v1\/conta_otro_movimiento\?/, (r) => (nuestra(r) ? json(r, conLibros(r) && de(r).includes('eq.gasto') ? [{ id: 'c3e40000-0000-4000-8000-0000000e2001', account_id: CUENTA_A.id, company_id: E1, tipo: 'gasto', ejercicio: ANO, numero: 1,
    fecha: `${ANO}-05-31`, actividad_id: ACT, tercero_nombre: 'TESORERÍA DE EJEMPLO', tercero_nif: 'Q0000000A', cobro_fecha: null, cobro_medio: null, cobro_vence: null, cobro_datos: null, creado_en: `${ANO}-05-31T09:00:00Z`, creado_por_nombre: 'Usuario de ejemplo' }] : []) : r.fallback()))
  await page.route(/\/rest\/v1\/conta_otro_movimiento_linea\?/, (r) => json(r, [{ movimiento_id: 'c3e40000-0000-4000-8000-0000000e2001', posicion: 1, grupo: '08', concepto: 'Cuota de autónomos', importe: 3000 }]))
  await page.route(/\/rest\/v1\/conta_modelo_fraccionado\?/, (r) => (nuestra(r) ? json(r, conLibros(r) && de(r).includes(`ejercicio=eq.${ANO}`) ? [1, 2, 3, 4].map((t) => ({ trimestre: t, estado: 'presentado', origen: 'sumied', casillas: casillas(t === 4 ? 0 : 700),
    presentado_el: `${ANO + 1}-01-20`, presentado_en: `${ANO + 1}-01-20T10:00:00Z` })) : []) : r.fallback()))
}

test('pre-rentas: preparar varias, ver lo que falta, volver a calcular y el enlace de la ficha', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const marca = `${info.project.name} ${Date.now()}`
  const ana = `Ana Prerenta ${marca}`, bea = `Bea Prerenta ${marca}`, carlos = `Carlos Prerenta ${marca}`
  const sesion = await pedirSesion(CUENTA_A.email)
  const p1 = await clienteInventado(sesion, CUENTA_A.id, ana), p2 = await clienteInventado(sesion, CUENTA_A.id, bea)
  await rpc(sesion, 'conta_renta_abrir', { p_cuenta: CUENTA_A.id, p_ejercicio: ANO, p_clientes: [p1, p2] })
  const lista = await rpc<{ id: string; titular_party_id: string; registro_id: string }[]>(sesion, 'conta_renta_lista', { p_cuenta: CUENTA_A.id, p_ejercicio: ANO })
  const r1 = lista.find((x) => x.titular_party_id === p1)!, r2 = lista.find((x) => x.titular_party_id === p2)!
  const fila = (cliente: string, nombre: string, company_id: string, regimen: string, declaracion_id: string | null) => ({ cliente, nombre, company_id, regimen, codigo_postal: '28001', provincia: null, activo: true, declaracion_id, estado: declaracion_id ? 'borrador' : null })
  await entrarComo(page, CUENTA_A.email)
  await simular(page, [fila(p1, ana, E1, 'directa_simplificada', r1.id), fila(p2, bea, E2, 'directa_simplificada', r2.id), fila('c3e40000-0000-4000-8000-0000000e2e99', carlos, E2, 'objetiva', null)], { [E1]: r1.id, [E2]: r2.id })
  const cuerpo = page.waitForRequest(/\/rpc\/conta_renta_pasar_libros/, { timeout: 90_000 })

  await page.goto(`/conta/renta/declaraciones?ano=${ANO}`)
  await page.getByRole('button', { name: 'Preparar pre-rentas' }).click({ timeout: 30_000 })
  const dialogo = page.getByRole('dialog', { name: `Preparar pre-rentas de ${ANO}` })
  await expect(dialogo.getByRole('checkbox', { name: new RegExp(ana) })).toBeChecked()
  await expect(dialogo.getByRole('checkbox', { name: new RegExp(carlos) })).toBeDisabled()
  await expect(dialogo).toContainText('En módulos: aún no se calcula')
  await page.screenshot({ path: `docs/conta/capturas/renta/prerenta-elegir-${info.project.name}.png` })
  await dialogo.getByRole('button', { name: 'Preparar 2', exact: true }).click()
  await expect(dialogo.getByRole('status')).toContainText('Calculada 1 pre-renta. Una se ha quedado sin cifra: mira el porqué.', { timeout: 60_000 })
  const salida = dialogo.getByRole('list', { name: 'Lo que ha salido' })
  await expect(salida.getByRole('listitem').filter({ hasText: bea })).toContainText('Sin ingresos ni gastos en 2025')
  await expect(salida.getByRole('listitem').filter({ hasText: ana })).toContainText('Aprox. a')
  await page.screenshot({ path: `docs/conta/capturas/renta/prerenta-salida-${info.project.name}.png` })
  // Lo que se manda a su declaración: los libros y, aparte, las retenciones y lo pagado con los 130.
  const libros = (await cuerpo).postDataJSON() as { p_actividades: Record<string, unknown>[] }
  expect(libros.p_actividades).toEqual([expect.objectContaining({ casillas: { '0171': 3_000_000, '0186': 300_000 } }), { pagos: { '0599': 150_000, '0604': 210_000 }, de: { trimestres: [1, 2, 3, 4] } }])
  await dialogo.getByRole('button', { name: 'Ver la mesa' }).click()

  // En la mesa, con su «Aprox.» y lo que falta.
  await page.getByRole('searchbox', { name: `Buscar en Rentas de ${ANO}` }).fill(ana)
  const tarjeta = page.getByRole('list', { name: `Tablero de Rentas de ${ANO}` }).getByRole('article')
  await expect(tarjeta).toHaveCount(1)
  await expect(tarjeta).toContainText('Aprox. a')
  await tarjeta.getByText(ana).click()
  const panel = page.getByRole('region', { name: `${ana}, al lado` })
  const pre = panel.getByRole('region', { name: 'Pre-renta' })
  await expect(pre).toContainText('1.500,00 €')
  await expect(pre).toContainText('2.100,00 €')
  await expect(pre).toContainText('Su fecha de nacimiento')
  await expect(pre).toContainText('Se toma Madrid por su domicilio fiscal')
  await pre.scrollIntoViewIfNeeded()
  await page.screenshot({ path: `docs/conta/capturas/renta/prerenta-panel-${info.project.name}.png` })

  // Cambia la familia: la pre-renta es de antes, y al volver a calcular va con lo de la comunidad nueva (Ceuta y su deducción).
  await panel.getByRole('button', { name: 'Apuntar cónyuge e hijos' }).click()
  const familia = page.getByRole('dialog', { name: `La familia de ${ana}` })
  await familia.getByRole('combobox', { name: /^Dónde vivía/ }).selectOption('ceuta')
  await familia.getByRole('button', { name: 'Guardar la familia' }).click()
  await expect(pre).toContainText('Algo ha cambiado en esta renta después de calcularla')
  await pre.getByRole('button', { name: 'Volver a calcular' }).click()
  await expect(pre).toContainText('Su actividad cuenta como hecha en Ceuta, con su deducción del 60 %')
  await expect(pre).not.toContainText('Algo ha cambiado')

  // REN11 · Las deducciones: se apuntan, se guardan de verdad, se ven en el panel, y al volver a calcular la pre-renta ya no las pide.
  await expect(pre).toContainText('apúntalas en «Deducciones»')
  const deducciones = panel.getByRole('region', { name: 'Deducciones' })
  await deducciones.getByRole('button', { name: 'Apuntar deducciones' }).click()
  const cuadro = page.getByRole('dialog', { name: `Las deducciones de ${ana}` })
  await cuadro.getByLabel('Instalación del punto de recarga').fill('mil')
  await cuadro.getByRole('button', { name: 'Guardar las deducciones' }).click()
  await expect(cuadro.getByRole('alert')).toContainText('no es un importe')
  await cuadro.getByLabel('Instalación del punto de recarga').fill('1.000')
  await page.screenshot({ path: `docs/conta/capturas/renta/deducciones-${info.project.name}.png` })
  await cuadro.getByRole('button', { name: 'Guardar las deducciones' }).click()
  await expect(page.locator('.tar-tostada')).toContainText('1 apuntada')
  await expect(deducciones).toContainText('1.000,00 €')
  await pre.getByRole('button', { name: 'Volver a calcular' }).click()
  await expect(pre).not.toContainText('apúntalas en «Deducciones»')

  // El enlace de los avisos y las tareas a su ficha del CRM abre la mesa.
  await conCrmContratado(page)
  await page.goto(`/conta/crm?ficha=${r1.registro_id}`)
  await expect(page).toHaveURL(/\/conta\/renta\/declaraciones\?.*ficha=/, { timeout: 30_000 })
  await expect(panel).toBeVisible({ timeout: 30_000 })
  expect(errores).toEqual([])
})
