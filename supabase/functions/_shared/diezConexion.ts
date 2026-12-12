// supabase/functions/_shared/diezConexion.ts
//
// F3e (12/12) · La conexión con la facturación de ERP10 (DiezREC) de una sociedad: las claves de la cuenta (conector
// «diezrec», alcance cuenta, en el Vault) y el código de empresa de la sociedad (alcance empresa). Antes vivía dentro de
// conta-cegid-leer; ahora la usan también los clientes de cada noche (conta-cegid-clientes-noche). Solo lee la base.

import { ClienteDiezRec } from "./diezRec.ts";

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Srv = any;
type Fila = Record<string, unknown>;

/** Las claves de la cuenta y el código de empresa de la sociedad, del conector «diezrec». */
export async function conexion(srv: Srv, accountId: string, companyId: string): Promise<{ cliente: ClienteDiezRec; empresa: string } | { error: string; status: number }> {
  const { data: filas, error } = await srv.from("account_connector").select("id, scope, company_id, external_account_id, connector!inner(code)")
    .eq("account_id", accountId).eq("connector.code", "diezrec").in("scope", ["account", "company"]);
  if (error) return { error: `no se ha podido leer la conexión con Cegid: ${error.message}`, status: 500 };
  const xs = (filas ?? []) as Fila[];
  const cuenta = xs.find((x) => x.scope === "account");
  const soc = xs.find((x) => x.scope === "company" && x.company_id === companyId);
  if (!cuenta) return { error: "Esta cuenta no está conectada con la facturación de Cegid: pon las claves en Ajustes › Facturación de Cegid.", status: 404 };
  const empresa = String(soc?.external_account_id ?? "").trim();
  if (!empresa) return { error: "Falta el código de empresa de esta sociedad en Cegid: ponlo en Ajustes › Facturación de Cegid.", status: 409 };
  const { data: s, error: e2 } = await srv.rpc("connector_secret_read", { p_account_connector_id: cuenta.id });
  const sec = ((s as { secrets?: Record<string, string> } | null)?.secrets ?? {}) as Record<string, string>;
  if (e2 || !sec.client_id || !sec.client_secret || !sec.username || !sec.password) {
    return { error: "Faltan las claves de la facturación de Cegid: escríbelas en Ajustes › Facturación de Cegid.", status: 409 };
  }
  const cliente = new ClienteDiezRec({ claves: { client_id: sec.client_id, client_secret: sec.client_secret, username: sec.username, password: sec.password }, empresa,
    fetch: (url, init) => fetch(url, init) });
  return { cliente, empresa };
}

