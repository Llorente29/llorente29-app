// src/modules/conta/crm/clientes/ficha/piezas/avisos.ts
//
// FD1 · Reglas del aviso flotante (definición de la ficha §2.7), sin React para poder probarlas: 2,6 s para informar,
// 8 s si trae «Deshacer» (o si es un fallo, que hay que poder leerlo), y uno a la vez.
export const MS_INFORMA = 2600
export const MS_DESHACER = 8000

export interface AvisoVivo { id: number; texto: string; mal: boolean; deshacer?: () => Promise<string | void> | void }

export function duracionAviso(a: { mal?: boolean; deshacer?: unknown }): number {
  return a.deshacer || a.mal ? MS_DESHACER : MS_INFORMA
}

/** Uno a la vez: el aviso nuevo sustituye al anterior. */
export function siguienteAviso(_antes: AvisoVivo | null, nuevo: AvisoVivo): AvisoVivo { return nuevo }
