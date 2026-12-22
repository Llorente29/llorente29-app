-- supabase/migrations/20261222T1600_gil1_parte_tramites.sql
--
-- GIL1 · EL PARTE DE TRÁMITES Y TAREAS DE GIL (Julio, 22/12: «los agentes han de hacer el trabajo que falte»). Lo que hay que repartir,
-- volver a pedir o empujar hoy, para aprobarlo en lotes. Hacerlo va por las funciones de siempre (conta_crm_tarea_reasignar,
-- conta_crm_documentos_pedir, conta_crm_tarea_crear). SOLO LEE, con la sesión de la persona (SECURITY INVOKER: sus permisos).
--   sin_repartir · tareas abiertas sin nadie cuyo cliente sí tiene quien lo lleve.  ausentes · las que vencen con su responsable fuera; con el
--   suplente apuntado en su ausencia, o sin él.  papeles · lo pedido a un cliente cuya fecha de recordatorio ya pasó.  parados · trámites que
--   llevan en su paso más días de los que ese paso admite (sin límite puesto, no se afirma nada) y sin tarea de Gil abierta.
--   vencidas · cuántas tareas vencidas tiene cada persona.  subiendo · clientes que aún se suben de ERP10: no se les pide nada.
-- Solo AÑADE una función. Nada en el camino del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261222T1600_gil1_parte_tramites.down.sql

create or replace function public.conta_crm_agente_tramites_base(p_cuenta uuid) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  if not public.belongs_to_account(p_cuenta) then raise exception 'Ese despacho no es tuyo.' using errcode = '42501'; end if;
  return (
    with abiertas as (
      select t.id, t.titulo, t.vence_at, t.responsable_id, coalesce(t.party_id, r.party_id) party_id
        from public.conta_crm_tarea t left join public.conta_crm_registro r on r.id = t.registro_id and r.account_id = p_cuenta
       where t.account_id = p_cuenta and t.hecha_at is null and t.archivado_at is null and t.estado not in ('hecha', 'cancelada')
    ), fuera as (
      select distinct on (a.user_id) a.user_id, a.hasta, a.suplente from public.conta_crm_ausencia a
       where a.account_id = p_cuenta and a.user_id is not null and a.quitada_at is null and a.tipo <> 'festivo' and v_hoy between a.desde and a.hasta order by a.user_id, a.hasta desc
    ), subida as (
      select upper(regexp_replace(i.nif, '[^A-Za-z0-9]', '', 'g')) nif, bool_or(i.estado = 'importada') hecha, (array_agg(i.estado order by i.creado_en desc))[1] ultima
        from public.conta_erp10_empresa_importada i where i.account_id = p_cuenta and nullif(btrim(i.nif), '') is not null group by 1
    )
    select jsonb_build_object(
      'sin_repartir', coalesce((
        select jsonb_agg(jsonb_build_object('id', t.id, 'titulo', t.titulo, 'vence', (t.vence_at at time zone 'Europe/Madrid')::date, 'party_id', p.id, 'cliente', p.name,
                                            'para', q.user_id, 'para_nombre', public._conta_crm_persona_nombre(p_cuenta, q.user_id)) order by t.vence_at nulls last, t.id)
          from abiertas t join public.party p on p.id = t.party_id and p.account_id = p_cuenta
          cross join lateral public.conta_crm_responsable_de(p_cuenta, p.id, 'general') q
         where t.responsable_id is null and q.user_id is not null), '[]'),
      'ausentes', coalesce((
        select jsonb_agg(jsonb_build_object('id', t.id, 'titulo', t.titulo, 'vence', (t.vence_at at time zone 'Europe/Madrid')::date, 'party_id', p.id, 'cliente', p.name,
                                            'de', public._conta_crm_persona_nombre(p_cuenta, f.user_id), 'hasta', f.hasta,
                                            'para', s.id, 'para_nombre', public._conta_crm_persona_nombre(p_cuenta, s.id)) order by t.vence_at, t.id)
          from abiertas t join fuera f on f.user_id = t.responsable_id left join public.party p on p.id = t.party_id and p.account_id = p_cuenta
          -- Un suplente que también está fuera no sirve.
          left join lateral (select f.suplente id where f.suplente is not null and not exists (select 1 from fuera g where g.user_id = f.suplente)) s on true
         where (t.vence_at at time zone 'Europe/Madrid')::date <= f.hasta), '[]'),
      'papeles', coalesce((
        select jsonb_agg(jsonb_build_object('id', x.id, 'party_id', x.party_id, 'cliente', p.name, 'pedido_el', (x.creada_at at time zone 'Europe/Madrid')::date,
                                            'para', x.para, 'requeridos', to_jsonb(x.requeridos)) order by x.creada_at)
          -- La última petición de cada cliente: si ya se le volvió a pedir, manda la nueva.
          from (select distinct on (d.party_id) d.* from public.conta_crm_documento_peticion d where d.account_id = p_cuenta and d.cerrada_at is null order by d.party_id, d.creada_at desc) x
          join public.party p on p.id = x.party_id and p.account_id = p_cuenta
         where x.recordar_el <= v_hoy), '[]'),
      'parados', coalesce((
        select jsonb_agg(jsonb_build_object('id', r.id, 'titulo', r.titulo, 'paso', k.nombre, 'dias', v_hoy - (r.paso_desde at time zone 'Europe/Madrid')::date, 'limite', k.dias_max,
                                            'party_id', p.id, 'cliente', p.name, 'para', r.responsable_id, 'para_nombre', public._conta_crm_persona_nombre(p_cuenta, r.responsable_id)) order by r.paso_desde)
          from public.conta_crm_registro r join public.conta_crm_paso k on k.id = r.paso_id and k.account_id = p_cuenta
          left join public.party p on p.id = r.party_id and p.account_id = p_cuenta
         where r.account_id = p_cuenta and r.archivado_at is null and r.externo_borrado_at is null and k.cierre is null and k.dias_max is not null
           and v_hoy - (r.paso_desde at time zone 'Europe/Madrid')::date > k.dias_max
           and not exists (select 1 from public.conta_crm_tarea t where t.account_id = p_cuenta and t.registro_id = r.id and t.hecha_at is null and t.archivado_at is null
                              and t.estado not in ('hecha', 'cancelada') and t.titulo like 'Trámites · %')), '[]'),
      'vencidas', coalesce((
        select jsonb_agg(jsonb_build_object('persona', case when v.responsable_id is null then null else public._conta_crm_persona_nombre(p_cuenta, v.responsable_id) end,
                                            'cuantas', v.n, 'desde', v.desde) order by v.n desc)
          from (select t.responsable_id, count(*) n, min((t.vence_at at time zone 'Europe/Madrid')::date) desde from abiertas t
                 where (t.vence_at at time zone 'Europe/Madrid')::date < v_hoy group by 1) v), '[]'),
      'subiendo', coalesce((
        select jsonb_agg(p.id) from public.party p join subida s on s.nif = upper(regexp_replace(p.tax_id, '[^A-Za-z0-9]', '', 'g'))
         where p.account_id = p_cuenta and (s.ultima = 'importando' or not s.hecha)), '[]')));
end $$;
comment on function public.conta_crm_agente_tramites_base(uuid) is 'GIL1 · Para el parte de trámites y tareas de Gil: lo que hay que repartir, volver a pedir o empujar hoy. Solo lee, con los permisos de quien mira.';
revoke all on function public.conta_crm_agente_tramites_base(uuid) from public, anon;
grant execute on function public.conta_crm_agente_tramites_base(uuid) to authenticated;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
