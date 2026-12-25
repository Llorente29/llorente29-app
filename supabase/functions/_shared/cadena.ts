// supabase/functions/_shared/cadena.ts
//
// TRABAJO LARGO EN LLAMADAS SEGUIDAS. Una función del servidor tiene un tiempo y un procesador limitados: lo que no cabe en una llamada
// (los PDF y los envíos de cientos de facturas) se hace en llamadas cortas, una detrás de otra, sin esperar a otro día. Cada una contesta
// y, ya contestada, pide la siguiente a la misma función con el secreto del servidor.

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

/** Sigue con `p` después de contestar. Un fallo suyo queda en el registro. */
export function despuesDeContestar(p: Promise<unknown>, donde: string): void {
  const seguro = p.catch((e) => console.error(`[${donde}] después de contestar:`, e instanceof Error ? e.message : String(e)));
  if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(seguro);
}

export interface Siguiente {
  url: string;
  headers: Record<string, string>;
  cuerpo: unknown;
  pedir?: typeof fetch;
  esperar?: (ms: number) => Promise<void>;
}

/**
 * Pide la llamada siguiente. Si falla (la red, un 429, un 5xx), lo intenta otras dos veces, esperando. Devuelve null si ha entrado o el
 * porqué. Repetir no duplica nada: lo ya hecho está apuntado en la base, que no deja mandar dos veces la misma factura.
 */
export async function pedirSiguiente(s: Siguiente): Promise<string | null> {
  const pedir = s.pedir ?? fetch;
  const esperar = s.esperar ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let porque = "";
  for (let intento = 0; intento < 3; intento++) {
    if (intento) await esperar(intento * 10_000);
    try {
      const r = await pedir(s.url, { method: "POST", headers: { "Content-Type": "application/json", ...s.headers }, body: JSON.stringify(s.cuerpo) });
      if (r.ok) { await r.body?.cancel().catch(() => undefined); return null; }
      porque = `respuesta ${r.status}`;
      await r.body?.cancel().catch(() => undefined);
      if (r.status < 500 && r.status !== 429) return porque;
    } catch (e) { porque = e instanceof Error ? e.message : String(e); }
  }
  return porque;
}
