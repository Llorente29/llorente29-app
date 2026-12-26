// REN12 · El cuaderno donde cada comunidad apunta sus deducciones: lo que recibe, lo que devuelve y las cuentas que comparten todas. Función
// pura, en céntimos. Las leyes, en deduccionesComunidad.ts y deduccionesComunidad5.ts.

export const r = (x: number) => Math.round(x + 1e-9)
export const euros = (x: number) => `${(x / 100).toLocaleString('es-ES', { useGrouping: 'always' } as Intl.NumberFormatOptions)} €`
/** Un porcentaje de lo pagado, con su base y su deducción máximas. */
export const pct = (x: number, tanto: number, maximo = Infinity, base = Infinity) => Math.min(r((Math.min(x, base) * tanto) / 100), maximo)

export interface DeduccionesComunidad {
  /** Lo apuntado: importes en céntimos, cuántos son, y 1 si es que sí. Las claves, en prerenta/camposComunidad.ts. */
  propias: Readonly<Record<string, number>>
  /** Alquiler pagado por la vivienda habitual. */
  alquiler?: number
  numerosa?: 'general' | 'especial'
  /** Está solo con dos hijos y sin pensión de alimentos. */
  soloConDosHijos?: boolean
  /** Tiene cónyuge y declaran por separado: lo que da derecho a los dos va a medias. */
  conConyuge?: boolean
  /** Las bases imponibles del otro progenitor y de los hijos; sin saberlas, no se cuenta lo que las mira. */
  otrasBases?: number
}
export interface FamiliarComunidad { edad: number; grado?: number; parte?: number; /** AAAA-MM-DD. */ nacimiento?: string }
export interface ContextoComunidad {
  ejercicio: number
  conjunta: boolean
  /** Las del declarante y, en una conjunta, la del cónyuge. */
  edades: readonly number[]
  grados: readonly number[]
  hijos: readonly FamiliarComunidad[]
  mayores: readonly FamiliarComunidad[]
  /** General y del ahorro. */
  baseImponible: number
  baseLiquidable: number
  /** El mínimo personal y familiar autonómico (0520), y la parte de los descendientes. */
  minimo: number
  minimoHijos: number
  /** El mínimo del contribuyente autonómico (0512). */
  minimoPropio: number
  /** El mínimo personal y familiar estatal (0519), y la base imponible del ahorro. */
  minimoEstatal: number
  baseAhorro: number
  /** La base liquidable del ahorro (0510), que ya está en `baseLiquidable`. */
  baseLiquidableAhorro: number
  /** La deducción estatal del coche eléctrico (0607). */
  estatalCoche: number
  cuotaIntegra: number
  cuotaEstatal: number
  /** Tipos medios generales, estatal más autonómico, en centésimas. */
  tipoMedio: number
  /** Solo el autonómico. */
  tipoMedioAutonomico: number
  /** Lo demás que resta de la cuota autonómica. */
  otrasDeducciones: number
}
export interface LineaComunidad { casilla: string; importe: number; como: string }

export class Cuaderno {
  readonly out: LineaComunidad[] = []
  readonly nombre: string
  readonly d: DeduccionesComunidad
  readonly c: ContextoComunidad
  readonly reparto: number
  /** El mayor grado de discapacidad de quien declara. */
  readonly grado: number
  constructor(nombre: string, d: DeduccionesComunidad, c: ContextoComunidad) {
    this.nombre = nombre; this.d = d; this.c = c
    this.reparto = d.conConyuge && !c.conjunta ? 0.5 : 1
    this.grado = Math.max(0, ...c.grados)
  }
  /** Lo apuntado con esa clave; 0 si no hay nada. */
  de = (clave: string) => Math.max(0, this.d.propias[clave] ?? 0)
  /** `no`: por qué no le corresponde. Lo que da cero no se escribe. */
  pon(articulo: string, importe: number, que: string, no: string | null | false = null) {
    if (importe <= 0) return
    this.out.push({ casilla: `${this.nombre}, ${articulo}`, importe: no ? 0 : r(importe), como: no ? `${que}: no le corresponde, ${no}` : `${que} (${articulo})` })
  }
  /** Por qué no toca, si la cifra pasa del límite de la individual o de la conjunta. */
  pasa(cifra: number, individual: number, conjunta: number, que = 'su base imponible') { const l = this.c.conjunta ? conjunta : individual; return cifra > l ? `${que} pasa de ${euros(l)}` : null }
  queda = () => Math.max(0, this.c.cuotaIntegra - this.c.otrasDeducciones - this.out.reduce((s, x) => s + x.importe, 0))
  alguno = (f: (edad: number) => boolean) => this.c.edades.some(f)
}
export const parte = (x: FamiliarComunidad) => x.parte ?? 1
export const suma = <T>(xs: readonly T[], f: (x: T, i: number) => number) => xs.reduce((s, x, i) => s + f(x, i), 0)
/** Los hijos en su orden, el mayor primero, como en el mínimo por descendientes. */
export const enOrden = (hijos: readonly FamiliarComunidad[]) => [...hijos].sort((a, b) => b.edad - a.edad)
export const nacidoEn = (x: FamiliarComunidad, c: ContextoComunidad) => c.ejercicio - x.edad
/** Nacieron este año el mismo día que otro. */
export const deParto = (x: FamiliarComunidad, c: ContextoComunidad) => (x.edad === 0 ? c.hijos.filter((y) => y === x || (y.edad === 0 && !!x.nacimiento && y.nacimiento === x.nacimiento)).length : 0)

const dia = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d) / 86_400_000
/** Qué parte del año tuvo menos de tres. Sin su fecha, todo el año hasta el que los cumple, que no cuenta. */
export function parteDelAnioConMenosDeTres(x: FamiliarComunidad, ejercicio: number): number {
  const f = /^(\d{4})-(\d\d)-(\d\d)$/.exec(x.nacimiento ?? '')
  if (!f) return x.edad < 3 ? 1 : 0
  const [y, m, d] = f.slice(1).map(Number), inicio = dia(ejercicio, 1, 1), fin = dia(ejercicio + 1, 1, 1)
  return Math.max(0, Math.min(fin, dia(y + 3, m, d)) - Math.max(inicio, dia(y, m, d))) / (fin - inicio)
}
/** En cuántos meses del año acaba el mes con tres o cuatro años cumplidos. */
export function mesesDeTresACuatro(x: FamiliarComunidad, ejercicio: number): number {
  const f = /^(\d{4})-(\d\d)-(\d\d)$/.exec(x.nacimiento ?? '')
  if (!f) return x.edad === 4 ? 12 : 0
  const [y, m, d] = f.slice(1).map(Number)
  let n = 0
  for (let k = 1; k <= 12; k++) { const ultimo = dia(ejercicio, k + 1, 1) - 1; if (ultimo >= dia(y + 3, m, d) && ultimo < dia(y + 5, m, d)) n++ }
  return n
}
/** Cuántos meses del año acaban antes de que cumpla esos años, contando desde que nació. Sin su fecha: doce si no los ha cumplido, y ninguno si sí. */
export function mesesAntesDe(x: FamiliarComunidad, anos: number, ejercicio: number): number {
  const f = /^(\d{4})-(\d\d)-(\d\d)$/.exec(x.nacimiento ?? '')
  if (!f) return x.edad < anos ? 12 : 0
  const [y, m, d] = f.slice(1).map(Number)
  let n = 0
  for (let k = 1; k <= 12; k++) { const ultimo = dia(ejercicio, k + 1, 1) - 1; if (ultimo >= dia(y, m, d) && ultimo < dia(y + anos, m, d)) n++ }
  return n
}
