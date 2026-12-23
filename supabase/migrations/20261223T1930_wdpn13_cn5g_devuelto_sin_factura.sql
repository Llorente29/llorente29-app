-- supabase/migrations/20261223T1930_wdpn13_cn5g_devuelto_sin_factura.sql
-- cambia: public.conta_erp10_cuadre_sociedad_cobros · prueba: supabase/staging/sql/20261223_wdpn13_cn5g_devuelto_sin_factura_prueba.sql
--
-- CN5g · UN COBRO QUE GOCARDLESS DEVOLVIÓ Y QUE NO PAGA NINGUNA FACTURA NO ES UN HUECO. La salida diaria no le hace asiento a propósito (el
-- dinero entró y volvió a salir), así que no está ni en Sumied ni en ERP10; el cuadre lo daba por «falta» (2 en QBO en la primera pasada,
-- 23/12). Ahora sale aparte, con su porqué, y no cuenta como diferencia. Con factura, o cobrado y sin devolver, sigue contando.
--
-- CAMBIA, con su respaldo: conta_erp10_cuadre_sociedad_cobros, que solo la usa ese cuadre. Solo lee. Nada en el camino del pedido.
--
-- Vuelta atrás: supabase/vuelta-atras/20261223T1930_wdpn13_cn5g_devuelto_sin_factura.down.sql

select public._respaldar_funcion('public.conta_erp10_cuadre_sociedad_cobros(uuid, date, date)', '20261223T1930_wdpn13_cn5g_devuelto_sin_factura');
create or replace function public.conta_erp10_cuadre_sociedad_cobros(p_company uuid, p_desde date, p_hasta date)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with z as materialized (
    select coalesce((select (to_jsonb(s) ->> 'cobros_al_dia')::boolean from public.conta_erp10_salida_empresa s where s.company_id = p_company), false) as al_dia,
           greatest(p_desde, date '2026-11-01') as desde, (now() at time zone 'Europe/Madrid')::date as hoy
  ), preparados as materialized (
    -- Los que ya pasaron por la preparación: con asiento, con nota (su asiento es otro) o esperando, con su porqué.
    select a.clave, a.fecha, a.importe, a.entry_id, a.nota, a.pendiente, a.clase,
           coalesce(substring(a.clave from '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})'),
                    -- «cobro:<GoCardless>»: el que se cobró por el banco lo dice su incidencia.
                    (select substring(i.origen_clave from 5 for 36) from public.conta_cegid_incidencia i
                      where i.company_id = p_company and 'cobro:' || i.gc_cobro_id = a.clave and i.estado = 'mandada' and i.origen_clave like 'mov:%' limit 1)) as mov
      from public.conta_erp10_cobro_asiento a where a.company_id = p_company
  ), x as (
    select 'x36:' || p.clave as clave, case p.clase when 'tarjeta' then 'Cobro con tarjeta' when 'abono_tpv' then 'Abono del TPV' else 'Cobro' end as que, p.fecha, p.importe,
           coalesce(nullif(array_to_string(p.pendiente, ' · '), ''), 'Todavía no tiene su asiento.') as motivo, cardinality(coalesce(p.pendiente, '{}')) = 0 as listo
      from preparados p where p.entry_id is null and nullif(btrim(p.nota), '') is null
    union all
    select 'gc:' || g.clase || ':' || g.gc_id, case g.clase when 'cobro' then 'Cobro de GoCardless' else 'Devolución de GoCardless' end, g.fecha, g.importe,
           coalesce(nullif(array_to_string(g.pendiente, ' · '), ''), 'Todavía no tiene su asiento.'), cardinality(coalesce(g.pendiente, '{}')) = 0
      from public.conta_gc_asiento g where g.company_id = p_company and g.entry_id is null and nullif(btrim(g.nota), '') is null
    union all
    -- CN5g · El que GoCardless devolvió (charged_back) y no paga ninguna factura no lleva asiento en ningún lado: se dice aparte, no falta.
    select 'gc:cobro:' || c.gc_id, 'Cobro de GoCardless', c.fecha, c.importe,
           case when d.devuelto then 'GoCardless lo devolvió y no paga ninguna factura: entró y volvió a salir.' end, not d.devuelto
      from public.conta_gc_cobro c
      cross join lateral (select c.estado = 'charged_back' and not exists (select 1 from public.conta_gc_cobro_factura cf where cf.company_id = p_company and cf.gc_id = c.gc_id) as devuelto) d
     where c.company_id = p_company and c.estado in ('paid_out', 'charged_back')
       and not exists (select 1 from public.conta_gc_asiento g where g.company_id = p_company and g.gc_id = c.gc_id)
    union all
    -- Del banco: «otra» sin cliente no es un cobro de un cliente (una devolución de una compra, un abono suelto).
    select 'mov:' || b.movement_id, case b.via when 'tarjeta' then 'Abono del TPV' else 'Cobro por banco' end, b.fecha, b.importe,
           case when b.estado in ('sin_cliente', 'por_confirmar') then 'Falta saber de qué cliente es.' end, b.estado not in ('sin_cliente', 'por_confirmar')
      from public.conta_banco_cobro b
     where b.company_id = p_company and not coalesce(b.decidido_ninguno, false) and not (b.via = 'otra' and b.estado = 'sin_cliente')
       and not exists (select 1 from preparados p where p.mov = b.movement_id::text)
       and not exists (select 1 from public.bank_match m where m.movement_id = b.movement_id and m.status = 'vivo')
    union all
    select 'propuesto:' || j.id, 'Asiento sin validar: ' || left(coalesce(j.concept, ''), 80), j.entry_date,
           (select sum(l.debit) from public.journal_line l where l.entry_id = j.id), 'Su asiento está en Sumied sin validar.', false
      from public.journal_entry j
     where j.company_id = p_company and j.status = 'propuesto' and j.entry_date between p_desde and p_hasta
       -- El de una emitida ya se dice en las emitidas; el de un cobro preparado tiene su fila arriba solo si no tiene asiento.
       and not exists (select 1 from public.customer_invoice i where i.entry_id = j.id and i.status <> 'borrador')
  )
  select coalesce(jsonb_agg(jsonb_build_object('clave', x.clave, 'que', x.que, 'fecha', x.fecha, 'importe', round(coalesce(x.importe, 0) * 100)::bigint,
                                               'motivo', case when x.listo and z.al_dia then 'Tiene todo lo que hace falta y no tiene su asiento.'
                                                              when x.listo then 'Los cobros pasan a ERP10 cuando cuadra su mes.' else x.motivo end,
                                               'falta', x.listo and z.al_dia and x.fecha < z.hoy - 2) order by x.fecha, x.clave), '[]'::jsonb)
    from x, z where x.fecha between z.desde and p_hasta
$$;
comment on function public.conta_erp10_cuadre_sociedad_cobros(uuid, date, date) is
  'CN5b y CN5g · Los cobros de una sociedad que Sumied conoce y que todavía no tienen asiento, con su porqué, y cuáles ya tendrían que tenerlo. Solo lee.';
revoke all on function public.conta_erp10_cuadre_sociedad_cobros(uuid, date, date) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_sociedad_cobros(uuid, date, date) to service_role;
