// src/modules/conta/nucleo/listado/rutas.ts
//
// Q06 · Qué acción de Libros es un listado del núcleo (libros/:area/:accion).
// Las demás siguen en su pantalla de hoy.

import type { QueListado } from './arbol'

export type { QueListado }

const DE_LA_ACCION: Record<string, QueListado> = {
  'libro-mayor': 'mayor',
  'sumas-saldos': 'sumas',
  'diario-resumido': 'diario',
  expedidas: 'emitidas',
  recibidas: 'recibidas',
  // E4 (06/12) · Diario › Detallado y Generales › I.V.A. (el libro con «Tipo de facturas»), como ERP10.
  'diario-detallado': 'detallado',
  'libro-iva': 'iva',
  // E4c (06/12) · Las de Libros con su ventana de ERP10 (capturas de Julio): Acumulados, Retenciones y Suplidos.
  acumulados: 'acumulados',
  retenciones: 'retenciones',
  suplidos: 'suplidos',
}

/**
 * E4 (06/12) · Generales › Balance y P. y G. son los listados con comparativas: la misma dirección que el balance y la
 * PyG oficiales (Estados contables abreviados), con «?ver=listado».
 */
export const queDelListado = (accion: string | undefined, ver: string | null): QueListado | null =>
  ver === 'listado' && (accion === 'balance' || accion === 'pyg') ? accion : queDeLaAccion(accion)

export const queDeLaAccion = (accion: string | undefined): QueListado | null => (accion ? DE_LA_ACCION[accion] ?? null : null)
