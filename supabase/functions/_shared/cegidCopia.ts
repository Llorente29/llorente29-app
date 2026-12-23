// supabase/functions/_shared/cegidCopia.ts
//
// CN5c (22/12) · Pone al día la copia de las facturas de la facturación de Cegid (DiezREC) de una sociedad, conta_cegid_factura: de cada serie de
// los años que se piden, solo las que faltan. De Cegid SOLO SE LEE. Cada página se guarda al leerla: si se acaba el tiempo o Cegid falla, lo
// leído se queda y la vez siguiente sigue desde ahí. No borra nada de la copia. Lo usa conta-erp10-cuadre-sociedad.

import { conexion } from "./diezConexion.ts";
import { esUltima, facturaCegid, rutaFacturasDesde } from "./diezRec.ts";
import { leidoHasta, type FacturaDeCegid } from "./erp10CuadreSaltos.ts";

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Srv = any;
type Fila = Record<string, unknown>;

/** «al_dia», «sin_conexion» (la sociedad no factura con Cegid) o por qué no se ha podido (una frase sin datos de nadie). */
export type EstadoCopia = { estado: "al_dia" | "sin_conexion"; nuevas: number } | { estado: "fallo"; motivo: string; nuevas: number };

export async function ponerCopiaAlDia(srv: Srv, accountId: string, companyId: string, ejercicios: readonly number[], copia: readonly FacturaDeCegid[], hasta: number): Promise<EstadoCopia> {
  let nuevas = 0;
  const fallo = (motivo: string): EstadoCopia => ({ estado: "fallo", motivo, nuevas });
  try {
    const c = await conexion(srv, accountId, companyId);
    // Una sociedad sin nada copiado y sin conexión no factura con Cegid. Si tiene copia, la conexión se ha perdido, y se dice.
    if ("error" in c) return c.status === 500 || copia.length ? fallo("no tiene conexión") : { estado: "sin_conexion", nuevas };
    const series = [...new Set((await c.cliente.pagina("series", 0)).filas.map((x) => String(x.codigo ?? "").trim()).filter((x) => /^[0-9A-Za-z]{1,5}$/.test(x)))];
    for (const ejercicio of ejercicios) {
      for (const serie of series) {
        let desde = leidoHasta(copia, ejercicio, serie);
        for (;;) {
          if (Date.now() >= hasta) return fallo("no ha dado tiempo a leerla entera");
          const r = await c.cliente.get(rutaFacturasDesde(ejercicio, serie, desde));
          if (r.status === 204) break;
          if (r.status !== 200) return fallo(`contesta ${r.status}`);
          const j = (r.json ?? {}) as Fila;
          const filas = Array.isArray(j.datos) ? (j.datos as Fila[]) : [];
          const fs = filas.map(facturaCegid);
          // Si no ha hecho caso del filtro, no se guarda nada: no sería lo que se ha pedido.
          if (fs.some((f) => !f || f.ejercicio !== ejercicio || f.serie.trim() !== serie || f.codigo <= desde)) return fallo("ha contestado otra cosa de lo que se le pide");
          if (!fs.length) break;
          const { error } = await srv.from("conta_cegid_factura").upsert(fs.map((f) => ({ company_id: companyId, account_id: accountId, leido_at: new Date().toISOString(), ...f })));
          if (error) return fallo("no se ha podido guardar lo leído");
          nuevas += fs.length;
          desde = Math.max(...fs.map((f) => f!.codigo));
          if (esUltima(0, filas.length, null)) break;
        }
      }
    }
    return { estado: "al_dia", nuevas };
  } catch (e) {
    const st = (e as { status?: number | null }).status;
    return fallo(st ? `contesta ${st}` : "no contesta");
  }
}
