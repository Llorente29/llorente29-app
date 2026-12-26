// supabase/functions/_shared/erp10TraerLibros.ts
//
// TLA1 (22/12) · Una pasada de «lo que se mete en ERP10 entra solo en Sumied» para un AUTÓNOMO (la de una sociedad, erp10TraerSola.ts). Julio, 22/12:
// «CEGID y SUMIED tienen que tener los mismos datos constantemente». La llama conta-erp10-traer-libros.
//
//   1. A cada libro (emitidas, recibidas, otros ingresos y otros gastos) le pregunta cuántos documentos tiene y cuál es el último: una llamada corta. Los
//      bienes de inversión ERP10 los da de una vez.
//   2. Solo lee entero, y compara con Sumied, el libro que ha cambiado; y una vez al día, los cinco.
//   3. Lo que Sumied no conoce se apunta. Lo que ya se vio hace más de ocho minutos se prueba a meter, de uno en uno: lo decide la base
//      (conta_erp10_traida_libros_meter), que aparta lo presentado y lo que se parezca a algo que ya está.
// Lo conocido se pregunta DESPUÉS de leer ERP10: así lo que Sumied acaba de mandar no parece ajeno. La forma de cada documento, la misma del botón
// (erp10EstimacionTraer, erp10IngresosTraer y erp10BienesTraer). SOLO LEE de ERP10. Sin Deno. Lo prueba tests/conta/erp10/traerLibros.test.ts.

import { atarActividades, clave, clavesRepetidas, otroCorto, recibidaCorta, rutaDelEjercicio, RUTAS_TRAER_ESTIMACION, type ActividadSumied } from './erp10EstimacionTraer.ts'
import { emitidaDeApi, otroIngresoDeApi, RUTAS_TRAER_INGRESOS } from './erp10IngresosTraer.ts'
import { bienesParaLaBase, filasDeBienes, RUTA_TRAER_BIENES } from './erp10BienesTraer.ts'
import { NoSePudo, type LectorErp10, type Rpc } from './erp10TraerSola.ts'

export type TipoLibro = 'emitida' | 'recibida' | 'otro_ingreso' | 'otro_gasto'
type Fila = Record<string, unknown>

export interface ReservaLibros { company_id: string; account_id: string; modo: 'mirar' | 'encendido'; firmas: Record<string, string>; entera: boolean
  /** PER1 · Los libros y trimestres pasados de esta empresa que alguien ha autorizado a copiar de ERP10 (conta_erp10_traida_libros_permiso). */
  permisos?: { ejercicio: number; trimestre: number; tipos: string[] }[] }
export interface PasadaLibros { leidos: number; faltan: number; entrados: number; entrarian: number; retenidos: number; esperan: number }

/** Un documento de ERP10: su clave en Sumied, lo que se dice de él y su forma para la base. */
interface Doc { clave: string; fecha: string | null; factura: string; tercero: string; importe: number; corto: Fila }

/** Los documentos que se prueban a meter por pasada. */
export const DOCS_POR_PASADA = 40
/** Lo de antes de 2026 no se toca (Julio, 21/12). */
export const PRIMER_EJERCICIO = 2026

const corta = (f: { fila: unknown }) => f.fila as Fila | null
const LIBROS: Record<TipoLibro, { ruta: string; nombre: string; corto: (f: Fila) => Fila | null; tercero: string; importe: string }> = {
  emitida: { ruta: RUTAS_TRAER_INGRESOS.emitidas, nombre: 'las emitidas', corto: (f) => corta(emitidaDeApi(f)), tercero: 'cliente', importe: 'total' },
  recibida: { ruta: RUTAS_TRAER_ESTIMACION.recibidas, nombre: 'las recibidas', corto: (f) => corta(recibidaCorta(f)), tercero: 'proveedor', importe: 'total' },
  otro_ingreso: { ruta: RUTAS_TRAER_INGRESOS.otrosIngresos, nombre: 'los otros ingresos', corto: (f) => corta(otroIngresoDeApi(f)), tercero: 'cliente', importe: 'importe' },
  otro_gasto: { ruta: RUTAS_TRAER_ESTIMACION.otrosGastos, nombre: 'los otros gastos', corto: (f) => corta(otroCorto(f)), tercero: 'proveedor', importe: 'importe' },
}

/** Los ejercicios que se miran: el de hoy y, mientras no pase el plazo de su 4T (30/01), el anterior. Nunca antes de 2026. */
export function ejerciciosQueSeMiran(hoy: string): number[] {
  const anio = Number(hoy.slice(0, 4))
  return [anio, ...(hoy.slice(5) <= '01-30' ? [anio - 1] : [])].filter((a) => a >= PRIMER_EJERCICIO)
}

/** PER1 · Los ejercicios que solo se miran por un permiso: los que ya no tocan. Lo de fuera de sus trimestres, ni se apunta. */
export const ejerciciosConPermiso = (hoy: string, permisos: ReservaLibros['permisos']): number[] =>
  [...new Set((permisos ?? []).map((p) => p.ejercicio))].filter((e) => !ejerciciosQueSeMiran(hoy).includes(e)).sort()

const enPermiso = (tipo: TipoLibro, fecha: string | null, permisos: ReservaLibros['permisos']): boolean => !!fecha
  && (permisos ?? []).some((p) => p.tipos.includes(tipo) && p.ejercicio === Number(fecha.slice(0, 4)) && p.trimestre === Math.ceil(Number(fecha.slice(5, 7)) / 3))

/** Las filas de company_activity, como las pide atarActividades (igual que en el alta). */
export const actividadesDeSumied = (filas: readonly Fila[] | null): ActividadSumied[] => (filas ?? []).map((a) => ({
  id: String(a.id), iae: (a.iae_code as string | null) ?? null, descripcion: String(a.description ?? ''), viva: !a.ended_on, numeroErp10: (a.erp10_number as number | null) ?? null,
}))

/** «58/633»: cuántos documentos tiene el libro en ERP10 y el número del último. Cambia si se mete o se quita uno. */
async function firmaDe(erp: LectorErp10, tipo: TipoLibro, ejercicio: number): Promise<string> {
  const L = LIBROS[tipo]
  const r = await erp.get<{ ResultadosTotales?: unknown; Datos?: unknown }>(`${L.ruta}?$filter=${encodeURIComponent(`Ejercicio eq ${ejercicio}`)}&$orderby=${encodeURIComponent('Numero desc')}&$top=1&$skip=0`)
  const total = r.json?.ResultadosTotales, datos = r.json?.Datos
  if (r.status !== 200 || typeof total !== 'number' || !Array.isArray(datos)) throw new NoSePudo(`ERP10 contesta ${r.status} al preguntarle por ${L.nombre}.`)
  return `${total}/${String((datos[0] as Fila | undefined)?.Numero ?? 0)}`
}

/** Un libro entero, o nada: el recuento tiene que cuadrar y ningún documento salir dos veces. */
async function leerLibro(erp: LectorErp10, tipo: TipoLibro, ejercicio: number): Promise<{ docs: Doc[]; sinClave: number }> {
  const L = LIBROS[tipo]
  const filas = (await erp.todas<Fila>(rutaDelEjercicio(L.ruta, ejercicio, true), undefined, true)).filter((f) => Number(f.Ejercicio) === ejercicio)
  if (clavesRepetidas(filas)) throw new NoSePudo(`ERP10 ha dado un documento dos veces al leer ${L.nombre} (estaban entrando): se vuelve a leer.`)
  const docs: Doc[] = []
  let sinClave = 0
  for (const f of filas) {
    const k = clave(f), c = typeof k === 'string' ? null : L.corto(f)
    if (typeof k === 'string' || !c) { sinClave++; continue }
    docs.push({
      clave: `${tipo}|${k.ejercicio}|${k.actividad}|${k.numero}`, fecha: (c.fecha as string | null) ?? null, factura: String(c.factura ?? c.concepto ?? ''),
      tercero: String(c[L.tercero] ?? ''), importe: Number(c[L.importe] ?? 0), corto: c,
    })
  }
  return { docs, sinClave }
}

export async function traerLibros(o: {
  erp: LectorErp10; rpc: Rpc; reserva: ReservaLibros; hoy: string; codigo: string
  /** Las actividades de la empresa en Sumied (company_activity). */
  actividades: () => Promise<ActividadSumied[]>
  /** ¿Queda tiempo para leer otro libro, o para meter otro documento? */
  hayTiempo: (para: 'libro' | 'documento') => boolean
}): Promise<PasadaLibros> {
  const { erp, rpc, reserva } = o
  const r: PasadaLibros = { leidos: 0, faltan: 0, entrados: 0, entrarian: 0, retenidos: 0, esperan: 0 }
  const leidos: string[] = [], abiertas: string[] = [], firmas: Record<string, string> = {}, sinLeer: Record<string, number> = {}
  let quedan = DOCS_POR_PASADA, entera = reserva.entera, mapa: { numero: number; actividad_id: string | null }[] | null = null
  let fallo: unknown = null

  const soloPermiso = ejerciciosConPermiso(o.hoy, reserva.permisos)
  for (const ejercicio of [...ejerciciosQueSeMiran(o.hoy), ...soloPermiso]) {
    const conPermiso = soloPermiso.includes(ejercicio)
    for (const tipo of Object.keys(LIBROS) as TipoLibro[]) {
      if (conPermiso && !reserva.permisos?.some((p) => p.ejercicio === ejercicio && p.tipos.includes(tipo))) continue
      if (!o.hayTiempo('libro')) { r.faltan++; entera = false; continue }
      const libro = `${tipo}|${ejercicio}`
      // Un libro que falla no deja a los demás sin mirar: se vuelve a intentar en la vuelta siguiente, y esta lo dice al acabar.
      try {
        const firma = await firmaDe(erp, tipo, ejercicio)
        if (!reserva.entera && reserva.firmas[libro] === firma) continue
        const { docs, sinClave } = await leerLibro(erp, tipo, ejercicio)
        sinLeer[libro] = sinClave
        // La firma se preguntó antes de leer: si entró algo en medio, la próxima será distinta y se vuelve a leer.
        firmas[libro] = firma
        await mirar(libro, docs, conPermiso ? (d) => enPermiso(tipo, d.fecha, reserva.permisos) : undefined)
      } catch (e) { fallo ??= e; entera = false }
    }
  }
  if (o.hayTiempo('libro')) {
    try {
      const b = await erp.get<unknown>(RUTA_TRAER_BIENES(o.codigo))
      if (b.status !== 200) throw new NoSePudo(`ERP10 contesta ${b.status} al preguntarle por los bienes de inversión.`)
      const filas = filasDeBienes(b.json), firma = `${filas.length}/${Math.max(0, ...filas.map((f) => Number(f.Codigo) || 0))}`
      if (reserva.entera || reserva.firmas['bien|0'] !== firma) {
        const bienes = bienesParaLaBase(filas).bienes
        firmas['bien|0'] = firma
        sinLeer['bien|0'] = filas.length - bienes.length
        await mirar('bien|0', bienes.map((x) => ({
          clave: `bien|0|0|${x.codigo}`, fecha: x.fecha_funcionamiento, factura: x.factura_compra ?? '', tercero: x.descripcion, importe: x.precio, corto: x as unknown as Fila,
        })))
      }
    } catch (e) { fallo ??= e; entera = false }
  } else entera = false

  // Lo leído queda apuntado aunque otro libro haya fallado: la función apunta el fallo aparte.
  await rpc('conta_erp10_traida_libros_acabar', {
    p_company: reserva.company_id, p_error: fallo ? mensajeDe(fallo) : null, p_leidos: leidos, p_abiertas: abiertas, p_firmas: firmas, p_entera: entera, p_sin_leer: sinLeer,
  })
  if (fallo) throw new YaApuntado(mensajeDe(fallo), fallo)
  return r

  async function mirar(libro: string, docs: Doc[], vale: (d: Doc) => boolean = () => true): Promise<void> {
    const vistos = docs.map((d) => d.clave)
    const faltan = new Set(vistos.length ? await rpc<string[]>('conta_erp10_traida_libros_faltan', { p_company: reserva.company_id, p_claves: vistos }) : [])
    // Lo que falta y no vale (fuera del permiso) sigue abierto: no se mete, pero tampoco se da por resuelto.
    const falta = docs.filter((d) => faltan.has(d.clave)), nuevos = falta.filter(vale)
    r.leidos++
    if (nuevos.length) {
      const listos = await rpc<string[]>('conta_erp10_traida_libros_vistos', {
        p_company: reserva.company_id, p_limite: DOCS_POR_PASADA, p_docs: nuevos.map(({ clave: c, fecha, factura, tercero, importe }) => ({ clave: c, fecha, factura, tercero, importe })),
      })
      for (const c of listos) {
        const d = nuevos.find((x) => x.clave === c)
        if (!d) continue
        if (quedan <= 0 || !o.hayTiempo('documento')) break
        quedan--
        // Uno que falla no para a los demás: sigue esperando.
        try {
          mapa ??= atarActividades(await erp.todas<Fila>(`${RUTAS_TRAER_ESTIMACION.actividades}?$orderby=Codigo`), await o.actividades()).filter((a) => a.actividad_id).map((a) => ({ numero: a.numero, actividad_id: a.actividad_id }))
          const m = await rpc<{ estado: string }>('conta_erp10_traida_libros_meter', { p_company: reserva.company_id, p_clave: c, p_doc: d.corto, p_actividades: mapa, p_vistos: vistos })
          if (m.estado === 'entrado') r.entrados++
          else if (m.estado === 'retenido') r.retenidos++
          else if (m.estado === 'espera') r.entrarian++
        } catch (e) { fallo ??= e }
      }
    }
    r.esperan += nuevos.length
    leidos.push(libro)
    abiertas.push(...falta.map((d) => d.clave))
  }
}

/** Un fallo que la pasada ya ha dejado apuntado en la base. */
export class YaApuntado extends Error { constructor(m: string, readonly causa: unknown) { super(m) } }

/** Lo que se guarda y se enseña de un fallo: nunca su texto si no es nuestro, que puede llevar datos. */
export function mensajeDe(e: unknown): string {
  if (e instanceof YaApuntado || e instanceof NoSePudo) return e.message
  if (e instanceof Error && ['ErrorErp10', 'FrenoErp10'].includes(e.constructor.name)) return e.message
  if (e instanceof Error && /timeout|timed out|abort/i.test(`${e.name} ${e.message}`)) return 'ERP10 tarda demasiado en contestar.'
  return 'Error leyendo ERP10 (mira el registro de la función).'
}
