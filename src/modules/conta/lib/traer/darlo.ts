// src/modules/conta/lib/traer/darlo.ts
//
// X14m · «Darlo por bueno» en segundo plano: lo que dice la pantalla mientras la base lo hace (conta_traer_dar_avance).
// Un ejercicio entero (8.260 asientos del 2025 de QBO) no cabe en los 8 s de una llamada: la pantalla lo pide, la base lo hace
// entero y en una transacción (todo o nada), y la pantalla lo sigue. Puro, con sus pruebas (tests/conta/x14m/darlo.test.ts).
//
// Regla 8: nunca en silencio. En cola o en marcha, la caja lo dice con cuántos lleva; si falla, lo dice en palabras, con la
// frase de la base, y que todo sigue en prueba. «Hecho» no tiene caja: la pantalla vuelve a leer y enseña la línea de siempre,
// «Dado por bueno el … por …», con la frase de la base.

/** Lo que contesta conta_traer_dar_avance (y conta_traer_dar_por_bueno_pedir). */
export interface AvanceDarlo {
  estado: 'nada' | 'en_cola' | 'en_marcha' | 'hecho' | 'fallo'
  de?: number
  hechos?: number
  /** hecho: la frase de la base; fallo: por qué, en palabras. */
  texto?: string | null
  motivo?: string | null
  pedido_en?: string
  terminado_en?: string
  por?: string | null
}

const n = (x: number) => x.toLocaleString('es-ES', { useGrouping: 'always' } as Intl.NumberFormatOptions)

/** Mientras la base lo hace: no se puede volver a pulsar ni descartar. */
export const darloEnMarcha = (a: AvanceDarlo | null): boolean => a?.estado === 'en_cola' || a?.estado === 'en_marcha'

export const SIGUE_EN_PRUEBA = 'Todo sigue en prueba, como estaba.'

/** La caja que enseña la pantalla, o null (nada pedido, o ya hecho: lo dice la línea de «Dado por bueno»). */
export function cajaDarlo(a: AvanceDarlo | null): { tono: 'nota' | 'aviso'; titulo: string; texto: string; barra: number | null } | null {
  if (!a) return null
  const de = a.de ?? 0
  if (a.estado === 'en_cola') {
    return { tono: 'nota', titulo: de ? `Dándolo por bueno: ${n(de)} ${de === 1 ? 'asiento' : 'asientos'}.` : 'Dándolo por bueno.',
      texto: 'Empieza en unos segundos. Lo hace Sumied por su cuenta, todo o nada: puedes ir a otra pantalla y volver.', barra: 0 }
  }
  if (a.estado === 'en_marcha') {
    const hechos = Math.min(a.hechos ?? 0, de)
    const titulo = de && hechos >= de
      ? `Dándolo por bueno: los ${n(de)} asientos, hechos. Terminando con las facturas…`
      : `Dándolo por bueno: ${n(hechos)} de ${n(de)} ${de === 1 ? 'asiento' : 'asientos'}.`
    return { tono: 'nota', titulo, texto: 'Todo o nada: hasta que acabe no queda nada fijo. Puedes ir a otra pantalla y volver.', barra: de ? hechos / de : null }
  }
  if (a.estado === 'fallo') {
    const porque = (a.texto ?? '').trim() || 'Ha fallado en el servidor.'
    return { tono: 'aviso', titulo: 'No se ha dado por bueno.', texto: porque.includes(SIGUE_EN_PRUEBA) ? porque : `${porque} ${SIGUE_EN_PRUEBA}`, barra: null }
  }
  return null
}

/** El texto del botón: mientras va, lo dice (y está apagado). */
export const botonDarlo = (a: AvanceDarlo | null, normal: string): string => (darloEnMarcha(a) ? 'Dándolo por bueno…' : normal)
