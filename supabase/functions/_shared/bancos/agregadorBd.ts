// supabase/functions/_shared/bancos/agregadorBd.ts
//
// CNX1 · LO QUE COMPARTEN LAS DOS FUNCIONES DEL BANCO (open-banking.io): la de
// cada noche (conta-banco-agregador) y la que usa una persona desde Bancos
// (conta-banco-conectar). Lo que se lee y escribe en la base, con la clave de
// servicio, y de dónde sale la credencial de cada conexión: del Vault si la
// empresa subió su fichero, y si no, del secreto de las funciones de siempre.

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import type { BaseAgregador, ExtractoConSaldos } from "../bancoAgregador.ts";

/** El día de Madrid de un instante, AAAA-MM-DD. */
export const diaMadrid = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

export function baseDe(srv: SupabaseClient): BaseAgregador & { saldosDeExtractos(treasuryId: string): Promise<ExtractoConSaldos[]> } {
  const fallo = (que: string, e: { message: string }) => new Error(`${que}: ${e.message}`);
  return {
    // B·Tarjetas (06/12) · Los bancos y las tarjetas. Con «*»: card_last4 llega con la tanda, y la función va antes.
    async bancos(accountId, companyId) {
      const { data, error } = await srv.from("treasury_account").select("*")
        .eq("account_id", accountId).eq("company_id", companyId).in("kind", ["bank", "card"]).eq("is_active", true);
      if (error) throw fallo("No se han podido leer los bancos", error);
      return ((data ?? []) as Record<string, unknown>[]).map((t) => ({ id: String(t.id), nombre: String(t.name), iban: t.iban ? String(t.iban) : null,
        tipo: t.kind === "card" ? "card" as const : "bank" as const, ultimos4: t.card_last4 ? String(t.card_last4) : null }));
    },
    // B·Tarjetas · Lo ya emparejado de esta empresa con este proveedor (bank_aggregator_link lo guarda con «_»).
    async enlazadas(companyId, proveedor) {
      const { data, error } = await srv.from("bank_aggregator_link").select("external_account_id, treasury_account_id")
        .eq("company_id", companyId).eq("provider", proveedor.replace(/-/g, "_"));
      if (error) throw fallo("No se han podido leer las cuentas ya conectadas", error);
      return Object.fromEntries(((data ?? []) as { external_account_id: string; treasury_account_id: string }[])
        .map((l) => [String(l.external_account_id), String(l.treasury_account_id)]));
    },
    async extractos(treasuryId) {
      const { data, error } = await srv.from("bank_statement").select("source, period_from, period_to").eq("treasury_account_id", treasuryId);
      if (error) throw fallo("No se han podido leer los extractos", error);
      return (data ?? []).map((e) => ({ fuente: String(e.source), desde: String(e.period_from), hasta: String(e.period_to) }));
    },
    async saldosDeExtractos(treasuryId) {
      const { data, error } = await srv.from("bank_statement").select("period_from, period_to, opening_balance, closing_balance").eq("treasury_account_id", treasuryId);
      if (error) throw fallo("No se han podido leer los saldos de los extractos", error);
      const cent = (x: unknown) => x === null || x === undefined ? null : Math.round(Number(x) * 100);
      return (data ?? []).map((e) => ({ desde: String(e.period_from), hasta: String(e.period_to), inicialCent: cent(e.opening_balance), finalCent: cent(e.closing_balance) }));
    },
    async importar(args) {
      const { data, error } = await srv.rpc("bank_importar", args);
      if (error) throw fallo("La base no lo ha dejado entrar", error);
      return (data ?? {}) as Record<string, unknown>;
    },
    async apuntar(args) {
      const { error } = await srv.rpc("bank_agregador_apuntar", args);
      if (error) throw fallo("No se ha podido apuntar cómo ha ido", error);
    },
    // Cola 1b · Lo que ya está en Folvy de los días que se releen (para no duplicar).
    async movimientosEnFolvy(treasuryId, desde, hasta) {
      const { data, error } = await srv.from("bank_movement").select("op_date, amount, reference_2")
        .eq("treasury_account_id", treasuryId).gte("op_date", desde).lte("op_date", hasta).limit(5000);
      if (error) throw fallo("No se ha podido mirar lo que ya estaba", error);
      return ((data ?? []) as { op_date: string; amount: number | string; reference_2: string | null }[])
        .map((m) => ({ fecha: String(m.op_date), importeCent: Math.round(Number(m.amount) * 100), ref2: m.reference_2 ?? null }));
    },
    // Cola 1b · El registro de cada lectura (pendientes y lo que llegó tarde). Sin la tabla (antes de la tanda), no para.
    async registrar(args) {
      const { error } = await srv.rpc("bank_agregador_lectura_apuntar", args);
      if (error && !/bank_agregador_lectura_apuntar|schema cache|does not exist/i.test(error.message)) throw fallo("No se ha podido apuntar la lectura", error);
    },
  };
}

export interface Conexion { id: string; account_id: string; company_id: string; provider: string; bank_name: string; secret_name: string | null; renew_url: string | null
  /** B·QBO (06/12) · El primer día que se lee (QBO: 2026-12-01). Puede no venir: la función se despliega antes que la columna. */
  read_from?: string | null
  /** CNX1 · El secreto del Vault con el fichero que subió la empresa. Manda sobre secret_name. */
  credencial_ref?: string | null }

/** CNX1 · El credentials.json de una conexión. Nunca se registra ni se enseña. */
export async function credencialDe(srv: SupabaseClient, c: Conexion): Promise<string> {
  if (c.credencial_ref) {
    const { data, error } = await srv.rpc("bank_agregador_credencial", { p_conexion: c.id });
    if (error) throw new Error(`No se ha podido leer la credencial del banco: ${error.message}`);
    if (typeof data !== "string" || !data) throw new Error("Falta la credencial del banco de esta empresa: hay que volver a conectarlo en Bancos.");
    return data;
  }
  const deSiempre = c.secret_name ? Deno.env.get(c.secret_name) : undefined;
  if (!deSiempre) throw new Error(`Falta el secreto ${c.secret_name ?? "del banco"} en las funciones de Supabase: sin él no se puede abrir la conexión.`);
  return deSiempre;
}
