// src/modules/conta/piel/marco.ts
//
// D3 · El marco con el aspecto nuevo, igual que la maqueta aprobada (06/12): lo que se calcula (sin pintar nada), para
// probarlo sin navegador (tests/unit/modules/conta/d1piel/marco.test.tsx).
//   · las iniciales del círculo de la persona, arriba a la derecha («JG» de «Julio Gª Colón»);
//   · la etiqueta de estado de la barra de título de una ventana (p. ej. «Leída por Sumied · revisar»).

/** La etiqueta de estado en la barra de título de una ventana: `leida` en turquesa claro; las demás, en blanco translúcido. */
export interface EstadoVentana {
  texto: string
  tono: 'leida' | 'mano' | 'normal'
}

/** Las iniciales de una persona: la primera letra de sus dos primeras palabras («Julio Gª Colón» → «JG»; «Ana» → «A»). */
export function iniciales(nombre: string | null | undefined): string {
  const palabras = (nombre ?? '').trim().split(/\s+/).filter((p) => /^\p{L}/u.test(p))
  return palabras.slice(0, 2).map((p) => p[0].toLocaleUpperCase('es-ES')).join('')
}

/**
 * La etiqueta de una factura recibida: a mano, «Nueva · a mano»; leída del documento y por contabilizar, «Leída por
 * Sumied · revisar»; sin lectura, «Por revisar»; contabilizada o descartada, eso. Mientras se lee, ninguna.
 */
export function estadoDeLaRecibida({ aMano, cargada, modo, leida }: {
  aMano: boolean; cargada: boolean; modo: 'escribir' | 'contabilizada' | 'descartada'; leida: boolean
}): EstadoVentana | null {
  if (aMano) return { texto: 'Nueva · a mano', tono: 'mano' }
  if (!cargada) return null
  if (modo === 'contabilizada') return { texto: 'Contabilizada', tono: 'normal' }
  if (modo === 'descartada') return { texto: 'Descartada', tono: 'normal' }
  return leida ? { texto: 'Leída por Sumied · revisar', tono: 'leida' } : { texto: 'Por revisar', tono: 'normal' }
}
