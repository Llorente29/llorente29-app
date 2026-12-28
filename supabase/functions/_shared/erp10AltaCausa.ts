// supabase/functions/_shared/erp10AltaCausa.ts
//
// ALT7c2 (19/12) · `causaDe`: de lo que contestó hacerAlta (o del error que lanzó) a UNA causa del catálogo cerrado de ALT7_especificacion.md §6.
// Función PURA (sin red ni base). NUNCA devuelve el texto del error: el `texto` es una frase fija en palabras, sin nombres, NIF ni importes.
// El catálogo es el mismo que valida la base (conta_alta_bloque_item_causa_ck y _conta_alta_bloque_clase).

import type { SalidaAlta, NombrePaso, PasoHecho } from "./erp10AltaHacer.ts";

export type Veredicto =
  | { tipo: "ok" }
  | { tipo: "fallo"; causa: string; texto: string; pasajero: boolean }
  | { tipo: "saltado"; causa: string; texto: string };

const fallo = (causa: string, texto: string, pasajero = false): Veredicto => ({ tipo: "fallo", causa, texto, pasajero });
const saltado = (causa: string, texto: string): Veredicto => ({ tipo: "saltado", causa, texto });

/**
 * Una causa de HTTP de ERP10: 429 y 5xx, pasajeros; 404, el código no existe; 401 y 403, las claves. LOTE22 (22/12) · El 400, pasajero: el
 * 1180 dio 400 en el lote y abrió bien antes y después (es la base de ERP10 que a ratos no abre, no que falte el código).
 */
function deHttp(h: number): Veredicto {
  if (h === 400) return fallo("erp10_5xx", "ERP10 no abrió ese código (un 400 de los que da a ratos).", true);
  if (h === 429 || h >= 500) return fallo("erp10_5xx", "ERP10 contestó con un error de su lado o pidió esperar.", true);
  if (h === 401 || h === 403) return fallo("erp10_claves", "ERP10 no admite las claves del despacho.");
  return fallo("erp10_no_existe", "ERP10 no encuentra ese código o ese dato.");
}

/** Los frenos de la propuesta (ALT1), por su principio de frase. Lo que necesita una persona se salta; lo demás cuenta para el freno. */
export function causaDeFreno(freno: string): Veredicto {
  const f = freno.trim();
  if (/^Ya está:/.test(f)) return saltado("ya_en_sumied", "Ese código ya tiene empresa en Sumied: hazlo a mano en «Dar de alta desde ERP10».");
  if (/^El NIF ya está en una empresa/.test(f)) return saltado("nif_en_cuenta", "El NIF ya está en una empresa de la cuenta: atarla se hace a mano en «Dar de alta desde ERP10».");
  if (/^Está en módulos/.test(f)) return saltado("modulos", "Está en módulos en ERP10 y el lote la pedía en directa: vuelve a leerla y a ponerla en un lote.");
  const tabla: [RegExp, string][] = [
    [/tipo de contabilidad que Sumied no conoce/, "propuesta_tipo_contabilidad"],
    [/no da el CIF/, "propuesta_sin_cif"],
    [/no da el nombre/, "propuesta_sin_nombre"],
    [/NIF de la lista del despacho/, "propuesta_nif_distinto"],
    [/no trae ninguna actividad/, "propuesta_sin_actividad"],
    [/tipo de actividad que Sumied no conoce/, "propuesta_tipo_actividad"],
    [/^La actividad \d+:/, "propuesta_iae"],
  ];
  const causa = tabla.find(([r]) => r.test(f))?.[1] ?? "propuesta_otro";
  return fallo(causa, "ERP10 da una ficha que Sumied no puede dar de alta sola (mira el motivo en «Dar de alta desde ERP10»).");
}

/**
 * LOTE22 · «Las claves no valen» para UN código, cuando con las mismas claves otro código del despacho sí abre: no son las claves (una causa
 * que frena el lote entero), es ERP10 que ha rechazado ese código en ese momento. Pasajero: se reintenta y, si sigue, falla solo ese ítem.
 */
export function siLasClavesValen(v: Veredicto, otroAbre: "abre" | "no" | "no_se_sabe"): Veredicto {
  if (v.tipo !== "fallo" || v.causa !== "erp10_claves" || otroAbre === "no") return v;
  if (otroAbre === "no_se_sabe") return fallo("erp10_5xx", "ERP10 rechazó ese código y no dio tiempo a comprobar si las claves del despacho valen.", true);
  return fallo("erp10_5xx", "ERP10 rechazó ese código, aunque las claves del despacho valen (otro código sí abre).", true);
}

const PASOS_TRAER: NombrePaso[] = ["recibidas", "ingresos", "bienes"];
const NOMBRE_PASO: Record<string, string> = { recibidas: "las recibidas y los otros gastos", ingresos: "las emitidas y los otros ingresos", bienes: "los bienes de inversión" };

/** SQLSTATE de un paso que se reintenta (tiempo agotado, bloqueo, caída momentánea). */
const SQLSTATE_PASAJERO = new Set(["57014", "55p03", "40001", "40p01", "08006", "08000", "53300"]);
const sqlstateLimpio = (s: unknown): string => (typeof s === "string" && /^[0-9a-zA-Z]{5}$/.test(s) ? s.toLowerCase() : "00000");

/** De un paso de traer (recibidas, ingresos o bienes) que falló. */
function deUnPasoDeTraer(p: NombrePaso, x: PasoHecho): Veredicto {
  if (x.http) { const v = deHttp(x.http); if (v.tipo === "fallo") return v; }
  const st = sqlstateLimpio(x.sqlstate);
  const pasajero = SQLSTATE_PASAJERO.has(st) || x.sqlstate === "503";
  return fallo(`traer_${p}_${st}`, `No se han podido traer ${NOMBRE_PASO[p]}; la empresa sigue en prueba.`, pasajero);
}

/** De un error lanzado (ERP10 que no contesta, claves, red). */
export function causaDeError(e: unknown): Veredicto {
  const o = (e ?? {}) as { name?: string; status?: number; http?: number; sqlstate?: string; code?: string; message?: string };
  if (o.name === "FrenoErp10") {
    if (/Faltan las claves|claves/i.test(o.message ?? "")) return fallo("erp10_claves", "Faltan o no valen las claves de ERP10 del despacho.");
    if (/sin empresa|no existe|código/i.test(o.message ?? "")) return fallo("erp10_no_existe", "ERP10 no encuentra ese código.");
    return fallo("erp10_claves", "ERP10 no deja seguir (claves o conexión).");
  }
  const h = o.status ?? o.http;
  if (typeof h === "number" && h >= 100) return deHttp(h);
  if (o.sqlstate || (o.code && /^[0-9a-zA-Z]{5}$/.test(o.code))) {
    const st = sqlstateLimpio(o.sqlstate ?? o.code);
    if (st === "08006" || st === "08000" || st === "53300") return fallo("base_caida", "La base de datos no contesta.");
    return fallo(`alta_${st}`, "La base de datos rechazó el alta.", SQLSTATE_PASAJERO.has(st));
  }
  // Red o tiempo: ERP10 que tarda (pasajero). Cualquier otra cosa es un fallo nuestro, no de ERP10: no se disfraza de ERP10 (el detalle va al registro sin datos).
  if (o.name === "TypeError" || o.name === "AbortError" || /fetch|network|timeout|timed out|abort|ECONN|ETIMEDOUT/i.test(o.message ?? "")) {
    return fallo("erp10_tarde", "ERP10 tardó más de lo permitido o no contestó.", true);
  }
  return fallo("alta_00000", "Fallo inesperado del servidor al dar de alta (mira el registro de la función).");
}

/**
 * Lo que contestó hacerAlta → un veredicto. `ok` solo si NO falló ningún paso. Un paso que ya estaba hecho (ctx.pasos) cuenta como hecho.
 * `salida.resultado.pasos` trae los cuatro pasos.
 */
export function causaDe(s: SalidaAlta): Veredicto {
  const r = s.resultado;
  const b = s.body as { error?: unknown; frenos?: unknown; pideTerritorio?: unknown; freno?: unknown };
  const error = typeof b.error === "string" ? b.error : "";

  // Antes del alta: lo que dice el servidor con su estado.
  if (!r.pasos.alta.ok) {
    if (s.status === 504) return fallo("erp10_tarde", "ERP10 tardó más del tope en dar las facturas; no se ha cambiado nada.", true);
    if (b.pideTerritorio === true) return saltado("territorio", typeof b.error === "string" && b.error ? b.error : "Hay que elegir el territorio a mano.");
    if (/^ERP10 no la lleva en módulos/.test(error)) return saltado("cambio_desde_ok", "ERP10 ya no la lleva en módulos: vuelve a leerla y a ponerla en un lote.");
    if (/^Está en directa normal/.test(error)) return saltado("cambio_desde_ok", "Está en directa normal en ERP10 y el lote la pedía en simplificada: vuelve a leerla y a ponerla en un lote.");
    if (/Más de 600\.000/.test(error)) return saltado("modalidad_600k", "Más de 600.000 € el año anterior: la modalidad es la normal; elígela a mano.");
    if (Array.isArray(b.frenos) && b.frenos.length) {
      const vs = (b.frenos as unknown[]).map((x) => causaDeFreno(String(x)));
      return vs.find((v) => v.tipo === "saltado") ?? vs[0];
    }
    if (r.pasos.alta.sqlstate === "42501") return fallo("ok_sin_permiso", "Quien dio el OK ya no es administrador del despacho.");
    if (b.freno === 1) return saltado("ya_en_sumied", "Ese código ya tiene empresa en Sumied: hazlo a mano en «Dar de alta desde ERP10».");
    if (b.freno === 2) return saltado("nif_en_cuenta", "El NIF ya está en una empresa de la cuenta: atarla se hace a mano en «Dar de alta desde ERP10».");
    if (r.pasos.alta.sqlstate) {
      const st = sqlstateLimpio(r.pasos.alta.sqlstate);
      return fallo(`alta_${st}`, "La base de datos rechazó el alta.", SQLSTATE_PASAJERO.has(st));
    }
    if (s.status === 502 && /filas repetidas/.test(error)) return fallo("erp10_repetidas", "ERP10 dio filas repetidas al paginar; no se ha traído nada.");
    if (s.status === 502) {
      const m = /^ERP10 contesta (\d{3})/.exec(error);
      if (m) return deHttp(Number(m[1]));
      return fallo("erp10_5xx", "ERP10 contestó con un error.", true);
    }
    if (s.status >= 500) return fallo("base_caida", "No se ha podido leer la base de datos.");
    return fallo("alta_00000", "No se ha podido dar de alta.");
  }
  // El alta está hecha: ¿algún paso de traer ha fallado?
  // COM1 · Primero, los que se han cortado (algunos se repiten solos); después, el que se hizo pero dejó compras fuera.
  for (const p of PASOS_TRAER) {
    const x = r.pasos[p];
    if (!x.ok && !x.no_entran) return deUnPasoDeTraer(p, x);
  }
  // COM1 · Se trajo, pero hay compras que no han entrado: no es un corte, y repetir da lo mismo. Hay que mirarlo.
  for (const p of PASOS_TRAER) {
    const x = r.pasos[p];
    if (!x.ok) return fallo(`traer_${p}_fuera`, `ERP10 tiene ${x.no_entran} ${x.no_entran === 1 ? "compra u otro gasto que no ha entrado" : "compras u otros gastos que no han entrado"} en Sumied: el alta no está completa.`);
  }
  return { tipo: "ok" };
}
