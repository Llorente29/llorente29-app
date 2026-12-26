// supabase/functions/_shared/cobro/pasadaFacturas.ts
//
// LAS FACTURAS DE LAS NOTAS, TODAS LA MISMA NOCHE (Julio, 25/12: sin tope por noche). Cada llamada hace unas pocas (PDF y envío) y, si
// quedan, pide la siguiente con lo que lleva la tanda; al acabar, un aviso INTERNO dice cuántas han salido y cuáles no, con su porqué.
// Las que en esta tanda han fallado o no han salido no se vuelven a intentar hasta la próxima lectura: así la tanda siempre acaba.

import { cuentaPuedeSalir } from "../puerta.ts";
import { rematarFacturasDeExtras } from "./facturaExtra.ts";
import { rematarFacturasDeRecibos, TOPE_POR_PASADA, type Herramientas } from "./facturaRecibo.ts";

// deno-lint-ignore no-explicit-any
type SupabaseClient = any;

/** Lo que lleva hecho la tanda, de llamada en llamada. */
export interface Tanda { n: number; apartadas: string[]; pdfs: number; enviadas: number; sinEnviar: string[]; fallos: string[]; /** Por qué ahora no sale ninguna; los PDF se siguen haciendo. */ corte: string | null }
export interface PasadaDeFacturas {
  tanda: Tanda;
  /** Hechas y sin mandar por estar el envío automático desconectado. */
  desconectado: number;
  /** Las que quedan para la llamada siguiente. */
  quedan: number;
  /** Sin mandar por el corte: salen en la lectura siguiente. */
  esperan: number;
  /** Hay que pedir otra llamada. */
  sigue: boolean;
}

/** Llamadas seguidas como mucho en una tanda (1.200 facturas): si se llega, algo va mal, se para y se dice. */
export const LLAMADAS_POR_TANDA = 400;
/** Pasado este tiempo, una llamada no empieza otra factura: contesta antes de los 150 segundos en que se cortaría. */
const TIEMPO_MS = 90_000;
/** Los porqués que se escriben en el aviso (se cuentan todos). */
const ESCRITOS = 40;

const lista = (x: unknown): string[] => (Array.isArray(x) ? x.map(String) : []);
const num = (x: unknown): number => (Number.isInteger(x) && (x as number) > 0 ? (x as number) : 0);
/** La tanda que llega en la llamada (o una nueva). */
export function leerTanda(x: unknown): Tanda {
  const t = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  return { n: num(t.n), apartadas: lista(t.apartadas), pdfs: num(t.pdfs), enviadas: num(t.enviadas), sinEnviar: lista(t.sinEnviar), fallos: lista(t.fallos), corte: typeof t.corte === 'string' && t.corte ? t.corte : null };
}

export async function pasadaDeFacturas(db: SupabaseClient, empresa: string, h: Omit<Herramientas, "notas">, envio: { notas: Herramientas["notas"]; extras: Herramientas["notas"] }, antes: Tanda, tope = TOPE_POR_PASADA): Promise<PasadaDeFacturas> {
  const saltar = new Set(antes.apartadas), hasta = Date.now() + TIEMPO_MS;
  const r = await rematarFacturasDeRecibos(db, empresa, { ...h, notas: envio.notas }, { tope, saltar, hasta, corte: antes.corte });
  const t: Tanda = { n: antes.n + 1, apartadas: [...antes.apartadas, ...r.apartadas], pdfs: antes.pdfs + r.pdfs, enviadas: antes.enviadas + r.enviadas,
    sinEnviar: [...antes.sinEnviar, ...r.sinEnviar], fallos: [...antes.fallos, ...r.fallos], corte: r.corte };
  let { desconectado, quedan, esperan } = r;
  // TE3c · Las de los trabajos extra, cuando ya no quedan de las del mes, con lo que sobra del tope. Lo suyo no tumba lo del mes.
  if (!quedan) {
    try {
      const x = await rematarFacturasDeExtras(db, empresa, { ...h, notas: envio.extras }, { tope: tope - r.hechas, saltar, hasta, corte: t.corte });
      t.apartadas.push(...x.apartadas); t.pdfs += x.pdfs; t.enviadas += x.enviadas; t.sinEnviar.push(...x.sinEnviar); t.fallos.push(...x.fallos);
      desconectado += x.desconectado; quedan = x.quedan; esperan += x.esperan; t.corte = x.corte ?? t.corte;
    } catch (e) { t.fallos.push(`Las facturas de los trabajos extra: ${e instanceof Error ? e.message : String(e)}`); }
  }
  // Un mismo fallo que se repite en cada llamada (no poder leer el botón) se dice una vez.
  t.fallos = [...new Set(t.fallos)];
  return { tanda: t, desconectado, quedan, esperan, sigue: quedan > 0 && t.n < LLAMADAS_POR_TANDA };
}

const escritos = (x: string[]) => [...x.slice(0, ESCRITOS).map((y) => `- ${y}`), ...(x.length > ESCRITOS ? [`… y ${x.length - ESCRITOS} más.`] : [])];
const cuantas = (n: number, una: string, varias: string) => `${n} ${n === 1 ? una : varias}`;

/** El aviso interno del final de la tanda, o null si no hay nada que contar (no se ha hecho ni intentado nada). */
export function parteDeFacturas(nombre: string, p: PasadaDeFacturas, parada: string | null = null): { asunto: string; mensaje: string; malo: boolean } | null {
  const t = p.tanda;
  const malo = parada !== null || t.corte !== null || p.quedan > 0 || t.fallos.length > 0 || t.sinEnviar.length > 0;
  if (!malo && !t.enviadas && !t.pdfs) return null;
  const l = [`Facturas enviadas a sus clientes: ${t.enviadas}.`];
  if (p.desconectado) l.push(`Hechas y sin enviar: ${p.desconectado}, porque el envío automático de esta empresa está desconectado. Se conecta en Ajustes › Ejercicio › «Envío de facturas a clientes».`);
  if (parada) l.push(`La tanda se ha parado: ${parada}.`);
  if (t.corte) l.push(`Se han quedado sin enviar: ${p.esperan}. ${t.corte} Se vuelve a intentar en la lectura siguiente.`);
  if (p.quedan) l.push(`Por hacer: ${cuantas(p.quedan, 'factura', 'facturas')}. Siguen en la lectura siguiente.`);
  if (t.sinEnviar.length) l.push('', `No han salido (${t.sinEnviar.length}):`, ...escritos(t.sinEnviar));
  if (t.fallos.length) l.push('', `Con un fallo (${t.fallos.length}):`, ...escritos(t.fallos));
  l.push('', 'Este aviso es interno: no lo recibe ningún cliente.');
  const asunto = `${nombre}: ${t.enviadas || !p.desconectado ? cuantas(t.enviadas, 'factura enviada', 'facturas enviadas') : cuantas(p.desconectado, 'factura hecha y sin enviar', 'facturas hechas y sin enviar')}${malo ? ' · hay algo que mirar' : ''}`;
  return { asunto, mensaje: l.join('\n'), malo };
}

async function huella(t: string): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Deja el aviso interno del final. Una cuenta de demostración no avisa. */
export async function avisarDeFacturas(db: SupabaseClient, empresa: string, p: PasadaDeFacturas, parada: string | null = null): Promise<void> {
  const { data: co } = await db.from("company").select("account_id, trade_name, legal_name").eq("id", empresa).maybeSingle();
  if (!co || !(await cuentaPuedeSalir(db, String(co.account_id)))) return;
  const x = parteDeFacturas(String(co.trade_name || co.legal_name || 'La empresa'), p, parada);
  if (!x) return;
  // Lo mismo que ya se dijo hoy (una factura que nunca puede salir, en cada lectura) no se repite; una tanda con envíos avisa siempre.
  const clave = p.tanda.enviadas ? new Date().toISOString().slice(0, 16) : (await huella(x.mensaje)).slice(0, 16);
  const { error } = await db.rpc("encolar_alerta", { p_kind: "facturas_notas_parte", p_subject: x.asunto, p_message: x.mensaje, p_debounce_kind: `facturas_notas_parte-${empresa}-${clave}`,
    p_debounce_window: "20 hours", p_account_id: null, p_location_id: null, p_brand_id: null, p_severity: x.malo ? "critico" : "aviso" });
  if (error) console.error(`[facturas de las notas] aviso: ${error.message}`);
}
