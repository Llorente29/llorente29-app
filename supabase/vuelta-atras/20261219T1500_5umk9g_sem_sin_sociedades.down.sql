-- supabase/vuelta-atras/20261219T1500_5umk9g_sem_sin_sociedades.down.sql
-- SEM · vuelta atrás: la función vuelve a añadir todos los códigos de la lista y se reabren las filas quitadas como sociedad.
create or replace function public.conta_semaforo_desde_lista(p_despacho uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_codigos text[];
begin
  if not public._conta_semaforo_es_despacho(p_despacho) then
    raise exception 'Solo las personas del despacho usan el semáforo de autónomos.' using errcode = '42501';
  end if;
  select coalesce(array_agg(d.codigo order by d.codigo), '{}') into v_codigos
    from public.conta_despacho_empresa d where d.account_id = p_despacho and d.codigo is not null;
  return public._conta_semaforo_anadir_codigos(p_despacho, v_codigos, 'lista_despacho', auth.uid());
end $$;
comment on function public.conta_semaforo_desde_lista(uuid) is
  'SEM1a · Añade al semáforo los códigos de la lista de empresas del despacho (conta_despacho_empresa).';
update public.conta_semaforo_autonomo set quitado_en = null, quitado_motivo = null
 where quitado_motivo = 'no_es_autonomo' and tipo_contabilidad is null and lectura is null;
