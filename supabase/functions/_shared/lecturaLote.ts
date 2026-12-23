// supabase/functions/_shared/lecturaLote.ts
//
// LOT1 (Julio, 23/12) · LEER POR LOTES, A MITAD DE PRECIO. Lo de Drive no lo espera nadie, y Anthropic cobra la mitad si se le deja contestar cuando
// pueda (casi siempre en menos de una hora; como mucho, 24). La lectura es la misma, letra a letra (lecturaConRepaso.ts); lo que cambia es de dónde
// sale cada respuesta:
//   · la que ya ha llegado, de lo guardado;
//   · la que falta, se apunta y se para (EsperaLote): todo lo que falte va en un lote y se vuelve a empezar cuando llegue;
//   · la que el lote no ha podido hacer (error o caducada: esas no se cobran), se pide en el acto, para no dar vueltas.
// Así cada pregunta se paga una vez, por muchas vueltas que dé la factura. Quien lee por lotes guarda el estado entre vuelta y vuelta.
// Puro: la red entra por parámetro (tests/conta/lot1/).

export type CuerpoIa = { model: string; max_tokens: number; messages: unknown[] };
/** Lo contestado a una pregunta: la respuesta del modelo o su fallo; ninguna de las dos: el lote no pudo y hay que pedirla en el acto. */
export type Hecha = { clave: string; raw?: unknown; error?: string; status?: number };
export type EstadoLote = {
  /** El lote que se espera; null si no se espera ninguno. */
  lote: string | null;
  pedidas: string[];
  hechas: Hecha[];
  /** Todos los que se han mandado: se borran de Anthropic al acabar, para no dejar allí los papeles. */
  lotes: string[];
};
export type RespuestaIa = { raw: unknown } | { error: string; status: number };

export const estadoNuevo = (): EstadoLote => ({ lote: null, pedidas: [], hechas: [], lotes: [] });

/** Falta alguna respuesta: no es un fallo, es que hay que esperar al lote. */
export class EsperaLote extends Error {
  constructor() { super('La respuesta de esta lectura va en un lote.'); this.name = 'EsperaLote'; }
}

/** El estado que llega de fuera, o null si no tiene su forma. */
export function estadoValido(x: unknown): EstadoLote | null {
  const e = x as EstadoLote | null;
  const textos = (v: unknown) => Array.isArray(v) && v.every((t) => typeof t === 'string');
  return e && typeof e === 'object' && (e.lote === null || typeof e.lote === 'string') && textos(e.pedidas) && textos(e.lotes)
    && Array.isArray(e.hechas) && e.hechas.every((h) => typeof h?.clave === 'string') ? e : null;
}

/** Una pasada por la lectura con lo que se sabe hasta ahora. `faltan` se llena con lo que hay que mandar. */
export function preguntas(estado: EstadoLote, enElActo: (c: CuerpoIa) => Promise<RespuestaIa>) {
  const hechas = new Map(estado.hechas.map((h) => [h.clave, h]));
  const veces = new Map<string, number>();
  const faltan: { custom_id: string; params: CuerpoIa }[] = [];
  /** `que` distingue las preguntas de un mismo modelo; la segunda vez que se hace la misma es otra pregunta. */
  const preguntar = async (que: string, cuerpo: CuerpoIa): Promise<RespuestaIa> => {
    const base = `${cuerpo.model}_${que}`;
    const n = (veces.get(base) ?? 0) + 1;
    veces.set(base, n);
    const clave = `${base}_${n}`.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 64);
    const h = hechas.get(clave);
    if (!h) { faltan.push({ custom_id: clave, params: cuerpo }); throw new EsperaLote(); }
    if (h.raw !== undefined) return { raw: h.raw };
    if (h.error !== undefined) return { error: h.error, status: h.status ?? 0 };
    const r = await enElActo(cuerpo);
    if ('raw' in r) h.raw = r.raw; else { h.error = r.error; h.status = r.status; }
    return r;
  };
  return { preguntar, faltan };
}

/** Lo que ha traído un lote acabado (una línea JSON por pregunta, en cualquier orden), sumado al estado. */
export function recogido(estado: EstadoLote, jsonl: string): EstadoLote {
  const pedidas = new Set(estado.pedidas);
  const nuevas = new Map<string, Hecha>();
  for (const linea of jsonl.split('\n')) {
    if (!linea.trim()) continue;
    let x: { custom_id?: string; result?: { type?: string; message?: unknown } };
    try { x = JSON.parse(linea); } catch { continue; }
    if (!x.custom_id || !pedidas.has(x.custom_id)) continue;
    nuevas.set(x.custom_id, x.result?.type === 'succeeded' && x.result.message ? { clave: x.custom_id, raw: x.result.message } : { clave: x.custom_id });
  }
  // La que no viene en los resultados se trata como la que no se pudo hacer.
  return { ...estado, lote: null, pedidas: [], hechas: [...estado.hechas, ...estado.pedidas.map((c) => nuevas.get(c) ?? { clave: c })] };
}

export type Pedir = (url: string, init: { method: string; body?: string }) => Promise<Response>;
const LOTES = 'https://api.anthropic.com/v1/messages/batches';

/** ¿Ha acabado el lote que se espera? El estado con sus respuestas, o null si hay que seguir esperando. */
export async function recogerLote(pedir: Pedir, estado: EstadoLote): Promise<EstadoLote | null> {
  if (!estado.lote) return estado;
  const r = await pedir(`${LOTES}/${encodeURIComponent(estado.lote)}`, { method: 'GET' });
  if (r.status === 404) return recogido(estado, ''); // ya no está: se pide en el acto
  if (!r.ok) throw new Error(`lote ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const b = await r.json() as { processing_status?: string };
  if (b.processing_status !== 'ended') return null;
  const res = await pedir(`${LOTES}/${encodeURIComponent(estado.lote)}/results`, { method: 'GET' });
  if (!res.ok) throw new Error(`resultados del lote ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return recogido(estado, await res.text());
}

/** Manda lo que falta en un lote. */
export async function mandarLote(pedir: Pedir, estado: EstadoLote, faltan: { custom_id: string; params: CuerpoIa }[]): Promise<{ estado: EstadoLote } | { error: string; status: number }> {
  const r = await pedir(LOTES, { method: 'POST', body: JSON.stringify({ requests: faltan }) });
  if (!r.ok) return { error: (await r.text()).slice(0, 500), status: r.status };
  const { id } = await r.json() as { id: string };
  return { estado: { ...estado, lote: id, pedidas: faltan.map((f) => f.custom_id), lotes: [...estado.lotes, id] } };
}

/** Al acabar, los lotes se borran de Anthropic. Si no se puede, caducan solos a los 29 días. */
export async function borrarLotes(pedir: Pedir, estado: EstadoLote): Promise<void> {
  for (const id of estado.lotes) {
    try { const r = await pedir(`${LOTES}/${encodeURIComponent(id)}`, { method: 'DELETE' }); await r.body?.cancel(); } catch { /* caducará */ }
  }
}
