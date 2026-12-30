// scripts/conta/diez/prueba-c0009-paradas.ts
//
// ESP9 (30/12) · Las cuatro clases de factura que Sumied paraba («métela a mano en ERP10») y que ERP10 sí tiene metidas a mano. ¿Las admite por la
// conexión, y qué asiento les hace? La forma de cada una es la que se ha leído en el ERP10 de QBO (scripts/conta/erp10/prueba-esp9-99999.ts, solo lectura):
//   · una VENTA EXENTA: TipoFactura 1, una base sin tipo ni cuota, el total es la base;
//   · una VENTA CON SUPLIDOS: el suplido (555/521) en Apuntes con el ingreso; TotalFactura lo suma y TotalGastosIngresos es el total menos la cuota;
//   · una RECIBIDA CON EL IVA AL GASTO (no se deduce): TipoFactura 1, una base al 0 % por el total;
//   · una INTRACOMUNITARIA de servicios: TipoFactura 7 con ProrrataIva, el total es la base, 472 y 477 por la misma cuota.
//
// ESCRIBE en la C0009, la copia de pruebas de Diez, y allí se quedan (no hay DELETE): seis facturas inventadas de 1 o 2 €. Frenos: la base es C0009, escrita
// aquí; NUNCA DOS VECES (se busca antes por serie y número); y la salida es solo «@@ clave número» (D01 R2), por salida-segura.mjs.
//
//   DIEZ_LECTURA='{…}' npx tsx scripts/conta/diez/prueba-c0009-paradas.ts

import { ClienteDiez, ErrorDiez, type AlmacenToken, type ApunteSimplificado, type Factura } from '../../../supabase/functions/_shared/diezCliente.ts'

const BD = 'C0009'
const MES = '202612'
const FECHA = 20261230
const PRUEBA = 'SUMIED-PRUEBA-'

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

type Linea = ApunteSimplificado['Detalles'][number]
const delMes = await (async () => { await c.asegurarToken(); return c.facturasDelMes(MES) })()
di('entrar.c0009', true)

/** La manda si no está (por serie y número), la lee de vuelta y dice qué asiento le ha hecho: `quiere`, por familia, debe menos haber en céntimos. */
async function mandar(p: string, fd: Record<string, unknown>, quiere: Record<string, number>): Promise<void> {
  console.log(`@@ # ${p}`)
  const numero = String(fd.NumeroFactura), serie = String(fd.Serie)
  if (!numero.startsWith(PRUEBA)) throw new Error('no es de prueba')
  const suyas = [...new Set(delMes.filter((f) => String(f.Serie) === serie && String(f.NumeroFactura ?? '').trim() === numero).map((f) => Number(f.Documento)))]
  di(`${p}.ya_estaba`, suyas.length)
  if (suyas.length > 1) { process.exitCode = 1; return }
  let doc = suyas[0] ?? 0
  if (!doc) {
    try { doc = Number((await c.enviarFactura(fd as unknown as Parameters<typeof c.enviarFactura>[0])).Documento); di(`${p}.aceptada`, true) }
    catch (e) { di(`${p}.aceptada`, false); di(`${p}.status`, e instanceof ErrorDiez ? e.status : 0); process.exitCode = 1; return }
  }
  di(`${p}.documento`, doc)
  const f = await c.get<Factura & Record<string, unknown>>(`/api/facturas/factura/2026/${serie}/${doc}`)
  const campos = { total: 'TotalFactura', base1: 'BaseImponible1', base2: 'BaseImponible2', base3: 'BaseImponible3', pct1: 'PorcentajeIVA1', cuota1: 'CuotaIVA1', gastos: 'TotalGastosIngresos', tipo: 'TipoFactura',
    ret_tipo: 'TipoRetencion', ret_base: 'BaseRetencion', ret_pct: 'PorcentajeRetencion', ret_cuota: 'CuotaRetencion' } as const
  for (const [k, campo] of Object.entries(campos)) { di(`${p}.${k}`, n2(f[campo])); di(`${p}.${k}_igual`, n2(f[campo]) === n2(fd[campo])) }
  const r = await c.asiento('2026', serie, doc) as unknown
  const a = (Array.isArray(r) ? r[0] : (r as { Datos?: unknown[] } | null)?.Datos?.[0] ?? r) as { Detalles?: Linea[] } | null
  const ls = a?.Detalles ?? []
  di(`${p}.lineas`, ls.length)
  const hay: Record<string, number> = {}
  for (const l of ls) { const fam = String(l.Cuenta ?? '').trim().slice(0, 3); hay[fam] = (hay[fam] ?? 0) + n2(l.Debe) - n2(l.Haber) }
  for (const [fam, n] of Object.entries(hay)) if (/^\d{3}$/.test(fam)) di(`${p}.a${fam}`, n)
  di(`${p}.asiento_bien`, [...new Set([...Object.keys(quiere), ...Object.keys(hay)])].every((k) => (quiere[k] ?? 0) === (hay[k] ?? 0)))
}

try {
  const comun = { Ejercicio: '2026', Fecha: FECHA, FechaFactura: FECHA, FechaIntroduccionFactura: FECHA }
  const apunte = (Linea: number, Cuenta: string, Importe: number) => ({ Linea, Cuenta, Concepto: 'Prueba ESP9', Fecha: FECHA, Importe })
  const venta = { ...comun, Serie: '1', TipoAsiento: 1, TipoFactura: 1, CuentaCliente: '43000001', CifCliente: 'B00000000', NombreCliente: 'CLIENTE INVENTADO SUMIED' }
  await mandar('exenta', { ...venta, NumeroFactura: `${PRUEBA}ESP9-E1`, Descripcion: 'Prueba ESP9 exenta', BaseImponible1: 1, PorcentajeIVA1: 0, CuotaIVA1: 0, TotalFactura: 1, TotalGastosIngresos: 1,
    Apuntes: [apunte(1, '70000002', 1)] }, { 430: 100, 700: -100 })

  // Una cuenta de suplidos que la C0009 ya tenga (555 o 521); si no hay ninguna, se crea una de prueba.
  const cuentas = (await c.subcuentas()).map((s) => String(s.Codigo ?? '').trim()).filter((k) => /^\d{8}$/.test(k))
  let sup = cuentas.find((k) => k.startsWith('555')) ?? cuentas.find((k) => k.startsWith('521')) ?? ''
  di('suplido.cuenta_habia', !!sup)
  if (!sup) { sup = '55500099'; await c.crearSubcuenta({ Codigo: sup, Descripcion: 'SUPLIDOS PRUEBA SUMIED' }) }
  await mandar('suplido', { ...venta, NumeroFactura: `${PRUEBA}ESP9-S1`, Descripcion: 'Prueba ESP9 suplido', BaseImponible1: 1, PorcentajeIVA1: 21, CuotaIVA1: 0.21, TotalFactura: 3.21, TotalGastosIngresos: 3,
    Apuntes: [apunte(1, sup, 2), apunte(2, '70000002', 1)] }, { 430: 321, 700: -100, [sup.slice(0, 3)]: -200, 477: -21 })

  // El proveedor, el de las pruebas de ESP7 (22/12).
  const molde = delMes.find((f) => String(f.Serie) === '2' && String(f.NumeroFactura ?? '').trim() === `${PRUEBA}ESP7-1`)
  if (!molde?.CifCliente || !molde.NombreCliente) { di('compra.sin_proveedor', true); process.exitCode = 1 } else {
    const compra = { ...comun, Serie: '2', TipoAsiento: 2, CuentaCliente: String(molde.CuentaCliente), CifCliente: String(molde.CifCliente), NombreCliente: String(molde.NombreCliente) }
    const fam = String(molde.CuentaCliente).slice(0, 3)
    await mandar('algasto', { ...compra, TipoFactura: 1, NumeroFactura: `${PRUEBA}ESP9-G1`, Descripcion: 'Prueba ESP9 IVA al gasto', BaseImponible1: 1.21, PorcentajeIVA1: 0, CuotaIVA1: 0, TotalFactura: 1.21, TotalGastosIngresos: 1.21,
      Apuntes: [apunte(1, '62900000', 1.21)] }, { 629: 121, [fam]: -121 })
    // EMC14 (30/12) · Y una COMPRA CON SUPLIDOS (la factura del despacho con el Registro Mercantil), con la forma de la venta.
    await mandar('compra_suplido', { ...compra, TipoFactura: 1, NumeroFactura: `${PRUEBA}EMC14-S1`, Descripcion: 'Prueba EMC14 compra con suplido', BaseImponible1: 1, PorcentajeIVA1: 21, CuotaIVA1: 0.21, TotalFactura: 3.21, TotalGastosIngresos: 3,
      Apuntes: [apunte(1, sup, 2), apunte(2, '62900000', 1)] }, { 629: 100, [sup.slice(0, 3)]: 200, 472: 21, [fam]: -321 })
    // RET4 (30/12) · Y una COMPRA CON RETENCIÓN SOLO SOBRE PARTE DE LA BASE (la asesoría retiene y sus extras no): BaseRetencion es esa parte y lo demás va igual, como en
    // autónomos (RET3). Si ERP10 la recalculase sobre toda la base, la 475 saldría por 30 y no por 15.
    await mandar('ret_parte', { ...compra, TipoFactura: 1, NumeroFactura: `${PRUEBA}RET4-P1`, Descripcion: 'Prueba RET4 retencion sobre parte', BaseImponible1: 2, PorcentajeIVA1: 21, CuotaIVA1: 0.42,
      TipoRetencion: 1, BaseRetencion: 1, PorcentajeRetencion: 15, CuotaRetencion: 0.15, TotalFactura: 2.27, TotalGastosIngresos: 2,
      Apuntes: [apunte(1, '62900000', 2)] }, { 629: 200, 472: 42, 475: -15, [fam]: -227 })
    await mandar('intra', { ...compra, TipoFactura: 7, ProrrataIva: true, NumeroFactura: `${PRUEBA}ESP9-U1`, Descripcion: 'Prueba ESP9 intracomunitaria', BaseImponible1: 1, PorcentajeIVA1: 21, CuotaIVA1: 0.21, TotalFactura: 1, TotalGastosIngresos: 1,
      Apuntes: [apunte(1, '62900000', 1)] }, { 629: 100, 472: 21, 477: -21, [fam]: -100 })
  }
} catch {
  // El motivo no sale (puede llevar datos): el código de salida dice que paró.
  di('parado', true)
  process.exitCode = 1
}
di('peticiones', c.metrica.peticiones)
