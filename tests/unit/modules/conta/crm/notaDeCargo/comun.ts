// NC1 · Una empresa inventada con un cliente de cada caso, como la devolverían conta_pantalla_clientes y conta_recibo.
// Todo inventado y que se ve inventado (T11): «Cliente Prueba …», «Persona Prueba …».
import type { PantallaDelCobro } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/vistaPrevia'
import { lineasDelMes, type ReciboAnterior } from '../../../../../../supabase/functions/_shared/cobro/recibo'
import { catalogoYAsignaciones } from '../../../../../../supabase/functions/_shared/cobro/datos'
import type { SuscripcionGuardada } from '../../../../../../supabase/functions/_shared/cobro/gocardless'

export const E = '00000000-0000-4000-8000-0000000000e1'
export const MES = '2027-01'
const id = (n: number) => `00000000-0000-4000-8000-00000000c0${String(n).padStart(2, '0')}`
export const P = { normal: id(1), gc: id(2), sinPrecio: id(3), sinCuota: id(4), baja: id(5), mandatoMal: id(6), nuevo: id(7), transferencia: id(8) }

const cliente = (party: string, nombre: string, o: Record<string, unknown> = {}) =>
  ({ cliente_id: party, empresa_id: E, cliente: nombre, situacion: 'activo', forma_de_cobro: 'gocardless', mandato: 'active', ...o })
const cuota = (n: string, party: string, servicio: string, o: Record<string, unknown> = {}) =>
  ({ id: `linea:${n}`, tipo: 'cuota', cliente_id: party, empresa_id: E, servicio_id: servicio, desde: '2026-01-01', hasta: null, ...o })

export function pantalla(): PantallaDelCobro {
  return {
    clientes: [
      cliente(P.normal, 'Cliente Prueba Uno'),
      cliente(P.gc, 'Cliente Prueba Dos', { cliente_en_gocardless: 'CU_PRUEBA_DOS' }),
      cliente(P.sinPrecio, 'Cliente Prueba Tres'),
      cliente(P.sinCuota, 'Cliente Prueba Cuatro', { cliente_en_gocardless: 'CU_PRUEBA_CUATRO' }),
      cliente(P.baja, 'Cliente Prueba Cinco', { situacion: 'baja' }),
      cliente(P.mandatoMal, 'Cliente Prueba Seis', { mandato: 'cancelled' }),
      cliente(P.nuevo, 'Cliente Prueba Siete'),
      cliente(P.transferencia, 'Cliente Prueba Ocho', { forma_de_cobro: 'transferencia' }),
    ],
    servicios: [
      { id: 'gestoria', company_id: E, nombre: 'Gestoría mensual', forma: 'fijo_mes' },
      { id: 'laboral', company_id: E, nombre: 'Gestión laboral', forma: 'por_empleado' },
      { id: 'asesoria', company_id: E, nombre: 'Asesoría de prueba', forma: 'fijo_mes' },
      { id: 'renta', company_id: E, nombre: 'Declaración de la renta', forma: 'fijo_mes' },
    ],
    precios: [
      { id: 'p1', empresa_id: E, servicio_id: 'gestoria', forma: 'fijo', periodo: 'mes', importe: 96.8, desde: '2026-01-01' },
      { id: 'p2', empresa_id: E, servicio_id: 'laboral', forma: 'por_trabajador', importe: 24.2, desde: '2026-01-01' },
    ],
    asignaciones: [
      cuota('n1', P.normal, 'gestoria'),
      cuota('n2', P.normal, 'laboral', { empleado_nombre: 'Persona Prueba Uno' }),
      cuota('n3', P.normal, 'laboral', { empleado_nombre: 'Persona Prueba Dos', desde: '2027-01-01', alta_el: '2027-01-12' }),
      { id: 'linea:n4', tipo: 'suelto', cliente_id: P.normal, empresa_id: E, servicio_id: 'renta', detalle: 'Renta de prueba', importe_propio: 60.5, desde: '2027-01-01', hasta: '2027-01-01' },
      cuota('g1', P.gc, 'gestoria'),
      cuota('s1', P.sinPrecio, 'gestoria'),
      cuota('s2', P.sinPrecio, 'asesoria'),
      cuota('b1', P.baja, 'gestoria'),
      cuota('m1', P.mandatoMal, 'gestoria'),
      cuota('v1', P.nuevo, 'gestoria', { desde: '2027-01-01' }),
      cuota('t1', P.transferencia, 'gestoria'),
    ],
    niveles: [], paquetes: [], lineasDePaquete: [],
    ajustes: [{ company_id: E, mitad_de_mes: 'mes_entero' }],
  }
}

/** Las notas de diciembre (conta_recibo del mes anterior), calculadas con el mismo núcleo. */
export function anteriores(): Map<string, ReciboAnterior> {
  const p = pantalla()
  const { catalogo, asignaciones } = catalogoYAsignaciones({ ...p, lineasDePaquete: [] }, { conSueltos: true })
  const m = new Map<string, ReciboAnterior>()
  for (const party of [P.normal, P.baja, P.mandatoMal, P.sinPrecio]) {
    const lineas = lineasDelMes(catalogo, asignaciones, party, E, '2026-12')
    m.set(party, { mes: '2026-12', lineas, totalCent: lineas.reduce((s, l) => s + (l.importeCent ?? 0), 0) })
  }
  return m
}

/** Las suscripciones activas de GoCardless por cliente de GoCardless. */
export function suscripciones(): Map<string, SuscripcionGuardada[]> {
  return new Map([
    ['CU_PRUEBA_DOS', [{ importeCent: 5000, intervalo: 'monthly', cada: 1, estado: 'active', proximoCobro: '2027-01-04', inicio: '2025-03-04' }]],
    ['CU_PRUEBA_CUATRO', [{ importeCent: 2420, intervalo: 'monthly', cada: 1, estado: 'active', proximoCobro: '2027-01-04', inicio: '2025-03-04' }]],
  ])
}
