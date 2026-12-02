// supabase/functions/conta-cegid-mandar/retirar.ts
//
// R23 · respuesta 2 (Julio, 29/11) · Noviembre lo emite Sumied, con vuelta atrás.
//   · «retirar»: borra de Cegid las líneas del mes que mandó Sumied. Antes las lee todas: si alguna ya está facturada en
//     Cegid, no se retira ninguna. Después lee de Cegid las incidencias del mes y comprueba que no queda ninguna de las
//     retiradas. Cada línea sigue «mandada» (la misma fila: la revisión de QBO del R22 se construye igual), con retirada_at
//     y el número que tenía en Cegid. El mes queda en conta_factura_sumied_mes con cuántas líneas y cuántos céntimos.
//   · «volver_a_mandar»: solo mientras Sumied no haya emitido ninguna factura del mes. Comprueba que lo retirado es
//     exactamente lo que se retiró (líneas y céntimos) y lo manda otra vez, fila a fila, con el mismo cuerpo que la primera
//     vez (cuerpoIncidencia). Cada fila recupera su número nuevo en Cegid y deja de estar retirada.
// Lo decide el servidor con lo que hay en la base y en Cegid en ese momento; la pantalla solo lo pide.

import { ClienteDiezRec } from "../_shared/diezRec.ts";
import { conceptoDeCodigo, cuerpoIncidencia, retencionDeLinea, tablaDeEmpresa } from "../_shared/cegidMandar.ts";
import { corsHeaders } from "../_shared/cors.ts";

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Srv = any;
type Fila = Record<string, unknown>;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const eur = (c: number) => `${new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(c / 100)} €`;
const cent = (n: unknown) => Math.round(Number(n) * 100);

export interface Contexto { srv: Srv; sb: Srv; api: ClienteDiezRec; companyId: string; accountId: string; mes: string; quien: string }

/** Las líneas del mes de esta empresa en conta_cegid_incidencia, mandadas, retiradas o no. Por páginas: nunca a medias. */
async function mandadas(c: Contexto, retiradas: boolean): Promise<Fila[]> {
  const filas: Fila[] = [];
  for (let i = 0; ; i += 1000) {
    let q = c.srv.from("conta_cegid_incidencia").select("id, gc_cobro_id, cliente, incidencia, concepto, serie, texto, base, total, retirada_incidencia")
      .eq("company_id", c.companyId).eq("mes", c.mes).eq("estado", "mandada");
    q = retiradas ? q.not("retirada_at", "is", null) : q.is("retirada_at", null);
    const { data, error } = await q.order("id").range(i, i + 999);
    if (error) throw new Error(`no se ha podido leer lo mandado a Cegid de ${c.mes}: ${error.message}`);
    filas.push(...((data ?? []) as Fila[]));
    if ((data ?? []).length < 1000) break;
  }
  return filas;
}

/** Las incidencias de este mes que hay en Cegid ahora, como «cliente/incidencia». */
async function enCegid(c: Contexto): Promise<Set<string>> {
  const [ano, m] = c.mes.split("-").map(Number);
  const claves = new Set<string>();
  for (let p = 0; p < 100; p++) {
    const r = await c.api.pagina("incidencias", p, ano, m);
    for (const x of r.filas) claves.add(`${x.cliente}/${x.incidencia}`);
    if (r.ultima) break;
  }
  return claves;
}

export async function retirarOVolver(accion: "retirar" | "volver_a_mandar", c: Contexto): Promise<Response> {
  const { data: aj, error: e0 } = await c.srv.from("conta_gestoria_ajustes").select("factura_sumied_desde").eq("company_id", c.companyId).maybeSingle();
  if (e0) return json({ error: `no se ha podido leer si factura Sumied: ${e0.message}` }, 500);
  const { data: mesFila, error: e1 } = await c.srv.from("conta_factura_sumied_mes").select("*").eq("company_id", c.companyId).eq("mes", c.mes).maybeSingle();
  if (e1) return json({ error: `no se ha podido leer el mes: ${e1.message}` }, 500);
  if (mesFila?.emitida_at) return json({ error: `Sumied ya ha emitido facturas de ${c.mes}: ya no se puede ${accion === "retirar" ? "retirar" : "volver a mandar"} nada de Cegid.` }, 409);

  if (accion === "retirar") {
    if (!aj?.factura_sumied_desde) return json({ error: "Esta empresa no factura con Sumied: enciende «Facturar con Sumied» en Ajustes › Ejercicio antes de retirar nada de Cegid." }, 409);
    const filas = await mandadas(c, false);
    if (!filas.length) return json({ error: `No hay nada de ${c.mes} en Cegid que retirar.` }, 409);
    // Primero se leen todas: si alguna ya está facturada en Cegid, no se retira ninguna.
    const facturadas: string[] = [];
    for (const f of filas) {
      const inc = await c.api.leerIncidencia(Number(f.cliente), Number(f.incidencia));
      if (inc && inc.estaFacturado === true) facturadas.push(`${f.cliente}/${f.incidencia}`);
    }
    if (facturadas.length) {
      return json({ error: `No se retira nada: ${facturadas.length} ${facturadas.length === 1 ? "línea ya está facturada" : "líneas ya están facturadas"} en Cegid (${facturadas.slice(0, 5).join(", ")}${facturadas.length > 5 ? "…" : ""}). Míralo en Cegid.` }, 409);
    }
    let hechas = 0, retiradoCent = 0;
    for (const f of filas) {
      try {
        await c.api.borrarIncidencia(Number(f.cliente), Number(f.incidencia));
      } catch (e) {
        // Ya no estaba (borrada a mano): se da por retirada; la comprobación de después lo confirma.
        const inc = await c.api.leerIncidencia(Number(f.cliente), Number(f.incidencia)).catch(() => null);
        if (inc) return json({ error: `Retiradas ${hechas} de ${filas.length}; paró en la ${f.cliente}/${f.incidencia}: ${e instanceof Error ? e.message : String(e)}. Vuelve a pulsar: sigue donde se quedó.`, hechas }, 502);
      }
      const { error } = await c.srv.from("conta_cegid_incidencia").update({ retirada_at: new Date().toISOString(), retirada_por: c.quien, retirada_incidencia: f.incidencia }).eq("id", f.id);
      if (error) return json({ error: `Retiradas ${hechas} de ${filas.length}; no se ha podido apuntar la ${f.cliente}/${f.incidencia}: ${error.message}`, hechas }, 500);
      hechas++; retiradoCent += cent(f.total);
    }
    // Todas las retiradas del mes (también las de una vez anterior que paró a medias).
    const todas = await mandadas(c, true);
    const quedan = await enCegid(c);
    const siguen = todas.filter((f) => quedan.has(`${f.cliente}/${f.retirada_incidencia}`));
    const totalCent = todas.reduce((s, f) => s + cent(f.total), 0);
    const { error: e2 } = await c.srv.from("conta_factura_sumied_mes").upsert({
      company_id: c.companyId, account_id: c.accountId, mes: c.mes, retirada_at: new Date().toISOString(), retirada_por: c.quien,
      retiradas: todas.length, retirado_cent: totalCent, quedan_en_cegid: siguen.length,
    }, { onConflict: "company_id,mes" });
    if (e2) return json({ error: `Retiradas ${todas.length} líneas, pero no se ha podido apuntar el mes: ${e2.message}` }, 500);
    if (siguen.length) {
      return json({ error: `Retiradas ${todas.length} líneas, pero en Cegid siguen ${siguen.length} (${siguen.slice(0, 5).map((f) => `${f.cliente}/${f.retirada_incidencia}`).join(", ")}). No se emite hasta que no quede ninguna.`, quedan: siguen.length }, 409);
    }
    return json({ ok: true, retiradas: todas.length, retirado_cent: totalCent,
      frase: `Retiradas de Cegid las ${todas.length} líneas de ${c.mes} (${eur(totalCent)}). Comprobado en Cegid: no queda ninguna. La lista de QBO sigue igual.` });
  }

  // volver_a_mandar
  const { data: puede, error: e3 } = await c.sb.rpc("conta_factura_sumied_puede_volver", { p_company: c.companyId, p_mes: c.mes });
  if (e3) return json({ error: `no se ha podido comprobar si se puede volver a Cegid: ${e3.message}` }, 500);
  if (!(puede as Fila | null)?.puede) return json({ error: String((puede as Fila | null)?.porque ?? "No se puede volver a mandar.") }, 409);
  const filas = await mandadas(c, true);
  const totalCent = filas.reduce((s, f) => s + cent(f.total), 0);
  // Lo que queda por volver a mandar, contra lo que se retiró: las de una vuelta anterior que paró ya están en Cegid.
  const { count: yaVueltas } = await c.srv.from("conta_cegid_incidencia").select("id", { count: "exact", head: true })
    .eq("company_id", c.companyId).eq("mes", c.mes).eq("estado", "mandada").is("retirada_at", null).not("retirada_incidencia", "is", null);
  if (mesFila && Number(mesFila.retiradas) !== filas.length + Number(yaVueltas ?? 0)) {
    return json({ error: `Se retiraron ${mesFila.retiradas} líneas y ahora hay ${filas.length + Number(yaVueltas ?? 0)}: no se manda nada hasta aclararlo.` }, 409);
  }
  const malas = filas.filter((f) => !conceptoDeCodigo(String(f.concepto)) || !String(f.texto ?? "").trim() || !(cent(f.base) > 0));
  if (malas.length) return json({ error: `${malas.length} líneas retiradas no tienen concepto, texto o base: no se manda nada (${malas.slice(0, 5).map((f) => f.gc_cobro_id).join(", ")}).` }, 409);
  let hechas = 0;
  for (const f of filas) {
    // A01 · Con la tabla de la empresa; en una persona física, con su retención (la de su base y su total).
    const tabla = tablaDeEmpresa(c.companyId), ret = tabla.retiene ? retencionDeLinea(cent(f.base), cent(f.total)) : 0;
    const linea = { gcId: String(f.gc_cobro_id), concepto: conceptoDeCodigo(String(f.concepto), tabla)!, texto: String(f.texto), fecha: "", baseCent: cent(f.base), totalCent: cent(f.total), ...(ret ? { retencionCent: ret } : {}) };
    try {
      const r = await c.api.crearIncidencia(cuerpoIncidencia(Number(f.cliente), linea, c.mes));
      const { error } = await c.srv.from("conta_cegid_incidencia").update({ incidencia: r.incidencia, retirada_at: null, retirada_por: null }).eq("id", f.id);
      if (error) return json({ error: `Mandadas otra vez ${hechas + 1} de ${filas.length}; no se ha podido apuntar el número de la última: ${error.message}`, hechas }, 500);
      hechas++;
    } catch (e) {
      return json({ error: `Mandadas otra vez ${hechas} de ${filas.length}; paró: ${e instanceof Error ? e.message : String(e)}. Vuelve a pulsar: sigue donde se quedó.`, hechas }, 502);
    }
  }
  await c.srv.from("conta_factura_sumied_mes").update({ vuelta_at: new Date().toISOString(), vuelta_por: c.quien, retirada_at: null }).eq("company_id", c.companyId).eq("mes", c.mes);
  return json({ ok: true, hechas, frase: `Vuelto a mandar a Cegid: las ${hechas} líneas de ${c.mes} (${eur(totalCent)}), las mismas que se retiraron. Factura Cegid.` });
}
