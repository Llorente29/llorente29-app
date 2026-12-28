// src/modules/conta/piel/marco.ts
//
// Las iniciales del círculo de la persona, arriba a la derecha («JG» de «Julio Gª Colón»).

/** Las iniciales de una persona: la primera letra de sus dos primeras palabras («Julio Gª Colón» → «JG»; «Ana» → «A»). */
export function iniciales(nombre: string | null | undefined): string {
  const palabras = (nombre ?? '').trim().split(/\s+/).filter((p) => /^\p{L}/u.test(p))
  return palabras.slice(0, 2).map((p) => p[0].toLocaleUpperCase('es-ES')).join('')
}
