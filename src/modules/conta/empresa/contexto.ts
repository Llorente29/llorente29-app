// src/modules/conta/empresa/contexto.ts
//
// La empresa activa del módulo. Una cuenta puede llevar varias empresas, cada
// una con su contabilidad (encargo C00 §3): todo lo que se ve cuelga de la
// empresa elegida arriba del menú («Cambiar de empresa»).

import { createContext, useContext } from 'react'

export interface EmpresaResumen {
  id: string
  /** Nombre con el que se la conoce (comercial) o, si no hay, la razón social. */
  nombre: string
  razonSocial: string | null
  nif: string | null
  /** El alta está terminada. Si no, el menú lleva a seguirla. */
  completa: boolean
  /** Por dónde va el alta (company.setup_step), para el «Alta a medias · 4 de 6». */
  pasoAlta: string | null
  tieneDireccion: boolean
  /** A01b · Inactiva (la traída de ERP10 con «Importación empresa», hasta que se activa): se mira, no se cambia. */
  inactiva?: boolean
  /** A01b · Cuándo se importó de ERP10, si vino de allí (la franja: «importada de ERP10 el 05/12»). */
  importadaEl?: string | null
}

export interface EstadoEmpresas {
  cargando: boolean
  error: string | null
  empresas: EmpresaResumen[]
  /** A01b · Las inactivas de la cuenta: no cuentan en nada, pero se ven y se pueden abrir (selector, «Inactivas»). */
  inactivas?: EmpresaResumen[]
  activa: EmpresaResumen | null
  elegir: (id: string) => void
  recargar: () => void
  /** E5a · Cambia cuando cambian los nombres de las series de la empresa (NOMBRE_SERIE): para volver a pintar. */
  versionSeries?: number
}

export const EmpresasContexto = createContext<EstadoEmpresas | null>(null)

export function useEmpresas(): EstadoEmpresas {
  const v = useContext(EmpresasContexto)
  if (!v) throw new Error('useEmpresas fuera de EmpresasProveedor')
  return v
}

/**
 * Lo mismo, pero sin exigir EmpresasProveedor: null fuera de él. Para las piezas
 * que también se montan fuera de contabilidad (la ficha del proveedor se abre
 * desde Cocina, /kitchen/proveedores/:id, sin empresa elegida): lo que cuelga
 * de la empresa activa no sale allí, en vez de tirar la pantalla entera.
 */
export function useEmpresasSiHay(): EstadoEmpresas | null {
  return useContext(EmpresasContexto)
}

/** Clave del almacén local donde se recuerda la empresa elegida, por cuenta. */
export function claveEmpresaElegida(accountId: string): string {
  return `folvy.conta.empresa.${accountId}`
}

/**
 * Cuál queda activa: la recordada si sigue existiendo (también una inactiva, que se abrió para mirarla); si no, la
 * primera de las activas.
 */
export function empresaQueQuedaActiva(empresas: EmpresaResumen[], recordada: string | null, inactivas: EmpresaResumen[] = []): EmpresaResumen | null {
  return empresas.find((e) => e.id === recordada) ?? inactivas.find((e) => e.id === recordada) ?? empresas[0] ?? null
}
