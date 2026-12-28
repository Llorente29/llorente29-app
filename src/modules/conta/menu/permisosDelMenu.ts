// src/modules/conta/menu/permisosDelMenu.ts
//
// 28/12 · Lo que cada persona puede ver (Administración › Permisos), en el menú. Hasta hoy solo lo miraba el menú de antes:
// en el nuevo salía todo, aunque al entrar el servidor no diera nada. Aquí, con qué permiso va cada tarjeta y, si una
// pantalla no va con el de su tarjeta, el suyo. Con varios, basta uno.
//
//   · El que no lleva límites (sin permisos puestos, o Administrador) lo ve todo, como siempre.
//   · Lo que no está en la tabla sale siempre: Nexo, la Renta, los documentos que llegan, los avisos y lo de tu cuenta.
//   · Esto solo ordena el menú: quien manda es el servidor.

import { nivelEn, type AccesoMio, type IdModuloAcceso } from '@/modules/conta/administracion/permisos'
import type { Area } from './datosMenu'

/** «módulo.apartado», como en la ventana de Permisos; solo «módulo», cualquiera de sus apartados. */
type Permiso = readonly string[]

const USUARIOS: Permiso = ['administracion.usuarios']
const CLIENTES: Permiso = ['despacho.clientes']
const CUOTAS: Permiso = ['facturacion.cuotas']
const VENTAS: Permiso = ['facturacion.ventas']
const COMPRAS: Permiso = ['facturacion.compras']
const IMPUESTOS: Permiso = ['impuestos.impuestos']
const ASIENTOS: Permiso = ['contabilidad.asientos']
const DEFINICIONES: Permiso = ['contabilidad.definiciones']
const LISTADOS: Permiso = ['contabilidad.listados']
const TESORERIA: Permiso = ['contabilidad.tesoreria']
const CIERRE: Permiso = ['contabilidad.cierre']
const IMPORTACIONES: Permiso = ['contabilidad.importaciones']

/** El de un área entera. */
const DEL_AREA: Readonly<Record<string, Permiso>> = { bancos: TESORERIA, impuestos: IMPUESTOS, personal: ['personal.laboral'] }

/** El de una tarjeta: «área · título». */
export const DE_LA_TARJETA: Readonly<Record<string, Permiso>> = {
  'clientes · Cartera': CLIENTES,
  'clientes · Grupos': CLIENTES,
  'clientes · Altas y bajas': USUARIOS,
  'clientes · Impuestos de todos': IMPUESTOS,
  'despacho · El mes': CUOTAS,
  'despacho · Cuotas y cobros': CUOTAS,
  'despacho · Equipo y permisos': USUARIOS,
  'despacho · El programa': USUARIOS,
  'contabilidad · Trabajar': ASIENTOS,
  'contabilidad · Revisar': ASIENTOS,
  'contabilidad · Consultar': LISTADOS,
  'contabilidad · Libros de IVA': LISTADOS,
  'contabilidad · Cierre y cuentas anuales': CIERRE,
  'contabilidad · Configurar': DEFINICIONES,
  'facturas · Ventas': VENTAS,
  'facturas · Compras': COMPRAS,
  'facturas · Cobros y pagos': [...VENTAS, ...COMPRAS],
  'facturas · Con quién': [...VENTAS, ...COMPRAS, ...DEFINICIONES],
  'documentos · ERP10 y Diez': IMPORTACIONES,
  'ajustes · Contabilidad e impuestos': DEFINICIONES,
}

/** La pantalla que no va con el permiso de su tarjeta. Vacío: sale siempre. */
export const DE_LA_PANTALLA: Readonly<Record<string, Permiso>> = {
  certificados: ['impuestos.certificados', ...CLIENTES],
  certificadosHacienda: ['impuestos.certificados', ...IMPUESTOS],
  notificaciones: [...CLIENTES, ...IMPUESTOS],
  resumenDespacho: [...CLIENTES, ...CUOTAS],
  facturarMes: ['facturacion.emitir'],
  novedades: [],
  cuenta: [],
  resumenContabilidad: ['contabilidad'],
  emitidaAMano: [...VENTAS, ...ASIENTOS],
  recibidas: [...COMPRAS, ...ASIENTOS],
  recibidaAMano: [...COMPRAS, ...ASIENTOS],
  mirar: [...COMPRAS, ...ASIENTOS],
  finanzasCobros: VENTAS,
  pagos: COMPRAS,
  remesas: COMPRAS,
  salidaErp10: [...IMPORTACIONES, 'facturacion.emitir'],
}

/** ¿Llega a ver con este permiso? El de un módulo entero, si entra en algo de él. */
function llega(mio: Exclude<AccesoMio, null | { libre: true }>, permiso: string): boolean {
  const [modulo, apartado] = permiso.split('.') as [IdModuloAcceso, string | undefined]
  if (apartado) return nivelEn(mio, modulo, apartado) >= 1
  return nivelEn(mio, modulo) >= 1 || Object.entries(mio.apartados).some(([k, n]) => k.startsWith(`${modulo}.`) && n >= 1)
}

/** Las áreas con lo que esta persona puede ver; una tarjeta o un área sin nada, fuera. Sin saberlo aún, todo. */
export function conMisPermisos(areas: Area[], mio: AccesoMio): Area[] {
  if (!mio || mio.libre) return areas
  return areas.map((a) => ({
    ...a,
    tarjetas: a.tarjetas.map((t) => ({
      ...t,
      pantallas: t.pantallas.filter((p) => {
        const permiso = DE_LA_PANTALLA[p.id] ?? DE_LA_TARJETA[`${a.id} · ${t.titulo}`] ?? DEL_AREA[a.id] ?? []
        return permiso.length === 0 || permiso.some((x) => llega(mio, x))
      }),
    })).filter((t) => t.pantallas.length > 0),
  })).filter((a) => a.tarjetas.length > 0)
}
