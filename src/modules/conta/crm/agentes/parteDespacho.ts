// src/modules/conta/crm/agentes/parteDespacho.ts
//
// NOR1 · El parte de la mañana de Nora: cuánto tiene cada agente para hoy, sacado de sus mismos partes. No usa IA ni decide nada nuevo: cuenta
// lo que ellos enseñan y lleva hasta allí. Un trabajo apagado se cuenta aparte, no se esconde (regla 7). Núcleo puro.
import { euros } from '@/modules/conta/facturacion/recibos/modelo'
import type { ParteClientes } from '@/modules/conta/crm/agentes/parteClientes'
import type { Parte } from '@/modules/conta/crm/agentes/parteCobros'
import type { ParteFiscal } from '@/modules/conta/crm/agentes/parteFiscal'
import type { ParteTramites } from '@/modules/conta/crm/agentes/parteTramites'
import { modoDe, type IdTrabajo, type Modos } from '@/modules/conta/crm/agentes/trabajos'

export interface Punto { trabajo: IdTrabajo; n: number; texto: string }
export interface Resumen { puntos: Punto[]; /** Lo que hay que saber y no se aprueba. */ ojo: string[] }

const punto = (trabajo: IdTrabajo, n: number, uno: string, varios: string): Punto[] => (n ? [{ trabajo, n, texto: `${n} ${n === 1 ? uno : varios}` }] : [])
const si = (n: number, uno: string, varios: string): string[] => (n ? [`${n} ${n === 1 ? uno : varios}`] : [])

/** Los cobros de todas las empresas del despacho, con lo que ya tiene su tarea fuera de la cuenta, como en el parte de Clara. */
export function resumenCobros(x: { empresas: readonly { nombre: string; parte: Parte | null; error: string | null }[]; tareas: ReadonlyMap<string, string> }): Resumen {
  const ps = x.empresas.flatMap((e) => (e.parte ? [e.parte] : [])), suma = (f: (p: Parte) => number) => ps.reduce((t, p) => t + f(p), 0)
  const deben = suma((p) => p.deben), cent = suma((p) => p.debenCent)
  return {
    puntos: [
      ...punto('cobros.ingresos', suma((p) => p.ingresos.length), 'ingreso del banco por apuntar', 'ingresos del banco por apuntar'),
      ...punto('cobros.avisos', suma((p) => p.avisos.length), 'aviso de cobro que toca hoy', 'avisos de cobro que tocan hoy'),
      ...punto('cobros.personas', suma((p) => p.personas.filter((y) => y.f.partyId && !x.tareas.has(y.f.partyId)).length), 'deuda que necesita a una persona', 'deudas que necesitan a una persona'),
    ],
    ojo: [...(deben ? [`${deben === 1 ? '1 cliente debe' : `${deben} clientes deben`} ${euros(cent)}`] : []), ...x.empresas.filter((e) => e.error).map((e) => `No se han podido leer los cobros de ${e.nombre}`)],
  }
}
export const resumenClientes = (p: ParteClientes): Resumen => ({
  puntos: [
    ...punto('clientes.responsables', p.propuestas.length, 'cliente con su responsable por aceptar', 'clientes con su responsable por aceptar'),
    ...punto('clientes.datos', p.pedir.length, 'ficha incompleta que pedir por correo', 'fichas incompletas que pedir por correo'),
    ...punto('clientes.llamar', p.llamar.length, 'ficha incompleta que pedir por teléfono', 'fichas incompletas que pedir por teléfono'),
    ...punto('clientes.callados', p.callados.length, 'cliente con más de 90 días sin hablar', 'clientes con más de 90 días sin hablar'),
  ],
  ojo: [...si(p.sin_responsable.length, 'cliente no lo lleva nadie', 'clientes no los lleva nadie'), ...si(p.duplicados.length, 'pareja de fichas repetidas', 'parejas de fichas repetidas')],
})
export const resumenTramites = (p: ParteTramites): Resumen => ({
  puntos: [
    ...punto('tramites.repartir', p.repartir.length, 'tarea que repartir', 'tareas que repartir'),
    ...punto('tramites.documentos', p.papeles.length, 'petición de documentos sin contestar', 'peticiones de documentos sin contestar'),
    ...punto('tramites.parados', p.parados.length, 'trámite parado', 'trámites parados'),
  ],
  ojo: si(p.sinSuplente.length, 'tarea vence con su responsable fuera', 'tareas vencen con su responsable fuera'),
})
export const resumenFiscal = (p: ParteFiscal): Resumen => ({
  puntos: [
    ...punto('fiscal.tarde', p.atrasados.length, 'cliente con modelos atrasados', 'clientes con modelos atrasados'),
    ...punto('fiscal.notificaciones', p.notificaciones.length, 'notificación con el plazo encima', 'notificaciones con el plazo encima'),
    ...punto('fiscal.vencen', p.vencen.length, 'cliente con modelos que vencen en 30 días', 'clientes con modelos que vencen en 30 días'),
    ...punto('fiscal.marcar', p.porMarcar.length, 'modelo por marcar como presentado', 'modelos por marcar como presentados'),
  ],
  ojo: si(p.sinModelos.length, 'cliente sin modelos apuntados', 'clientes sin modelos apuntados'),
})

/** Lo que espera una respuesta, lo que el agente hará solo al abrirlo y lo apagado, cada cosa en su frase. */
export function repartir(r: Resumen, modos: Modos): { esperan: Punto[]; solos: Punto[]; apagados: Punto[] } {
  const de = (m: 'pregunta' | 'solo' | 'no') => r.puntos.filter((p) => modoDe(modos, p.trabajo) === m)
  return { esperan: de('pregunta'), solos: de('solo'), apagados: de('no') }
}
