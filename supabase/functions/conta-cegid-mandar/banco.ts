// supabase/functions/conta-cegid-mandar/banco.ts
//
// Q10 · respuesta 7 (27/11) · Lo cobrado por el banco y con tarjeta de un mes, como lo necesita el plan de
// _shared/cegidBanco.ts: cada cobro con sus recibos de GoCardless, el código de Cegid de su ficha (leído de la ficha,
// conta_cobro_cliente.codigo_cliente, como siempre) y la decisión de Julio. Y, de Cegid, solo leyendo, en qué meses
// tiene factura cada cliente (para la regla 1). Lo usan «banco_leer» y «mandar_banco».

import { type CobroBanco } from "../_shared/cegidBanco.ts";
import { type ClienteDiezRec, FalloDiezRec, rutaFacturasCliente } from "../_shared/diezRec.ts";
// F3b-1 · cargarBanco vive en _shared/f3/cargarBanco.ts (la usa también conta-f3-apuntar); aquí se reexporta.
export { cargarBanco } from "../_shared/f3/cargarBanco.ts";

type Fila = Record<string, unknown>;

/**
 * Regla 1: los meses (AAAA-MM) en que cada cliente tiene factura en Cegid, leídos ahora de Cegid (solo GET), para los
 * clientes y ejercicios que lo necesitan (los de los recibos que paga el banco).
 */
export async function mesesFacturados(api: ClienteDiezRec, cobros: readonly CobroBanco[]): Promise<Record<string, string[]>> {
  const pedir = new Map<number, Set<number>>();
  for (const c of cobros) {
    if (c.tipo !== "banco" || c.codigo == null || !c.recibos.length || c.decision) continue;
    const anos = pedir.get(c.codigo) ?? new Set<number>();
    for (const r of c.recibos) anos.add(Number(r.fecha.slice(0, 4)));
    pedir.set(c.codigo, anos);
  }
  const r: Record<string, string[]> = {};
  for (const [cliente, anos] of pedir) {
    const meses = new Set<string>();
    for (const ano of anos) {
      for (let pagina = 0; pagina < 20; pagina++) {
        const x = await api.get(rutaFacturasCliente(ano, cliente, pagina));
        if (x.status === 204) break;
        if (x.status !== 200) throw new FalloDiezRec(`Cegid contesta ${x.status} al leer las facturas del cliente ${cliente}`, x.status);
        const filas = Array.isArray((x.json as Fila | null)?.datos) ? ((x.json as Fila).datos as Fila[]) : [];
        for (const f of filas) {
          if (Number(f.cliente) !== cliente) continue;
          const d = String(f.fecha ?? "");
          if (/^\d{8}$/.test(d)) meses.add(`${d.slice(0, 4)}-${d.slice(4, 6)}`);
        }
        if (filas.length < 200) break;
      }
    }
    r[String(cliente)] = [...meses].sort();
  }
  return r;
}
