// supabase/functions/_shared/cobro/unBoton.ts
//
// UB1 (31/12/2026) · COBRAR EL MES CON UN SOLO BOTÓN: qué entra, qué es una duda y la cifra del «Sí». Con la vara de siempre (aprobacion.ts).
//   · Una duda deja fuera a SU cliente y a nadie más. Dos se pueden contestar «sí, cobrar X» y valen solo por ese importe: una baja que GoCardless aún
//     cobra y un cambio de más del 30 %. Las demás se arreglan en su ficha o en GoCardless; mientras tanto, «este mes no».
//   · Los cargos de GoCardless sin ficha no pasan por Sumied: se dicen y no frenan.
//   · UNA cifra (norma 9): iguales + cambian + nuevos = lo que se cobra; y con las dudas y los sin ficha, todo lo que se cobraría en el mes.
// Puro; lo prueba tests/unit/modules/conta/gestoria/cuotas/unBoton.test.ts.

import { loQueSeAprueba, type ClienteAprobado, type ClienteDelCobro, type LoQueSeAprueba, type ProblemaAprobar, type ReciboCalculado, type SinFicha, type SinRecibo, type TodoDelMes } from './aprobacion.ts'
import { euros } from '../tarifa/precio.ts'

export type TipoDeDuda = 'baja' | 'cambio' | 'repetido' | 'frena'
export interface Duda {
  party_id: string
  cliente: string
  tipo: TipoDeDuda
  motivo: string
  /** Lo que se le cobraría en el mes. */
  cent: number
  /** Se puede contestar «sí, cobrar»; si no, hay que arreglarlo o dejarlo fuera. */
  se_puede_cobrar: boolean
}
/** Lo que se necesita del recibo calculado para saber si hay algo que preguntar. */
export interface ReciboConCambios extends ReciboCalculado { cambios?: { tipo: string; texto: string }[]; pide_clic?: string | null }
export interface Vista { party_id: string; tipo: string; cent: number }
export interface Frenado { party_id: string; motivo: string }
export interface Parte { n: number; cent: number }

export interface ElMes {
  /** Lo que se cobra con el «Sí». */
  entran: ClienteAprobado[]
  n: number
  total_cent: number
  /** Los correos y los cargos que hace Sumied; lo demás del total ya está puesto en GoCardless o tiene su propia nota. */
  correos: number
  cargos_cent: number
  grupos: { iguales: Parte; cambian: Parte; nuevos: Parte }
  dudas: Duda[]
  sin_ficha: SinFicha[]
  /** Fuera del mes por decisión de antes o sin nada que cobrar: no cuentan. */
  fuera: ProblemaAprobar[]
  /** Lo que impide cobrar a todos. Con la vara de hoy, nada; si algún día sale algo, no se cobra a ciegas. */
  impiden: ProblemaAprobar[]
}

const suma = (x: readonly { cent: number }[]) => x.reduce((t, y) => t + y.cent, 0)
/** Lo que avisa y carga Sumied a un cliente: su cuota y los trabajos extra que van con ella. */
export const notaDe = (c: Pick<ClienteAprobado, 'cobrar_cent' | 'extras'>): number => c.cobrar_cent + suma(c.extras.filter((e) => e.forma !== 'aparte'))

function dudasDe(a: LoQueSeAprueba, recibos: readonly ReciboConCambios[], frenados: readonly Frenado[], vistas: readonly Vista[]): Duda[] {
  const dudas = new Map<string, Duda>()
  const pon = (d: Duda) => {
    const ya = dudas.get(d.party_id)
    // Con dos dudas manda la que no se contesta con un «sí».
    dudas.set(d.party_id, !ya ? d : { ...(ya.se_puede_cobrar && !d.se_puede_cobrar ? d : ya), motivo: `${ya.motivo}; ${d.motivo}` })
  }
  for (const f of a.frenan) pon({ party_id: f.party_id, cliente: f.cliente, tipo: f.tipo, motivo: f.motivo, cent: f.cent, se_puede_cobrar: false })
  const frenaFicha = new Map(frenados.map((f) => [f.party_id, f.motivo]))
  const deRecibo = new Map(recibos.map((r) => [r.party_id, r]))
  for (const c of a.clientes) {
    // A quien Sumied no le manda nada (solo cargos ya puestos en GoCardless) no hay nada que preguntarle.
    if (notaDe(c) <= 0) continue
    const di = (tipo: TipoDeDuda, motivo: string, sePuede: boolean) => pon({ party_id: c.party_id, cliente: c.cliente, tipo, motivo, cent: c.total_cent, se_puede_cobrar: sePuede })
    const vista = (tipo: TipoDeDuda) => vistas.some((v) => v.party_id === c.party_id && v.tipo === tipo && v.cent === c.total_cent)
    const freno = frenaFicha.get(c.party_id)
    if (freno) di('frena', freno, false)
    const r = deRecibo.get(c.party_id)
    const baja = r?.cambios?.find((x) => x.tipo === 'situacion')
    if (baja && !vista('baja')) di('baja', baja.texto.replace(/: se cobra, porque manda GoCardless\.$/, ''), true)
    if (r?.pide_clic && !vista('cambio')) di('cambio', r.pide_clic, true)
  }
  return [...dudas.values()].sort((x, y) => x.cliente.localeCompare(y.cliente, 'es'))
}

/** El mes tal como se confirma: los que entran, los que se preguntan y la cifra que los suma. */
export function elMes(mes: string, recibos: readonly ReciboConCambios[], sinRecibo: readonly SinRecibo[], clientes: readonly ClienteDelCobro[], todo: TodoDelMes, frenados: readonly Frenado[], vistas: readonly Vista[]): ElMes {
  const a = loQueSeAprueba(mes, recibos, sinRecibo, clientes, todo)
  const dudas = dudasDe(a, recibos, frenados, vistas)
  const conDuda = new Set(dudas.map((d) => d.party_id))
  const entran = a.clientes.filter((c) => !conDuda.has(c.party_id))
  const deRecibo = new Map(recibos.map((r) => [r.party_id, r]))
  const grupos = { iguales: { n: 0, cent: 0 }, cambian: { n: 0, cent: 0 }, nuevos: { n: 0, cent: 0 } }
  for (const c of entran) {
    const cambios = (deRecibo.get(c.party_id)?.cambios ?? []).filter((x) => x.tipo !== 'situacion')
    // Un cargo suelto o un trabajo extra también hace que este mes pague otra cosa.
    const g = cambios.some((x) => x.tipo === 'cliente_nuevo') ? grupos.nuevos : cambios.length || c.sueltos_cent || c.extras_cent ? grupos.cambian : grupos.iguales
    g.n++; g.cent += c.total_cent
  }
  const conNota = entran.map(notaDe).filter((x) => x > 0)
  const total = entran.reduce((t, c) => t + c.total_cent, 0)
  // La comprobación de la norma 9, aquí y no solo en la prueba: lo que entra, las dudas y los sin ficha suman lo que se cobraría en el mes.
  const impiden: ProblemaAprobar[] = []
  const cuadra = total + suma(dudas) + suma(a.sinFicha)
  if (cuadra !== a.totalCent) impiden.push({ cliente: null, concepto: null, motivo: `Lo del mes no cuadra: ${euros(cuadra)} por clientes y ${euros(a.totalCent)} en total` })
  return { entran, n: entran.length, total_cent: total, correos: conNota.length, cargos_cent: conNota.reduce((t, x) => t + x, 0), grupos, dudas, sin_ficha: a.sinFicha, fuera: a.fuera, impiden }
}

/** Lo que confirmó la persona es, entero, lo que sale ahora. */
export function siCuadra(m: Pick<ElMes, 'n' | 'total_cent' | 'correos' | 'cargos_cent'>, c: { n?: unknown; total_cent?: unknown; correos?: unknown; cargos_cent?: unknown } | null | undefined): boolean {
  return !!c && c.n === m.n && c.total_cent === m.total_cent && c.correos === m.correos && c.cargos_cent === m.cargos_cent
}

/** Lo que se lee antes de decir «Sí» (con contenido: a cuántos, cuánto, qué sale y quién queda fuera). */
export function fraseDelSi(m: Pick<ElMes, 'n' | 'total_cent' | 'correos' | 'cargos_cent' | 'dudas'>): string {
  const uno = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`
  const fuera = m.dudas.length ? ` ${m.dudas.length === 1 ? 'Queda fuera' : 'Quedan fuera'} ${uno(m.dudas.length, 'cliente', 'clientes')} (${euros(suma(m.dudas))}), sin contestar.` : ''
  return `¿Cobramos ${euros(m.total_cent)} a ${uno(m.n, 'cliente', 'clientes')}? Al pulsar «Sí» autorizas ${uno(m.correos, 'correo', 'correos')} y ${uno(m.correos, 'cargo', 'cargos')} por ${euros(m.cargos_cent)}.${fuera}`
}
