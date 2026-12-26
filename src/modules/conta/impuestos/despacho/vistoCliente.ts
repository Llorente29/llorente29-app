// src/modules/conta/impuestos/despacho/vistoCliente.ts
//
// Sumied (26/12) · «Impuestos de tus clientes» con Nexo: mandar el resultado del trimestre, pedir el visto bueno y ver quién no
// ha contestado (20261226T1300). Lo que se decide sin red (tests/unit/modules/conta/p01/vistoCliente.test.ts).
//
//   · Solo se manda lo REVISADO: una cifra a medias no sale hacia el cliente.
//   · Que haya escrito no es que esté conforme: lo apunta una persona después de leerlo.
//   · Si una cifra cambia después de mandarla, su sí ya no vale y se dice.

import { eurosExactos } from '@/modules/conta/lib/formato'
import type { TonoChip } from '@/modules/conta/diseno/valores'
import { ddmm, nombreTrimestre, type ClienteDespacho, type ModeloCliente } from './despacho'

export interface CifraVista { modelo: string; ejercicio: number; periodo: string; importe: number | null; resultado: ModeloCliente['resultado'] }

export interface Visto {
  para: string
  cifras: CifraVista[]
  pedido_at: string
  pedido_nombre: string | null
  respuesta: 'conforme' | 'no_conforme' | null
  respuesta_at: string | null
  respuesta_nombre: string | null
  /** El correo no pudo salir. */
  fallo: boolean
  /** Su primer correo después de pedírselo. */
  escribio_at: string | null
}
export type Vistos = Record<string, Visto>

export const revisados = (c: ClienteDespacho): ModeloCliente[] => c.modelos.filter((m) => m.estado === 'listo')

export const cifrasDe = (c: ClienteDespacho): CifraVista[] =>
  revisados(c).map((m) => ({ modelo: m.modelo, ejercicio: m.ejercicio, periodo: m.periodo, importe: m.importe, resultado: m.resultado }))

const clave = (x: { modelo: string; ejercicio: number; periodo: string }) => `${x.modelo}|${x.ejercicio}|${x.periodo}`

/** ¿Algo de lo que vio es hoy distinto, o hay un modelo revisado que no vio? */
export function haCambiado(v: Visto, c: ClienteDespacho): boolean {
  const vio = new Map(v.cifras.map((x) => [clave(x), x]))
  if (revisados(c).some((m) => !vio.has(clave(m)))) return true
  return c.modelos.some((m) => {
    const x = vio.get(clave(m))
    return !!x && (Math.abs((x.importe ?? 0) - (m.importe ?? 0)) >= 0.005 || x.resultado !== m.resultado)
  })
}

export type EstadoVisto = 'nada' | 'sin_mandar' | 'fallo' | 'cambio' | 'conforme' | 'no_conforme' | 'escribio' | 'espera'

export function estadoVisto(v: Visto | undefined, c: ClienteDespacho): EstadoVisto {
  if (!v) return revisados(c).length > 0 ? 'sin_mandar' : 'nada'
  if (v.fallo) return 'fallo'
  if (haCambiado(v, c)) return 'cambio'
  if (v.respuesta) return v.respuesta
  return v.escribio_at ? 'escribio' : 'espera'
}

const dias = (desde: string, hoy: string) => Math.max(0, Math.round((Date.parse(hoy) - Date.parse(desde.slice(0, 10))) / 86_400_000))

/** Lo que dice su línea en la lista. null: aún no hay nada revisado que mandarle. */
export function lineaVisto(v: Visto | undefined, c: ClienteDespacho, hoy: string): { texto: string; tono: TonoChip } | null {
  switch (estadoVisto(v, c)) {
    case 'nada': return null
    case 'sin_mandar': return { texto: 'Mandarle el resultado', tono: 'neutro' }
    case 'fallo': return { texto: 'El correo no ha salido', tono: 'falta' }
    case 'cambio': return { texto: 'Ha cambiado desde que lo vio', tono: 'duda' }
    case 'conforme': return { texto: `Conforme · ${ddmm(v!.respuesta_at)}`, tono: 'seguro' }
    case 'no_conforme': return { texto: `No está conforme · ${ddmm(v!.respuesta_at)}`, tono: 'falta' }
    case 'escribio': return { texto: `Ha escrito · ${ddmm(v!.escribio_at)}`, tono: 'duda' }
    case 'espera': {
      const n = dias(v!.pedido_at, hoy)
      return { texto: n === 0 ? 'Mandado hoy' : `Sin contestar · ${n} ${n === 1 ? 'día' : 'días'}`, tono: n >= 3 ? 'duda' : 'neutro' }
    }
  }
}

/** Los que tienen algo mandado y no han dicho que sí ni que no. */
export const faltaSuRespuesta = (v: Visto | undefined, c: ClienteDespacho): boolean => ['espera', 'escribio'].includes(estadoVisto(v, c))

const QUE: Record<string, string> = { to_pay: 'a ingresar', to_refund: 'a devolver', to_offset: 'a compensar' }

function lineaModelo(m: ModeloCliente): string {
  const nombre = m.nombre ? `${m.nombre} (modelo ${m.modelo})` : `Modelo ${m.modelo}`
  const cual = m.cadencia === 'monthly' ? `${nombre}, mes ${m.periodo}` : nombre
  if (m.resultado === 'zero' || m.resultado === 'no_activity' || m.importe === null || !m.resultado) return `· ${cual}: sin nada que pagar.`
  const pago = m.resultado !== 'to_pay' || !m.plazo_suyo ? '' : m.domicilia ? ' Se cobra en tu cuenta.' : ` Se paga hasta el ${ddmm(m.plazo_suyo)}.`
  return `· ${cual}: ${eurosExactos(Math.abs(m.importe))} ${QUE[m.resultado]}.${pago}`
}

/** El correo. Se cambia aquí; la persona lo ve antes de enviarlo. */
export function correoResultado(c: ClienteDespacho, t: { ejercicio: number; periodo: string }): { asunto: string; texto: string } {
  const cual = nombreTrimestre(t.ejercicio, t.periodo)
  const quien = c.razon_social ?? c.nombre
  return {
    asunto: `Tus impuestos del ${cual} (${quien})`,
    texto: `Hola:\n\nEste es el resultado del ${cual} de ${quien}:\n\n${revisados(c).map(lineaModelo).join('\n')}\n\nContesta a este correo diciendo si estás conforme y lo presentamos. Si algo no te cuadra, cuéntanoslo antes.\n\nGracias.`,
  }
}
