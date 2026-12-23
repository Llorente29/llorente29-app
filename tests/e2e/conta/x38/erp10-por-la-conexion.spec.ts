/// <reference lib="dom" />
// tests/e2e/conta/x38/erp10-por-la-conexion.spec.ts
//
// X38 · Que la conexión con ERP10 haga lo mismo que el Excel (para QBO, una sociedad: serie 1, sin retención). En el ordenador a 1366 × 768, CONTRA
// STAGING con un ERP10 SIMULADO (tests/conta/erp10/simulado.ts): nunca el de verdad. Las funciones del servidor
// (conta-erp10-leer y conta-erp10-escribir) se sustituyen en el navegador por las mismas piezas (_shared: el cliente,
// sacarYApuntar, lo que sale desde la base), con el código de empresa de Ajustes (el 0007: la «copia de pruebas»). En el
// carril de la e2e, con la cuenta A y su empresa de pruebas, con la sesión del administrador:
//   1. Una factura emitida de este mes, sin retención (como las de una sociedad), con su PDF, por el camino de verdad.
//   2. «Sacar a ERP10»: antes de pulsar se ve a qué empresa de ERP10 va (código y nombre que da ERP10) y cuántas de cada
//      serie, «con su PDF» si todas lo llevan. Entra la nuestra, en su serie, con su cliente, su IVA y su PDF, sin retención.
//      (La retención por la conexión, para la autónoma en 2027, la prueban las unitarias del X38.)
//   3. «Mirar una factura de ERP10» (solo lee): la que acaba de entrar, en texto para copiar.
//   4. Ajustes › Salida a ERP10: con algo ya salido, cambiar el código pide confirmar y dice qué pasa; «No» lo deja como estaba.
// Datos inventados y que se ven inventados (T11): NIF B00000000, «Cliente Inventado X38».

import { test, expect, type Page, type Route } from '@playwright/test'
import { CARRIL, CUENTA_A, STAGING_URL, anonKey, enCarril, entrarComo, type Sesion } from '../sesion'
import { rest } from '../api'
import { ClienteErp10, facturaEnTexto, type AlmacenToken } from '../../../../supabase/functions/_shared/erp10Cliente'
import { erp10Simulado, type EmpresaSimulada } from '../../../conta/erp10/simulado'
import type { Envio, PuertoEscribir } from '../../../../supabase/functions/_shared/erp10Escribir'
import { sacarYApuntar } from '../../../../supabase/functions/_shared/erp10Sacar'
import { carpetaDe, loQueSaleDesdeLaBase, pedidasDelCuerpo } from '../../../../supabase/functions/_shared/erp10DesdeLaBase'

test.skip(CARRIL === null, 'El X38 escribe en la cuenta A (la salida, una emitida, el lote): necesita su carril.')

const DIR = 'docs/conta/capturas/x38'
const EMPRESA_A = enCarril('3b34403a-a7d6-4a48-a8d7-737e8cababdc')
const QUIEN = 'Prueba e2e X38'
const PDF = '%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n'
const COPIA = 'COPIA DE PRUEBAS INVENTADA'
const sinToken: AlmacenToken = { leer: async () => null, guardar: async () => {}, caida: async () => {} }
const hoyEnMadrid = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

async function api<T = unknown>(s: Sesion, metodo: 'GET' | 'POST' | 'PATCH', ruta: string, cuerpo?: unknown): Promise<T> {
  const r = await rest<T>(s, metodo, ruta, cuerpo)
  if (r.status >= 300) throw new Error(`${metodo} ${ruta.split('?')[0]}: HTTP ${r.status} · ${JSON.stringify(r.datos).slice(0, 300)}`)
  return r.datos
}
function vigilar(page: Page): string[] {
  const errores: string[] = []
  page.on('pageerror', (e) => { errores.push(e.message); console.log(`[error de la página] ${e.message}`) })
  return errores
}
async function cuenta(s: Sesion, hoja: string, nombre: string, vale: (c: { code: string; name: string }) => boolean = () => true): Promise<{ id: string; code: string }> {
  const hay = await api<{ id: string; code: string; name: string }[]>(s, 'GET', `company_account?select=id,code,name&company_id=eq.${EMPRESA_A}&code=like.${hoja}*&order=code`)
  const ya = hay.find(vale)
  return ya ?? await api<{ id: string; code: string }>(s, 'POST', 'rpc/company_account_add', { p_company: EMPRESA_A, p_hoja: hoja, p_nombre: nombre, p_quien_nombre: QUIEN })
}

/** Las claves de la cuenta (inventadas): sola en su carril no las ha dejado ninguna otra prueba, y sin ellas no se saca nada. */
async function conectar(s: Sesion): Promise<void> {
  const [con] = await api<{ id: string }[]>(s, 'GET', 'connector?select=id&code=eq.erp10')
  if (!con) throw new Error('Staging no tiene el conector erp10.')
  const ya = await api<{ id: string }[]>(s, 'GET', `account_connector?select=id&account_id=eq.${CUENTA_A.id}&connector_id=eq.${con.id}&scope=eq.account`)
  if (!ya.length) await api(s, 'POST', 'account_connector', { account_id: CUENTA_A.id, connector_id: con.id, scope: 'account', status: 'connected', config: { nombre_bd: 'DESPACHO_INVENTADO' }, created_by_name: QUIEN })
}

/** La salida a la empresa de la prueba (0007) y una emitida de hoy, sin retención, con su PDF, por el camino de verdad. */
async function preparar(s: Sesion, hoy: string): Promise<{ numero: string; nif: string }> {
  await api(s, 'POST', 'rpc/conta_erp10_salida_poner', { p_company: EMPRESA_A, p_encender: true, p_codigo: '0007', p_largo: 8, p_desde: `${hoy.slice(0, 8)}01`, p_quien_nombre: QUIEN })
  const [c] = await api<{ tax_id: string | null }[]>(s, 'GET', `company?select=tax_id&id=eq.${EMPRESA_A}`)
  const nif = c?.tax_id ?? 'B00000000'
  if (!c?.tax_id) await api(s, 'PATCH', `company?id=eq.${EMPRESA_A}`, { tax_id: nif })
  const [t21] = await api<{ id: string }[]>(s, 'GET', 'tax_rate?select=id&is_system=is.true&valid_to=is.null&code=eq.iva_general')
  if (!t21) throw new Error('Falta el IVA general del sistema.')
  const ventas = await cuenta(s, '705', 'Servicios inventados X38')
  await cuenta(s, '477', 'IVA repercutido 21 %', (x) => x.code !== '47700000' && /21/.test(x.name))
  const alta = (party: string | null) => rest<{ party_id: string }>(s, 'POST', 'rpc/party_save_customer',
    { p_account: CUENTA_A.id, p_party: party, p_nombre: 'Cliente Inventado X38, S.L.', p_nif: 'B00000000', p_datos: {}, p_quien_nombre: QUIEN })
  let r = await alta(null)
  const otro = r.status >= 300 ? JSON.stringify(r.datos).match(/MISMO_NIF ([0-9a-f-]{36})/)?.[1] : undefined
  if (otro) r = await alta(otro)
  if (r.status >= 300) throw new Error(`party_save_customer: HTTP ${r.status} · ${JSON.stringify(r.datos).slice(0, 300)}`)
  const f = await api<{ id: string }>(s, 'POST', 'rpc/conta_venta_guardar', {
    p_company: EMPRESA_A, p_id: null, p_datos: { cliente_id: r.datos.party_id, fecha: hoy },
    p_lineas: [{ concepto: 'Servicio inventado X38', cantidad: 1, precio: 100, tipo_id: t21.id, cuenta_id: ventas.id }], p_quien_nombre: QUIEN,
  })
  const emitida = await api<{ numero: string }>(s, 'POST', 'rpc/conta_venta_emitir', { p_id: f.id, p_quien_nombre: QUIEN })
  const ruta = `${CUENTA_A.id}/ventas/${f.id}/x38-e2e.pdf`
  const sube = await fetch(`${STAGING_URL}/storage/v1/object/conta-documentos/${ruta}`, {
    method: 'POST', headers: { apikey: anonKey(), Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/pdf' }, body: PDF,
  })
  if (!sube.ok) throw new Error(`Subir el PDF: HTTP ${sube.status}`)
  const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(PDF)))].map((b) => b.toString(16).padStart(2, '0')).join('')
  await api(s, 'POST', 'rpc/conta_venta_pdf_guardar', { p_id: f.id, p_ruta: ruta, p_sha256: sha, p_bytes: PDF.length })
  return { numero: emitida.numero, nif }
}

/**
 * Las dos funciones del servidor, sustituidas por sus piezas contra el ERP10 simulado (la empresa 7: la «copia»). Lo que
 * ya ha salido de las otras clases, como si su prueba estuviera hecha pero sin comprobar: así solo salen las emitidas.
 */
async function servidorDeMentira(page: Page, s: Sesion, empresa: EmpresaSimulada, nif: string) {
  const sim = erp10Simulado({ empresas: { 7: empresa } })
  const cliente = () => new ClienteErp10({
    base: 'https://erp10.invalid', nombreBd: 'DESPACHO_INVENTADO', claves: { client_id: 'cliente-inventado', client_secret: 'x', username: 'x', password: 'codigo-inventado' },
    lista: [{ companyId: EMPRESA_A, codEmpresa: '0007', nif }], codEmpresa: '0007', almacen: sinToken, fetch: sim.fetch, escribir: true,
  })
  const filas = new Map<string, Envio & { clase: string; creado_en: string }>()
  const ayer = new Date(Date.now() - 86_400_000).toISOString(), manana = new Date(Date.now() + 86_400_000).toISOString()
  const primeras = [
    { clase: 'emitida', creado_en: ayer, dia: false }, { clase: 'recibida', creado_en: manana, dia: false },
    { clase: 'asiento', creado_en: manana, dia: false }, { clase: 'emitida', creado_en: manana, dia: true },
  ].map((x, i) => ({ id: `p-${i}`, entry_id: `00000000-0000-4000-8000-00000000038${i}`, estado: 'en_erp10', erp10_serie: '1', erp10_documento: 1 + i, cambiado_en: x.creado_en, ...x }))
  await page.route((u) => u.pathname.endsWith('/rest/v1/conta_erp10_envio'), (route: Route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify([...primeras, ...[...filas.values()].filter((x) => x.estado === 'en_erp10').map((x) => ({ ...x, cambiado_en: x.creado_en }))]),
  }))
  await page.route((u) => u.pathname.endsWith('/rest/v1/conta_erp10_igualado'), (route: Route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify([{ id: 'igualado-x38', igualado_en: new Date().toISOString() }]),
  }))
  await page.route('**/functions/v1/conta-erp10-leer', async (route: Route) => {
    const b = route.request().postDataJSON() as { accion: string; ejercicio?: string; serie?: string; documento?: number; mes?: string }
    const responder = (status: number, cuerpo: unknown) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(cuerpo) })
    try {
      const c = cliente()
      if (b.accion === 'empresa') return responder(200, { ok: true, ...(await c.empresaAbierta()) })
      if (b.accion === 'mirar') {
        const r = await c.facturaConSuAsiento(String(b.ejercicio), String(b.serie), Number(b.documento))
        return responder(200, { ok: true, texto: `Empresa 7 de ERP10 · asiento ${b.ejercicio}/${b.serie}/${b.documento}\n${facturaEnTexto(r.factura, r.asiento)}` })
      }
      // R16c · Como la función de verdad: el mes, AAAA-MM. La pantalla mandaba AAAA-MM-DD y aquí se le decía que sí.
      if (b.accion === 'intercalados') return /^\d{4}-\d{2}$/.test(String(b.mes)) ? responder(200, { ok: true, aviso: null }) : responder(400, { error: 'falta mes (AAAA-MM)' })
      return responder(200, { ok: true, frase: 'Conectada con ERP10.', enErp10: [], pdf: [], deSumied: [], ultimoConApuntes: null, filas: [], lineas: 0, documentos: [] })
    } catch (e) { return responder(409, { error: e instanceof Error ? e.message : String(e) }) }
  })
  await page.route('**/functions/v1/conta-erp10-escribir', async (route: Route) => {
    const b = route.request().postDataJSON() as { company_id: string; mes: string; quien: string | null }
    const responder = (status: number, cuerpo: unknown) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(cuerpo) })
    try {
      const leer = (fn: string) => api<Record<string, unknown>>(s, 'POST', `rpc/${fn}`, { p_company: b.company_id, p_mes: b.mes })
      const [sal] = await api<{ carpeta_pdf: string | null; codigo_erp10: string | null }[]>(s, 'GET', `conta_erp10_salida_empresa?select=carpeta_pdf,codigo_erp10&company_id=eq.${b.company_id}`)
      const base = await loQueSaleDesdeLaBase({
        porSalir: await leer('conta_erp10_por_salir'), recibidas: await leer('conta_erp10_recibidas_por_salir'), emitidas: await leer('conta_erp10_emitidas_por_salir'),
        asientos: await leer('conta_erp10_asientos_por_salir'), dias: await leer('conta_erp10_dias_tpv_por_salir'), carpeta: carpetaDe(sal?.carpeta_pdf, sal?.codigo_erp10),
      }, pedidasDelCuerpo(b))
      const c = cliente()
      const p: PuertoEscribir = {
        hoy: hoyEnMadrid(), empresa: '7',
        tomar: async (id, clase) => {
          const f = filas.get(id)
          if (f && f.estado !== 'no_pudo') return { tomado: false, envio: f }
          const n = { id: `e-${id}`, entry_id: id, estado: 'enviando' as const, erp10_ejercicio: null, erp10_serie: null, erp10_documento: null, enlazada: false, pdf: null, motivo: null, intentos: (f?.intentos ?? 0) + 1, lote_id: null, clase, creado_en: new Date().toISOString() }
          filas.set(id, n)
          return { tomado: true, envio: n }
        },
        poner: async (id, cambios) => { Object.assign([...filas.values()].find((x) => x.id === id)!, cambios) },
        pdf: async () => new TextEncoder().encode(PDF),
        erp10: { ...c, tieneSubcuenta: (k) => c.tieneSubcuenta(k), crearSubcuenta: (x) => c.crearSubcuenta(x), facturasDelMes: (m) => c.facturasDelMes(m), altaFactura: (fd) => c.altaFactura(fd), subirDocumento: (d) => c.subirDocumento(d), series: () => c.series() },
      }
      const r = await sacarYApuntar(base, {
        ...p,
        apuntar: async (partidas, huella) => {
          const l = await api<{ lote: string }>(s, 'POST', 'rpc/conta_erp10_lote_apuntar', { p_company: b.company_id, p_mes: b.mes, p_quien_nombre: b.quien, p_partidas: partidas, p_ficheros: [{ nombre: 'ERP10 (por la conexión)', filas: partidas.length, huella }] })
          return { lote: l.lote }
        },
        apuntado: async () => {},
      })
      return responder(200, { ok: true, ...r, empresa: '0007' })
    } catch (e) { return responder(409, { error: e instanceof Error ? e.message : String(e) }) }
  })
}

test('X38 · 1366 × 768: a qué empresa de ERP10 va, cada serie por la conexión; mirar una factura; cambiar la empresa pide confirmar', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 1440) < 768, 'En el ordenador (encargo X38).')
  test.setTimeout(300_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  const s = await entrarComo(page, CUENTA_A.email)
  const errores = vigilar(page)
  const hoy = hoyEnMadrid()
  const mesTexto = `${['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][Number(hoy.slice(5, 7)) - 1]} de ${hoy.slice(0, 4)}`
  await conectar(s)
  const { numero, nif } = await preparar(s, hoy)
  const empresa: EmpresaSimulada = { cif: nif, apuntes: [], nombre: COPIA, retencionCuenta: '47300000' }
  await servidorDeMentira(page, s, empresa, nif)
  await page.route('**/functions/v1/connector-credentials', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, hasCredentials: true }) }))

  // 2 · Antes de pulsar: a qué empresa de ERP10 va (código y nombre) y cuántas de cada serie.
  await page.goto('/conta/libros/cierre/salida-erp10', { waitUntil: 'load' })
  await expect(page.getByRole('heading', { name: 'Salida a ERP10', level: 1 })).toBeVisible({ timeout: 40_000 })
  const sacar = page.getByRole('button', { name: 'Sacar a ERP10' })
  await expect(sacar).toBeEnabled({ timeout: 40_000 })
  await sacar.click()
  const aviso = page.getByRole('alertdialog', { name: 'Sacar a ERP10' })
  await expect(aviso.locator('[data-prueba="empresa-erp10"]')).toHaveText(`Empresa de ERP10: 7 · ${COPIA}`, { timeout: 30_000 })
  await expect(aviso).toContainText(new RegExp(`Van a entrar en ERP10 \\(empresa 7 · ${COPIA}\\): \\d+ facturas? de la serie \\S+.* de ${mesTexto}`))
  await expect(aviso).not.toContainText(/API|token/)
  await page.screenshot({ path: `${DIR}/confirmar-1366.png` })
  await aviso.getByRole('button', { name: 'Meterlas en ERP10' }).click()

  // Entra la nuestra, en su serie, con su cliente y su IVA, sin retención, y su PDF.
  await expect(page.locator('.cxe-hecho')).toContainText('Han entrado en ERP10', { timeout: 90_000 })
  const suya = (empresa.facturas ?? []).find((f) => f.NumeroFactura === numero)
  expect(suya, 'la factura ha entrado').toBeTruthy()
  expect(suya).toMatchObject({ TipoAsiento: 1, CifCliente: 'B00000000', BaseImponible1: 100, PorcentajeIVA1: 21, CuotaIVA1: 21, TotalFactura: 121 })
  expect(Object.keys(suya!).filter((k) => /Retencion/.test(k)), 'sin retención: ningún campo de retención').toEqual([])
  expect(String(suya!.CuentaCliente)).toMatch(/^43\d{6}$/)
  expect((empresa.pdfs ?? []).some((x) => x.Documento === Number(suya!.Documento))).toBe(true)
  await page.screenshot({ path: `${DIR}/entrado-1366.png` })

  // 3 · Mirar una factura de ERP10 (solo lee): la que acaba de entrar, en texto para copiar.
  await page.goto('/conta/libros/cierre/salida-erp10', { waitUntil: 'load' })
  const tarjeta = page.getByRole('region', { name: 'Conexión con ERP10' })
  await expect(tarjeta).toContainText('Código de empresa 0007', { timeout: 40_000 })
  await tarjeta.getByRole('button', { name: 'Ver la conexión' }).click()
  const mirar = tarjeta.getByRole('group', { name: 'Mirar una factura de ERP10' })
  await mirar.getByLabel('Año').fill(String(suya!.Ejercicio))
  await mirar.getByLabel('Serie').fill(String(suya!.Serie))
  await mirar.getByLabel('Número de asiento').fill(String(suya!.Documento))
  await mirar.getByRole('button', { name: 'Mirar' }).click()
  const leido = mirar.getByRole('textbox', { name: 'Lo leído de la factura, para copiar' })
  await expect(leido).toHaveValue(/Bases 100 · Cuotas 21 · TotalFactura 121/, { timeout: 30_000 })
  await expect(leido).toHaveValue(/TotalFactura = bases \+ cuotas − retención: sí · = bases \+ cuotas: sí/)
  expect(await leido.inputValue()).not.toContain('Cliente Inventado')
  await mirar.scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${DIR}/mirar-1366.png` })

  // 4 · Ajustes: con algo ya salido, cambiar el código pide confirmar y dice qué pasa; «No» lo deja como estaba.
  await page.goto('/conta/ajustes/ejercicio', { waitUntil: 'load' })
  const ficha = page.getByRole('form', { name: 'Salida a ERP10' })
  await expect(ficha).toBeVisible({ timeout: 40_000 })
  const codigo = ficha.getByLabel('Código de la empresa en ERP10')
  await expect(codigo).toHaveValue('0007', { timeout: 30_000 })
  await codigo.fill('0901')
  await ficha.getByRole('button', { name: 'Guardar' }).click()
  const otra = page.getByRole('alertdialog', { name: 'Cambiar la empresa de ERP10' })
  await expect(otra).toContainText('Vas a pasar de la empresa 0007 a la 0901 de ERP10. Lo que salió a la 0007 deja de contar como salido')
  await otra.scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${DIR}/cambiar-empresa-1366.png` })
  await otra.getByRole('button', { name: 'No, dejar la 0007' }).click()
  await expect(codigo).toHaveValue('0007')
  await expect(otra).toHaveCount(0)
  expect(errores).toEqual([])
})
