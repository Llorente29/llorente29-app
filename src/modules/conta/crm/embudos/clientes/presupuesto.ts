// src/modules/conta/crm/embudos/clientes/presupuesto.ts
//
// EMB5 · El presupuesto de una ficha: lo que se propone al abrirlo, el mensaje que se manda y cómo se cuenta después. Núcleo
// puro: tests/unit/modules/conta/crm/embudos/presupuesto.test.ts.
import { diaYHora } from '@/lib/fechas'
import type { PasoEmbudo } from '../modelo'
import { eur, opcionesDe, type Campo, type TarjetaCliente } from './modelo'

export type Forma = 'enlace' | 'transferencia'
export type Metodo = 'tarjeta' | 'bizum' | 'transferencia' | 'efectivo'
/** Con qué puede cobrar una empresa (conta_crm_presupuesto_formas). */
export interface EmpresaCobro { id: string; nombre: string; titular: string; enlace: boolean; metodos: ('tarjeta' | 'bizum')[]; iban: string | null }
/** Lo que devuelve prepararlo: con enlace, su token; por transferencia, el IBAN. */
export interface Preparado { id: string; referencia: string; token: string | null; iban: string | null; titular: string }
/** Uno ya mandado (conta_crm_presupuestos). */
export interface Presupuesto {
  id: string; referencia: string; concepto: string; importe_cent: number; forma: Forma; estado: 'enviado' | 'pagado' | 'anulado'; canales: ('correo' | 'whatsapp')[]
  enviado_at: string; pagado_at: string | null; pagado_cent: number | null; metodo: Metodo | null; token: string | null; aperturas: number; abierto_at: string | null
}

export const puedeCobrar = (e: EmpresaCobro) => e.enlace || !!e.iban
/** Con enlace si puede: es lo que se paga en el momento. */
export const formaDe = (e: EmpresaCobro): Forma => (e.enlace ? 'enlace' : 'transferencia')
export const conQue = (metodos: readonly string[]) => (metodos.includes('bizum') ? 'tarjeta o Bizum' : 'tarjeta')

/** Lo que se propone: el servicio de la ficha y su importe; sin importe, el precio que tenga el servicio. */
export function propuesta(t: Pick<TarjetaCliente, 'tipo' | 'importeCent' | 'ficha'>, campos: readonly Campo[]): { concepto: string; importe: string } {
  const precio = opcionesDe(campos, 'servicio').find((o) => o.clave === t.ficha.datos?.servicio)?.precio
  const cent = t.importeCent || (precio ? Math.round(precio * 100) : 0)
  return { concepto: t.tipo ?? '', importe: cent ? eur(cent).replace(' €', '') : '' }
}
/** «Propuesta enviada» si el embudo la tiene y aún no se ha llegado; si no, se queda donde está. */
export function pasoPropuesto(pasos: readonly PasoEmbudo[], ahora: PasoEmbudo): string {
  const p = pasos.find((x) => x.clave === 'propuesta_enviada')
  return p && !ahora.cierre && p.orden > ahora.orden ? p.id : ''
}

export const ibanSeparado = (iban: string) => iban.replace(/\s/g, '').replace(/(.{4})(?=.)/g, '$1 ')

export function mensajeDe(x: { empresa: EmpresaCobro; concepto: string; cent: number; preparado: Preparado; url: string | null }): { asunto: string; texto: string } {
  const { empresa, concepto, cent, preparado: p, url } = x
  const pagar = url
    ? `Puedes pagarlo con ${conQue(empresa.metodos)} en este enlace:\n${url}`
    : `Puedes pagarlo por transferencia:\nTitular: ${p.titular}\nIBAN: ${ibanSeparado(p.iban ?? '')}\nConcepto: ${p.referencia}`
  return {
    asunto: `Tu presupuesto: ${concepto}`.slice(0, 200),
    texto: `Hola:\n\nTe mandamos el presupuesto que nos has pedido.\n\n${concepto}: ${eur(cent)}, IVA incluido.\n\n${pagar}\n\nEn cuanto recibamos el pago nos ponemos con ello. Si tienes cualquier duda, contesta a este mensaje.\n\nUn saludo,\n${empresa.nombre}`,
  }
}

const CANAL = { correo: 'correo', whatsapp: 'WhatsApp' }
export const porDonde = (c: readonly ('correo' | 'whatsapp')[]) => ['correo' as const, 'whatsapp' as const].filter((x) => c.includes(x)).map((x) => CANAL[x]).join(' y ')
export const METODOS: readonly { clave: Metodo; nombre: string }[] = [
  { clave: 'transferencia', nombre: 'Transferencia' }, { clave: 'tarjeta', nombre: 'Tarjeta' }, { clave: 'bizum', nombre: 'Bizum' }, { clave: 'efectivo', nombre: 'Efectivo' },
]
/** Cómo va, en una frase. */
export function comoVa(p: Presupuesto): string {
  if (p.estado === 'pagado') return `Pagado con ${METODOS.find((m) => m.clave === p.metodo)?.nombre.replace(/^[TE]/, (l) => l.toLowerCase()) ?? 'otra forma'} el ${diaYHora(p.pagado_at!)}`
  const enviado = `Enviado por ${porDonde(p.canales)} el ${diaYHora(p.enviado_at)}`
  if (p.estado === 'anulado') return `${enviado}. Ya no vale`
  if (p.forma === 'transferencia') return `${enviado}. Lo paga por transferencia, con el concepto ${p.referencia}`
  return `${enviado}. ${p.aperturas ? `Ha abierto el enlace ${p.aperturas === 1 ? 'una vez' : `${p.aperturas} veces`}, la última el ${diaYHora(p.abierto_at!)}` : 'Aún no ha abierto el enlace'}`
}
