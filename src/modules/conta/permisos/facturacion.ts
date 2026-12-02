// src/modules/conta/permisos/facturacion.ts
//
// P01f · El permiso «Facturación y cobros» (Julio, 01/12): una persona de una
// gestoría (QBO) que solo ve y hace lo de «Clientes y cuotas»: el mes de un
// vistazo, los clientes y sus cuotas (con Datos de los clientes), facturar el
// mes, las facturas del mes, la tarifa y los impagados. Nada más: ni el menú,
// ni las pestañas, ni las direcciones aunque las teclee.
//
// Núcleo puro (se prueba sin React): lo usan el Shell (la puerta de las
// direcciones), el menú de Sumied, la invitación y la lista de Usuarios. El
// servidor lo cierra por su lado (P01f, 0700–0720): esto es lo que se VE.

import { CONTA } from '@/config/navegacion'

/** El valor que se guarda en user_profiles.role. */
export const ROL_FACTURACION = 'facturacion' as const

/** Los permisos que se dan al invitar, con su nombre y su frase. */
export const PERMISOS_AL_INVITAR = [
  { valor: 'admin', texto: 'Todo (administrador)', frase: 'Ve y hace todo en la empresa, también invitar a otras personas.' },
  { valor: 'manager', texto: 'Encargado', frase: 'Ve y hace el día a día de la empresa, sin invitar a nadie.' },
  {
    valor: ROL_FACTURACION, texto: 'Facturación y cobros',
    frase: 'Ve y gestiona la facturación del mes, los clientes y sus cuotas, las facturas y los impagos. No ve contabilidad, impuestos, nóminas ni bancos.',
  },
] as const

export type PermisoAlInvitar = (typeof PERMISOS_AL_INVITAR)[number]['valor']

/** El nombre de un permiso para una persona (la lista de Usuarios, el selector de empresas). */
export function nombreDelPermiso(rol: string | null | undefined): string {
  switch (rol) {
    case 'admin': return 'Todo (administrador)'
    case 'manager': return 'Encargado'
    case 'worker': return 'Trabajador'
    case ROL_FACTURACION: return 'Facturación y cobros'
    default: return rol ?? ''
  }
}

export const esFacturacion = (rol: string | null | undefined): boolean => rol === ROL_FACTURACION

/** Su zona: todo lo que cuelga de «Clientes y cuotas» (ventas/clientes-y-cuotas/…). */
export const ZONA_FACTURACION = CONTA.rutas.clientesCuotas

/** Por donde entra: «El mes de un vistazo». */
export const ENTRADA_FACTURACION = `/${CONTA.modulo}/${CONTA.rutas.inicioGestoria}`

/** Los apartados del menú de Sumied que ve (productos.ts). */
export const APARTADOS_FACTURACION: ReadonlySet<string> = new Set(['clientesCuotas'])

/**
 * Qué pasa con una dirección para quien tiene este permiso:
 *   · 'pasa'       — es de su zona;
 *   · 'entrada'    — es una puerta de entrada (la raíz, Sumied a secas, su
 *                    Inicio): se le lleva a «El mes de un vistazo», sin aviso;
 *   · 'sin-acceso' — cualquier otra: la página «No tienes acceso…».
 */
export function destinoFacturacion(pathname: string): 'pasa' | 'entrada' | 'sin-acceso' {
  const ruta = pathname.split(/[?#]/)[0].replace(/\/+$/, '').replace(/^\/+/, '')
  const modulo = CONTA.modulo
  if (ruta === '' || ruta === modulo || ruta === `${modulo}/${CONTA.rutas.inicio}`) return 'entrada'
  const zona = `${modulo}/${ZONA_FACTURACION}`
  if (ruta === zona || ruta.startsWith(`${zona}/`)) return 'pasa'
  return 'sin-acceso'
}

/** La frase de la página sin acceso (y del 403 del servidor). */
export const FRASE_SIN_ACCESO = 'No tienes acceso a esta parte de Sumied. Pídeselo a quien te invitó.'
