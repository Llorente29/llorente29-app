// src/modules/conta/crm/clientes/ficha/cobrar/modeloTarifaFicha.ts
//
// «Su tarifa», en la pestaña Cobros de la ficha: de cada servicio, qué se puede cambiar desde aquí (el precio de este
// cliente, un solo mes, unos meses o desde un mes en adelante) o por qué no. Puro: lo prueba tests/unit/modules/conta/crm/fichaCobrar.test.ts.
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
/**
 * Cómo se guarda. `linea`: la cuota admite un precio por meses (uno solo, un descuento, o en adelante si `enAdelante` es
 * 'cuota'). `enAdelante`: 'tarifa', el precio de este cliente en la tarifa; 'cuota', el de la propia cuota; null, no se puede.
 */
export type Cambio =
  | { puede: true; precio: PrecioCambiable; linea: string | null; enAdelante: 'tarifa' | 'cuota' | null }
  | { puede: false; porque: string }

const objetoDe = (o: Objetivo): PrecioCambiable['objeto'] =>
  o.tipo === 'paquete' ? { paquete: o.paqueteId } : o.tipo === 'nivel' ? { servicio: o.servicioId, nivel: o.nivelId } : { servicio: o.servicioId }

function simple(f: Forma): Pick<PrecioCambiable, 'forma' | 'periodo' | 'importeCent' | 'unidad'> | null {
  if (f.tipo === 'fijo' && f.periodo !== 'vez') return { forma: 'fijo', periodo: f.periodo, importeCent: f.importeCent, unidad: f.periodo === 'anio' ? 'al año' : 'al mes' }
  if (f.tipo === 'por_trabajador') return { forma: 'por_trabajador', periodo: null, importeCent: f.importeCent, unidad: 'por trabajador' }
  return null
}

export function cambioDe(s: ServicioFicha, d: { precios: Precio[]; empresaId: string; clienteId: string; mes: string; encendido: boolean }): Cambio {
  const o = s.objetivo
  const p = precioDelMes(d.precios, d.empresaId, o, d.clienteId, d.mes)
  // Con su importe puesto en la cuota (las que vinieron de GoCardless) o con un precio por meses: se cambia en la propia cuota.
  const deLaCuota = o.tipo === 'servicio' && o.servicioId.includes('#')
  if (!p) return { puede: false, porque: deLaCuota ? 'Ese mes no tiene precio.' : 'Aún no tiene precio en la tarifa.' }
  const x = simple(p.forma)
  if (!x) return { puede: false, porque: 'Va por tramos.' }
  if (deLaCuota) {
    if (x.periodo === 'anio' || !s.lineaId) return { puede: false, porque: 'Es una cuota anual con su importe puesto.' }
    return { puede: true, precio: { objeto: objetoDe(o), ...x }, linea: s.lineaId, enAdelante: 'cuota' }
  }
  const linea = o.tipo !== 'paquete' && x.periodo === 'mes' ? s.lineaId : null
  if (!d.encendido && !linea) return { puede: false, porque: 'Los cambios de precio aún no están encendidos en esta empresa.' }
  return { puede: true, precio: { objeto: objetoDe(o), ...x }, linea, enAdelante: d.encendido ? 'tarifa' : null }
}

/** «enero de 2027», «de enero de 2027 a marzo de 2027» o «desde enero de 2027». */
export function mesesDelPrecio(p: { desde: string; hasta: string | null }): string {
  if (p.hasta === p.desde) return mesEnPalabras(p.desde)
  return p.hasta === null ? `desde ${mesEnPalabras(p.desde)}` : `de ${mesEnPalabras(p.desde)} a ${mesEnPalabras(p.hasta)}`
}

/** El precio con un descuento en %, al céntimo. Null si el descuento no es un número entre 0 y 100. */
export function conDescuento(cent: number, pct: string): number | null {
  const n = Number(pct.trim().replace(',', '.'))
  return pct.trim() === '' || !Number.isFinite(n) || n < 0 || n > 100 ? null : Math.round(cent * (1 - n / 100))
}

/** Desde qué mes puede valer el precio nuevo: el del próximo cobro y los cinco siguientes. */
export function mesesDesdeProximo(mes: string, n = 6): { mes: string; texto: string }[] {
  const fuera: { mes: string; texto: string }[] = []
  for (let m = mes; fuera.length < n; m = mesSiguiente(m)) fuera.push({ mes: m, texto: mesEnPalabras(m) })
  return fuera
}
