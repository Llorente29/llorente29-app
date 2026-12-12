// src/modules/conta/inicio/modulos/facturacion/datos.ts
//
// D5 · Lo que lee el Inicio de Facturación: SOLO LEE, lo mismo que sus pantallas (Facturas emitidas y Cobros), del mes de hoy.

import { leerFacturasVenta, type DatosFacturas } from '@/modules/conta/services/ventasService'
import { leerCobros, type DatosCobros } from '@/modules/conta/services/cobrosService'

export const leerEmitidas = (accountId: string, companyId: string, hoy: string): Promise<DatosFacturas> => leerFacturasVenta(accountId, companyId, `${hoy.slice(0, 7)}-01`, hoy)
export const leerCobrosDelMes = (companyId: string, hoy: string): Promise<DatosCobros> => leerCobros(companyId, hoy)
