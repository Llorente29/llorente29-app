-- supabase/migrations/20261222T1500_cla1_parte_cobros.sql
--
-- CLA1 · EL PARTE DE COBROS DE CLARA (Julio, 22/12: «los agentes han de hacer el trabajo que falte»). Lo que hay que reclamar, casar o
-- mirar hoy lo calcula la pantalla con lo mismo que «Recibos y cobros» (conta_recibos_cobros, conta_impagados). Aquí solo lo que esa
-- pantalla no sabe: qué empresas del despacho cobran a clientes, qué clientes se están subiendo aún de ERP10 (se apartan: ni se les reclama ni
-- se da por bueno su total) y qué clientes tienen ya una tarea abierta de cobros, para no repetirla cada mañana.
-- SOLO LEE, con la sesión de la persona (SECURITY INVOKER: sus permisos). Solo AÑADE una función. Nada en el camino del pedido. Se puede
-- pasar dos veces. Vuelta atrás: supabase/vuelta-atras/20261222T1500_cla1_parte_cobros.down.sql

create or replace function public.conta_crm_agente_cobros_base(p_cuenta uuid) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare v_desde text := to_char((now() at time zone 'Europe/Madrid')::date - interval '3 months', 'YYYY-MM');
begin
  if not public.belongs_to_account(p_cuenta) then raise exception 'Ese despacho no es tuyo.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'empresas', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'nombre', coalesce(nullif(btrim(c.trade_name), ''), c.legal_name)) order by c.legal_name)
        from public.company c
       where c.account_id = p_cuenta
         and exists (select 1 from public.conta_recibo_control r where r.company_id = c.id and r.account_id = p_cuenta and r.mes >= v_desde)), '[]'),
    -- La subida de un cliente ha terminado si alguna vez quedó «importada» y no se está volviendo a subir ahora.
    'subiendo', coalesce((
      with subida as (
        select upper(regexp_replace(i.nif, '[^A-Za-z0-9]', '', 'g')) nif, bool_or(i.estado = 'importada') hecha,
               (array_agg(i.estado order by i.creado_en desc))[1] ultima
          from public.conta_erp10_empresa_importada i
         where i.account_id = p_cuenta and nullif(btrim(i.nif), '') is not null group by 1)
      select jsonb_agg(p.id) from public.party p
        join subida s on s.nif = upper(regexp_replace(p.tax_id, '[^A-Za-z0-9]', '', 'g'))
       where p.account_id = p_cuenta and (s.ultima = 'importando' or not s.hecha)), '[]'),
    'tareas', coalesce((
      select jsonb_agg(jsonb_build_object('party_id', t.party_id, 'id', t.id)) from public.conta_crm_tarea t
       where t.account_id = p_cuenta and t.party_id is not null and t.hecha_at is null and t.archivado_at is null
         and t.estado not in ('hecha', 'cancelada') and t.titulo like 'Cobros · %'), '[]'));
end $$;
comment on function public.conta_crm_agente_cobros_base(uuid) is 'CLA1 · Para el parte de cobros de Clara: las empresas que cobran a clientes, los clientes que aún se están subiendo de ERP10 y las tareas de cobros abiertas. Solo lee, con los permisos de quien mira.';
revoke all on function public.conta_crm_agente_cobros_base(uuid) from public, anon;
grant execute on function public.conta_crm_agente_cobros_base(uuid) to authenticated;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
