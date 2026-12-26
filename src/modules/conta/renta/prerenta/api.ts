// src/modules/conta/renta/prerenta/api.ts
//
// REN4 · Leer y preparar pre-rentas: funciones conta_renta_prerenta* de 20261224T0900_k3xvyw_ren4_prerentas.sql, los libros de cada empresa
// (librosRenta.ts) y conta_renta_pasar_libros. Solo toca la declaración del cliente en Sumied: no manda nada a nadie.
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { rpc } from '@/modules/conta/services/bd'
import { calcularLibrosRenta, leerDatosEstimacion, leerLibrosRenta, porQueNoSePasa } from '@/modules/conta/estimacion/librosRenta'
import { pasarLibrosALaRenta } from '@/modules/conta/services/rentaLibrosService'
import { modulosDelAnio, pagosDel131 } from '@/modules/conta/estimacion/modulosRenta'
import type { Trimestre131 } from '@/modules/conta/estimacion/modulos'
import type { ActividadRenta } from '@/modules/conta/estimacion/renta'
import type { DatosEstimacion } from '@/modules/conta/estimacion/useEstimacion'
import { codigoIae } from '@/modules/conta/empresa/datosEmpresa'
import { leerBienes } from '@/modules/conta/services/bienesService'
import { leerModelos131, leerModulos, leerVentas131 } from '@/modules/conta/services/modelo131Service'
import { quiereTraer, traerDeHacienda } from '@/modules/conta/renta/fiscales/api'
import { leerCasas } from '@/modules/conta/renta/anterior/api'
import { leerFamilia, leerModalidad } from '@/modules/conta/renta/mesa/api'
import { NADA_APUNTADO, type Apuntado } from './apuntado'
import { hayIngresos, todoVisto } from './ingresos'
import { calcularPrerenta, porPersona, type CandidatoPrerenta, type DetallePrerenta, type FilaCandidato, type HechaPrerenta } from './modelo'

export interface Prerenta { declaracion_id: string; resultado_cents: number | null; reglas: number; detalle: DetallePrerenta; calculado_at: string; vieja: boolean }

export const leerPrerentas = (cuenta: string, ejercicio: number) => rpc<Prerenta[] | null>('conta_renta_prerentas', { p_cuenta: cuenta, p_ejercicio: ejercicio }).then((x) => x ?? [])
export const leerCandidatos = (cuenta: string, ejercicio: number) => rpc<FilaCandidato[] | null>('conta_renta_prerenta_candidatos', { p_cuenta: cuenta, p_ejercicio: ejercicio }).then((x) => porPersona(x ?? [], ejercicio))

/** Una empresa en módulos: sus datos-base, sus bienes, sus 131 presentados y las retenciones de sus facturas. */
async function leerDelModelo131(cuenta: string, id: string, ejercicio: number, e: DatosEstimacion) {
  const [m, modelos, ventas, b] = await Promise.all([leerModulos(cuenta, id, ejercicio), leerModelos131(cuenta, id, ejercicio), leerVentas131(cuenta, id, `${ejercicio}-01-01`, `${ejercicio}-12-31`), leerBienes(cuenta, id)])
  const presentados = [...modelos.modelos.values()].flatMap((x) => (x.estado === 'presentado' && x.casillas ? [{ trimestre: x.trimestre as Trimestre131, casillas: x.casillas }] : []))
  return {
    renta: { actividades: [] as ActividadRenta[] }, pagos: pagosDel131(ventas.retenciones, presentados),
    modulos: (a: Apuntado) => modulosDelAnio({ ejercicio, quiosco: a.quiosco, campoApuntado: a.agrarias.length > 0, filas: m.filas, bienes: b.bienes, actividades: e.actividades.map((a) => ({ id: a.id, descripcion: a.descripcion, epigrafe: a.epigrafe, inicio: a.inicio ?? null, fin: a.fin ?? null, profesional: a.kind === 'professional' })) }),
  }
}

/** REN24 · El epígrafe de cada actividad de sus libros, por su orden: «1 653.2», con la sección. De lo que está sin asignar, el de la única que tuvo ese año; con varias no se elige, y el fichero dirá que falta. */
function epigrafesDe(e: DatosEstimacion, actividades: readonly ActividadRenta[], ejercicio: number): (string | null)[] {
  const escrito = (iae: string | null | undefined) => (iae && /^[123]_\d+$/.test(iae) ? `${iae[0]} ${codigoIae(iae)}` : null)
  const delAnio = new Set(e.actividades.filter((a) => (!a.inicio || a.inicio <= `${ejercicio}-12-31`) && (!a.fin || a.fin >= `${ejercicio}-01-01`)).map((a) => a.iae))
  const unico = delAnio.size === 1 ? [...delAnio][0] : null
  return actividades.map((a) => escrito(a.actividadId ? e.actividades.find((x) => x.id === a.actividadId)?.iae : unico))
}

/** La pre-renta de una persona: lee sus libros, los pasa a su declaración (la abre si no la tenía), trae lo que falte de Hacienda, calcula y lo guarda. No lanza: dice el porqué. */
export async function preparar(cuenta: string, ejercicio: number, c: CandidatoPrerenta, conHacienda = false): Promise<HechaPrerenta> {
  const hecha: HechaPrerenta = { cliente: c.cliente, nombre: c.nombre, declaracion: null, creada: false, resultado: null, sin130: false, porque: c.noSePuede }
  if (c.noSePuede) return hecha
  try {
    const hoy = hoyEnMadrid()
    const empresas = [], epigrafes: (string | null)[] = []
    for (const id of c.empresas) {
      const e = await leerDatosEstimacion(cuenta, id)
      const reciente = e.actividades.some((a) => !!a.inicio && a.inicio >= `${ejercicio - 1}-01-01`)
      if (c.enModulos.includes(id)) { empresas.push({ id, ...await leerDelModelo131(cuenta, id, ejercicio, e), reciente }); continue }
      const x = calcularLibrosRenta(e, await leerLibrosRenta(cuenta, id, ejercicio, e), ejercicio, hoy)
      // Una segunda empresa sin movimientos no estorba; si no se puede pasar por otra cosa, no se calcula a medias.
      if (c.empresas.length > 1 && x.renta.actividades.length === 0) continue
      const no = porQueNoSePasa(x.renta, ejercicio)
      if (no) return { ...hecha, porque: no }
      empresas.push({ id, ...x, modulos: undefined, reciente })
      epigrafes.push(...epigrafesDe(e, x.renta.actividades, ejercicio))
    }
    const deHacienda = async () => {
      if (!conHacienda || !hecha.declaracion) return
      // Si Hacienda falla se calcula igual, con lo que haya, y se dice.
      try { if (await quiereTraer(cuenta, ejercicio, hecha.declaracion)) hecha.hacienda = await traerDeHacienda(cuenta, ejercicio, hecha.declaracion) } catch (x) { hecha.hacienda = x instanceof Error ? x.message : String(x) }
    }
    if (!empresas.length && c.declaracion) { hecha.declaracion = c.declaracion; await deHacienda(); hecha.declaracion = null }
    // Sin actividad, vale con lo apuntado en «Ingresos» de su renta abierta.
    if (!empresas.length && c.declaracion && (await leerFamilia(cuenta, c.declaracion)).some((x) => hayIngresos(x.ingresos) || todoVisto(x.ingresos))) hecha.declaracion = c.declaracion
    if (!empresas.length && !hecha.declaracion) return { ...hecha, porque: `Sin ingresos ni gastos en ${ejercicio}. Si no es autónomo, apunta sus ingresos en su renta.` }
    for (const x of empresas) {
      const p = await pasarLibrosALaRenta(cuenta, x.id, ejercicio, x.renta.actividades, x.pagos)
      hecha.declaracion = p.declaracionId
      hecha.creada ||= p.creada
    }
    if (empresas.length) await deHacienda()
    const [familia, modalidad] = await Promise.all([leerFamilia(cuenta, hecha.declaracion!), leerModalidad(hecha.declaracion!)]), apuntado = familia.find((x) => x.papel === 'declarante')?.renta ?? NADA_APUNTADO
    const r = calcularPrerenta({
      ejercicio, modalidad, codigoPostal: c.codigoPostal, provincia: c.provincia, hoy, familia, casasAntes: await leerCasas(cuenta, c.cliente, ejercicio - 1),
      empresas: empresas.map((x) => ({ actividades: x.renta.actividades, pagos: x.pagos, reciente: x.reciente, modulos: x.modulos?.(apuntado) })),
    })
    await rpc<void>('conta_renta_prerenta_guardar', { p_declaracion: hecha.declaracion, p_resultado_cents: r.resultado, p_reglas: r.reglas, p_detalle: r.detalle })
    return { ...hecha, resultado: r.resultado, sin130: r.detalle.sin130, modelo: r.detalle.modelo, completa: r.detalle.completa, porque: r.detalle.porque, calculo: r.calculo, epigrafes }
  } catch (x) { return { ...hecha, porque: x instanceof Error ? x.message : String(x) } }
}

/** Todas, de tres en tres. `sigue` se mira antes de cada una: al parar, las empezadas acaban. */
export async function prepararVarias(cuenta: string, ejercicio: number, cs: readonly CandidatoPrerenta[], alAvanzar: (h: HechaPrerenta) => void, sigue: () => boolean, conHacienda = false): Promise<void> {
  const cola = [...cs]
  await Promise.all([0, 1, 2].map(async () => {
    while (cola.length && sigue()) alAvanzar(await preparar(cuenta, ejercicio, cola.shift()!, conHacienda))
  }))
}
