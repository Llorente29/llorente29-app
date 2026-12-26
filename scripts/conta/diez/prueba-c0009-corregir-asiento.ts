// scripts/conta/diez/prueba-c0009-corregir-asiento.ts
//
// FRC1 (26/12) · Dos preguntas de lo de Frango que no ha entrado en Cegid, en la C0009, la copia de Diez:
//   1. ¿Se puede CORREGIR por la conexión el asiento de un abono de proveedor? Diez guarda bien el abono (importes y registro de I.V.A.) pero le hace un
//      asiento que no cuadra (400, 629 y 472, los tres al debe en positivo: ESP7, 22/12). El Swagger tiene PUT /api/apuntes/update, nunca probado aquí. Se
//      corrige el de los dos abonos de prueba que ya están (A1 y R1), cada uno de una forma, y se mira que el registro de I.V.A. de la factura no cambie:
//        · A1, como los metidos a mano en QBO y en la 1557: 629 y 472 al debe en negativo, 400 al haber en negativo;
//        · R1, al revés y en positivo: 400 al debe, 629 y 472 al haber.
//   2. ¿Pone Diez la 477 de una recibida con inversión del sujeto pasivo mandada con ProrrataIva (A30b)? Una inventada de 1,00 €. Si no la pone, se le añade
//      con el mismo PUT. Es la forma de las de fuera de la UE: en la 1557 están con TipoFactura 6, igual que las de España.
//   3. (FRC2) ¿Admite Diez un abono con el MISMO número y proveedor que una factura que ya está? Es lo de las 5 anulaciones de Frango: llevan el número de la
//      factura que anulan. Se manda uno de 1,00 € + I.V.A. con el número de la de prueba ESP7-1 y se mira que sea un documento NUEVO y que la otra no cambie
//      en nada, ni su registro ni su asiento. Después se corrige el del abono, como el de A1.
//
// ESCRIBE en la C0009, y allí se queda (no hay DELETE): SOLO CON EL «SÍ» DE JULIO. Frenos: la base es C0009, escrita aquí, y el PUT no sale a ninguna otra
// (diezCliente.ts, SOLO_EN_PRUEBAS); solo toca facturas cuyo número empieza por SUMIED-PRUEBA-; la nueva se busca antes por serie y número; un asiento que ya
// está bien no se vuelve a tocar. La salida es solo «@@ clave número» (D01 R2), por salida-segura.mjs.
//
//   DIEZ_LECTURA='{…}' npx tsx scripts/conta/diez/prueba-c0009-corregir-asiento.ts

import { ClienteDiez, ErrorDiez, type AlmacenToken, type ApunteSimplificado, type Factura } from '../../../supabase/functions/_shared/diezCliente.ts'
import { facturaRecibidaErp10 } from '../../../supabase/functions/_shared/erp10Escribir.ts'

const BD = 'C0009'
const MES = '202612'
const FECHA_ISP = '2026-12-26'
const PRUEBA = 'SUMIED-PRUEBA-'
const ISP = `${PRUEBA}FRC1-I1`

/** Una cifra a la salida: «@@ clave valor». Un sí/no sale como 1/0. */
const di = (k: string, v: number | boolean) => console.log(`@@ ${k} ${typeof v === 'boolean' ? Number(v) : Math.trunc(v)}`)
const n2 = (x: unknown) => Math.round(Number(x ?? 0) * 100)
type Linea = ApunteSimplificado['Detalles'][number]
type Lado = [debe: number, haber: number] // en céntimos

const cred = JSON.parse(process.env.DIEZ_LECTURA || 'null')
if (!cred) { console.log('Falta el secreto DIEZ_LECTURA.'); process.exit(1) }
let guardado: { token: string; expiresAt: string } | null = null
const almacen: AlmacenToken = { leer: async () => guardado, guardar: async (token, expiresAt) => { guardado = { token, expiresAt } }, caida: async () => { guardado = null } }
const c = new ClienteDiez({
  base: String(cred.base_url || 'https://apicon.diezsoftware.com'), nombreBd: BD,
  credenciales: { grant_type: cred.grant_type, client_id: cred.client_id, client_secret: cred.client_secret, username: cred.username, password: cred.password },
  almacen, escribir: true, pausaMs: 150,
})

const familia = (l: { Cuenta?: string }) => String(l.Cuenta ?? '').trim().slice(0, 3)
const descuadre = (ls: readonly Linea[]) => ls.reduce((t, l) => t + n2(l.Debe) - n2(l.Haber), 0)
/** Lo que tiene el registro de I.V.A. de una factura (y quién es): lo que no puede cambiar al corregir su asiento. */
const REGISTRO = ['TotalFactura', 'TotalGastosIngresos', 'BaseImponible1', 'PorcentajeIVA1', 'CuotaIVA1', 'TipoAsiento', 'TipoFactura', 'TipoRectificativa', 'NumeroFactura', 'CifCliente', 'CuentaCliente', 'FechaFactura', 'Fecha'] as const
const registro = (f: Factura) => REGISTRO.map((k) => String(f[k] ?? ''))

async function delDiario(ejercicio: string, serie: string, doc: number) {
  const r = await c.asiento(ejercicio, serie, doc) as unknown
  return (Array.isArray(r) ? r[0] : (r as { Datos?: unknown[] } | null)?.Datos?.[0] ?? r) as (ApunteSimplificado & { TipoAsiento?: number }) | null
}
const laFactura = (ejercicio: string, serie: string, doc: number) => c.get<Factura>(`/api/facturas/factura/${ejercicio}/${serie}/${doc}`)
async function porNumero(numero: string): Promise<Factura[]> {
  const suyas = (await c.facturasDelMes(MES)).filter((f) => String(f.Serie) === '2' && String(f.NumeroFactura ?? '').trim() === numero)
  return [...new Map(suyas.map((f) => [Number(f.Documento), f])).values()]
}
function diDiario(p: string, ls: readonly Linea[]) {
  di(`${p}.lineas`, ls.length)
  for (const fam of ['400', '629', '472', '477']) {
    const suyas = ls.filter((l) => familia(l) === fam)
    di(`${p}.d${fam}_debe`, suyas.reduce((t, l) => t + n2(l.Debe), 0)); di(`${p}.d${fam}_haber`, suyas.reduce((t, l) => t + n2(l.Haber), 0))
  }
  di(`${p}.descuadre`, descuadre(ls))
}

/** Corrige el asiento de una factura de prueba: una línea por familia, con el lado que se dice (y su misma cuenta). Y mira lo que queda. */
async function corregir(p: string, numero: string, quiere: Record<string, Lado>, nuevas: Record<string, string> = {}, solo?: number): Promise<void> {
  if (!numero.startsWith(PRUEBA)) throw new Error('no es de prueba')
  const suyas = async () => (await porNumero(numero)).filter((f) => solo == null || Number(f.Documento) === solo)
  const hay = await suyas()
  di(`${p}.facturas`, hay.length)
  if (hay.length !== 1) { process.exitCode = 1; return }
  const doc = Number(hay[0].Documento), ej = String(hay[0].Ejercicio), serie = String(hay[0].Serie)
  di(`${p}.documento`, doc)
  const antes = await laFactura(ej, serie, doc), a = await delDiario(ej, serie, doc)
  if (!a?.Detalles?.length || Number(a.Documento) !== doc || String(antes.NumeroFactura ?? '').trim() !== numero) { di(`${p}.sin_asiento`, true); process.exitCode = 1; return }
  diDiario(`${p}.antes`, a.Detalles)
  const familias = a.Detalles.map(familia)
  if (new Set(familias).size !== familias.length || familias.some((f) => !quiere[f])) { di(`${p}.otras_cuentas`, true); process.exitCode = 1; return }
  const lineas: Linea[] = Object.entries(quiere).map(([fam, [debe, haber]], i) => {
    const l = a.Detalles.find((x) => familia(x) === fam)
    return { Linea: i + 1, Cuenta: String(l?.Cuenta ?? nuevas[fam]).trim(), Debe: debe / 100, Haber: haber / 100, Descripcion: l?.Descripcion ?? a.Descripcion ?? 'Prueba FRC1' }
  })
  if (descuadre(lineas) !== 0) throw new Error('lo que se pide no cuadra')
  const bien = (ls: readonly Linea[]) => ls.length === lineas.length && lineas.every((l) => ls.some((x) => String(x.Cuenta).trim() === l.Cuenta && n2(x.Debe) === n2(l.Debe) && n2(x.Haber) === n2(l.Haber)))
  if (bien(a.Detalles)) { di(`${p}.ya_estaba_bien`, true); return }
  const cuantos = (await c.apuntesDelMes(MES, { fresco: true })).length
  const r = await c.corregirAsiento({ Ejercicio: ej, Serie: serie, Documento: doc, Fecha: Number(a.Fecha), Descripcion: a.Descripcion, Detalles: lineas })
  di(`${p}.put_status`, r.status)
  const d = await delDiario(ej, serie, doc), f = await laFactura(ej, serie, doc)
  diDiario(`${p}.despues`, d?.Detalles ?? [])
  di(`${p}.asiento_bien`, bien(d?.Detalles ?? []))
  di(`${p}.tipo_asiento_igual`, Number(a.TipoAsiento ?? 0) === Number(d?.TipoAsiento ?? 0))
  // El registro de I.V.A., campo a campo: cuántos han cambiado (y cuáles, por su orden en REGISTRO).
  const x = registro(antes), y = registro(f)
  di(`${p}.registro_cambiados`, x.filter((v, i) => v !== y[i]).length)
  x.forEach((v, i) => { if (v !== y[i]) di(`${p}.registro_cambia_${i}`, true) })
  di(`${p}.sigue_una_factura`, (await suyas()).length === 1)
  di(`${p}.apuntes_de_mas`, (await c.apuntesDelMes(MES, { fresco: true })).length - cuantos)
  if (!bien(d?.Detalles ?? []) || x.some((v, i) => v !== y[i])) process.exitCode = 1
}

/** Una recibida con inversión del sujeto pasivo (TipoFactura 6, ProrrataIva), armada por la pieza de la salida a ERP10. */
async function isp(): Promise<void> {
  console.log('@@ # isp')
  let hay = await porNumero(ISP)
  di('isp.ya_estaba', hay.length)
  if (!hay.length) {
    const molde = (await porNumero(`${PRUEBA}ESP7-1`))[0]
    if (!molde?.CifCliente || !molde.NombreCliente) { di('isp.sin_proveedor', true); process.exitCode = 1; return }
    const hecha = facturaRecibidaErp10({ entryId: 'isp', numero: ISP, fechaFactura: FECHA_ISP, fechaAsiento: FECHA_ISP, nif: String(molde.CifCliente), nombre: String(molde.NombreCliente),
      proveedor: String(molde.CuentaCliente), tipoOperacion: 'ISP', ispInterior: true, retencion: null, gastos: [{ cuenta: '62900000', importe: 100 }], iva: [{ pct: 21, base: 100, cuota: 21 }], total: 100 })
    if ('porque' in hecha) { di('isp.no_se_arma', true); process.exitCode = 1; return }
    try { await c.enviarFactura(hecha.factura as unknown as Parameters<typeof c.enviarFactura>[0]); di('isp.aceptada', true) }
    catch (e) { di('isp.aceptada', false); di('isp.status', e instanceof ErrorDiez ? e.status : 0); process.exitCode = 1; return }
    hay = await porNumero(ISP)
  }
  if (hay.length !== 1) { di('isp.facturas', hay.length); process.exitCode = 1; return }
  const doc = Number(hay[0].Documento), f = await laFactura(String(hay[0].Ejercicio), '2', doc)
  di('isp.documento', doc); di('isp.tipo_factura', Number(f.TipoFactura ?? 0)); di('isp.total', n2(f.TotalFactura)); di('isp.base', n2(f.BaseImponible1)); di('isp.cuota', n2(f.CuotaIVA1))
  const ls = (await delDiario(String(hay[0].Ejercicio), '2', doc))?.Detalles ?? []
  diDiario('isp.diario', ls)
  const con477 = ls.some((l) => familia(l) === '477' && n2(l.Haber) - n2(l.Debe) === 21)
  di('isp.con_su_477', con477)
  if (!con477 || descuadre(ls) !== 0) await corregir('isp.corregida', ISP, { 629: [100, 0], 472: [21, 0], 477: [0, 21], 400: [0, 100] }, { 472: '47200021', 477: '47700021' })
}

/** Un abono con el mismo número y proveedor que una factura que ya está: ¿documento nuevo, y la otra intacta? */
async function mismoNumero(): Promise<void> {
  console.log('@@ # mismo_numero')
  const N = `${PRUEBA}ESP7-1`
  const hay = await porNumero(N), original = hay.find((f) => n2(f.TotalFactura) > 0)
  di('mismo.habia', hay.length)
  if (!original?.CifCliente || !original.NombreCliente) { di('mismo.sin_original', true); process.exitCode = 1; return }
  const doc = Number(original.Documento), ej = String(original.Ejercicio)
  di('mismo.original', doc)
  const foto = async () => JSON.stringify([registro(await laFactura(ej, '2', doc)), ((await delDiario(ej, '2', doc))?.Detalles ?? []).map((l) => [l.Cuenta, n2(l.Debe), n2(l.Haber)])])
  const antes = await foto()
  if (!hay.some((f) => n2(f.TotalFactura) < 0)) {
    const hecha = facturaRecibidaErp10({ entryId: 'mismo', numero: N, fechaFactura: FECHA_ISP, fechaAsiento: FECHA_ISP, nif: String(original.CifCliente), nombre: String(original.NombreCliente),
      proveedor: String(original.CuentaCliente), tipoOperacion: 'OI', retencion: null, gastos: [{ cuenta: '62900000', importe: -100 }], iva: [{ pct: 21, base: -100, cuota: -21 }], total: -121, abonoPorApi: true })
    if ('porque' in hecha) { di('mismo.no_se_arma', true); process.exitCode = 1; return }
    try { const r = await c.enviarFactura(hecha.factura as unknown as Parameters<typeof c.enviarFactura>[0]); di('mismo.aceptada', true); di('mismo.contesta_documento', Number((r as { Documento?: number } | null)?.Documento ?? 0)) }
    catch (e) { di('mismo.aceptada', false); di('mismo.status', e instanceof ErrorDiez ? e.status : 0) }
  }
  const ahora = await porNumero(N), abono = ahora.filter((f) => n2(f.TotalFactura) < 0)
  di('mismo.hay_ahora', ahora.length); di('mismo.abonos', abono.length)
  const intacta = await foto() === antes
  di('mismo.original_intacta', intacta)
  if (!intacta) process.exitCode = 1
  if (abono.length !== 1) return
  di('mismo.documento_nuevo', Number(abono[0].Documento) !== doc); di('mismo.total', n2(abono[0].TotalFactura)); di('mismo.cuota', n2(abono[0].CuotaIVA1))
  await corregir('mismo.corregido', N, { 629: [-100, 0], 472: [-21, 0], 400: [0, -121] }, {}, Number(abono[0].Documento))
  const sigue = await foto() === antes
  di('mismo.original_intacta_al_final', sigue)
  if (!sigue) process.exitCode = 1
}

try {
  await c.asegurarToken()
  di('entrar.c0009', true)
  console.log('@@ # a1'); await corregir('a1', `${PRUEBA}ESP7-A1`, { 629: [-100, 0], 472: [-21, 0], 400: [0, -121] })
  console.log('@@ # r1'); await corregir('r1', `${PRUEBA}ESP7-R1`, { 400: [121, 0], 629: [0, 100], 472: [0, 21] })
  await isp()
  await mismoNumero()
} catch {
  // El motivo no sale (puede llevar datos): el código de salida dice que paró.
  di('parado', true)
  process.exitCode = 1
}
di('peticiones', c.metrica.peticiones)
