// Arrastres entre años (paso 7, PR B). Diseño: docs/conta/renta/diseno_paso7_arrastres.md.
//
// Un arrastre es un importe que una declaración no pudo aplicar y que la ley
// deja aplicar en los años siguientes, con plazo. El motor sigue siendo puro:
// recibe lo pendiente al empezar el ejercicio y devuelve lo aplicado, lo que
// queda y lo que caduca. Nada de base de datos.
//
// Reglas comunes (§2): siempre por antigüedad, la más vieja primero, y en la
// cuantía máxima que permita cada año; lo que caduca se enseña, no se esconde.

import type { Parametros } from './parametros2025'

export type TipoArrastre =
  | 'perdida_general'
  | 'perdida_ahorro'
  | 'rcm_negativo'
  | 'base_general_negativa'
  | 'gasto_inmueble'
  | 'exceso_prevision'
  | 'deduccion'

export interface Pendiente {
  tipo: TipoArrastre
  /** Año en que nació el importe. */
  ejercicioOrigen: number
  /** '' salvo en gasto_inmueble (referencia del inmueble) y deduccion (clave de la deducción). */
  clave?: string
  /** Céntimos, > 0. */
  importe: number
  /** En conjunta: de qué miembro es (0 o 1). En individual se ignora. */
  titular?: number
  /** Solo exceso_prevision: si se pidió arrastrar en la declaración del año de origen. */
  solicitado?: boolean
}

export type Aplicado = Pendiente & { aplicado: number }

export interface ResultadoArrastres {
  /** Lo que se usó este año, por partida. */
  aplicados: Aplicado[]
  /** Lo que queda para el año siguiente: lo viejo sin agotar y lo nuevo del año. */
  pendientes: Pendiente[]
  /** Lo que muere este año sin aplicar. */
  caducados: Pendiente[]
}

/** Plazo de cada tipo en años (el año de origen cuenta como año 0). Las deducciones no caducan en el motor. */
export type PlazosArrastre = Record<Exclude<TipoArrastre, 'deduccion'>, number>

const redondear = (x: number) => Math.sign(x) * Math.round(Math.abs(x) + 1e-9)

const plazo = (tipo: TipoArrastre, p: Parametros): number =>
  tipo === 'deduccion' ? Infinity : p.arrastres.plazoAnios[tipo]

export interface Filtro {
  clave?: string
  /** Solo en conjunta: de este miembro. */
  titular?: number
}

/** Libro de pendientes de un ejercicio: aplica, anota lo nuevo y cierra. */
export class Libro {
  private vivos: Pendiente[] = []
  private caducados: Pendiente[] = []
  private nuevos: Pendiente[] = []
  private aplicados: Aplicado[] = []
  /** Avisos para la traza, en el orden en que pasan. */
  readonly avisos: string[] = []

  private readonly ejercicio: number
  private readonly p: Parametros

  constructor(entrada: Pendiente[] | undefined, ejercicio: number, p: Parametros) {
    this.ejercicio = ejercicio
    this.p = p
    for (const x of entrada ?? []) {
      if (!(x.importe > 0)) continue
      const q = { ...x }
      if (q.tipo === 'exceso_prevision' && q.solicitado !== true) {
        // Solo se arrastra lo que se pidió en la declaración del año de origen (art. 52).
        this.caducados.push(q)
        this.avisos.push(`Exceso de previsión de ${q.ejercicioOrigen} (${q.importe / 100} €): no se pidió arrastrarlo, no se aplica`)
      } else if (q.ejercicioOrigen + plazo(q.tipo, p) < ejercicio) {
        this.caducados.push(q)
        this.avisos.push(`${nombre(q)} de ${q.ejercicioOrigen} (${q.importe / 100} €): caducado, el plazo acabó en ${q.ejercicioOrigen + plazo(q.tipo, p)}`)
      } else {
        this.vivos.push(q)
      }
      if (q.tipo === 'deduccion') this.avisos.push(`Deducción pendiente «${q.clave ?? ''}» de ${q.ejercicioOrigen} (${q.importe / 100} €): el motor no la conoce, pasa intacta; revisar a mano`)
    }
  }

  /** Total pendiente aplicable de un tipo (sin gastarlo). */
  disponible(tipo: TipoArrastre, f: Filtro = {}): number {
    return this.candidatos(tipo, f).reduce((a, x) => a + x.importe, 0)
  }

  private candidatos(tipo: TipoArrastre, f: Filtro): Pendiente[] {
    return this.vivos.filter((x) => x.tipo === tipo && x.importe > 0 && (x.clave ?? '') === (f.clave ?? '') && (f.titular === undefined || (x.titular ?? 0) === f.titular))
  }

  /**
   * Aplica pendientes de un tipo hasta `tope`, la más vieja primero. Con el
   * mismo año de origen (los dos cónyuges de una conjunta) reparte a prorrata de lo
   * pendiente de cada uno y el último se lleva el resto del redondeo (§4).
   * Devuelve lo aplicado.
   */
  aplicar(tipo: TipoArrastre, tope: number, f: Filtro = {}): number {
    if (tipo === 'deduccion') return 0
    let resto = Math.max(0, tope)
    let total = 0
    const orden = [...new Set(this.candidatos(tipo, f).map((x) => x.ejercicioOrigen))].sort((a, b) => a - b)
    for (const o of orden) {
      if (resto <= 0) break
      const grupo = this.candidatos(tipo, f).filter((x) => x.ejercicioOrigen === o)
      const suma = grupo.reduce((a, x) => a + x.importe, 0)
      const toma = Math.min(resto, suma)
      let dado = 0
      grupo.forEach((x, k) => {
        const parte = k === grupo.length - 1 ? toma - dado : Math.min(x.importe, redondear((toma * x.importe) / suma))
        dado += parte
        if (parte <= 0) return
        this.aplicados.push({ ...x, aplicado: parte })
        x.importe -= parte
      })
      resto -= toma
      total += toma
    }
    return total
  }

  /** Devuelve a pendientes lo aplicado de un tipo (lo más reciente primero): la base no admitió la reducción. Devuelve lo restituido. */
  restituir(tipo: TipoArrastre, importe: number): number {
    let resto = Math.max(0, importe)
    for (let i = this.aplicados.length - 1; i >= 0 && resto > 0; i--) {
      const a = this.aplicados[i]
      if (a.tipo !== tipo) continue
      const quita = Math.min(a.aplicado, resto)
      const vivo = this.vivos.find((x) => x.tipo === a.tipo && x.ejercicioOrigen === a.ejercicioOrigen && (x.clave ?? '') === (a.clave ?? '') && (x.titular ?? 0) === (a.titular ?? 0))
      if (vivo) vivo.importe += quita
      a.aplicado -= quita
      resto -= quita
      if (a.aplicado <= 0) this.aplicados.splice(i, 1)
    }
    return Math.max(0, importe) - resto
  }

  /** Anota un importe nuevo del año (año de origen = ejercicio). */
  nuevo(tipo: TipoArrastre, importe: number, f: Filtro = {}, solicitado?: boolean): void {
    if (!(importe > 0)) return
    this.nuevos.push({ tipo, ejercicioOrigen: this.ejercicio, importe, ...(f.clave ? { clave: f.clave } : {}), ...(f.titular !== undefined ? { titular: f.titular } : {}), ...(solicitado !== undefined ? { solicitado } : {}) })
  }

  /** Cierra el año: lo que sobra y llega a su último año caduca; el resto pasa. */
  cerrar(): ResultadoArrastres {
    const caducados = [...this.caducados]
    const pendientes: Pendiente[] = []
    for (const x of this.vivos) {
      if (!(x.importe > 0)) continue
      if (x.tipo === 'perdida_general') {
        // §3.1 no está construido: no se aplica nunca. No se dice que caduca por no usarse.
        this.avisos.push(`Pérdida de la base general de ${x.ejercicioOrigen} (${x.importe / 100} €): no se aplica, la compensación del art. 48 aún no está construida (diseño §3.1)`)
        pendientes.push(x)
      } else if (x.ejercicioOrigen + plazo(x.tipo, this.p) <= this.ejercicio) {
        caducados.push(x)
        this.avisos.push(`${nombre(x)} de ${x.ejercicioOrigen}: ${x.importe / 100} € sin aplicar en su último año (${this.ejercicio}), caducan`)
      } else pendientes.push(x)
    }
    pendientes.push(...this.nuevos)
    return { aplicados: this.aplicados, pendientes, caducados }
  }

  /** ¿Hay pendientes (vivos) de este tipo? */
  hayDe(tipo: TipoArrastre): boolean {
    return this.vivos.some((x) => x.tipo === tipo && x.importe > 0)
  }

  hayAlgo(): boolean {
    return this.aplicados.length > 0 || this.nuevos.length > 0 || this.vivos.length > 0 || this.caducados.length > 0
  }
}

const NOMBRES: Record<TipoArrastre, string> = {
  perdida_general: 'Pérdida de la base general',
  perdida_ahorro: 'Pérdida del ahorro',
  rcm_negativo: 'Capital mobiliario negativo',
  base_general_negativa: 'Base liquidable general negativa',
  gasto_inmueble: 'Gastos de inmueble',
  exceso_prevision: 'Exceso de previsión social',
  deduccion: 'Deducción pendiente',
}
export const nombre = (x: Pick<Pendiente, 'tipo' | 'clave'>): string => NOMBRES[x.tipo] + (x.clave ? ` (${x.clave})` : '')

/** Lo que queda para empezar el ejercicio siguiente: ya sin lo que caduca. */
export function arrastresSiguientes(res: { arrastres?: ResultadoArrastres }): Pendiente[] {
  return (res.arrastres?.pendientes ?? []).map((x) => ({ ...x }))
}
