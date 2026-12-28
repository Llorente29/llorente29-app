// src/modules/conta/laboral/importar/todas.ts
//
// LAB3f · Lo puro de «Traer todas las empresas»: en qué está cada una y la cuenta, que suma siempre las empresas y las personas.

import type { EnsayoConexion } from './traerConexion'
import type { LoteConexion } from './listadoService'
import type { LecturaCegid } from '@/modules/conta/services/erp10LaboralService'

/** traida: en esta visita; ya_traida: en otra, y no se vuelve a leer sola. */
export type EstadoEmpresa = 'pendiente' | 'leyendo' | 'sin_nadie' | 'lista' | 'fallo' | 'trayendo' | 'traida' | 'ya_traida'

export interface CuentaEmpresa {
  /** personas = crear + completar + igual + dudas + porDecidir + apartadas. */
  personas: number; deAlta: number; deBaja: number
  crear: number; completar: number; igual: number; dudas: number; porDecidir: number; apartadas: number
  contratos: number
  /** Personas que ya tienen en Sumied un contrato abierto con otra fecha: los suyos de Cegid no se traen. */
  otroContrato: number
  /** De alta en un lado y de baja en el otro: en Sumied no se cambia. */
  situacion: number
  /** Con algo que mirar en su fila al leerlas (sin contar lo vacío). */
  conAvisos: number
  sinCentro: number
}
export interface PasoEmpresa {
  estado: EstadoEmpresa
  /** El que se acaba de leer. */
  lote?: string
  /** Los ya traídos de esta empresa, del más antiguo al más nuevo: se deshacen al revés. */
  traidos: { id: string; cuando: string | null }[]
  cuenta?: CuentaEmpresa
  motivo?: string
  avisos?: string[]
}

/** Los lotes ya traídos, por el código de su empresa y del más antiguo al más nuevo. */
export function traidosPorCodigo(lotes: readonly LoteConexion[]): Map<string, { id: string; cuando: string | null }[]> {
  const m = new Map<string, { id: string; cuando: string | null }[]>()
  for (const l of lotes.filter((x) => x.estado === 'aplicado').sort((a, b) => (a.aplicado_at ?? '').localeCompare(b.aplicado_at ?? ''))) {
    m.set(l.codigo, [...(m.get(l.codigo) ?? []), { id: l.id, cuando: l.aplicado_at }])
  }
  return m
}

/** En qué orden se leen: primero las que faltan y después las que fallaron, para que unas pocas que fallan siempre no tapen al resto. */
export const enOrden = <T extends { id: string }>(empresas: readonly T[], pasos: ReadonlyMap<string, PasoEmpresa>): T[] =>
  (['pendiente', 'fallo'] as const).flatMap((q) => empresas.filter((e) => pasos.get(e.id)?.estado === q))

export function cuentaDeEmpresa(l: LecturaCegid, e: EnsayoConexion, porDecidir: number): CuentaEmpresa {
  const n = e.resumen.acciones
  const sinCasar = new Set(e.resumen.centros_sin_casar.map((c) => c.centro))
  const cCentro = l.columnas.find(([, d]) => d === 'centro')?.[0]
  return {
    personas: l.filas.length, deAlta: l.deAlta, deBaja: l.deBaja, crear: n.crear, completar: n.completar, igual: n.igual,
    // «espera a su empresa» no puede darse (solo se leen las abiertas); si se diera, es una duda y suma.
    dudas: n.duda + n.espera_empresa, porDecidir, apartadas: n.ignorar - porDecidir, contratos: e.contratos, otroContrato: e.personas.filter((p) => p.otroContrato).length,
    situacion: e.personas.filter((p) => p.situacion).length, conAvisos: l.filas.filter((f) => f.avisos.length > 0).length,
    // Solo de quien entra: a los demás aún no les hace falta.
    sinCentro: e.personas.filter((p) => (p.accion === 'crear' || p.accion === 'completar') && cCentro !== undefined && sinCasar.has(l.filas[p.fila_n - 1]?.datos[cCentro])).length,
  }
}

const CEROS: CuentaEmpresa = { personas: 0, deAlta: 0, deBaja: 0, crear: 0, completar: 0, igual: 0, dudas: 0, porDecidir: 0, apartadas: 0, contratos: 0, otroContrato: 0, situacion: 0, conAvisos: 0, sinCentro: 0 }

export function sumar(pasos: Iterable<PasoEmpresa>): { empresas: Record<EstadoEmpresa, number>; total: CuentaEmpresa } {
  const empresas: Record<EstadoEmpresa, number> = { pendiente: 0, leyendo: 0, sin_nadie: 0, lista: 0, fallo: 0, trayendo: 0, traida: 0, ya_traida: 0 }
  const total = { ...CEROS }
  for (const p of pasos) {
    empresas[p.estado]++
    if (p.cuenta) for (const k of Object.keys(total) as (keyof CuentaEmpresa)[]) total[k] += p.cuenta[k]
  }
  return { empresas, total }
}

/** Si Cegid deja de contestar, seguir pidiendo no arregla nada: tras tantos fallos seguidos, se para. */
export const FALLOS_SEGUIDOS = 4
