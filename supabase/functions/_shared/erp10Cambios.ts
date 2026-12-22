// supabase/functions/_shared/erp10Cambios.ts
//
// ESP7 (23/12) · Lo que se corrige o se borra en ERP10 después de haber entrado en Sumied, para una sociedad. La traída sola (erp10TraerSola.ts) compara
// cada mes que lee; aquí se hace lo demás, y qué toca lo dice la base (conta_erp10_cambios_pendientes):
//
//   1. Lo que faltaba en su mes se busca suelto, por su serie y su documento: puede estar en otra fecha. Solo si ERP10 tampoco lo da así, está borrado.
//   2. Las facturas que entraron de ERP10, cada una una vez al día: un número o un NIF corregido no cambia el asiento.
//   3. Si la empresa tiene puesta la llave de igualar (nace apagada: solo se mira), lo que ha cambiado se vuelve a leer justo antes de igualarlo, y la base decide (conta_erp10_cambio_igualar): o Sumied se queda como ERP10, o se
//      consulta con su porqué.
//   4. De noche, un mes de los de antes del día de inicio, desde enero del año pasado, cada siete días. Ahí nunca se cambia nada solo: se consulta.
// SOLO LEE de ERP10. Sin Deno. Lo prueba tests/conta/erp10/cambios.test.ts.

import { apunteT, type ApunteT, type SubcuentaT } from './erp10Traer.ts'
import {
  apuntesDe, claveDeApunte, consulta, docsLeidos, lineasPorMes, NoSePudo, traerSola, trozoDe, ultimoDia,
  type DocLeido, type LectorErp10, type PasadaSola, type ReservaSola, type Rpc,
} from './erp10TraerSola.ts'
import type { TrozoLoNuevo } from './traer/loNuevo.ts'

export interface PasadaCambios { buscados: number; igualados: number; consultados: number; facturas: number; historico: string | null }

/** Un mes de antes del día de inicio se vuelve a leer cada siete días. */
export const HISTORICO_CADA_MS = 7 * 24 * 3600_000
/** Y solo de nueve a doce de la noche, hora de Madrid: nadie trabaja, y no coincide con el cuadre de la madrugada. */
export const esDeNoche = (ahora: number) => Number(new Date(ahora).toLocaleTimeString('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', hourCycle: 'h23' })) >= 21

const mesMenos = (mes: string, n: number) => new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1 - n, 1)).toISOString().slice(0, 7)

/** Los meses enteros de antes del día de inicio que se comparan, del más cercano al más lejano: hasta enero del año pasado. */
export function mesesDeAntes(inicio: string, hoy: string): string[] {
  const out: string[] = [], tope = `${Number(hoy.slice(0, 4)) - 1}-01`
  for (let mes = mesMenos(inicio.slice(0, 7), 1); mes >= tope; mes = mesMenos(mes, 1)) out.push(mes)
  return out
}

/** Lo que ERP10 tiene ahora mismo con ese año, serie y documento. null: nada, y dicho por ERP10 (`estricto`: contesta que son 0). */
export async function buscarUno(erp: LectorErp10, clave: string): Promise<ApunteT | null> {
  const [ano, serie, documento] = clave.split('|')
  if (!/^\d{4}$/.test(ano) || !serie || !/^\d+$/.test(documento ?? '')) throw new NoSePudo('Hay un documento de ERP10 con un número que Sumied no sabe buscar.')
  const filas = await erp.todas<Record<string, unknown>>(`/api/apuntes?${consulta({ $filter: `Fecha ge ${ano}0101 and Fecha le ${ano}1231 and Serie eq '${serie.replaceAll("'", '')}' and Documento eq ${documento}` })}`, undefined, true)
  const as = filas.map(apunteT)
  // Si contesta otra cosa, no ha hecho caso a la pregunta: que no lo dé así no quiere decir que no esté.
  if (as.some((a) => claveDeApunte(a) !== clave)) throw new NoSePudo('ERP10 no ha contestado al documento que se le pedía.')
  if (as.length > 1) throw new NoSePudo('ERP10 da dos veces el mismo documento.')
  return as[0] ?? null
}

/** El documento como lo compara la base, con su factura. */
const conFactura = (a: ApunteT, trozo: TrozoLoNuevo | null): DocLeido => {
  const f = trozo?.facturas[0]
  return { ...docsLeidos([a])[0], factura: f ? { numero: f.numero, nif: f.nif, fecha: f.fecha, base: f.base, cuota: f.cuota, total: f.total } : null }
}

export async function atenderCambios(o: { erp: LectorErp10; rpc: Rpc; reserva: ReservaSola; hoy: string; igualar: boolean; hayTiempo: (para: 'mes' | 'documento') => boolean; ahora?: () => number }): Promise<PasadaCambios> {
  const { erp, rpc, reserva } = o, p_company = reserva.company_id
  const r: PasadaCambios = { buscados: 0, igualados: 0, consultados: 0, facturas: 0, historico: null }
  const cuentas = new Map<string, SubcuentaT | null>()
  let fallo: unknown = null
  /** Cada uno por su lado: el que falla se dice al acabar, no para a los demás, y no se vuelve a intentar hasta dentro de un rato. */
  const conCadaUno = async (xs: readonly string[], hacer: (clave: string) => Promise<void>) => {
    for (const x of xs) {
      if (!o.hayTiempo('documento')) return
      try { await hacer(x) } catch (e) {
        fallo ??= e
        try { await rpc('conta_erp10_cambio_no_ha_podido', { p_company, p_clave: x }) } catch { /* ya hay un fallo que decir */ }
      }
    }
  }
  const comparar = (clave: string, doc: DocLeido | null) => rpc('conta_erp10_cambios_comparar', { p_company, p_desde: null, p_hasta: null, p_docs: doc ? [doc] : [], p_claves: [clave] })

  const toca = await rpc<{ igualar: { clave: string; tipo: string }[]; buscar: string[]; facturas: string[] }>('conta_erp10_cambios_pendientes', { p_company, p_igualar: o.igualar })
  await conCadaUno(toca.buscar, async (clave) => {
    const a = await buscarUno(erp, clave)
    await comparar(clave, a && docsLeidos([a])[0])
    r.buscados++
  })
  await conCadaUno(toca.igualar.map((x) => x.clave), async (clave) => {
    const a = await buscarUno(erp, clave)
    const uno = a && await trozoDe(erp, a, cuentas)
    // Como está ahora: si ha vuelto a cambiar, la base lo ve y espera.
    await comparar(clave, a && conFactura(a, uno && 'trozo' in uno ? uno.trozo : null))
    // Lo que no se puede leer entero va igual, sin nada dentro: la base lo consulta con su motivo.
    const m = await rpc<{ estado: string }>('conta_erp10_cambio_igualar', { p_company, p_clave: clave, p_datos: uno && 'trozo' in uno ? uno.trozo : null, p_no: uno && 'motivo' in uno ? uno.motivo : null })
    if (m.estado === 'igualado') r.igualados++
    else if (m.estado === 'consultar') r.consultados++
  })
  await conCadaUno(toca.facturas, async (clave) => {
    const a = await buscarUno(erp, clave)
    const uno = a && await trozoDe(erp, a, cuentas)
    await comparar(clave, a && conFactura(a, uno && 'trozo' in uno ? uno.trozo : null))
    r.facturas++
  })
  try { await unMesDeAntes() } catch (e) { fallo ??= e }
  if (fallo) throw fallo
  return r

  async function unMesDeAntes(): Promise<void> {
    const ahora = (o.ahora ?? Date.now)()
    if (!reserva.inicio || !esDeNoche(ahora) || !o.hayTiempo('mes')) return
    const meses = mesesDeAntes(reserva.inicio, o.hoy)
    if (!meses.length) return
    const de = new Map(reserva.meses.map((x) => [x.mes, x])), hace = (m: string) => (de.has(m) ? ahora - Date.parse(de.get(m)!.leido_en) : Infinity)
    const lineas = await lineasPorMes(erp, `${meses[meses.length - 1]}-01`, ultimoDia(meses[0]))
    const mes = meses.find((m) => !de.has(m)) ?? meses.find((m) => de.get(m)!.lineas !== (lineas.get(m) ?? 0)) ?? [...meses].sort((a, b) => hace(b) - hace(a)).find((m) => hace(m) > HISTORICO_CADA_MS)
    if (!mes) return
    await compararMes(erp, rpc, p_company, mes, lineas.get(mes) ?? 0)
    await rpc('conta_erp10_traida_sola_mes_cerrar', { p_company, p_mes: `${mes}-01`, p_lineas: lineas.get(mes) ?? 0, p_abiertas: [] })
    r.historico = mes
  }
}

/** Un mes entero, leído y comparado. No cambia ningún asiento. */
async function compararMes(erp: LectorErp10, rpc: Rpc, p_company: string, mes: string, lineas: number): Promise<number> {
  const desde = `${mes}-01`, hasta = ultimoDia(mes)
  const apuntes = await apuntesDe(erp, desde, hasta)
  if (!apuntes.length && lineas > 0) throw new NoSePudo(`ERP10 ha devuelto 0 asientos de ${mes} y su resumen dice que hay: se vuelve a leer.`)
  return (await rpc<{ distintos: number }>('conta_erp10_cambios_comparar', { p_company, p_desde: desde, p_hasta: hasta, p_docs: docsLeidos(apuntes) })).distintos
}

/** La pasada entera de una sociedad: lo nuevo entra, y lo que ha cambiado se atiende aunque lo primero falle. */
export async function pasadaEntera(o: { erp: LectorErp10; rpc: Rpc; reserva: ReservaSola; hoy: string; hayTiempo: (para: 'mes' | 'documento') => boolean; ahora?: () => number }): Promise<PasadaSola & PasadaCambios> {
  let nuevo: PasadaSola | null = null, fallo: unknown = null
  try { nuevo = await traerSola(o) } catch (e) { fallo = e }
  const cambios = await atenderCambios({ ...o, igualar: true })
  if (fallo || !nuevo) throw fallo
  return { ...nuevo, ...cambios }
}

/** A mano (conta_erp10_cambios_despertar): compara unos meses y apunta lo distinto. Ni trae ni cambia nada, esté encendida o no. */
export async function soloMirar(o: { erp: LectorErp10; rpc: Rpc; reserva: ReservaSola; desde: string; hasta: string; hayTiempo: (para: 'mes' | 'documento') => boolean }): Promise<{ meses: { mes: string; distintos: number }[]; faltan: string[]; buscados: number }> {
  if (![o.desde, o.hasta].every((m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m)) || o.desde > o.hasta) throw new NoSePudo('Faltan los meses: desde y hasta.')
  const meses: string[] = []
  for (let m = o.hasta; m >= o.desde; m = mesMenos(m, 1)) meses.push(m)
  const lineas = await lineasPorMes(o.erp, `${o.desde}-01`, ultimoDia(o.hasta))
  const hechos: { mes: string; distintos: number }[] = []
  while (meses.length && o.hayTiempo('mes')) {
    const mes = meses.shift()!
    hechos.push({ mes, distintos: await compararMes(o.erp, o.rpc, o.reserva.company_id, mes, lineas.get(mes) ?? 0) })
  }
  const p_company = o.reserva.company_id
  const { buscar } = await o.rpc<{ buscar: string[] }>('conta_erp10_cambios_pendientes', { p_company, p_igualar: false })
  let buscados = 0
  for (const clave of buscar) {
    if (!o.hayTiempo('documento')) break
    const a = await buscarUno(o.erp, clave)
    await o.rpc('conta_erp10_cambios_comparar', { p_company, p_desde: null, p_hasta: null, p_docs: a ? docsLeidos([a]) : [], p_claves: [clave] })
    buscados++
  }
  return { meses: hechos, faltan: meses, buscados }
}
