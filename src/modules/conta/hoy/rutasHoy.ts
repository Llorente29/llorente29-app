// src/modules/conta/hoy/rutasHoy.ts
//
// Adónde lleva cada trabajo de Hoy, en el ordenador (HoyDespacho.tsx) y en el móvil (HoyMovil.tsx). 21/12: sacado de
// HoyDespacho.tsx tal cual, para que los dos lleven al mismo sitio.

import { rutaBandeja, rutaConciliar, rutaCompras, rutaDocumentos, rutaLibroDiario } from '@/config/navegacion'
import type { ClaveTrabajo } from './hoyDespacho'

/** Adónde lleva cada trabajo. Lo de bancos, al conciliador de Sumied (Bancos › Conciliar), no a Bancos › Movimientos. */
// Paso 3 (20/12) · Lo que se aprueba (recibidas, asientos y banco por confirmar) lleva a la Bandeja, de todos los clientes;
// lo que necesita a la persona, a su pantalla de siempre.
export const RUTA: Record<ClaveTrabajo, () => string> = {
  recibidas: () => rutaBandeja('recibidas'),
  libros: () => rutaBandeja('libros'),
  bancosConfirmar: () => rutaBandeja('bancosConfirmar'),
  compras: () => rutaCompras(),
  aclarar: () => rutaDocumentos('por-aclarar'),
  bancosAclarar: () => rutaConciliar(),
}

/** La pantalla de siempre de cada trabajo, de UNA empresa: «Una a una» en la ficha del cliente, y donde abre su nombre en Hoy si la cuenta no es de un despacho. */
export const DE_SIEMPRE: Record<ClaveTrabajo, () => string> = {
  recibidas: () => rutaDocumentos('por-revisar'),
  libros: () => rutaLibroDiario('revisar'),
  bancosConfirmar: () => rutaConciliar(),
  compras: () => rutaCompras(),
  aclarar: () => rutaDocumentos('por-aclarar'),
  bancosAclarar: () => rutaConciliar(),
}
