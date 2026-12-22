// scripts/conta/diez/prueba-c0009-rectificativa-emitida.ts
//
// ESP5 (22/12) · ¿Admite la conexión una rectificativa de venta? Medido en ERP10 cómo quedan las metidas a mano (serie 1,
// TipoRectificativa 2, número y fecha de la que corrige, importes en negativo); lo que falta es darla de alta por la conexión.
// La 99999 (pruebas de QBO) es de autónomos y no tiene facturas de sociedad: se prueba en la C0009, la copia de pruebas de Diez.
//
// ESCRIBE en la C0009, y allí se quedan (no hay DELETE): solo con el «sí» de Julio. Dos facturas inventadas: una emitida de 1,00 € de
// base y su rectificativa entera. Las arma la misma pieza que la salida a ERP10 (facturaEmitidaErp10) y se leen de vuelta.
//
// Frenos: la base es C0009, escrita aquí (el cliente no escribe en la C0008 sin `escribirEnReal`, que no se pasa); NUNCA DOS VECES:
// se busca antes por serie, número y cliente; y la salida es solo «@@ clave número» (D01 R2), por salida-segura.mjs.
//
//   DIEZ_LECTURA='{…}' npx tsx scripts/conta/diez/prueba-c0009-rectificativa-emitida.ts

import { ClienteDiez, ErrorDiez, type AlmacenToken, type Factura } from '../../../supabase/functions/_shared/diezCliente.ts'
import { facturaEmitidaErp10, type EmitidaParaApi } from '../../../supabase/functions/_shared/erp10Escribir.ts'

const BD = 'C0009'
const FECHA = '2026-12-22'
const HOY = new Date().toISOString().slice(0, 10)
const ORIGINAL = 'SUMIED-PRUEBA-ESP5-1'
const RECTIFICATIVA = 'SUMIED-PRUEBA-ESP5-R1'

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

/** La manda si no está (por serie, número y cliente) y la lee de vuelta, con su asiento. */
async function mandar(p: string, x: EmitidaParaApi): Promise<void> {
  console.log(`@@ # ${p}`)
  const hecha = facturaEmitidaErp10(x, { hoy: HOY })
  if ('porque' in hecha) { di(`${p}.no_se_arma`, true); process.exitCode = 1; return }
  const fd = hecha.factura
  const suyas = (await c.facturasDelMes(String(fd.Fecha).slice(0, 6)))
    .filter((f) => String(f.Serie) === fd.Serie && String(f.NumeroFactura) === fd.NumeroFactura && String(f.CuentaCliente) === fd.CuentaCliente)
  const docs = [...new Set(suyas.map((f) => Number(f.Documento)))]
  di(`${p}.ya_estaba`, docs.length)
  if (docs.length > 1) { process.exitCode = 1; return }
  let doc = docs[0] ?? 0
  if (!doc) {
    try { doc = Number((await c.enviarFactura(fd as Parameters<typeof c.enviarFactura>[0])).Documento); di(`${p}.aceptada`, true) }
    catch (e) { di(`${p}.aceptada`, false); di(`${p}.status`, e instanceof ErrorDiez ? e.status : 0); process.exitCode = 1; return }
  }
  di(`${p}.documento`, doc)
  const f = await c.get<Factura & Record<string, unknown>>(`/api/facturas/factura/${String(fd.Ejercicio)}/${String(fd.Serie)}/${doc}`)
  // Las claves, en minúsculas: salida-segura.mjs no deja pasar otras (el 22/12 la primera vez se comió estas seis).
  const campos = { total: 'TotalFactura', base: 'BaseImponible1', cuota: 'CuotaIVA1', ingresos: 'TotalGastosIngresos' } as const
  for (const [k, campo] of Object.entries(campos)) di(`${p}.${k}_igual`, n2(f[campo]) === n2(fd[campo]))
  di(`${p}.tipo_factura`, Number(f.TipoFactura ?? 0)); di(`${p}.tipo_rectificativa`, Number(f.TipoRectificativa ?? 0))
  if (fd.TipoRectificativa != null) {
    di(`${p}.corrige_numero_igual`, String(f.NumeroFacturaRectificativa ?? '') === String(fd.NumeroFacturaRectificativa))
    di(`${p}.corrige_fecha_igual`, Number(f.FechaFacturaRectificativa ?? 0) === Number(fd.FechaFacturaRectificativa))
  }
  // El asiento que hace ERP10: por familia, su debe y su haber en céntimos (las cifras son las inventadas de aquí arriba).
  const det = (f.Detalles as { Cuenta?: string; Debe?: number; Haber?: number }[] | undefined) ?? []
  di(`${p}.asiento_lineas`, det.length)
  for (const fam of ['430', '700', '477']) {
    const ls = det.filter((d) => String(d.Cuenta).startsWith(fam))
    di(`${p}.a${fam}_debe`, ls.reduce((t, d) => t + n2(d.Debe), 0)); di(`${p}.a${fam}_haber`, ls.reduce((t, d) => t + n2(d.Haber), 0))
  }
}

try {
  await c.asegurarToken()
  di('entrar.c0009', true)
  const comun = { fechaFactura: FECHA, fechaAsiento: FECHA, nif: 'B00000000', nombre: 'CLIENTE INVENTADO SUMIED', cliente: '43000001', serie: '1' }
  await mandar('original', { ...comun, entryId: 'original', numero: ORIGINAL, ingresos: [{ cuenta: '70000002', importe: 100 }], iva: [{ pct: 21, base: 100, cuota: 21 }], total: 121 })
  if (!process.exitCode) {
    await mandar('rectificativa', { ...comun, entryId: 'rectificativa', numero: RECTIFICATIVA, ingresos: [{ cuenta: '70000002', importe: -100 }], iva: [{ pct: 21, base: -100, cuota: -21 }], total: -121,
      rectifica: { numero: ORIGINAL, fecha: FECHA } })
  }
} catch {
  // El motivo no sale (puede llevar datos): el código de salida dice que paró.
  di('parado', true)
  process.exitCode = 1
}
di('peticiones', c.metrica.peticiones)
