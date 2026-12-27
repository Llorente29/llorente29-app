// NOM1a · Los valores de la ley (tipos, topes, salario mínimo) del día que se calcula, sacados de lab_regla.
// Puro: recibe las filas y no lee nada. Lo usan la función del servidor, la vista previa y las pruebas.
//
// Tres reglas que no se saltan:
//   · se usa el valor del día que se calcula, nunca «el último»;
//   · si falta un valor, no hay cero ni el del año pasado: se apunta en `faltan` y esa nómina no se calcula;
//   · si alguno de los usados no está publicado, la nómina es provisional.
// Solo cuenta lo que se pide: que falte la cuota de los formativos no para la nómina de quien no lo es.

export type EstadoRegla = 'publicado' | 'proyecto' | 'sin_contrastar'
export type Ambito = Record<string, string | number | boolean>

/** Una fila de public.lab_regla, tal cual. */
export interface FilaRegla {
  clave: string
  ambito: Ambito
  valor: number | string
  unidad: string
  desde: string
  hasta: string | null
  norma: string
  articulo: string | null
  enlace: string | null
  estado: EstadoRegla
}

export interface ReglaPedida { clave: string; ambito: Ambito }

/** El ámbito como texto, sin que importe el orden en que se escribió. */
const claveDe = (clave: string, ambito: Ambito): string =>
  `${clave}|${Object.keys(ambito).sort().map((k) => `${k}=${String(ambito[k])}`).join('|')}`

const FECHA = /^\d{4}-\d{2}-\d{2}$/

/** «23.6» o 23.6 → 2360. Sin pasar por decimales binarios; más de dos decimales es un dato mal puesto. */
export function enCentesimas(valor: number | string): number {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(String(valor).trim())
  const decimales = (m?.[2] ?? '').replace(/0+$/, '')
  if (!m || decimales.length > 2) throw new Error(`Valor de regla no válido: ${valor}`)
  return Number(m[1]) * 100 + Number(decimales.padEnd(2, '0'))
}

export class LectorReglas {
  readonly fecha: string
  private readonly delDia = new Map<string, FilaRegla>()
  private readonly pedidas = new Map<string, FilaRegla>()
  private readonly ausentes = new Map<string, ReglaPedida>()

  constructor(filas: readonly FilaRegla[], fecha: string) {
    if (!FECHA.test(fecha)) throw new Error(`Fecha no válida: ${fecha}`)
    this.fecha = fecha
    for (const f of filas) {
      if (f.desde > fecha || (f.hasta !== null && f.hasta < fecha)) continue
      const k = claveDe(f.clave, f.ambito)
      if (this.delDia.has(k)) throw new Error(`Hay dos valores de «${f.clave}» para el ${fecha}.`)
      this.delDia.set(k, f)
    }
  }

  private buscar(clave: string, ambito: Ambito): FilaRegla | null {
    const k = claveDe(clave, ambito)
    const fila = this.delDia.get(k)
    if (fila) { this.pedidas.set(k, fila); return fila }
    this.ausentes.set(k, { clave, ambito })
    return null
  }

  private pedir(clave: string, ambito: Ambito, unidades: readonly string[]): number | null {
    const fila = this.buscar(clave, ambito)
    if (!fila) return null
    if (!unidades.includes(fila.unidad)) throw new Error(`«${clave}» viene en ${fila.unidad} y se ha pedido en ${unidades.join(' o ')}.`)
    return enCentesimas(fila.valor)
  }

  /** Un importe, en céntimos enteros. Nulo si falta (y queda apuntado). */
  centimos(clave: string, ambito: Ambito = {}): number | null {
    return this.pedir(clave, ambito, ['eur', 'eur_hora', 'eur_dia', 'eur_mes', 'eur_anio'])
  }

  /** Un tipo, en centésimas de punto: 4,70 % es 470. Nulo si falta (y queda apuntado). */
  tipo(clave: string, ambito: Ambito = {}): number | null {
    return this.pedir(clave, ambito, ['pct'])
  }

  /**
   * Accidentes de trabajo de una actividad, en centésimas de punto. Vale el código de CNAE más largo que encaje («1071» usa el del 107).
   * La ocupación (a, b, d, f, g, h) manda sobre la actividad. `trabajo` es la letra de dentro de una actividad (carga y descarga…).
   */
  accidentes(p: { cnae: string | null; ocupacion?: string | null; trabajo?: string | null }): { incapacidadTemporal: number; invalidezYMuerte: number } | null {
    const cnae_version = this.fecha >= '2026-01-01' ? '2025' : '2009'
    const los = (ambito: Ambito) => {
      const it = this.tipo('accidentes', { ...ambito, contingencia: 'incapacidad_temporal' })
      const ims = this.tipo('accidentes', { ...ambito, contingencia: 'invalidez_y_muerte' })
      return it === null || ims === null ? null : { incapacidadTemporal: it, invalidezYMuerte: ims }
    }
    if (p.ocupacion) return los({ cnae_version, ocupacion: p.ocupacion.trim().toLowerCase() })
    const cnae = (p.cnae ?? '').replace(/\D/g, '')
    const extra: Ambito = p.trabajo ? { trabajo: p.trabajo.trim().toLowerCase() } : {}
    for (let largo = Math.min(cnae.length, 4); largo >= 2; largo--) {
      const ambito = { cnae_version, cnae: cnae.slice(0, largo), ...extra }
      if (this.delDia.has(claveDe('accidentes', { ...ambito, contingencia: 'incapacidad_temporal' }))) return los(ambito)
    }
    return los({ cnae_version, cnae: cnae || 'sin actividad', ...extra })
  }

  /** Lo que se ha pedido y no está. Con algo aquí, la nómina no se calcula. */
  get faltan(): ReglaPedida[] { return [...this.ausentes.values()] }

  /** Lo que se ha usado: para explicar la nómina y saber cuáles cambian cuando se publique un valor. */
  get usadas(): FilaRegla[] { return [...this.pedidas.values()] }

  /** Lo usado que no está publicado: es por lo que la nómina sale «Provisional». */
  get sinPublicar(): FilaRegla[] { return this.usadas.filter((f) => f.estado !== 'publicado') }

  get provisional(): boolean { return this.sinPublicar.length > 0 }
}

const NOMBRES: Record<string, string> = {
  tope_max_mes: 'el tope máximo de cotización', tope_max_dia: 'el tope máximo de cotización por día', tope_min_mes: 'el tope mínimo de cotización',
  tope_min_hora: 'el tope mínimo por hora', base_min_mes: 'la base mínima', base_min_dia: 'la base mínima por día', base_min_hora: 'la base mínima por hora',
  comunes: 'el tipo de contingencias comunes', equidad: 'el tipo de equidad intergeneracional', desempleo: 'el tipo de desempleo',
  garantia_salarial: 'el tipo de garantía salarial', formacion: 'el tipo de formación profesional', horas_extra: 'el tipo de las horas extra',
  solidaridad: 'el tipo de solidaridad', solidaridad_hasta: 'el tramo de solidaridad', contrato_corto: 'la cuota de los contratos de menos de 30 días',
  formativo: 'la cuota de los contratos formativos', accidentes: 'el tipo de accidentes de trabajo',
  salario_minimo_mes: 'el salario mínimo', salario_minimo_dia: 'el salario mínimo por día', salario_minimo_anio: 'el salario mínimo del año',
}
const DETALLES: Record<string, (v: string) => string> = {
  grupo: (v) => `grupo ${v}`, contrato: (v) => `contrato ${v}`, cnae: (v) => `actividad ${v}`, ocupacion: (v) => `ocupación ${v}`, trabajo: (v) => `trabajo ${v}`,
  tramo: (v) => `tramo ${v}`, paga: (v) => `parte ${v === 'empresa' ? 'de la empresa' : 'del trabajador'}`, tipo: (v) => (v === 'fuerza_mayor' ? 'fuerza mayor' : 'las demás'),
  contingencia: (v) => v.replaceAll('_', ' '),
}

/** «Falta la base mínima (grupo 4) del 31/01/2028.» Para enseñarlo tal cual. */
export function decirQueFalta(p: ReglaPedida, fecha: string): string {
  const detalle = Object.entries(p.ambito).filter(([k]) => k in DETALLES).map(([k, v]) => DETALLES[k](String(v))).join(', ')
  const [a, m, d] = fecha.split('-')
  return `Falta ${NOMBRES[p.clave] ?? `«${p.clave}»`}${detalle ? ` (${detalle})` : ''} del ${d}/${m}/${a}.`
}
