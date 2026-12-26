// src/modules/conta/crm/clientes/ficha/cobrar/modeloTarifaFicha.ts
//
// «Su tarifa», en la pestaña Cobros de la ficha: de cada servicio, qué se puede cambiar desde aquí (el precio de este
// cliente, desde un mes en adelante) o por qué no. Puro: lo prueba tests/unit/modules/conta/crm/fichaCobrar.test.ts.
import { precioDelMes, type Forma, type Objetivo, type Precio } from '../../../../../../../supabase/functions/_shared/tarifa/precio'
import { mesEnPalabras, mesSiguiente } from '../../../../../../../supabase/functions/_shared/cobro/recibo'
import type { ModeloFicha } from '@/modules/conta/gestoria/g04/modelo'

export type ServicioFicha = ModeloFicha['servicios'][number]

/** Lo que hace falta para guardar un precio nuevo de este cliente (acciones.guardarPrecio). */
export interface PrecioCambiable {
  objeto: { servicio?: string; nivel?: string; paquete?: string }
  forma: 'fijo' | 'por_trabajador'
  periodo: 'mes' | 'anio' | null
  importeCent: number
  unidad: string
}
export type Cambio = { puede: true; precio: PrecioCambiable } | { puede: false; porque: string }

const objetoDe = (o: Objetivo): PrecioCambiable['objeto'] =>
  o.tipo === 'paquete' ? { paquete: o.paqueteId } : o.tipo === 'nivel' ? { servicio: o.servicioId, nivel: o.nivelId } : { servicio: o.servicioId }

function simple(f: Forma): Pick<PrecioCambiable, 'forma' | 'periodo' | 'importeCent' | 'unidad'> | null {
  if (f.tipo === 'fijo' && f.periodo !== 'vez') return { forma: 'fijo', periodo: f.periodo, importeCent: f.importeCent, unidad: f.periodo === 'anio' ? 'al año' : 'al mes' }
  if (f.tipo === 'por_trabajador') return { forma: 'por_trabajador', periodo: null, importeCent: f.importeCent, unidad: 'por trabajador' }
  return null
}

export function cambioDe(s: ServicioFicha, d: { precios: Precio[]; empresaId: string; clienteId: string; mes: string; encendido: boolean }): Cambio {
  if (!d.encendido) return { puede: false, porque: 'Los cambios de precio aún no están encendidos en esta empresa.' }
  const o = s.objetivo
  if (o.tipo === 'servicio' && o.servicioId.includes('#')) return { puede: false, porque: 'Su importe está puesto en su cuota, no sale de la tarifa.' }
  const p = precioDelMes(d.precios, d.empresaId, o, d.clienteId, d.mes)
  if (!p) return { puede: false, porque: 'Aún no tiene precio en la tarifa.' }
  const x = simple(p.forma)
  if (!x) return { puede: false, porque: 'Va por tramos.' }
  return { puede: true, precio: { objeto: objetoDe(o), ...x } }
}

/** Desde qué mes puede valer el precio nuevo: el del próximo cobro y los cinco siguientes. */
export function mesesDesdeProximo(mes: string, n = 6): { mes: string; texto: string }[] {
  const fuera: { mes: string; texto: string }[] = []
  for (let m = mes; fuera.length < n; m = mesSiguiente(m)) fuera.push({ mes: m, texto: mesEnPalabras(m) })
  return fuera
}
