// src/modules/conta/piel/marco.ts
//
// D3 · El marco con el aspecto nuevo, igual que la maqueta aprobada (06/12): lo que se calcula (sin pintar nada), para
// probarlo sin navegador (tests/unit/modules/conta/d1piel/marco.test.ts).
//   · las iniciales del círculo de la persona, arriba a la derecha («JG» de «Julio Gª Colón»);
//   · el icono de cada ventana abierta en la franja (la lista, la ficha, el mayor, el inicio);
//   · la etiqueta de estado de la barra de título de una ventana (p. ej. «Leída por Sumied · revisar»);
//   · dónde va cada ventana en el escritorio cuando hay sitio (en escalera, como la maqueta a 1920 × 1080).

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

export type TipoPestana = 'inicio' | 'ficha' | 'mayor' | 'lista'

/** De qué es una ventana abierta, por su clave (pestanas.ts): Inicio, una ficha, el mayor de una cuenta o una lista. */
export function tipoDePestana(id: string): TipoPestana {
  if (id === 'inicio') return 'inicio'
  if (id.startsWith('ficha:')) return 'ficha'
  if (id.startsWith('mayor:')) return 'mayor'
  return 'lista'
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

/**
 * En escalera (maqueta a 1920 × 1080, con la lista detrás y la ficha delante): con dos o más ventanas a la vista, cada
 * una baja 28 px y se aparta 30 px de la anterior, y la última queda a 14–16 px del borde. Devuelve los márgenes (px) de
 * la ventana `n` (0, la primera abierta) de `total`. Con una sola, null: la de siempre (casi todo el escritorio).
 */
export function enEscalera(n: number, total: number): { top: number; left: number; right: number; bottom: number } | null {
  if (total < 2 || n < 0 || n >= total) return null
  const despues = total - 1 - n
  return { top: 12 + 28 * n, left: 14 + 30 * n, right: 16 + 30 * despues, bottom: 14 + 26 * despues }
}
