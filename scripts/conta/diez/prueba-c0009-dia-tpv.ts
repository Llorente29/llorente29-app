// scripts/conta/diez/prueba-c0009-dia-tpv.ts
//
// R16b (23/12) · ¿Cómo guarda la conexión un día de ventas del TPV mandado como su libro de IVA? Sin medir hasta hoy:
//   · dia: la factura de los tickets, con más de 4 cuentas de ventas (el Excel admite 4) y el resumen de facturas (cuántas, la
//     primera y la última: NumeroFacturasIncluidas340, PrimerNumeroFactura340 y UltimoNumeroFactura340);
//   · recibida: una factura de proveedor con 4 cuentas de gasto (el Excel admite 2);
//   · devolucion: una devolución del TPV, en negativo, sin decir la factura que corrige (el TPV no lo dice: no se inventa);
//   · devolucion-tipo: la misma, marcada como rectificativa por diferencias (TipoRectificativa 2), también sin original.
//
// ESCRIBE en la C0009, y allí se quedan (no hay DELETE): SOLO con el «sí» de Julio a estas cuatro. Todas inventadas y de 1,00 € de
// base. Las arma la misma pieza que la salida a ERP10 y se leen de vuelta, con su asiento del diario.
//
// Frenos: la base es C0009, escrita aquí (el cliente no escribe en la C0008 sin `escribirEnReal`, que no se pasa); NUNCA DOS VECES:
// se busca antes por serie y número (inventado y único); y la salida es solo «@@ clave número» (D01 R2), por salida-segura.mjs.
//
//   DIEZ_LECTURA='{…}' npx tsx scripts/conta/diez/prueba-c0009-dia-tpv.ts

import { ClienteDiez, ErrorDiez, type AlmacenToken, type Factura } from '../../../supabase/functions/_shared/diezCliente.ts'
import { facturaDiaErp10, facturaEmitidaErp10, facturaRecibidaErp10 } from '../../../supabase/functions/_shared/erp10Escribir.ts'

const BD = 'C0009'
const FECHA = '2026-12-23'
const HOY = new Date().toISOString().slice(0, 10)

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

type Linea = { Cuenta?: string; Debe?: number; Haber?: number }
type Hecha = { factura: Record<string, unknown> } | { porque: string }

/** Manda una factura si no está (por serie y número, inventado y único) y la lee de vuelta, con su asiento del diario. */
async function mandar(p: string, hecha: Hecha, contrapartidas: '6' | '7', o: { sin?: string[] } = {}): Promise<void> {
  console.log(`@@ # ${p}`)
  if ('porque' in hecha) { di(`${p}.no_se_arma`, true); process.exitCode = 1; return }
  const fd = { ...hecha.factura }
  for (const k of o.sin ?? []) delete fd[k]
  const suyas = (await c.facturasDelMes(String(fd.Fecha).slice(0, 6)))
    .filter((f) => String(f.Serie) === fd.Serie && String(f.NumeroFactura) === fd.NumeroFactura)
  const docs = [...new Set(suyas.map((f) => Number(f.Documento)))]
  di(`${p}.ya_estaba`, docs.length)
  if (docs.length > 1) { process.exitCode = 1; return }
  let doc = docs[0] ?? 0
  if (!doc) {
    try { doc = Number((await c.enviarFactura(fd as Parameters<typeof c.enviarFactura>[0])).Documento); di(`${p}.aceptada`, true) }
    // Que ERP10 no acepte una es un resultado, no un fallo de la prueba: se dice y se sigue con las demás.
    catch (e) { di(`${p}.aceptada`, false); di(`${p}.status`, e instanceof ErrorDiez ? e.status : 0); return }
  }
  di(`${p}.documento`, doc)
  const f = await c.get<Factura & Record<string, unknown>>(`/api/facturas/factura/${String(fd.Ejercicio)}/${String(fd.Serie)}/${doc}`)
  for (const [k, campo] of Object.entries({ total: 'TotalFactura', base: 'BaseImponible1', cuota: 'CuotaIVA1', ingresos: 'TotalGastosIngresos' })) di(`${p}.${k}_igual`, n2(f[campo]) === n2(fd[campo]))
  for (const [k, campo] of Object.entries({ resumen: 'NumeroFacturasIncluidas340', primera: 'PrimerNumeroFactura340', ultima: 'UltimoNumeroFactura340' })) {
    if (fd[campo] != null) di(`${p}.${k}_igual`, String(f[campo] ?? '').trim() === String(fd[campo]))
  }
  di(`${p}.tipo_factura`, Number(f.TipoFactura ?? 0)); di(`${p}.tipo_rectificativa`, Number(f.TipoRectificativa ?? 0))
  // Las cuentas de la factura: las mandadas, cada una con su importe.
  const cuentas = (xs: unknown) => ((xs as { Cuenta?: string; Importe?: number }[] | undefined) ?? []).map((a) => `${String(a.Cuenta).trim()}:${n2(a.Importe)}`).sort()
  const mandadas = cuentas(fd.Apuntes)
  di(`${p}.cuentas_mandadas`, mandadas.length); di(`${p}.cuentas_iguales`, cuentas(f.Apuntes).join() === mandadas.join())
  // El asiento de verdad, el del diario: tiene que cuadrar y llevar cada cuenta con lo suyo (debe menos haber, en céntimos).
  const r = await c.get<unknown>(`/api/apuntes/asiento/${String(fd.Ejercicio)}/${String(fd.Serie)}/${doc}`)
  const as = (Array.isArray(r) ? r[0] : (r as { Datos?: unknown[] })?.Datos?.[0] ?? r) as { Detalles?: Linea[] } | undefined
  const diario = as?.Detalles ?? []
  const saldo = (ls: Linea[]) => ls.reduce((t, d) => t + n2(d.Debe) - n2(d.Haber), 0)
  di(`${p}.diario_lineas`, diario.length); di(`${p}.diario_descuadre`, saldo(diario))
  const signo = contrapartidas === '7' ? -1 : 1
  const bien = ((fd.Apuntes as { Cuenta: string; Importe: number }[]) ?? []).filter((a) => saldo(diario.filter((d) => String(d.Cuenta).trim() === a.Cuenta)) === signo * n2(a.Importe))
  di(`${p}.diario_cuentas_bien`, bien.length)
  for (const fam of contrapartidas === '7' ? ['43', '477'] : ['40', '472']) di(`${p}.diario_${fam}`, saldo(diario.filter((d) => String(d.Cuenta).startsWith(fam))))
}

try {
  await c.asegurarToken()
  di('entrar.c0009', true)
  // Cuentas de ventas y de gasto que ya están en la C0009 (las de sus facturas), y un proveedor con N.I.F.
  const ventas = new Set<string>(), gastos = new Set<string>()
  let molde: Factura | undefined
  for (const m of ['202609', '202608', '202607', '202610']) {
    for (const f of await c.facturasDelMes(m)) {
      for (const a of (f.Apuntes as { Cuenta?: string }[] | undefined) ?? []) {
        const k = String(a.Cuenta ?? '').trim()
        if (/^70\d{6}$/.test(k)) ventas.add(k)
        if (/^62\d{6}$/.test(k)) gastos.add(k)
      }
      if (!molde && String(f.Serie) === '2' && String(f.CuentaCliente ?? '').startsWith('400') && f.CifCliente && f.NombreCliente) molde = f
    }
  }
  const v = [...ventas].sort().slice(0, 6), g = [...gastos].sort().slice(0, 4)
  di('cuentas.ventas', v.length); di('cuentas.gasto', g.length); di('proveedor.con_400_y_nif', !!molde)
  if (v.length < 5 || g.length < 4 || !molde) throw new Error('faltan cuentas de molde')
  // 1,00 € de base repartido entre todas: la primera lleva lo que falta.
  const reparto = (ks: string[], signo = 1) => ks.map((cuenta, i) => ({ cuenta, importe: signo * (i === 0 ? 100 - 10 * (ks.length - 1) : 10) }))

  const deContado = { entryId: 'prueba', fechaFactura: FECHA, fechaAsiento: FECHA, nif: '', nombre: 'CLIENTES DE CONTADO', cliente: '43000001' }
  await mandar('dia', facturaDiaErp10({ ...deContado, numero: '990001-990012', ingresos: reparto(v), iva: [{ pct: 10, base: 100, cuota: 10 }], total: 110,
    facturas: 10, primero: '990001', ultimo: '990012' }, { hoy: HOY }), '7')
  await mandar('recibida', facturaRecibidaErp10({ entryId: 'prueba', numero: 'SUMIED-PRUEBA-R16B-1', fechaFactura: FECHA, fechaAsiento: FECHA, nif: String(molde.CifCliente), nombre: String(molde.NombreCliente),
    proveedor: String(molde.CuentaCliente), tipoOperacion: 'OI', retencion: null, gastos: reparto(g), iva: [{ pct: 21, base: 100, cuota: 21 }], total: 121 }), '6')
  // La pieza pide la factura que se corrige: se le da una cualquiera y se quita antes de mandarla (en el TPV no se sabe).
  const devolucion = (numero: string) => facturaEmitidaErp10({ ...deContado, numero, ingresos: reparto(v.slice(0, 1), -1), iva: [{ pct: 10, base: -100, cuota: -10 }], total: -110,
    rectifica: { numero: 'NINGUNA', fecha: FECHA } }, { hoy: HOY })
  const SIN_ORIGINAL = ['NumeroFacturaRectificativa', 'FechaFacturaRectificativa']
  await mandar('devolucion', devolucion('990005'), '7', { sin: ['TipoRectificativa', ...SIN_ORIGINAL] })
  await mandar('devolucion_tipo', devolucion('990006'), '7', { sin: SIN_ORIGINAL })
} catch {
  // El motivo no sale (puede llevar datos): el código de salida dice que paró.
  di('parado', true)
  process.exitCode = 1
}
di('peticiones', c.metrica.peticiones)
