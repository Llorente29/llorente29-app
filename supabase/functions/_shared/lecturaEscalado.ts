// supabase/functions/_shared/lecturaEscalado.ts
//
// H55 (09/12) · LEER CON UN MODELO BARATO Y REPASAR SOLO LO QUE NO CUADRA.
// Núcleo puro (sin red, sin base, sin Deno ni Node): decide si una lectura
// necesita repaso con el modelo de repaso, y cuánto cuesta cada intento.
//
// Se repasa (sube al modelo de repaso) si falla alguna comprobación que hoy ya
// hace la app, nada nuevo:
//   · en modo factura, leerFactura da «duda» (no cuadra bases + IVA = total,
//     falta NIF, número o fecha, cuota que no corresponde a su tipo...);
//   · Σ líneas no cuadra con la base (validate().cuadra === false);
//   · el modelo dice que su confianza es baja (< 0,6) o no devuelve JSON.
// Lo «probable» (avisos leves: ticket, manuscrita, IVA raro) no sube: lo mira
// la persona igual que hoy.

import type { ParsedDoc } from './ocrAlbaranNucleo.ts';

/** Precio en $ por millón de tokens (entrada, salida), comprobado el 09/12. */
export const PRECIOS: Record<string, { entrada: number; salida: number }> = {
  'claude-opus-4-8': { entrada: 5, salida: 25 },
  'claude-sonnet-5-5': { entrada: 2, salida: 10 },
  'claude-haiku-5-5': { entrada: 0.1, salida: 0.5 },
};

export type Uso = {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  /** «batch» si vino en un lote: cuesta la mitad (LOT1). */
  service_tier?: string | null;
};

/**
 * Coste en $ de una llamada. La caché: escribir cuesta 1,25× la entrada y leer
 * 0,1× (tarifa de Anthropic). Un modelo sin precio conocido da null.
 */
export function costeDe(modelo: string, uso: Uso | null | undefined): number | null {
  const p = PRECIOS[modelo];
  if (!p || !uso) return null;
  const n = (x: number | null | undefined) => (typeof x === 'number' && x > 0 ? x : 0);
  const entrada = n(uso.input_tokens) + 1.25 * n(uso.cache_creation_input_tokens) + 0.1 * n(uso.cache_read_input_tokens);
  return (entrada * p.entrada + n(uso.output_tokens) * p.salida) * (uso.service_tier === 'batch' ? 0.5 : 1) / 1e6;
}

export type MotivoRepaso = 'sin_lectura' | 'duda' | 'lineas_no_cuadran' | 'confianza_baja';

/**
 * ¿Hace falta repasar con el otro modelo? Devuelve los motivos (vacío: no).
 * @param parsed      lo leído (null si no hubo JSON)
 * @param validacion  validate(parsed) del núcleo
 * @param confianzaFactura  leerFactura(...).confianza en modo factura (null sin modo)
 */
export function motivosDeRepaso(
  parsed: ParsedDoc | null,
  validacion: { cuadra: boolean | null } | null,
  confianzaFactura: 'seguro' | 'probable' | 'duda' | null,
): MotivoRepaso[] {
  if (!parsed || !parsed.document) return ['sin_lectura'];
  const m: MotivoRepaso[] = [];
  if (confianzaFactura === 'duda') m.push('duda');
  if (validacion?.cuadra === false) m.push('lineas_no_cuadran');
  if (typeof parsed.confidence !== 'number' || parsed.confidence < 0.6) m.push('confianza_baja');
  return m;
}

/** Los modelos de lectura: el primero y, si lo hay, el de repaso (distinto del primero). */
export function modelosDeLectura(env: { primero?: string | null; repaso?: string | null }, porDefecto: string): { primero: string; repaso: string | null } {
  const primero = (env.primero ?? '').trim() || porDefecto;
  const repaso = (env.repaso ?? '').trim();
  return { primero, repaso: repaso && repaso !== primero ? repaso : null };
}
