// supabase/functions/_shared/cobro/aprobacion.ts
//
// CUO2 (19/12/2026) · LO QUE SE APRUEBA DEL COBRO DE UN MES, con la MISMA vara
// que la nota de cargo. conta-cobro calcula los recibos del mes con su función
// de siempre (calcular → prepararRecibo → facturaDelRecibo: anuales en su mes,
// niveles, paquetes, tramos, IVA y retención de la ficha) y aquí se decide, por
// cliente, qué se aprueba (lo que se le cobrará y sus conceptos) y qué impide
// aprobar. Regla de Julio (19/12 22:17): hasta la pausa manda GoCardless: cada
// cliente que GoCardless cobra ese mes, al céntimo; desde la pausa (C4) manda lo
// aprobado y no se compara (la pausa es de la empresa, como en la lectura de
// GoCardless). Una nota parada queda fuera sin impedir aprobar al resto. Los
// cargos extra no son cuotas: no entran aquí. Puro: lo prueban
// tests/unit/modules/conta/gestoria/cuotas/aprobacion.test.ts.

import { euros } from '../tarifa/precio.ts'
import { gocardlessEnElMes, type SuscripcionGuardada } from './gocardless.ts'

/** Un recibo tal como lo calcula conta-cobro (lo mismo que guarda conta_cobro_guardar). */
export interface ReciboCalculado {
  party_id: string
  lineas: { asignacionId: string; texto: string; importeCent: number | null }[]
  parado: string[]
  cobrar_cent: number | null
}
export interface SinRecibo { cliente_id: string; cliente: string; porque: string }
export interface ClienteDelCobro { id: string; nombre: string; gcCliente: string | null }

export interface ClienteAprobado {
  party_id: string
  cliente: string
  cobrar_cent: number
  /** Lo que GoCardless le cobra ese mes (suscripciones activas); null si nada. */
  gc_cent: number | null
  /** Alguna suscripción suya la pausó Sumied (C4): desde ahí manda lo aprobado. */
  pausada: boolean
  lineas: { asignacionId: string; texto: string; importeCent: number | null }[]
}
export interface ProblemaAprobar { cliente: string | null; concepto: string | null; motivo: string }
export interface LoQueSeAprueba {
  clientes: ClienteAprobado[]
  /** Lo que impide aprobar (no cuadra con GoCardless). */
  problemas: ProblemaAprobar[]
  /** Lo que queda fuera sin impedir aprobar (nota parada): no se cobra hasta arreglarla y volver a aprobar. */
  fuera: ProblemaAprobar[]
  /** Sumied ya pausó suscripciones de esta empresa (C4): desde ahí manda lo aprobado y no se compara con GoCardless. */
  pausada: boolean
  n: number; nCuotas: number; totalCent: number
}

const mesTexto = (mes: string) => {
  const M = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
  return `${M[Number(mes.slice(5, 7)) - 1] ?? mes} de ${mes.slice(0, 4)}`
}

export function loQueSeAprueba(mes: string, recibos: readonly ReciboCalculado[], sinRecibo: readonly SinRecibo[], clientes: readonly ClienteDelCobro[],
  suscripciones: ReadonlyMap<string, readonly SuscripcionGuardada[]>): LoQueSeAprueba {
  const deId = new Map(clientes.map((c) => [c.id, c]))
  const conFicha = new Set(clientes.map((c) => c.gcCliente).filter((x): x is string => !!x))
  const aprobados: ClienteAprobado[] = []
  const problemas: ProblemaAprobar[] = []
  const fuera: ProblemaAprobar[] = []
  // La pausa se decide por EMPRESA, como la lectura de GoCardless (IGQ1b): con alguna suscripción pausada por Sumied, Sumied ya cobra él.
  const empresaPausada = [...suscripciones.values()].some((subs) => subs.some((x) => x.estado === 'paused' && x.pausadaPorSumied === true))
  const gcDe = (gc: string | null) => {
    const subs = gc ? suscripciones.get(gc) ?? [] : []
    const cent = gocardlessEnElMes(subs, mes)
    return { cent: cent && cent > 0 ? cent : null, pausada: subs.some((s) => s.estado === 'paused' && s.pausadaPorSumied === true) }
  }
  for (const r of recibos) {
    const c = deId.get(r.party_id)
    const nombre = c?.nombre ?? 'Cliente sin nombre'
    if (r.parado.length || r.cobrar_cent === null) {
      fuera.push({ cliente: nombre, concepto: null, motivo: r.parado.length ? `su nota está parada: ${r.parado.join('; ')}` : 'su nota no tiene importe a cobrar' })
      continue
    }
    const gc = gcDe(c?.gcCliente ?? null)
    if (!empresaPausada) {
      if (gc.cent === null) problemas.push({ cliente: nombre, concepto: null, motivo: `Sumied le cobraría ${euros(r.cobrar_cent)} y GoCardless no le cobra nada en ${mesTexto(mes)}` })
      else if (gc.cent !== r.cobrar_cent) problemas.push({ cliente: nombre, concepto: null, motivo: `Sumied cobraría ${euros(r.cobrar_cent)} y GoCardless ${euros(gc.cent)}` })
    }
    aprobados.push({ party_id: r.party_id, cliente: nombre, cobrar_cent: r.cobrar_cent, gc_cent: gc.cent, pausada: gc.pausada || empresaPausada,
      lineas: r.lineas.map((l) => ({ asignacionId: l.asignacionId, texto: l.texto, importeCent: l.importeCent })) })
  }
  // GoCardless le cobra ese mes y Sumied no le prepara nota.
  for (const s of sinRecibo) {
    const gc = gcDe(deId.get(s.cliente_id)?.gcCliente ?? null)
    if (gc.cent !== null && !empresaPausada) problemas.push({ cliente: s.cliente || 'Cliente sin nombre', concepto: null, motivo: `GoCardless le cobra ${euros(gc.cent)} y Sumied no le prepara nota (${s.porque.replace(/\.$/, '')})` })
  }
  // GoCardless cobra ese mes a alguien que no está atado a ninguna ficha.
  for (const [gc, subs] of suscripciones) {
    if (conFicha.has(gc) || empresaPausada) continue
    const cent = gocardlessEnElMes(subs, mes)
    if (cent && cent > 0) problemas.push({ cliente: `Cliente de GoCardless ${gc}`, concepto: null, motivo: `GoCardless le cobra ${euros(cent)} y no está atado a ninguna ficha de Sumied` })
  }
  aprobados.sort((a, b) => a.cliente.localeCompare(b.cliente, 'es'))
  return { clientes: aprobados, problemas, fuera, pausada: empresaPausada, n: aprobados.length, nCuotas: aprobados.reduce((s, a) => s + a.lineas.length, 0), totalCent: aprobados.reduce((s, a) => s + a.cobrar_cent, 0) }
}
