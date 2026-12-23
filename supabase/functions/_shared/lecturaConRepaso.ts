// supabase/functions/_shared/lecturaConRepaso.ts
//
// MIG1d (Julio, 23/12) · La lectura de una FACTURA, con el modelo barato, y otra vez con el de repaso si algo no pasa las comprobaciones que ya
// hacía la app (lecturaEscalado.ts) o si la primera salió cortada, falló o no trajo un documento. Así, del barato solo se guarda la que cuadra.
// Puro: la llamada a la IA entra por parámetro (tests/conta/mig1/lecturaConRepaso.test.ts).

import { leerFactura, type LecturaModelo } from './lecturaFactura.ts';
import { esCortada } from './lecturaPorPartes.ts';
import { motivosDeRepaso, type MotivoRepaso, type Uso } from './lecturaEscalado.ts';
import { validate, type ParsedDoc } from './ocrAlbaranNucleo.ts';

export type Leida = { parsed: ParsedDoc | null; raw: unknown } | { error: string; status: number };
export type Motivo = MotivoRepaso | 'cortada' | 'fallo';
/** Lo que se guarda de la primera, para poder contar lo que cuesta y cuántas suben. */
export type Primera = { modelo: string; usage: Uso | null; motivos: Motivo[] };

function porQueSube(r: Leida, hoy: string): Motivo[] {
  if ('error' in r) return ['fallo'];
  if (esCortada(r.raw)) return ['cortada'];
  const p = r.parsed?.document ? r.parsed : null;
  return motivosDeRepaso(p, p ? validate(p) : null, p ? leerFactura(p as unknown as LecturaModelo, { hoy }).confianza : null);
}

/**
 * Devuelve la lectura que vale y el modelo que la hizo. Si el repaso falla y la primera traía un documento entero, vale la primera: sale con la
 * duda por la que subió, y la mira una persona. Sin modelo de repaso, una sola llamada, como siempre.
 */
export async function leerConRepaso(x: { leer: (modelo: string) => Promise<Leida>; primero: string; repaso: string | null; hoy: string }): Promise<{ r: Leida; modelo: string; primera: Primera | null }> {
  if (!x.repaso) return { r: await x.leer(x.primero), modelo: x.primero, primera: null };
  let una: Leida;
  try { una = await x.leer(x.primero); } catch (e) { una = { error: String(e), status: 0 }; }
  const motivos = porQueSube(una, x.hoy);
  if (!motivos.length) return { r: una, modelo: x.primero, primera: null };
  const primera: Primera = { modelo: x.primero, usage: 'raw' in una ? (una.raw as { usage?: Uso } | null)?.usage ?? null : null, motivos };
  const entera = 'raw' in una && !!una.parsed?.document && !motivos.includes('cortada');
  try {
    const otra = await x.leer(x.repaso);
    if (entera && ('error' in otra || (!esCortada(otra.raw) && !otra.parsed?.document))) return { r: una, modelo: x.primero, primera: null };
    return { r: otra, modelo: x.repaso, primera };
  } catch (e) {
    if (entera) return { r: una, modelo: x.primero, primera: null };
    throw e;
  }
}
