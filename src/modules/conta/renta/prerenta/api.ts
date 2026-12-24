// src/modules/conta/renta/prerenta/api.ts
//
// REN4 · Leer y preparar pre-rentas: funciones conta_renta_prerenta* de 20261224T0900_k3xvyw_ren4_prerentas.sql, los libros de cada empresa
// (librosRenta.ts) y conta_renta_pasar_libros. Solo toca la declaración del cliente en Sumied: no manda nada a nadie.
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { rpc } from '@/modules/conta/services/bd'
import { calcularLibrosRenta, leerDatosEstimacion, leerLibrosRenta, porQueNoSePasa } from '@/modules/conta/estimacion/librosRenta'
import { pasarLibrosALaRenta } from '@/modules/conta/services/rentaLibrosService'
import { leerCasas } from '@/modules/conta/renta/anterior/api'
import { leerFamilia } from '@/modules/conta/renta/mesa/api'
import { calcularPrerenta, porPersona, type CandidatoPrerenta, type DetallePrerenta, type FilaCandidato, type HechaPrerenta } from './modelo'

export interface Prerenta { declaracion_id: string; resultado_cents: number | null; reglas: number; detalle: DetallePrerenta; calculado_at: string; vieja: boolean }

export const leerPrerentas = (cuenta: string, ejercicio: number) => rpc<Prerenta[] | null>('conta_renta_prerentas', { p_cuenta: cuenta, p_ejercicio: ejercicio }).then((x) => x ?? [])
export const leerCandidatos = (cuenta: string, ejercicio: number) => rpc<FilaCandidato[] | null>('conta_renta_prerenta_candidatos', { p_cuenta: cuenta, p_ejercicio: ejercicio }).then((x) => porPersona(x ?? []))

/** La pre-renta de una persona: lee sus libros, los pasa a su declaración (la abre si no la tenía), calcula y lo guarda. No lanza: dice el porqué. */
export async function preparar(cuenta: string, ejercicio: number, c: CandidatoPrerenta): Promise<HechaPrerenta> {
  const hecha: HechaPrerenta = { cliente: c.cliente, nombre: c.nombre, declaracion: null, creada: false, resultado: null, sin130: false, porque: c.noSePuede }
  if (c.noSePuede) return hecha
  try {
    const hoy = hoyEnMadrid()
    const empresas = []
    for (const id of c.empresas) {
      const e = await leerDatosEstimacion(cuenta, id)
      const x = calcularLibrosRenta(e, await leerLibrosRenta(cuenta, id, ejercicio, e), ejercicio, hoy)
      // Una segunda empresa sin movimientos no estorba; si no se puede pasar por otra cosa, no se calcula a medias.
      if (c.empresas.length > 1 && x.renta.actividades.length === 0) continue
      const no = porQueNoSePasa(x.renta, ejercicio)
      if (no) return { ...hecha, porque: no }
      empresas.push({ id, ...x, reciente: e.actividades.some((a) => !!a.inicio && a.inicio >= `${ejercicio - 1}-01-01`) })
    }
    if (!empresas.length) return { ...hecha, porque: `Sin ingresos ni gastos en ${ejercicio}.` }
    for (const x of empresas) {
      const p = await pasarLibrosALaRenta(cuenta, x.id, ejercicio, x.renta.actividades, x.pagos)
      hecha.declaracion = p.declaracionId
      hecha.creada ||= p.creada
    }
    const r = calcularPrerenta({
      ejercicio, codigoPostal: c.codigoPostal, provincia: c.provincia, hoy, familia: await leerFamilia(cuenta, hecha.declaracion!), casasAntes: await leerCasas(cuenta, c.cliente, ejercicio - 1),
      empresas: empresas.map((x) => ({ actividades: x.renta.actividades, pagos: x.pagos, reciente: x.reciente })),
    })
    await rpc<void>('conta_renta_prerenta_guardar', { p_declaracion: hecha.declaracion, p_resultado_cents: r.resultado, p_reglas: r.reglas, p_detalle: r.detalle })
    return { ...hecha, resultado: r.resultado, sin130: r.detalle.sin130, porque: r.detalle.porque }
  } catch (x) { return { ...hecha, porque: x instanceof Error ? x.message : String(x) } }
}

/** Todas, de tres en tres. `sigue` se mira antes de cada una: al parar, las empezadas acaban. */
export async function prepararVarias(cuenta: string, ejercicio: number, cs: readonly CandidatoPrerenta[], alAvanzar: (h: HechaPrerenta) => void, sigue: () => boolean): Promise<void> {
  const cola = [...cs]
  await Promise.all([0, 1, 2].map(async () => {
    while (cola.length && sigue()) alAvanzar(await preparar(cuenta, ejercicio, cola.shift()!))
  }))
}
