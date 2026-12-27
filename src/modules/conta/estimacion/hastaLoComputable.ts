// src/modules/conta/estimacion/hastaLoComputable.ts
//
// Regla 9 · El libro enseña el total (bases) y lo computable (casilla 01 o 02 del 130). Esto es lo que va de uno a otro:
// computable = bases + (computa − base de cada grupo) + suplidos − fuera. En céntimos.

import type { Libro } from './libro'

export function hastaLoComputable(l: Pick<Libro, 'porGrupo'>): { suplidos: number; fuera: number } {
  return {
    suplidos: l.porGrupo.reduce((s, g) => s + g.suplido, 0),
    fuera: l.porGrupo.filter((g) => !g.casilla130).reduce((s, g) => s + g.computa + g.suplido, 0),
  }
}
