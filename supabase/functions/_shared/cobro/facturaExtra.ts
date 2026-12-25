// supabase/functions/_shared/cobro/facturaExtra.ts
//
// TE3c (21/12/2026) · El PDF y el envío de la factura de una NOTA EXTRA (trabajo «ahora, aparte»), igual que rematarFacturasDeRecibos hace con las del mes
// pero leyendo conta_extra_nota (nunca conta_recibo). Mismo PDF «Sumied» (pdfDeFacturaDeRecibo, con el periodo «Trabajo extra · <concepto>»), mismo botón
// de envío automático de la empresa (Ajustes › Ejercicio) y mismo camino de envío (conta_envio_factura_extra_empezar).
// Idempotente: lo ya hecho no se rehace.
// TE3e · También las pagadas por enlace: su PDF dice «Tarjeta» o «Bizum» (lo que diga el pago del enlace), nunca «Domiciliación SEPA».

import { leerFacturas, leerTodas, rematarLista, sinRematar, type Herramientas, type Opciones, type Rematadas } from "./facturaRecibo.ts";

// deno-lint-ignore no-explicit-any
type SupabaseClient = any;
type Fila = Record<string, unknown>;

async function leer(q: PromiseLike<{ data: unknown; error: { message: string } | null }>, que: string): Promise<Fila[]> {
  const { data, error } = await q;
  if (error) throw new Error(`No se ha podido leer ${que}: ${error.message}`);
  return (data ?? []) as Fila[];
}

/** Lo que `pdfDeFacturaDeRecibo` espera de «el recibo», sacado de una nota extra: sus líneas (con la base de cada una) y el periodo del trabajo. */
export function reciboDeNotaExtra(nota: Fila, metodoEnlace?: string | null): Fila {
  const lineas = (Array.isArray(nota.lineas) ? (nota.lineas as Fila[]) : []).map((l) => ({
    ...l, baseCent: Math.round(Number(l.cantidad ?? 1) * Number(l.precioCent ?? 0)),
  }));
  const dia = String(nota.confirmado_el ?? nota.cargo_el ?? new Date().toISOString().slice(0, 10));
  const concepto = String(lineas[0]?.concepto ?? "").trim();
  return {
    party_id: nota.party_id, mes: dia.slice(0, 7), factura: { lineas }, confirmado_el: nota.confirmado_el, mandato_gc_id: nota.mandato_gc_id, numero: nota.numero,
    periodo: concepto ? `Trabajo extra · ${concepto}` : "Trabajo extra",
    formaPago: nota.medio === "enlace" ? (metodoEnlace === "bizum" ? "Bizum" : "Tarjeta") : null,
  };
}

export async function rematarFacturasDeExtras(db: SupabaseClient, empresa: string, h: Herramientas, o: Opciones = {}): Promise<Rematadas> {
  const notas = await leerTodas((desde, hasta) => db.from("conta_extra_nota").select("id, party_id, medio, lineas, confirmado_el, cargo_el, mandato_gc_id, invoice_id, numero")
    .eq("company_id", empresa).not("invoice_id", "is", null).order("id").range(desde, hasta), "las notas extra facturadas");
  if (!notas.length) return sinRematar();
  const porEnlace = notas.filter((x) => x.medio === "enlace").map((x) => String(x.id));
  const pagos: Fila[] = [];
  for (let i = 0; i < porEnlace.length; i += 100) {
    pagos.push(...await leer(db.from("conta_enlace_pago").select("extra_nota_id, metodo").eq("status", "pagado").in("extra_nota_id", porEnlace.slice(i, i + 100)), "con qué se pagó cada enlace"));
  }
  const por = new Map(notas.map((x) => [String(x.invoice_id), x]));
  const facturas = await leerFacturas(db, [...por.keys()]);
  return await rematarLista(db, empresa, h, facturas.map((factura) => {
    const nota = por.get(String(factura.id))!;
    return { factura, recibo: reciboDeNotaExtra(nota, pagos.find((p) => String(p.extra_nota_id) === String(nota.id))?.metodo as string | undefined), nota: `nota extra ${nota.numero}` };
  }), o);
}
