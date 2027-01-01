// src/modules/conta/crm/hoy/paneles.ts
//
// HOY4 · Las cuentas de los paneles de «Hoy», sin base ni navegador: los cargos de este mes y del anterior, y lo que cada agente tiene
// preparado. Cada número es el de la pantalla a la que lleva su botón (regla 9). Alguien del equipo ve solo lo suyo.
import type { IdAgente } from '../../../../../supabase/functions/_shared/agentes/agentes.ts'
import { estaAbierta, type TareaFila } from '@/modules/conta/crm/tareas/modelo'
import { enPestana, type Notificacion } from '@/modules/conta/notificaciones/modelo'

export interface Cargo { fecha: string; importe: number | string; estado: string }
/** En céntimos. `cargos`: los que suman el total; un cargo anulado no cuenta. */
export interface MesCobro { mes: string; nombre: string; cargos: number; cobrado: number; en_camino: number; devuelto: number; total: number }

const COBRADO = ['paid_out', 'confirmed'], DEVUELTO = ['failed', 'charged_back', 'customer_approval_denied']
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
const mover = (mes: string, n: number): string => { const k = Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7)) - 1 + n; return `${Math.floor(k / 12)}-${String(k % 12 + 1).padStart(2, '0')}` }
/** Desde el primer día del mes pasado hasta el primero del que viene, sin incluirlo. */
export const tramoCobros = (hoy: string): { desde: string; hasta: string } => ({ desde: `${mover(hoy.slice(0, 7), -1)}-01`, hasta: `${mover(hoy.slice(0, 7), 1)}-01` })

/** Este mes y el anterior, por la fecha del cargo. Cobrado + en camino + devuelto = total. */
export function mesesDeCobro(cargos: readonly Cargo[], hoy: string): MesCobro[] {
  return [hoy.slice(0, 7), mover(hoy.slice(0, 7), -1)].map((mes) => {
    const m: MesCobro = { mes, nombre: MESES[Number(mes.slice(5, 7)) - 1], cargos: 0, cobrado: 0, en_camino: 0, devuelto: 0, total: 0 }
    for (const c of cargos) {
      if (c.fecha.slice(0, 7) !== mes || c.estado === 'cancelled') continue
      const cent = Math.round(Number(c.importe) * 100)
      m[COBRADO.includes(c.estado) ? 'cobrado' : DEVUELTO.includes(c.estado) ? 'devuelto' : 'en_camino'] += cent
      m.cargos++; m.total += cent
    }
    return m
  })
}

/** `null`: esta persona no lo mira. `undefined`: no se ha leído. */
export interface ParaAgentes {
  notificaciones: readonly Notificacion[] | undefined; tareas: readonly TareaFila[] | undefined; propuestas: number | undefined; devueltos: number | null | undefined
  /** null: todo el despacho. */
  quien: string | null
}
export interface TrabajoAgente { agente: IdAgente; que: string; cuantas: number; boton: string; ruta: 'notificaciones' | 'cobros' | 'agentes' }

/** Solo los que tienen algo. */
export function trabajoDeAgentes(x: ParaAgentes): TrabajoAgente[] {
  const deQuien = (u: string | null | undefined) => x.quien === null || u === x.quien, yo = x.quien !== null
  const notis = (x.notificaciones ?? []).filter((n) => enPestana(n, 'pendientes') && deQuien(n.responsable_id)).length
  // Lo mismo que reparte Gil: sin responsable y de un cliente que sí tiene quien lo lleve.
  const repartir = (x.tareas ?? []).filter((t) => estaAbierta(t.estado) && !t.responsable_id && !!t.cartera_responsable && deQuien(t.cartera_responsable)).length
  const filas: TrabajoAgente[] = [
    { agente: 'fiscal', que: yo ? 'Notificaciones tuyas pendientes' : 'Notificaciones pendientes', cuantas: notis, boton: 'Ver', ruta: 'notificaciones' },
    { agente: 'cobros', que: 'Clientes con el recibo del mes devuelto', cuantas: x.devueltos ?? 0, boton: 'Ver', ruta: 'cobros' },
    { agente: 'tramites', que: yo ? 'Tareas de tus clientes por asignar' : 'Tareas por asignar a quien lleva al cliente', cuantas: repartir, boton: 'Repartir', ruta: 'agentes' },
    { agente: 'clientes', que: yo ? 'Clientes propuestos para ti' : 'Responsables de cliente por aceptar', cuantas: x.propuestas ?? 0, boton: 'Aceptar', ruta: 'agentes' },
  ]
  return filas.filter((f) => f.cuantas > 0)
}
