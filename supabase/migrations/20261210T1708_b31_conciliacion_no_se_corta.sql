-- supabase/migrations/20261210T1708_b31_conciliacion_no_se_corta.sql
--
-- B31 · La conciliación no se corta al subir un extracto. El 10/12 a las 07:59 QBO subió un extracto (40 movimientos
-- nuevos) y la pasada del agente cayó: la lectura de conta_factura_cobro de la empresa (1.070 facturas abiertas de
-- 8.503) tardó más de 8 s y PostgREST la cortó (57014, statement_timeout de authenticated). Medido en producción como
-- authenticated, con EXPLAIN (ANALYZE): 12,5 s. Dos causas, las dos de raíz, y se arreglan las dos:
--
--   1. La vista llamaba a conta_factura_es_de_plataforma(id) por cada factura abierta. Es una función sql con
--      «set search_path», que Postgres no puede meter dentro de la consulta: cada llamada se planifica de nuevo
--      (~4,5 ms por fila, con conta_canal_de_factura dentro). Ahora la vista dice lo mismo sin función: si el asiento
--      de la factura está en el resumen de ventas de un canal de plataforma (un «in» que la base calcula UNA vez, en
--      tabla hash) o, en las de cierre del día, si su 430 es de un cliente que es plataforma (por el índice del asiento).
--      Las mismas columnas, los mismos tipos, el mismo orden; estado, pendiente y de_plataforma idénticos: comparado
--      fila a fila en producción contra la vista de hoy, 9.971 de 9.971 iguales (1.375 de plataforma, 103 «falta
--      liquidación»).
--   2. La política de lectura de customer_invoice y customer_invoice_payment era «belongs_to_account(account_id)»:
--      una función security definer por fila (3 s solo en las 8.503 de QBO). Pasa a la forma que ya tienen
--      journal_line, party_role, sales_day_summary o company_account: «account_id = any((select
--      current_user_account_ids()))», que se calcula una vez por consulta. Es lo mismo: belongs_to_account es
--      «está en current_user_account_ids() o es administrador», y al administrador current_user_account_ids() ya le da
--      todas las cuentas (y account_id no admite nulos en ninguna de las dos tablas).
--
--   Y lo que pide la regla 8: bank_agente_fallo deja rastro de una pasada del agente que no ha podido conciliar, en
--   «Lo que ha hecho Folvy» (bank_activity_log, acción «agente»), con su motivo. NO en bank_agent_run: allí la cuenta
--   bank_agente_toca_hoy y la banda de Movimientos; una pasada caída contaría como la del día y no se reintentaría.
--
-- Medido en producción, la misma consulta antes y después (regla 31), como authenticated:
--   GET conta_factura_cobro?select=invoice_id,pendiente&account_id=QBO&company_id=QBO&estado=in.(vencida,
--   falta_liquidacion,cobrada_parte,vence_semana,por_cobrar) → antes 12.552 ms; con esta vista y la política nueva
--   (simulada en solo lectura, la misma consulta y el mismo usuario) 50 ms. 1.070 filas los dos lados.
--
-- cambia: public.conta_factura_cobro · prueba: supabase/staging/sql/20261210_b31_conciliacion_no_se_corta_prueba.sql
-- cambia: public.customer_invoice · prueba: supabase/staging/sql/20261210_b31_conciliacion_no_se_corta_prueba.sql
-- cambia: public.customer_invoice_payment · prueba: supabase/staging/sql/20261210_b31_conciliacion_no_se_corta_prueba.sql
--   La vista, con las mismas columnas (create or replace). Las dos políticas, quitadas y vueltas a poner con su mismo
--   nombre, en la misma transacción. Nada de esto está en el camino del pedido (facturas emitidas de contabilidad).
--   No cambia ninguna fila.
-- Vuelta atrás: supabase/vuelta-atras/20261210T1708_b31_conciliacion_no_se_corta.down.sql

-- ── 1 · La vista, sin la función por fila ─────────────────────────────────────────────────────────────────────────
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
            (COALESCE((ci.entry_id, ci.company_id, ci.account_id) IN ( SELECT s.entry_id, s.company_id, r.account_id
                   FROM sales_day_summary s
                   JOIN party_role r ON r.role = 'platform'::text AND r.channel_id = s.channel_id
                  WHERE s.channel_id IS NOT NULL AND s.entry_id IS NOT NULL), false)
             OR ci.origin = 'cierre_dia'::text AND EXISTS ( SELECT 1
                   FROM journal_line jl
                   JOIN company_account ca ON ca.id = jl.company_account_id AND ca.code ~~ '430%'::text
                   JOIN company_account_link k ON k.account_id = ci.account_id AND k.company_id = ci.company_id AND k.company_account_id = ca.id
                                              AND k.entity = 'customer'::text AND k.role = 'principal'::text
                   JOIN party_role r ON r.account_id = ci.account_id AND r.role = 'platform'::text AND r.party_id::text = k.entity_id AND r.channel_id IS NOT NULL
                  WHERE jl.entry_id = ci.entry_id AND jl.company_id = ci.company_id AND jl.debit > 0::numeric)) AS de_plataforma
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
comment on view public.conta_factura_cobro is 'PC01 · El estado de cobro de cada factura emitida, calculado en un solo sitio. Lo leen todas las pantallas. B31 (10/12): de_plataforma sin función por fila (lo mismo que conta_factura_es_de_plataforma), para que la lea Bancos sin pasar del tiempo de la API.';
grant select on public.conta_factura_cobro to authenticated;

-- ── 2 · Las políticas de lectura, una vez por consulta ────────────────────────────────────────────────────────────
drop policy if exists customer_invoice_leer on public.customer_invoice;
create policy customer_invoice_leer on public.customer_invoice for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));

drop policy if exists customer_invoice_payment_leer on public.customer_invoice_payment;
create policy customer_invoice_payment_leer on public.customer_invoice_payment for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));

-- ── 3 · El rastro de una pasada que no ha podido conciliar ────────────────────────────────────────────────────────
create or replace function public.bank_agente_fallo(p_company uuid, p_disparo text, p_motivo text, p_detalle jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid := public._bank_cuenta_de_empresa(p_company); v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
begin
  if p_disparo not in ('extracto', 'diario') then raise exception 'El agente corre después de un extracto o una vez al día.' using errcode = '23514'; end if;
  if v_motivo is null then raise exception 'Una pasada que no ha podido conciliar dice por qué.' using errcode = '23514'; end if;
  perform public._bank_log(v_cuenta, p_company, null, null, null, 'agente', 'folvy',
    case when p_disparo = 'extracto' then 'Al subir el extracto: ' else 'La pasada del día: ' end
      || 'no he podido conciliar los movimientos (' || left(v_motivo, 300) || '). Siguen pendientes.',
    coalesce(p_detalle, '{}'::jsonb) || jsonb_build_object('disparo', p_disparo, 'fallo', left(v_motivo, 1000)));
end $$;
comment on function public.bank_agente_fallo(uuid, text, text, jsonb) is
  'B31 · Una pasada del agente de Bancos que no ha podido conciliar: queda en «Lo que ha hecho Folvy» con su motivo (regla 8). No cuenta como la pasada del día.';
revoke all on function public.bank_agente_fallo(uuid, text, text, jsonb) from public, anon;
grant execute on function public.bank_agente_fallo(uuid, text, text, jsonb) to authenticated, service_role;
