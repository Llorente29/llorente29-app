-- supabase/vuelta-atras/20261210T1708_b31_conciliacion_no_se_corta.down.sql
--
-- B31 · Vuelta atrás de la 1708: la vista conta_factura_cobro vuelve a la de antes (la de producción el 10/12, con
-- conta_factura_es_de_plataforma por fila, tal como la daba pg_get_viewdef), las dos políticas vuelven a
-- belongs_to_account(account_id) y se quita bank_agente_fallo (la app, sin ella, sigue diciendo el fallo en pantalla).
create or replace view public.conta_factura_cobro with (security_invoker = true) as
 WITH c AS (
         SELECT ci.id,
            ci.account_id,
            ci.company_id,
            ci.status,
            ci.total,
            ci.due_date,
            (COALESCE(( SELECT sum(p.amount) AS sum
                   FROM customer_invoice_payment p
                  WHERE p.invoice_id = ci.id), 0::numeric) +
                CASE
                    WHEN ci.origin = 'traida'::text AND ci.import_pending IS NOT NULL THEN GREATEST(ci.total - ci.import_pending, 0::numeric)
                    ELSE 0::numeric
                END)::numeric(14,2) AS cobrado,
            conta_factura_es_de_plataforma(ci.id) AS de_plataforma
           FROM customer_invoice ci
        )
 SELECT id AS invoice_id,
    account_id,
    company_id,
    total,
    cobrado,
    (total - cobrado)::numeric(14,2) AS pendiente,
    due_date AS vence,
    de_plataforma,
        CASE
            WHEN status = 'borrador'::text THEN 'borrador'::text
            WHEN status = 'anulada'::text THEN 'anulada'::text
            WHEN total < 0::numeric THEN
            CASE
                WHEN abs(total - cobrado) < 0.005 THEN 'cobrada'::text
                ELSE 'emitida'::text
            END
            WHEN total = 0::numeric THEN 'emitida'::text
            WHEN (total - cobrado) < 0.005 THEN 'cobrada'::text
            WHEN due_date IS NOT NULL AND due_date < conta_hoy() THEN
            CASE
                WHEN de_plataforma AND NOT conta_factura_tiene_liquidacion(id) THEN 'falta_liquidacion'::text
                ELSE 'vencida'::text
            END
            WHEN cobrado > 0::numeric THEN 'cobrada_parte'::text
            WHEN de_plataforma THEN 'esperando_liquidacion'::text
            WHEN due_date IS NOT NULL AND due_date <= (conta_hoy() + 7) THEN 'vence_semana'::text
            ELSE 'por_cobrar'::text
        END AS estado,
        CASE
            WHEN due_date IS NOT NULL AND due_date < conta_hoy() AND (total - cobrado) >= 0.005 AND status = 'emitida'::text THEN conta_hoy() - due_date
            ELSE NULL::integer
        END AS dias_vencida
   FROM c;
comment on view public.conta_factura_cobro is 'PC01 · El estado de cobro de cada factura emitida, calculado en un solo sitio. Lo leen todas las pantallas.';
grant select on public.conta_factura_cobro to authenticated;

drop policy if exists customer_invoice_leer on public.customer_invoice;
create policy customer_invoice_leer on public.customer_invoice for select to authenticated using (public.belongs_to_account(account_id));
drop policy if exists customer_invoice_payment_leer on public.customer_invoice_payment;
create policy customer_invoice_payment_leer on public.customer_invoice_payment for select to authenticated using (public.belongs_to_account(account_id));

drop function if exists public.bank_agente_fallo(uuid, text, text, jsonb);
