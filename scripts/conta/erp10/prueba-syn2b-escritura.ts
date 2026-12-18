// scripts/conta/erp10/prueba-syn2b-escritura.ts
//
// SYN2b y SYN3 (18/12) · La parte que escribe de prueba-syn2b-99999.ts (solo en la 99999). Se rellena con lo que diga la lectura.

import type { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'

type Ayudas = { empresa: number; sal: (k: string, v: number | boolean) => void; volcar: (pre: string, f: Record<string, unknown>) => void }

export async function escritura(_erp10: ClienteErp10, o: Ayudas): Promise<boolean> {
  o.sal('escritura.pendiente', 1)
  return false
}
