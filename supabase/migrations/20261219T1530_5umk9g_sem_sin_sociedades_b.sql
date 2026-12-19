-- cambia: public.conta_semaforo_desde_lista · prueba: supabase/staging/sql/20261219_sem_sin_sociedades_prueba.sql
-- (y el update de las filas de conta_semaforo_autonomo que son sociedad: cambia datos, va con «autorizo»)
-- supabase/migrations/20261219T1530_5umk9g_sem_sin_sociedades_b.sql
--
-- SEM · sin sociedades, parte B. La 1500 exigía que la ficha de la empresa fuese de la MISMA cuenta que la lista del despacho; pero la lista
-- del despacho apunta a empresas de cuentas de CLIENTES (1557, 1558 y 1559 son de otra cuenta que el despacho), así que esas tres no se
-- quitaron (medido en producción tras el real de la 1500: solo salió la 1000). Se une por company_id, que ya es único.
--   · conta_semaforo_desde_lista y el update de las filas ya añadidas, sin la condición de cuenta de la empresa.
-- Vuelta atrás: supabase/vuelta-atras/20261219T1530_5umk9g_sem_sin_sociedades_b.down.sql

select public._respaldar_funcion('public.conta_semaforo_desde_lista(uuid)', '20261219T1530_5umk9g_sem_sin_sociedades_b');

create or replace function public.conta_semaforo_desde_lista(p_despacho uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_codigos text[];
begin
  if not public._conta_semaforo_es_despacho(p_despacho) then
    raise exception 'Solo las personas del despacho usan el semáforo de autónomos.' using errcode = '42501';
  end if;
  select coalesce(array_agg(d.codigo order by d.codigo), '{}') into v_codigos
    from public.conta_despacho_empresa d
    left join public.company c on c.id = d.company_id
   where d.account_id = p_despacho and d.codigo is not null
     and coalesce(c.entity_kind, 'self_employed') <> 'company';
  return public._conta_semaforo_anadir_codigos(p_despacho, v_codigos, 'lista_despacho', auth.uid());
end $$;
comment on function public.conta_semaforo_desde_lista(uuid) is
  'SEM1a · Añade al semáforo los códigos de la lista de empresas del despacho (conta_despacho_empresa) que no son sociedades (company.entity_kind = company; la empresa puede ser de una cuenta cliente).';

update public.conta_semaforo_autonomo s
   set quitado_en = now(), quitado_motivo = 'no_es_autonomo'
 where s.quitado_en is null
   and exists (select 1 from public.conta_despacho_empresa d
                 join public.company c on c.id = d.company_id
                where d.account_id = s.account_id and d.codigo = s.codigo and c.entity_kind = 'company');
