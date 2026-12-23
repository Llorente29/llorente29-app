// supabase/functions/_shared/erp10TraerSola.ts
//
// ESP6 (22/12) · Una pasada de «lo que se mete en ERP10 entra solo en Sumied», para una sociedad. Julio, 22/12: «CEGID y SUMIED tienen que tener los
// mismos datos constantemente». La llama la función conta-erp10-traer-sola cada diez minutos.
//
//   1. Pregunta a ERP10 cuántas líneas tiene cada mes (su resumen: una llamada), desde el día de inicio hasta el 31/12 de este año: un asiento con
//      fecha de más adelante también cuenta.
//   2. Solo lee entero un mes si ese número ha cambiado, si algo esperaba, o si hace un día que no se lee.
//   3. Lo que Sumied no conoce se apunta. Lo que ya se vio hace más de ocho minutos entra, de uno en uno: lo decide la base
//      (conta_erp10_traida_sola_meter), que aparta lo que se parezca a algo que Sumied ya tiene.
//   4. ESP7: lo leído de cada mes se compara también con lo que Sumied ya conocía (conta_erp10_cambios_comparar). Lo que se hace con lo que ha
//      cambiado, en erp10Cambios.ts.
// Lo conocido se lee DESPUÉS de leer ERP10: así lo que Sumied acaba de mandar no parece ajeno. El mapeo, el mismo del botón (traer/loNuevo.ts).
// SOLO LEE de ERP10. Sin Deno: recibe el cliente y la base. Lo prueba tests/conta/erp10/traerSola.test.ts.

import { apunteT, facturaT, subcuentaT, resumenT, type ApunteT, type FacturaT, type SubcuentaT } from './erp10Traer.ts'
import { claveErp10, conocidosDe, loNuevo, type Conocidos, type FilaNueva, type TrozoLoNuevo } from './traer/loNuevo.ts'
import { iso } from './traer/conexion.ts'
import { limpiar } from './traer/textos.ts'

/** Lo que hace falta del cliente de ERP10 (ClienteErp10). */
export interface LectorErp10 {
  todas<T>(ruta: string, tam?: number, estricto?: boolean): Promise<T[]>
  get<T>(ruta: string, ms?: number): Promise<{ status: number; json: T }>
}
export type Rpc = <T>(fn: string, args: Record<string, unknown>) => Promise<T>

export interface ReservaSola {
  company_id: string; account_id: string; inicio: string | null
  meses: { mes: string; lineas: number | null; leido_en: string; apartados?: boolean }[]
}
export interface PasadaSola { meses: number; faltan: number; entrados: number; retenidos: number; esperan: number }

/** Una causa que se dice tal cual (sin datos de nadie). */
export class NoSePudo extends Error {}

/** Un mes se lee entero al menos una vez al día, aunque no cambie su número de líneas. */
export const CADA_CUANTO_MS = 24 * 3600_000
/** Y si tiene algo apartado, o es este mes o el anterior, cada tres horas: ahí es donde se corrige, y un importe corregido no cambia el número de líneas. */
export const CON_APARTADOS_MS = 3 * 3600_000
/** Los documentos que entran por pasada: cada uno pide a ERP10 su factura y sus cuentas. */
export const DOCS_POR_PASADA = 20

const datosDe = (j: unknown): Record<string, unknown>[] => (Array.isArray(j) ? j : Array.isArray((j as { Datos?: unknown })?.Datos) ? (j as { Datos: unknown[] }).Datos : []) as Record<string, unknown>[]
export const consulta = (o: Record<string, string | number>) => Object.entries(o).map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&')
export const ultimoDia = (mes: string) => `${mes}-${String(new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate()).padStart(2, '0')}`
const compacta = (isoF: string) => isoF.replaceAll('-', '')
const suma = (a: ApunteT, lado: 'debe' | 'haber') => a.lineas.reduce((s, l) => s + l[lado], 0)
const serieYDocumento = (numero: string): [string, string] => { const i = numero.lastIndexOf('/'); return [numero.slice(0, i), numero.slice(i + 1)] }
const NO_SE_LEE = 'Sumied no sabe leer este asiento de ERP10.'
const NADA: Conocidos = { inicio: null, deSumied: new Set(), traidos: new Set() }
export const claveDeApunte = (a: Pick<ApunteT, 'serie' | 'documento' | 'fecha'>) => claveErp10(String(a.fecha).slice(0, 4), a.serie, a.documento)

/** Los meses que se miran: del día de inicio al 31/12 de este año. */
export function mesesQueSeMiran(inicio: string, hoy: string): string[] {
  const out: string[] = [], fin = `${hoy.slice(0, 4)}-12`
  for (let a = Number(inicio.slice(0, 4)), m = Number(inicio.slice(5, 7)); ; m++) {
    if (m > 12) { m = 1; a++ }
    const mes = `${a}-${String(m).padStart(2, '0')}`
    if (mes > fin) return out
    out.push(mes)
  }
}

/** Cuáles hay que leer enteros, y en qué orden: antes los que han cambiado (el último, primero) y luego los que hace más que no se leen. */
export function mesesPorLeer(meses: readonly string[], lineas: ReadonlyMap<string, number>, leidos: ReservaSola['meses'], ahora: number): string[] {
  const de = new Map(leidos.map((x) => [x.mes, x]))
  const d = new Date(ahora), anterior = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).toISOString().slice(0, 7)
  const cambiados = meses.filter((m) => { const x = de.get(m); return x ? x.lineas !== (lineas.get(m) ?? 0) : (lineas.get(m) ?? 0) > 0 }).reverse()
  const viejos = meses.filter((m) => !cambiados.includes(m) && de.has(m) && ahora - Date.parse(de.get(m)!.leido_en) > (de.get(m)!.apartados || m >= anterior ? CON_APARTADOS_MS : CADA_CUANTO_MS))
    .sort((a, b) => de.get(a)!.leido_en.localeCompare(de.get(b)!.leido_en))
  return [...cambiados, ...viejos]
}

/** Las líneas de cada mes en ERP10 (/api/apuntes/resumen). Si no contesta una lista, se para: sin esto no se sabe si algo ha cambiado. */
export async function lineasPorMes(erp: LectorErp10, desde: string, hasta: string): Promise<Map<string, number>> {
  const por = new Map<string, number>()
  const r = await erp.get<unknown>(`/api/apuntes/resumen?${consulta({ fechaInicio: compacta(desde), fechaFinal: compacta(hasta) })}`)
  if (r.status !== 200 || !(Array.isArray(r.json) || Array.isArray((r.json as { Datos?: unknown } | null)?.Datos))) throw new NoSePudo(`ERP10 contesta ${r.status} al pedirle su resumen de asientos.`)
  for (const x of datosDe(r.json).map(resumenT)) {
    if (!x.ejercicio || !x.mes) throw new NoSePudo('ERP10 ha dado su resumen de asientos sin el año o el mes.')
    const mes = `${x.ejercicio}-${String(x.mes).padStart(2, '0')}`
    por.set(mes, (por.get(mes) ?? 0) + x.lineas)
  }
  return por
}

/** ERP10 ha contestado que así no (400 o 500), no que no deje entrar ni que no llegue. */
export const noLoSabe = (e: unknown) => [400, 500].includes((e as { status?: number })?.status ?? 0)

/** Los asientos de unos días, enteros o nada: `estricto` mira el total que dice ERP10, y ninguno puede salir dos veces. */
export async function apuntesDe(erp: LectorErp10, desde: string, hasta: string): Promise<ApunteT[]> {
  const ruta = (orden: Record<string, string>) => `/api/apuntes?${consulta({ $filter: `Fecha ge ${compacta(desde)} and Fecha le ${compacta(hasta)}`, ...orden })}`
  let filas: Record<string, unknown>[]
  try { filas = await erp.todas<Record<string, unknown>>(ruta({ $orderby: 'Serie,Documento' }), undefined, true) }
  catch (e) {
    // Si ERP10 no sabe ordenar los asientos, sin orden: lo repetido se nota igual, abajo.
    if (!noLoSabe(e)) throw e
    filas = await erp.todas<Record<string, unknown>>(ruta({}), undefined, true)
  }
  const as = filas.map(apunteT)
  if (new Set(as.map((a) => `${a.serie}/${a.documento}/${a.fecha}`)).size !== as.length) throw new NoSePudo(`ERP10 ha dado un asiento dos veces al leer ${desde.slice(0, 7)} (estaban entrando): se vuelve a leer.`)
  return as
}

/** La factura de un asiento. Si ERP10 no sabe buscar por serie y documento, las de su día. */
export async function facturaDe(erp: LectorErp10, a: ApunteT): Promise<FacturaT[]> {
  const dia = `Fecha ge ${a.fecha} and Fecha le ${a.fecha}`
  let f: Record<string, unknown>[]
  try { f = await erp.todas<Record<string, unknown>>(`/api/facturas?${consulta({ $filter: `${dia} and Serie eq '${a.serie.replaceAll("'", '')}' and Documento eq ${a.documento}` })}`) }
  catch (e) {
    if (!noLoSabe(e)) throw e
    f = await erp.todas<Record<string, unknown>>(`/api/facturas?${consulta({ $filter: dia, $orderby: 'Serie,Documento' })}`)
  }
  return f.map(facturaT).filter((x) => x.serie === a.serie && x.documento === a.documento && x.fecha === a.fecha)
}

/** ¿Es una factura? Lleva IVA y un cliente o un proveedor (la liquidación del IVA no lo lleva). Entonces ERP10 tiene que dar su factura. */
const pareceFactura = (a: ApunteT) => {
  const con = (re: RegExp) => a.lineas.some((l) => re.test(l.cuenta) && l.debe + l.haber !== 0)
  return con(/^47[27]/) && con(/^4[0134]/)
}

/** Un asiento como lo compara la base (conta_erp10_cambios_comparar): cada línea con el concepto que le pone la traída. En céntimos. */
export interface DocLeido {
  clave: string; fecha: string; numero: string; lineas: { c: string; d: number; h: number; t: string }[]
  /** Solo si se ha mirado su factura; null: ERP10 no la da. */
  factura?: { numero: string; nif: string | null; fecha: string; base: number; cuota: number; total: number } | null
}
export function docsLeidos(apuntes: readonly ApunteT[]): DocLeido[] {
  return apuntes.flatMap((a) => {
    const fecha = iso(a.fecha)
    return fecha ? [{ clave: claveDeApunte(a), fecha, numero: `${a.serie}/${a.documento}`, lineas: a.lineas.map((l) => ({ c: l.cuenta.trim(), d: l.debe, h: l.haber, t: limpiar(l.concepto || a.concepto) })) }] : []
  })
}

/** Un documento en la forma de la carga, con su factura y sus cuentas pedidas a ERP10; o por qué no se puede. `cuentas`: las ya pedidas. */
export async function trozoDe(erp: LectorErp10, a: ApunteT, cuentas: Map<string, SubcuentaT | null>): Promise<{ trozo: TrozoLoNuevo; fila: FilaNueva } | { motivo: string }> {
  const facturas = await facturaDe(erp, a)
  if (pareceFactura(a) && !facturas.length) return { motivo: 'Lleva IVA y ERP10 no da su factura.' }
  const codigos = [...new Set([...a.lineas.map((l) => l.cuenta), ...facturas.map((f) => f.cuenta)].filter(Boolean))]
  for (const c of codigos) {
    if (cuentas.has(c)) continue
    const s = await erp.get<unknown>(`/api/subcuentas?${consulta({ $filter: `Codigo eq '${c}'`, $top: 5, $skip: 0 })}`)
    if (s.status !== 200) throw new NoSePudo(`ERP10 contesta ${s.status} al pedirle una cuenta.`)
    cuentas.set(c, datosDe(s.json).map(subcuentaT).find((y) => y.codigo === c) ?? null)
  }
  const fecha = iso(a.fecha) ?? ''
  const uno = loNuevo({ subcuentas: codigos.map((c) => cuentas.get(c)).filter((s): s is SubcuentaT => !!s), apuntes: [a], facturas }, NADA, fecha, fecha, 1)
  if (uno.trozos.length !== 1) return { motivo: uno.noSe[0] ?? NO_SE_LEE }
  // La factura está en ERP10, pero sin su cliente o proveedor no se puede leer: su asiento no entra solo.
  if (pareceFactura(a) && !uno.trozos[0].facturas.length) return { motivo: 'ERP10 no dice de quién es su factura (le falta la cuenta del cliente o del proveedor).' }
  return { trozo: uno.trozos[0], fila: uno.filas[0] }
}

export async function traerSola(o: {
  erp: LectorErp10; rpc: Rpc; reserva: ReservaSola; hoy: string
  /** ¿Queda tiempo para leer otro mes, o para meter otro documento? */
  hayTiempo: (para: 'mes' | 'documento') => boolean
  ahora?: () => number
}): Promise<PasadaSola> {
  const { erp, rpc, reserva } = o
  const r: PasadaSola = { meses: 0, faltan: 0, entrados: 0, retenidos: 0, esperan: 0 }
  if (!reserva.inicio) throw new NoSePudo('La empresa no tiene día de inicio en Sumied.')
  const meses = mesesQueSeMiran(reserva.inicio, o.hoy)
  if (!meses.length) return r
  const lineas = await lineasPorMes(erp, `${meses[0]}-01`, `${meses[meses.length - 1]}-31`)
  const porLeer = mesesPorLeer(meses, lineas, reserva.meses, (o.ahora ?? Date.now)())
  const cuentas = new Map<string, SubcuentaT | null>()
  let quedan = DOCS_POR_PASADA
  let fallo: unknown = null

  for (const mes of porLeer) {
    if (!o.hayTiempo('mes')) { r.faltan++; continue }
    // Un mes que falla no deja a los demás sin leer: se vuelve a leer en la pasada siguiente, y esta lo dice al acabar.
    try { await leerMes(mes) } catch (e) { fallo ??= e }
  }
  if (fallo) throw fallo
  return r

  async function leerMes(mes: string): Promise<void> {
    const desde = mes === reserva.inicio.slice(0, 7) ? reserva.inicio : `${mes}-01`, hasta = ultimoDia(mes)
    const apuntes = await apuntesDe(erp, desde, hasta)
    // Después de ERP10, lo de Sumied.
    const conocidos = conocidosDe(await rpc<Record<string, unknown>>('_conta_traer_lo_nuevo_conocidos', { p_company: reserva.company_id, p_desde: desde, p_hasta: hasta }))
    // Un mes sin nada cuando su resumen dice que tiene líneas: es ERP10, que contesta a medias. No se da por leído.
    if (!apuntes.length && (lineas.get(mes) ?? 0) > 0) throw new NoSePudo(`ERP10 ha devuelto 0 asientos de ${mes} y su resumen dice que hay: se vuelve a leer.`)
    // ESP7 · Lo que Sumied ya conocía, ¿sigue igual en ERP10? Si no se puede comparar, lo nuevo entra lo mismo.
    try { await rpc('conta_erp10_cambios_comparar', { p_company: reserva.company_id, p_desde: desde, p_hasta: hasta, p_docs: docsLeidos(apuntes) }) } catch (e) { fallo ??= e }
    const x = loNuevo({ subcuentas: [], apuntes, facturas: [] }, conocidos, desde, hasta, 1)
    const porClave = new Map(apuntes.map((a) => [claveDeApunte(a), a]))
    const docs: { clave: string; fecha: string; numero: string; importe: number; motivo?: string }[] = [
      ...x.filas.map((f) => ({ clave: claveErp10(f.fecha.slice(0, 4), ...serieYDocumento(f.numero)), fecha: f.fecha, numero: f.numero, importe: f.importe })),
      ...x.noSeDocs.map(({ asiento: a, motivo }) => ({
        clave: claveDeApunte(a), fecha: iso(a.fecha)!, numero: `${a.serie}/${a.documento}`, importe: Math.max(suma(a, 'debe'), suma(a, 'haber')), motivo,
      })),
    ]
    // Ninguno se cae por el camino: el que no se sepa leer, también se dice.
    const dichos = new Set(docs.map((d) => d.clave))
    for (const [clave, a] of porClave) {
      if (dichos.has(clave) || conocidos.deSumied.has(clave) || conocidos.traidos.has(clave)) continue
      docs.push({ clave, fecha: iso(a.fecha)!, numero: `${a.serie}/${a.documento}`, importe: suma(a, 'debe'), motivo: NO_SE_LEE })
    }
    const apartados = docs.filter((d) => d.motivo).length
    r.retenidos += apartados
    let listos: string[] = []
    if (docs.length) listos = await rpc<string[]>('conta_erp10_traida_sola_vistos', { p_company: reserva.company_id, p_docs: docs, p_limite: DOCS_POR_PASADA })
    let metidos = 0
    for (const clave of listos) {
      const a = porClave.get(clave)
      if (!a) continue
      if (quedan <= 0 || !o.hayTiempo('documento')) break
      quedan--
      try {
        const estado = await meterUno(a, clave, docs.find((d) => d.clave === clave)!, [...porClave.keys()])
        if (estado === 'entrado') r.entrados++
        else if (estado === 'retenido') r.retenidos++
        metidos++
      } catch (e) {
        // Uno que falla no para a los demás: sigue esperando, y la pasada lo dice al acabar.
        fallo ??= e
      }
    }
    r.esperan += docs.length - apartados - metidos
    await rpc('conta_erp10_traida_sola_mes_cerrar', { p_company: reserva.company_id, p_mes: `${mes}-01`, p_lineas: lineas.get(mes) ?? 0, p_abiertas: docs.map((d) => d.clave) })
    r.meses++
  }

  /** Un documento: su factura y sus cuentas, de ERP10, y a la base, que decide. */
  async function meterUno(a: ApunteT, clave: string, doc: { clave: string }, vistos: string[]): Promise<string> {
    const apartar = async (motivo: string) => {
      await rpc('conta_erp10_traida_sola_vistos', { p_company: reserva.company_id, p_docs: [{ ...doc, motivo }] })
      return 'retenido'
    }
    const uno = await trozoDe(erp, a, cuentas)
    if ('motivo' in uno) return await apartar(uno.motivo)
    const m = await rpc<{ estado: string }>('conta_erp10_traida_sola_meter', { p_company: reserva.company_id, p_clave: clave, p_datos: uno.trozo, p_fila: uno.fila, p_vistos: vistos })
    return m.estado
  }
}
