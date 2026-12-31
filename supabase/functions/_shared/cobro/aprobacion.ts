// supabase/functions/_shared/cobro/aprobacion.ts
//
// CUO2 (19/12/2026) y CUO4 (21/12/2026) · TODO LO QUE SE COBRA DE UN MES, con la
// MISMA vara que la nota de cargo. conta-cobro calcula los recibos del mes con su
// función de siempre (calcular → prepararRecibo → facturaDelRecibo: anuales en su
// mes, niveles, paquetes, tramos, IVA y retención de la ficha) y aquí se decide,
// por cliente, qué se aprueba y qué impide aprobar.
//   · Cuotas: lo que calcula Sumied, al céntimo lo que GoCardless cobra por sus
//     suscripciones ese mes (regla de Julio, 19/12). Con la pausa hecha (C4) y algo
//     ya aprobado, manda lo aprobado: solo se compara a quien GoCardless aún cobra.
//     A quien ya se le cargó lo aprobado se le conserva al volver a aprobar.
//   · Cargos sueltos y atrasados de GoCardless, y trabajos extra de Sumied: se
//     aprueban también, uno a uno (Julio, 21/12: «todo es a cobrar»).
// Los cargos salen de la base, ya con su ficha (conta_cobro_todo_del_mes): son los
// mismos que vuelve a mirar _conta_cuota_aprobar. Una nota parada, un cargo sin
// ficha o una diferencia impiden aprobar; un cliente dejado fuera del mes, no.
// Puro: lo prueban tests/unit/modules/conta/gestoria/cuotas/aprobacion.test.ts.

import { euros } from '../tarifa/precio.ts'
import { sueltoRepetido } from './repetido.ts'

/** Un recibo tal como lo calcula conta-cobro (lo mismo que guarda conta_cobro_guardar). */
export interface ReciboCalculado {
  party_id: string
  lineas: { asignacionId: string; texto: string; importeCent: number | null }[]
  parado: string[]
  cobrar_cent: number | null
}
export interface SinRecibo { cliente_id: string; cliente: string; porque: string }
export interface ClienteDelCobro { id: string; nombre: string }

/** Un cargo de GoCardless del mes (_conta_gc_del_mes): cuota (gc_id = la suscripción), suelto o atrasado (gc_id = el cargo). */
export interface CargoGc {
  gc_id: string
  tipo: 'cuota' | 'suelto' | 'atrasado'
  gc_cliente: string | null
  party_id: string | null
  cliente: string | null
  cent: number
  fecha: string | null
  concepto: string
  pausada: boolean
}
export interface ExtraDelMes { id: string; party_id: string; cliente: string | null; concepto: string; cent: number; forma: string }
/** Lo que devuelve conta_cobro_todo_del_mes. */
export interface TodoDelMes {
  gc: CargoGc[]
  extras: ExtraDelMes[]
  extras_esperan: number
  fuera: { party_id: string; cliente: string | null; motivo: string }[]
  /** Sumied ya pausó suscripciones de esta empresa (C4). */
  pausada: boolean
  /** Las cuotas se comparan con GoCardless (siempre, hasta la primera aprobación tras la pausa). */
  comparada: boolean
  /** Clientes ya cargados por lo aprobado: al volver a aprobar se conserva lo suyo aunque se hayan ido o su suscripción ya no esté (_conta_cobro_cerrados). */
  cerrados: (Pick<ClienteAprobado, 'party_id' | 'cliente' | 'cobrar_cent' | 'lineas' | 'gc'> & { /** Lo cargó Sumied con su nota, no una suscripción. */ por_nota: boolean })[]
}

export interface ClienteAprobado {
  party_id: string
  cliente: string
  /** Lo que se le cobra por sus cuotas (0 si solo tiene cargos sueltos o trabajos extra). */
  cobrar_cent: number
  /** Lo que GoCardless le cobra ese mes por sus suscripciones; null si nada o si ya no se compara. */
  gc_cent: number | null
  pausada: boolean
  lineas: { asignacionId: string; texto: string; importeCent: number | null }[]
  gc: { gc_id: string; tipo: CargoGc['tipo']; cent: number; fecha: string | null; concepto: string }[]
  extras: { id: string; concepto: string; cent: number; forma: string }[]
  sueltos_cent: number
  extras_cent: number
  total_cent: number
}
export interface ProblemaAprobar { cliente: string | null; concepto: string | null; motivo: string }
/** UB1 · Un cliente que no se puede cobrar tal como está, con su ficha y lo que se le cobraría: el cobro con un botón lo deja fuera a él solo. */
export interface ClienteQueFrena { party_id: string; cliente: string; tipo: 'frena' | 'repetido'; motivo: string; cent: number }
/** UB1 · Lo que GoCardless cobra a alguien sin ficha: no pasa por Sumied. */
export interface SinFicha { cliente: string; gc_ids: string[]; cent: number; motivo: string }
export interface Desglose { cuotas: Parte; sueltos: Parte; extras: Parte }
export interface Parte { n: number; cent: number }
export interface LoQueSeAprueba {
  clientes: ClienteAprobado[]
  /** Lo que impide aprobar. */
  problemas: ProblemaAprobar[]
  /** Lo que queda fuera sin impedir aprobar: no se cobra ni se factura desde Sumied. */
  fuera: ProblemaAprobar[]
  /** EP1 · Se puede aprobar, pero hay que mirarlo: un cargo suelto que repite la cuota. Al enviar el cobro se para solo ese cliente. */
  avisos: ProblemaAprobar[]
  /** UB1 · «problemas» y «avisos», cliente a cliente (uno con las dos cosas sale una vez, con todo). */
  frenan: ClienteQueFrena[]
  sinFicha: SinFicha[]
  pausada: boolean
  comparada: boolean
  extrasEsperan: number
  desglose: Desglose
  /** Lo que se cobra en el mes (sin los dejados fuera), cuadre o no: clientes, cargos y total. Es la cifra que enseña «Lo previsto del mes» (regla 9:
   *  una cifra y un desglose que la suma). Sin problemas, es exactamente lo que suman «clientes» y lo que se confirma al aprobar.
   *  nCuotas: cargos de suscripción (los que cuenta GoCardless); sin ellos, los conceptos de la nota. */
  n: number; nCuotas: number; nCargos: number; totalCent: number
}

const mesTexto = (mes: string) => {
  const M = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
  return `${M[Number(mes.slice(5, 7)) - 1] ?? mes} de ${mes.slice(0, 4)}`
}
const suma = (x: readonly { cent: number }[]) => x.reduce((t, y) => t + y.cent, 0)

export function loQueSeAprueba(mes: string, recibos: readonly ReciboCalculado[], sinRecibo: readonly SinRecibo[], clientes: readonly ClienteDelCobro[], todo: TodoDelMes): LoQueSeAprueba {
  const nombres = new Map(clientes.map((c) => [c.id, c.nombre]))
  const deRecibo = new Map(recibos.map((r) => [r.party_id, r]))
  const porque = new Map(sinRecibo.map((s) => [s.cliente_id, s.porque.replace(/\.$/, '')]))
  const dejados = new Map(todo.fuera.map((f) => [f.party_id, f]))
  const cerrados = new Map(todo.cerrados.map((c) => [c.party_id, c]))
  const problemas: ProblemaAprobar[] = []
  const fuera: ProblemaAprobar[] = []
  const avisos: ProblemaAprobar[] = []
  const aprobados: ClienteAprobado[] = []

  const frenan = new Map<string, ClienteQueFrena>()
  const deLosSinFicha: SinFicha[] = []

  const partes = { n: 0, cuotas: { n: 0, cent: 0 }, sueltos: { n: 0, cent: 0 }, extras: { n: 0, cent: 0 } }
  const cuenta = (cuotas: Parte, sueltos: readonly { cent: number }[], susExtras: readonly { cent: number }[]) => {
    if (cuotas.cent + suma(sueltos) + suma(susExtras) <= 0) return
    partes.n++
    partes.cuotas.n += cuotas.n; partes.cuotas.cent += cuotas.cent
    partes.sueltos.n += sueltos.length; partes.sueltos.cent += suma(sueltos)
    partes.extras.n += susExtras.length; partes.extras.cent += suma(susExtras)
  }

  const cargos = new Map<string, CargoGc[]>()
  const sinFicha = new Map<string, CargoGc[]>()
  for (const g of todo.gc) {
    if (g.party_id) cargos.set(g.party_id, [...(cargos.get(g.party_id) ?? []), g])
    else { const k = g.gc_cliente ?? g.gc_id; sinFicha.set(k, [...(sinFicha.get(k) ?? []), g]) }
  }
  const extras = new Map<string, ExtraDelMes[]>()
  for (const e of todo.extras) extras.set(e.party_id, [...(extras.get(e.party_id) ?? []), e])

  const todos = new Set([...deRecibo.keys(), ...cargos.keys(), ...extras.keys(), ...dejados.keys(), ...cerrados.keys()])
  for (const id of todos) {
    const suyos = cargos.get(id) ?? []
    const susExtras = extras.get(id) ?? []
    const nombre = nombres.get(id) || suyos[0]?.cliente || susExtras[0]?.cliente || dejados.get(id)?.cliente || cerrados.get(id)?.cliente || 'Cliente sin nombre'
    const frena = (tipo: ClienteQueFrena['tipo'], motivo: string) => {
      const ya = frenan.get(id)
      frenan.set(id, { party_id: id, cliente: nombre, tipo: ya?.tipo === 'frena' ? 'frena' : tipo, motivo: ya ? `${ya.motivo}; ${motivo}` : motivo, cent: 0 })
    }
    const di = (motivo: string) => { problemas.push({ cliente: nombre, concepto: null, motivo }); frena('frena', motivo) }
    const dejado = dejados.get(id)
    if (dejado) {
      const cobra = suma(suyos.filter((g) => !g.pausada))
      fuera.push({ cliente: nombre, concepto: null, motivo: `dejado fuera de ${mesTexto(mes)}: ${dejado.motivo}${cobra ? `. GoCardless le cobrará ${euros(cobra)} igualmente` : ''}` })
      continue
    }
    const cuotas = suyos.filter((g) => g.tipo === 'cuota')
    const sueltos = suyos.filter((g) => g.tipo !== 'cuota')
    const gcCent = cuotas.length ? suma(cuotas) : null
    const r = deRecibo.get(id)
    const parada = !!r && (r.parado.length > 0 || r.cobrar_cent === null)
    // Tras la pausa manda lo aprobado, salvo a quien GoCardless aún cobra por una suscripción sin pausar.
    const compara = todo.comparada || cuotas.some((g) => !g.pausada)
    const cerrado = cerrados.get(id)
    // Ya se le cargó lo aprobado. Con la nota de Sumied, lo suyo está hecho y se conserva. Con su suscripción, vale lo que se calcula ahora si es lo que
    // GoCardless le cobra (también con una cuota nueva); si no, se conserva lo aprobado, salvo que esa suscripción sea ahora de otra ficha.
    const deOtro = (x: string) => todo.gc.some((g) => g.gc_id === x && g.party_id !== null && g.party_id !== id)
    const pasada = !!cerrado && cerrado.gc.some((g) => g.tipo === 'cuota' && deOtro(g.gc_id))
    const conserva = cerrado && (cerrado.por_nota || (!pasada && !(r && !parada && gcCent === r.cobrar_cent))) ? cerrado : null
    let cobrar = 0
    if (conserva) {
      cobrar = conserva.cobrar_cent
      const nuevas = cuotas.filter((g) => !g.pausada && (conserva.por_nota || !conserva.gc.some((x) => x.gc_id === g.gc_id && x.cent === g.cent)))
      if (pasada) di(`ya se le cobró ${euros(cobrar)} con su nota y su suscripción está ahora en otra ficha: deja fuera de ${mesTexto(mes)} a la otra para no cobrarlo dos veces`)
      if (nuevas.length) di(`ya se le cobró lo aprobado (${euros(cobrar)}) y GoCardless le cobra además ${euros(suma(nuevas))}`)
    } else if (r && !parada) {
      cobrar = r.cobrar_cent!
      if (compara) {
        if (gcCent === null) di(`Sumied le cobraría ${euros(cobrar)} y GoCardless no le cobra nada en ${mesTexto(mes)}`)
        else if (gcCent !== cobrar) di(`Sumied cobraría ${euros(cobrar)} y GoCardless ${euros(gcCent)}`)
      }
    } else {
      const motivo = r ? (r.parado.length ? `su nota está parada: ${r.parado.join('; ')}` : 'su nota no tiene importe a cobrar') : null
      if (compara && gcCent !== null) {
        di(motivo ? `GoCardless le cobra ${euros(gcCent)} y ${motivo}` : `GoCardless le cobra ${euros(gcCent)} y Sumied no le prepara nota${porque.has(id) ? ` (${porque.get(id)})` : ''}`)
      } else if (motivo) fuera.push({ cliente: nombre, concepto: null, motivo })
      // Sin nota de cuotas, el trabajo extra lleva la suya (la crea la base); con la nota parada no se puede cobrar.
      const conLaCuota = susExtras.filter((e) => e.forma !== 'aparte')
      if (conLaCuota.length && motivo) di(`tiene trabajos extra por ${euros(suma(conLaCuota))} para cobrar con la cuota y ${motivo}`)
    }
    // Lo que se le cobra: lo de GoCardless mientras se compare con él; si no, lo de su nota.
    const cuotasCent = compara && !conserva ? gcCent ?? 0 : cobrar
    const nSuyas = (conserva ? conserva.gc : suyos).filter((g) => g.tipo === 'cuota').length || (conserva ? conserva.lineas : r && !parada ? r.lineas : []).length
    cuenta({ n: cuotasCent ? nSuyas : 0, cent: cuotasCent }, sueltos, susExtras)
    const sueltosCent = suma(sueltos), extrasCent = suma(susExtras)
    const suyo = frenan.get(id)
    if (suyo) suyo.cent = Math.max(0, cuotasCent + sueltosCent + extrasCent)
    const total = cobrar + sueltosCent + extrasCent
    if (total <= 0) continue
    if (cuotasCent > 0) {
      const lineas = conserva ? conserva.lineas : r && !parada ? r.lineas : []
      // Con las líneas de su nota y con sus suscripciones, por separado: juntas, cada importe estaría dos veces.
      const deGc = sueltos.filter((g) => g.tipo === 'suelto').map((g) => ({ importeCent: g.cent, fecha: g.fecha, concepto: g.concepto }))
      const n = { mes, importeCent: cuotasCent, cliente: nombre, conceptos: cuotas.map((g) => g.concepto) }
      const repetido = sueltoRepetido({ ...n, lineas }, deGc) ?? sueltoRepetido({ ...n, lineas: cuotas.map((g) => ({ texto: g.concepto, importeCent: g.cent })) }, deGc)
      if (repetido) {
        avisos.push({ cliente: nombre, concepto: null, motivo: repetido.porque })
        frena('repetido', repetido.porque)
        frenan.get(id)!.cent = cuotasCent + sueltosCent + extrasCent
      }
    }
    aprobados.push({
      party_id: id, cliente: nombre, cobrar_cent: cobrar, gc_cent: compara && !conserva ? gcCent : null, pausada: !compara || !!conserva,
      lineas: conserva ? conserva.lineas : r && !parada ? r.lineas.map((l) => ({ asignacionId: l.asignacionId, texto: l.texto, importeCent: l.importeCent })) : [],
      gc: [...(conserva ? conserva.gc.filter((g) => g.tipo === 'cuota' && !deOtro(g.gc_id)) : []), ...(conserva ? sueltos : suyos)].map((g) => ({ gc_id: g.gc_id, tipo: g.tipo, cent: g.cent, fecha: g.fecha, concepto: g.concepto })),
      extras: susExtras.map((e) => ({ id: e.id, concepto: e.concepto, cent: e.cent, forma: e.forma })),
      sueltos_cent: sueltosCent, extras_cent: extrasCent, total_cent: total,
    })
  }
  // GoCardless cobra a alguien que no está atado a ninguna ficha: no hay a quién facturarle.
  for (const [k, suyos] of sinFicha) {
    const cobran = todo.comparada ? suyos : suyos.filter((g) => g.tipo !== 'cuota' || !g.pausada)
    const cobra = suma(cobran), cuotas = cobran.filter((g) => g.tipo === 'cuota')
    cuenta({ n: cuotas.length, cent: suma(cuotas) }, cobran.filter((g) => g.tipo !== 'cuota'), [])
    if (cobra) {
      const p = { cliente: suyos[0]!.cliente || `Cliente de GoCardless ${k}`, motivo: `GoCardless le cobra ${euros(cobra)} y no está atado a ninguna ficha de Sumied` }
      problemas.push({ cliente: p.cliente, concepto: null, motivo: p.motivo })
      deLosSinFicha.push({ ...p, gc_ids: cobran.map((g) => g.gc_id), cent: cobra })
    }
  }
  const orden = (a: { cliente: string | null }, b: { cliente: string | null }) => (a.cliente ?? '').localeCompare(b.cliente ?? '', 'es')
  aprobados.sort(orden); problemas.sort(orden); fuera.sort(orden); avisos.sort(orden)
  const { n, ...desglose } = partes
  return { clientes: aprobados, problemas, fuera, avisos, frenan: [...frenan.values()].sort(orden), sinFicha: deLosSinFicha.sort(orden), pausada: todo.pausada, comparada: todo.comparada, extrasEsperan: todo.extras_esperan, desglose,
    n, nCuotas: desglose.cuotas.n, nCargos: desglose.cuotas.n + desglose.sueltos.n + desglose.extras.n, totalCent: desglose.cuotas.cent + desglose.sueltos.cent + desglose.extras.cent }
}
