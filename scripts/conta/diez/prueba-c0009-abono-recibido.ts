// scripts/conta/diez/prueba-c0009-abono-recibido.ts
//
// ESP7 (22/12) · ¿Admite la conexión un abono de proveedor? Medido en el ERP10 de QBO cómo quedan los metidos a mano (2026/2/97 y
// 2026/2/102: serie 2, TipoAsiento 2, TipoFactura 1, sin campos de rectificativa, todos los importes en negativo); lo que falta es
// darlo de alta por la conexión. La 99999 es de autónomos y no tiene facturas de sociedad: se prueba en la C0009, la copia de Diez.
//
// ESCRIBE en la C0009, y allí se quedan (no hay DELETE): con el «sí» de Julio (22/12, 19:04). Dos facturas inventadas: una recibida
// de 1,00 € de base y su abono entero. El abono entró con sus importes, pero ERP10 le hizo un asiento que no cuadra (629 y 472 al debe
// en positivo): con otro «sí» de Julio (22/12, 21:00), el mismo abono COMO RECTIFICATIVA (TipoRectificativa 2, con el número y la fecha
// de la que corrige), que es como van las de venta (ESP5) y a esas les hace bien el asiento. Los dos primeros solo se leen. Las arma la misma pieza que la salida a ERP10 (facturaRecibidaErp10) y se leen de vuelta.
//
// Frenos: la base es C0009, escrita aquí (el cliente no escribe en la C0008 sin `escribirEnReal`, que no se pasa); NUNCA DOS VECES:
// se busca antes por serie y número (inventado y único); y la salida es solo «@@ clave número» (D01 R2), por salida-segura.mjs.
//
//   DIEZ_LECTURA='{…}' npx tsx scripts/conta/diez/prueba-c0009-abono-recibido.ts

import { ClienteDiez, ErrorDiez, type AlmacenToken, type Factura } from '../../../supabase/functions/_shared/diezCliente.ts'
import { facturaRecibidaErp10, type RecibidaParaApi } from '../../../supabase/functions/_shared/erp10Escribir.ts'

const BD = 'C0009'
const FECHA = '2026-12-22'
const FACTURA = 'SUMIED-PRUEBA-ESP7-1'
const ABONO = 'SUMIED-PRUEBA-ESP7-A1'
const RECTIFICATIVA = 'SUMIED-PRUEBA-ESP7-R1'

/** Una cifra a la salida: «@@ clave valor». Un sí/no sale como 1/0. */
const di = (k: string, v: number | boolean) => console.log(`@@ ${k} ${typeof v === 'boolean' ? Number(v) : Math.trunc(v)}`)
const n2 = (x: unknown) => Math.round(Number(x ?? 0) * 100)

const cred = JSON.parse(process.env.DIEZ_LECTURA || 'null')
if (!cred) { console.log('Falta el secreto DIEZ_LECTURA.'); process.exit(1) }
let guardado: { token: string; expiresAt: string } | null = null
const almacen: AlmacenToken = { leer: async () => guardado, guardar: async (token, expiresAt) => { guardado = { token, expiresAt } }, caida: async () => { guardado = null } }
const c = new ClienteDiez({
  base: String(cred.base_url || 'https://apicon.diezsoftware.com'), nombreBd: BD,
  credenciales: { grant_type: cred.grant_type, client_id: cred.client_id, client_secret: cred.client_secret, username: cred.username, password: cred.password },
  almacen, escribir: true, pausaMs: 150,
})

/** La manda si no está (por serie y número, que es inventado y único) y la lee de vuelta, con su asiento. */
async function mandar(p: string, x: RecibidaParaApi, rectifica?: { numero: string; fecha: string }): Promise<void> {
  console.log(`@@ # ${p}`)
  const hecha = facturaRecibidaErp10(x)
  if ('porque' in hecha) { di(`${p}.no_se_arma`, true); process.exitCode = 1; return }
  const fd: Record<string, unknown> = { ...hecha.factura,
    ...(rectifica ? { TipoRectificativa: 2, NumeroFacturaRectificativa: rectifica.numero, FechaFacturaRectificativa: Number(rectifica.fecha.replace(/-/g, '')) } : {}) }
  const suyas = (await c.facturasDelMes(String(fd.Fecha).slice(0, 6)))
    .filter((f) => String(f.Serie) === fd.Serie && String(f.NumeroFactura) === fd.NumeroFactura)
  const docs = [...new Set(suyas.map((f) => Number(f.Documento)))]
  di(`${p}.ya_estaba`, docs.length)
  if (docs.length > 1) { process.exitCode = 1; return }
  let doc = docs[0] ?? 0
  if (!doc) {
    try { doc = Number((await c.enviarFactura(fd as unknown as Parameters<typeof c.enviarFactura>[0])).Documento); di(`${p}.aceptada`, true) }
    catch (e) { di(`${p}.aceptada`, false); di(`${p}.status`, e instanceof ErrorDiez ? e.status : 0); process.exitCode = 1; return }
  }
  di(`${p}.documento`, doc)
  const f = await c.get<Factura & Record<string, unknown>>(`/api/facturas/factura/${String(fd.Ejercicio)}/${String(fd.Serie)}/${doc}`)
  // Las claves, en minúsculas: salida-segura.mjs no deja pasar otras (el 22/12 la primera vez se comió estas seis).
  const campos = { total: 'TotalFactura', base: 'BaseImponible1', cuota: 'CuotaIVA1', ingresos: 'TotalGastosIngresos' } as const
  for (const [k, campo] of Object.entries(campos)) di(`${p}.${k}_igual`, n2(f[campo]) === n2(fd[campo]))
  di(`${p}.tipo_factura`, Number(f.TipoFactura ?? 0)); di(`${p}.tipo_rectificativa`, Number(f.TipoRectificativa ?? 0))
  di(`${p}.tipo_asiento`, Number(f.TipoAsiento ?? 0))
  // El asiento que hace ERP10: por familia, su debe y su haber en céntimos (las cifras son las inventadas de aquí arriba).
  const det = (f.Detalles as { Cuenta?: string; Debe?: number; Haber?: number }[] | undefined) ?? []
  di(`${p}.asiento_lineas`, det.length)
  for (const fam of ['400', '629', '472']) {
    const ls = det.filter((d) => String(d.Cuenta).startsWith(fam))
    di(`${p}.a${fam}_debe`, ls.reduce((t, d) => t + n2(d.Debe), 0)); di(`${p}.a${fam}_haber`, ls.reduce((t, d) => t + n2(d.Haber), 0))
  }
  // El asiento de verdad, el del diario: el «Detalles» de la factura dio 629 y 472 al debe en positivo en el abono (22/12), y los
  // metidos a mano en QBO los tienen al debe en negativo, con la 400 al haber en negativo.
  const r = await c.get<unknown>(`/api/apuntes/asiento/${String(fd.Ejercicio)}/${String(fd.Serie)}/${doc}`)
  const as = (Array.isArray(r) ? r[0] : (r as { Datos?: unknown[] })?.Datos?.[0] ?? r) as { Detalles?: { Cuenta?: string; Debe?: number; Haber?: number }[] } | undefined
  const diario = as?.Detalles ?? []
  di(`${p}.diario_lineas`, diario.length)
  for (const fam of ['400', '629', '472']) {
    const ls = diario.filter((d) => String(d.Cuenta).startsWith(fam))
    di(`${p}.d${fam}_debe`, ls.reduce((t, d) => t + n2(d.Debe), 0)); di(`${p}.d${fam}_haber`, ls.reduce((t, d) => t + n2(d.Haber), 0))
  }
  di(`${p}.diario_descuadre`, diario.reduce((t, d) => t + n2(d.Debe) - n2(d.Haber), 0))
}

try {
  await c.asegurarToken()
  di('entrar.c0009', true)
  // Un proveedor que ya está en la serie 2 (su 400 existe en Diez), con N.I.F.
  let molde: Factura | undefined
  for (const m of ['202609', '202608', '202607']) {
    molde ??= (await c.facturasDelMes(m)).find((f) => String(f.Serie) === '2' && String(f.CuentaCliente ?? '').startsWith('400') && f.CifCliente && f.NombreCliente)
  }
  di('proveedor.con_400_y_nif', !!molde)
  if (!molde) throw new Error('sin proveedor')
  const comun = { fechaFactura: FECHA, fechaAsiento: FECHA, nif: String(molde.CifCliente), nombre: String(molde.NombreCliente), proveedor: String(molde.CuentaCliente), tipoOperacion: 'OI' as const, retencion: null }
  await mandar('factura', { ...comun, entryId: 'factura', numero: FACTURA, gastos: [{ cuenta: '62900000', importe: 100 }], iva: [{ pct: 21, base: 100, cuota: 21 }], total: 121 })
  if (!process.exitCode) await mandar('abono', { ...comun, entryId: 'abono', numero: ABONO, gastos: [{ cuenta: '62900000', importe: -100 }], iva: [{ pct: 21, base: -100, cuota: -21 }], total: -121, abonoPorApi: true })
  if (!process.exitCode) await mandar('rectificativa', { ...comun, entryId: 'rectificativa', numero: RECTIFICATIVA, gastos: [{ cuenta: '62900000', importe: -100 }], iva: [{ pct: 21, base: -100, cuota: -21 }], total: -121, abonoPorApi: true }, { numero: FACTURA, fecha: FECHA })
} catch {
  // El motivo no sale (puede llevar datos): el código de salida dice que paró.
  di('parado', true)
  process.exitCode = 1
}
di('peticiones', c.metrica.peticiones)
